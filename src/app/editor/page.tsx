import { Studio } from "@/editor/Studio";
import { pageMetadata } from "@/site/product";

export const metadata = pageMetadata("/editor/", "Editor", "Draw letters or read them from a photographed sheet, set their spacing, try your own text and download the font.");

export default function Page() {
  return <Studio />;
}
