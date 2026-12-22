import { preload } from "react-dom";
import { Closing } from "@/home/Closing";
import { Contours } from "@/home/Contours";
import { HandsProvider } from "@/home/Hands";
import { Missing } from "@/home/Missing";
import { Paper } from "@/home/Paper";
import { Specimen } from "@/home/Specimen";
import { Turns } from "@/home/Turns";
import { Whites } from "@/home/Whites";
import { product } from "@/site/product";
import "@/home/home.css";

const facts = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: product.name,
  url: product.url,
  description: product.headline,
  applicationCategory: "DesignApplication",
  operatingSystem: "Any",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

export default function Page() {
  preload("/fonts/missing.woff", { as: "font", type: "font/woff", crossOrigin: "anonymous" });
  return (
    <>
      <script type="application/ld+json">{JSON.stringify(facts)}</script>
      <HandsProvider>
        <Missing />
        <Specimen />
        <Contours />
        <Whites />
        <Turns />
        <Paper />
        <Closing />
      </HandsProvider>
    </>
  );
}
