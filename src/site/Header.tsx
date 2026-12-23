"use client";
import { Menu, Moon, Sun } from "lucide-react";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useRef } from "react";
import { LanguageMenu } from "@/app/language";
import { DesignSwitch } from "@/design/DesignSwitch";
import { LoadoutButton } from "@/kit";
import { pages, product } from "./product";

export function Header() {
  const { resolvedTheme, setTheme } = useTheme();
  const here = usePathname().replace(/\/?$/, "/");
  const menu = useRef<HTMLElement>(null);
  const links = pages.map(({ href, title }) => (
    <a key={href} href={href} aria-current={here === href ? "page" : undefined}>
      {title}
    </a>
  ));
  return (
    <header className="top">
      <a href="/" className="top-name" translate="no" aria-current={here === "/" ? "page" : undefined}>
        <img src="/kit/icons/fontlab.svg" alt="" width={34} height={34} />
        <span>{product.name}</span>
      </a>
      <nav className="top-pages" aria-label="Pages">
        {links}
      </nav>
      <div className="top-tools">
        <DesignSwitch here="new" />
        <LanguageMenu />
        <button type="button" className="top-theme" aria-label="Toggle theme" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
          <Sun size={19} aria-hidden="true" />
          <Moon size={19} aria-hidden="true" />
        </button>
        <button type="button" className="top-menu" aria-label="Menu" popoverTarget="menu">
          <Menu size={21} aria-hidden="true" />
        </button>
        <LoadoutButton />
      </div>
      <nav ref={menu} id="menu" popover="auto" className="top-sheet" aria-label="Menu" onClick={() => menu.current?.hidePopover()}>
        {links}
        <DesignSwitch here="new" row />
      </nav>
    </header>
  );
}
