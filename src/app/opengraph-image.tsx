// The picture shown when someone pastes a meetfridayai.com link into iMessage, Slack,
// LinkedIn and so on (the og:image tag). Next.js draws it from this file at build
// time and serves it at /opengraph-image. A designed card for now; swap in a real
// app screenshot (made from a demo account, not real data) once there is one.
//
// Link previews are cached: iMessage keeps the old card for links it has already
// shown, so test with a fresh paste.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { siteConfig } from "@/config/site";

export const alt = siteConfig.shareTitle;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Same colors as theme.css (dark mode) and the app icon.
const NAVY = "#0F1830";
const SURFACE = "#182A4E";
const CREAM = "#F1EBDD";
const MUTED = "#93A2BE";
const BRASS = "#C4A063";
const BORDER = "rgba(241, 235, 221, 0.12)";

// Made-up Brain Dump items for the illustration.
const ITEMS = [
  { tag: "TASK", text: "Replace the furnace filter" },
  { tag: "MEAL", text: "Sheet-pan chicken on Thursday" },
  { tag: "WATCH", text: "That show Sam mentioned" },
  { tag: "IDEA", text: "Weekend trip in the spring" },
];

const font = (file: string) => readFile(path.join(process.cwd(), "src/assets/fonts", file));

export default async function Image() {
  const [playfair, inter, interSemi] = await Promise.all([
    font("PlayfairDisplay-SemiBold.ttf"),
    font("Inter-Regular.ttf"),
    font("Inter-SemiBold.ttf"),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: NAVY,
          color: CREAM,
          fontFamily: "Inter",
          padding: "64px 72px",
        }}
      >
        {/* Left: name, headline, line, address */}
        <div style={{ display: "flex", flexDirection: "column", width: 560 }}>
          <div style={{ display: "flex", fontFamily: "Playfair", fontSize: 44 }}>
            <span>Fri</span>
            <span style={{ color: BRASS }}>day</span>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              marginTop: 64,
              fontFamily: "Playfair",
              fontSize: 72,
              lineHeight: 1.08,
            }}
          >
            <span>Your household,</span>
            <span style={{ color: BRASS }}>off your mind.</span>
          </div>
          <div style={{ marginTop: 28, fontSize: 28, lineHeight: 1.45, color: MUTED }}>
            One calm place for everything life and home throw at you.
          </div>
          <div style={{ marginTop: "auto", fontSize: 24, fontWeight: 600, color: BRASS }}>meetfridayai.com</div>
        </div>

        {/* Right: a small Brain Dump card */}
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "flex-end" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              width: 450,
              padding: "28px 30px 12px",
              background: SURFACE,
              border: `1px solid ${BORDER}`,
              borderRadius: 18,
              boxShadow: "0 24px 48px rgba(0, 0, 0, 0.35)",
            }}
          >
            <div style={{ fontFamily: "Playfair", fontSize: 30, marginBottom: 14 }}>Brain Dump</div>
            {ITEMS.map((item, i) => (
              <div
                key={item.text}
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "16px 0",
                  borderTop: i === 0 ? "none" : `1px solid ${BORDER}`,
                }}
              >
                <div
                  style={{
                    width: 20,
                    height: 20,
                    marginRight: 16,
                    borderRadius: 10,
                    border: `2px solid ${MUTED}`,
                  }}
                />
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <span style={{ fontSize: 14, fontWeight: 600, letterSpacing: 2, color: BRASS }}>{item.tag}</span>
                  <span style={{ marginTop: 4, fontSize: 22 }}>{item.text}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Playfair", data: playfair, weight: 600, style: "normal" },
        { name: "Inter", data: inter, weight: 400, style: "normal" },
        { name: "Inter", data: interSemi, weight: 600, style: "normal" },
      ],
    }
  );
}
