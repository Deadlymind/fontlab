import type { MetadataRoute } from "next";
import { pages, product } from "@/site/product";

export const dynamic = "force-static";
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", ...pages.map(({ href }) => href)].map((path) => ({ url: product.url + path }));
}
