import { instagramUrl } from "@/data/currentMeeting";
import { siteUrl } from "@/lib/siteUrl";

function JsonLd({ data }: { data: object }) {
  const json = JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}

export function SiteData() {
  const url = new URL("/", siteUrl).href;
  const brand = { name: "READ ME", alternateName: "리드미", url };
  const organization = { "@id": url + "#organization" };
  return <JsonLd data={{ "@graph": [
    { "@type": "Organization", ...organization, ...brand, sameAs: [instagramUrl] },
    { "@type": "WebSite", ...brand, inLanguage: "ko-KR", publisher: organization }
  ] }} />;
}

type Crumb = [path: string, name: string];

export function BreadcrumbData({ items }: { items: Crumb[] }) {
  const trail: Crumb[] = [["/", "READ ME"], ...items];
  return <JsonLd data={{
    "@type": "BreadcrumbList",
    itemListElement: trail.map(([path, name], index) => ({
      "@type": "ListItem", position: index + 1, name, item: new URL(path, siteUrl).href
    }))
  }} />;
}
