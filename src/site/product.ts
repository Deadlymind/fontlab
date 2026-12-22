export const product = {
  name: "FontLab",
  id: "fontlab",
  url: "https://fontlab.deadlymind.com",
  source: "https://github.com/Deadlymind/fontlab",
  headline: "Draw your own letters and turn them into a font.",
  about: "Write letters with a mouse, a pen or a finger, or photograph them on paper, and download a font that works in every program. Nothing leaves your device.",
} as const;

export const pages = [
  { href: "/editor/", title: "Editor" },
  { href: "/guide/", title: "How it works" },
  { href: "/faq/", title: "FAQ" },
  { href: "/privacy/", title: "Privacy" },
] as const;

/** Title, description and address of one page. */
export function pageMetadata(path: string, title: string, description: string = product.about) {
  return {
    title: `${title} · ${product.name}`,
    description,
    alternates: { canonical: path },
    openGraph: { ...openGraph, title: `${title} · ${product.name}`, description, url: path },
  };
}

const card = { url: "/social/en.png", width: 1200, height: 630 };
export const openGraph = { siteName: product.name, title: product.name, description: product.headline, url: product.url, type: "website", images: [card] };
export const twitter = { card: "summary_large_image" as const, title: product.name, description: product.headline, images: [card.url] };
