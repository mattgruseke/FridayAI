// The home-screen icon on iPhone (apple-touch-icon). Drawn from icon.svg without its
// rounded corners, since iOS rounds the icon itself. Served at /apple-icon.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default async function AppleIcon() {
  const svg = (await readFile(path.join(process.cwd(), "src/app/icon.svg"), "utf8")).replace(' rx="7"', "");
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  return new ImageResponse(
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} width={180} height={180} alt="" />,
    size
  );
}
