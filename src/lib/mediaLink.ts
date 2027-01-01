// Reads the title behind a pasted link for the Entertainment lists, without AI or keys.
// YouTube and Spotify have a free lookup for this; everywhere else it's the page's title.

import type { MediaLink } from "@/api/client";
import { linkKind, linkPlatform, youtubeId } from "@/config/entertainment";
import { linkSource } from "@/config/meals";
import { metaContent, plain } from "@/lib/recipeImport";
import { fetchPublicPage } from "@/lib/safeFetch";

const TIMEOUT_MS = 5000;

const lookupTitle = async (endpoint: string, link: string) => {
  const res = await fetch(`${endpoint}?format=json&url=${encodeURIComponent(link)}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`answered ${res.status}`);
  return plain((await res.json()).title);
};

// What a site says when it's checking for robots or wants a sign-in, not a title.
const NOT_A_TITLE =
  /^(just a moment|access denied|attention required|are you a robot|robot check|security check|log ?in|sign in|403|404|page not found|not found|forbidden|error)\b/i;

// "Podcast - Wikipedia" → "Podcast", "Watch Stranger Things | Netflix Official Site" →
// "Stranger Things". Only an ending that names the site itself is dropped.
const withoutSite = (title: string, link: string) => {
  const site = new URL(link).hostname.split(".").slice(-2)[0];
  const [, start, end] = title.match(/^(.+)\s[|–—-]\s([^|–—]+)$/) ?? [];
  const named = end?.toLowerCase().replace(/[^a-z0-9]/g, "").includes(site.replace(/-/g, ""));
  const name = start && named ? start.trim() : title;
  return linkKind(link) === "unsure" ? name.replace(/^watch\s+/i, "") : name;
};

const pageTitle = async (link: string) => {
  const { html } = await fetchPublicPage(link);
  const title = plain(metaContent(html, "og:title")) || plain(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
  return NOT_A_TITLE.test(title) ? "" : withoutSite(title, link);
};

export const readMediaLink = async (link: string): Promise<MediaLink> => {
  const host = new URL(link).hostname.replace(/^www\./, "");
  const video = youtubeId(link);
  let title = "";
  try {
    title = video
      ? await lookupTitle("https://www.youtube.com/oembed", `https://www.youtube.com/watch?v=${video}`)
      : host === "open.spotify.com"
        ? await lookupTitle("https://open.spotify.com/oembed", link)
        : await pageTitle(link);
  } catch (err) {
    // Only the site's name, never the link or who pasted it.
    console.warn(`Entertainment link: ${host} (${err instanceof Error ? err.message : "unknown"})`);
  }
  return {
    url: link,
    source: linkSource(link),
    title: title.slice(0, 500) || null,
    kind: linkKind(link),
    platform: linkPlatform(link),
    image_url: video ? `https://i.ytimg.com/vi/${video}/mqdefault.jpg` : null,
  };
};
