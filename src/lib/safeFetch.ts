// Opens a web page someone pasted a link to. Since our server does the fetching, a link
// must never reach anything private: our own machine, the host's network, or a cloud
// provider's internal addresses. The address is checked at the moment of connecting, on
// every redirect, so a site name that quietly points somewhere private is refused too.

import { lookup as dnsLookup } from "node:dns";
import type { LookupAddress, LookupOptions } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;
// Says plainly that it's an importer. Posing as a browser gets blocked by more sites.
const USER_AGENT = "Mozilla/5.0 (compatible; RecipeImporter/1.0)";

const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  blocked.addSubnet(address, prefix, "ipv4");
}
// Ranges inside public IPv6 space that wrap or stand in for other addresses.
for (const [address, prefix] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const) {
  blocked.addSubnet(address, prefix, "ipv6");
}
const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");

export const isPublicAddress = (address: string) => {
  const version = isIP(address);
  if (version === 4) return !blocked.check(address, "ipv4");
  if (version === 6) return publicV6.check(address, "ipv6") && !blocked.check(address, "ipv6");
  return false;
};

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number
) => void;

const publicLookup = (hostname: string, options: LookupOptions, callback: LookupCallback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, []);
    if (addresses.length === 0 || addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(new Error("That address isn't public"), []);
    }
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
};

const checkUrl = (url: URL) => {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Not a web page");
  if (url.username || url.password || url.port) throw new Error("Not a plain web address");
  // Real sites have names. A bare number skips the name lookup, and its check with it.
  if (isIP(url.hostname.replace(/^\[|\]$/g, ""))) throw new Error("Not a site name");
};

// The site answered, but not with the page.
export class PageStatusError extends Error {
  status: number;
  constructor(status: number) {
    super(`The site answered ${status}`);
    this.status = status;
  }
}

type Answer = { redirect: string } | { html: string };

const openOnce = (url: URL, signal: AbortSignal) =>
  new Promise<Answer>((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const req = client.get(
      url,
      {
        agent: false,
        signal,
        lookup: publicLookup,
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml",
          "accept-language": "en-US,en;q=0.9",
          "accept-encoding": "gzip, deflate, br",
        },
      },
      (res) => {
        const fail = (problem: string | Error) => {
          reject(typeof problem === "string" ? new Error(problem) : problem);
          res.destroy();
        };
        res.on("error", reject);

        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          resolve({ redirect: res.headers.location });
          res.destroy();
          return;
        }
        if (status < 200 || status >= 300) return fail(new PageStatusError(status));
        if (!/html/i.test(res.headers["content-type"] ?? "")) return fail("Not a web page");

        const encoding = (res.headers["content-encoding"] ?? "").toLowerCase();
        const unpack =
          encoding === "gzip"
            ? createGunzip()
            : encoding === "br"
              ? createBrotliDecompress()
              : encoding === "deflate"
                ? createInflate()
                : null;
        const body = unpack ? res.pipe(unpack) : res;
        const chunks: Buffer[] = [];
        let size = 0;
        body.on("error", reject);
        // Counted after unpacking, so a small file can't swell into a huge one.
        body.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            unpack?.destroy();
            return fail("That page is too big");
          }
          chunks.push(chunk);
        });
        body.on("end", () => resolve({ html: Buffer.concat(chunks).toString("utf8") }));
        res.on("aborted", () => reject(new Error("The site hung up")));
      }
    );
    req.on("error", reject);
  });

// The page's HTML and where it ended up after redirects. Throws if it can't be opened.
export const fetchPublicPage = async (link: string): Promise<{ url: URL; html: string }> => {
  const signal = AbortSignal.timeout(TIMEOUT_MS); // for the whole trip, redirects included
  let url = new URL(link);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    checkUrl(url);
    const answer = await openOnce(url, signal);
    if ("html" in answer) return { url, html: answer.html };
    url = new URL(answer.redirect, url);
  }
  throw new Error("Too many redirects");
};
