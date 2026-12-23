import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "READ ME", short_name: "READ ME", start_url: "/membership", display: "standalone",
    icons: [{ src: "/icon.png", sizes: "512x512", type: "image/png" }]
  };
}
