import type { MetadataRoute } from "next";
import { themes } from "@/data/themes";
import { siteUrl } from "@/lib/siteUrl";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["/", "/about", "/themes", ...themes.map(theme => "/themes/" + theme.slug),
    "/meeting", "/interview", "/story"];
  return paths.map(path => ({ url: new URL(path, siteUrl).href }));
}
