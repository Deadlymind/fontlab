import type { MetadataRoute } from "next";
import { appManifest } from "@/kit/manifest";
import { product } from "@/site/product";

export const dynamic = "force-static";
export default function manifest(): MetadataRoute.Manifest {
  return appManifest(product.id, { description: product.about, themeColor: "#1f2bd1", backgroundColor: "#f1f3fa" });
}
