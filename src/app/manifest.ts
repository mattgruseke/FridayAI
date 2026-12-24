import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";

// Lets "Add to Home Screen" (iPhone Share menu) install Friday as an app icon that
// opens full screen, without Safari's address bar. Served at /manifest.webmanifest.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: siteConfig.name,
    short_name: siteConfig.name,
    description: siteConfig.description,
    start_url: "/",
    display: "standalone",
    background_color: "#0F1830",
    theme_color: "#0F1830",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
