// Many languages need about two fifths more room than English. Here every text of
// the app gets longer words, and still nothing may be cut off or lie on other words.
import { readdirSync, readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { png } from "./samples";
import { nameOf, overflow, settle, shoot } from "./site";

/** A stand-in dictionary: every word of four letters and more is two fifths longer. */
function longer(): Record<string, string> {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file));
  const texts = files.flatMap((file) => [...readFileSync(`src/${file}`, "utf8").matchAll(/"((?:[^"\\\n]|\\.){2,})"|>([^<>{}"]{3,})</g)].map(([, quoted, plain]) => (quoted ?? plain).replace(/\s+/g, " ").trim()));
  return Object.fromEntries(texts.map((text) => [text, text.replace(/\{\w+\}|\p{L}{4,}/gu, (word) => (word.startsWith("{") ? word : word + "enerlichen".slice(0, Math.ceil(word.length * 0.4))))]));
}

/** Words that are cut off, run out of their button or lie on other words, in the window or menu in front. */
const crowded = (page: Page) =>
  page.evaluate(() => {
    const front = [...document.querySelectorAll("dialog[open]:not([data-kit]), [popover]:popover-open:not([data-kit])")].at(-1) ?? document.body;
    const skipped = "[data-kit], svg, canvas, textarea, input, script, style, .sr-only, [aria-hidden=true]";
    // Words for screen readers only stand in a box of one pixel.
    const inSight = (element: Element) => element.clientWidth !== 1 && element.checkVisibility({ opacityProperty: true, visibilityProperty: true } as CheckVisibilityOptions);
    const short = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
    const found = new Set<string>();
    const words: { text: string; element: Element; layer: Element | null; left: number; top: number; right: number; bottom: number }[] = [];
    const walker = document.createTreeWalker(front, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const { currentNode: node } = walker;
      const element = node.parentElement;
      const text = short(node.nodeValue);
      if (!element || text.length < 2 || element.closest(skipped) || !inSight(element)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const button = element.closest("button, .btn, label, legend");
      const [all, frame] = [range.getBoundingClientRect(), button?.getBoundingClientRect()];
      if (frame && !element.closest("[translate=no]") && (all.right > frame.right + 1 || all.left < frame.left - 1)) found.add(`"${text}" runs out of its button`);
      for (const line of range.getClientRects()) {
        // Only the middle of a line, where its small letters stand: lines may be set closely.
        const box = { left: line.left, right: line.right, top: line.top + line.height * 0.3, bottom: line.bottom - line.height * 0.2 };
        for (let up: Element | null = element; up && up !== document.body; up = up.parentElement) {
          if (getComputedStyle(up).overflow === "visible") continue;
          const edge = up.getBoundingClientRect();
          box.left = Math.max(box.left, edge.left);
          box.right = Math.min(box.right, edge.right);
          box.top = Math.max(box.top, edge.top);
          box.bottom = Math.min(box.bottom, edge.bottom);
        }
        // The bars of a phone lie on top of the page, wherever it is scrolled to.
        if (box.right - box.left > 2 && box.bottom - box.top > 2) words.push({ text, element, layer: element.closest(".tabs, .bar"), ...box });
      }
    }
    for (const [at, one] of words.entries()) {
      for (const other of words.slice(at + 1)) {
        if (one.element === other.element || one.layer !== other.layer) continue;
        if (Math.min(one.right, other.right) - Math.max(one.left, other.left) > 2 && Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > 2) found.add(`"${one.text}" lies on "${other.text}"`);
      }
    }
    for (const part of front.querySelectorAll("*")) {
      if (part.closest(`${skipped}, [translate=no]`) || !inSight(part) || part.scrollWidth <= part.clientWidth + 1 || !/auto|scroll|hidden/.test(getComputedStyle(part).overflowX)) continue;
      found.add(`${part.tagName.toLowerCase()}.${part.classList[0] ?? ""} "${short(part.textContent)}" is ${part.scrollWidth - part.clientWidth} px too wide`);
    }
    return [...found];
  });

/** Opens a page in the language of longer words, and returns a way to look at it. */
async function inLongWords(page: Page) {
  const words = longer();
  expect(words.Draw).toBe("Drawen");
  await page.route("**/locales/de.json*", (route) => route.fulfill({ json: words }));
  return {
    open: async (path: string) => {
      await page.goto(`${path}?lang=de`);
      await page.waitForFunction(() => document.documentElement.lang === "de");
    },
    look: async (name: string, whole = false) => {
      await settle(page, 250);
      await shoot(page, `long-${name}`, whole);
      expect.soft(await overflow(page), name).toEqual([]);
      expect.soft(await crowded(page), name).toEqual([]);
    },
  };
}

test("the pages have room for longer words", async ({ page }) => {
  test.setTimeout(180_000);
  const { open, look } = await inLongWords(page);
  for (const [width, height] of [[1440, 900], [1366, 650], [1024, 768], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    for (const route of ["/", "/guide/", "/faq/", "/privacy/"]) {
      await open(route);
      await look(`${nameOf(route)}-${width}`, height > 800);
      if (route !== "/") continue;
      // The first screen ends below its buttons, not before them.
      const spare = await page.locator(".missing").evaluate((part) => part.getBoundingClientRect().bottom - Math.max(...[...part.querySelectorAll("a, button")].map((one) => one.getBoundingClientRect().bottom)));
      expect.soft(spare, `below the buttons at ${width}`).toBeGreaterThan(10);
      if (width > 860) continue;
      await page.locator(".top-menu").click();
      await look(`menu-${width}`);
    }
  }
});

for (const [width, height] of [[1280, 720], [1024, 768], [768, 1024], [390, 844]] as const) {
  test(`the editor has room for longer words at ${width} pixels`, async ({ page }) => {
    test.setTimeout(120_000);
    const { open, look } = await inLongWords(page);
    const small = width < 1000;
    await page.setViewportSize({ width, height });
    await open("/editor/");
    await expect(page.locator(".studio")).toHaveAttribute("aria-busy", "false");
    await look(`editor-${width}`);
    for (const [menu, name] of [[".bar-file", "project"], [".bar-more", "download"], [".field-foot .icon", "view"]] as const) {
      await page.locator(menu).click();
      await look(`editor-${width}-${name}`);
      await page.keyboard.press("Escape");
    }
    if (small) {
      await page.locator(".tabs button").nth(1).click();
      await look(`editor-${width}-letters`);
      await page.locator(".tabs button").nth(2).click();
      await look(`editor-${width}-text`);
    }
    await (small ? page.locator(".tabs button").nth(3) : page.locator(".line-modes button").nth(1)).click();
    await page.locator(".pairs-hold").nth(3).click({ force: true });
    await look(`editor-${width}-spacing`);

    if (small) await page.locator(".tabs button").first().click();
    await page.locator(".pens-tools button").nth(2).click();
    await page.locator(".field-foot > .btn").click();
    await look(`editor-${width}-blank`);
    await page.locator(".studio > input[type=file]").last().setInputFiles(png(300, 240, (x, y) => (Math.hypot(x - 150, y - 120) < 70 && Math.hypot(x - 150, y - 120) > 40 ? [20, 20, 40, 255] : [240, 240, 236, 255])));
    await expect(page.locator(".trace-letter .sheet-ink")).toBeVisible();
    await look(`editor-${width}-trace`);
    await page.keyboard.press("Escape");
    if (width === 390) {
      await page.locator(".bar-file").click();
      await page.locator(".menu-paper").click();
    } else await page.locator(".bar-paper").click();
    await look(`editor-${width}-paper`);
    await page.locator(".paper-photo-in .plain").click();
    await expect(page.locator(".review")).toBeVisible({ timeout: 40_000 });
    await look(`editor-${width}-review`);
  });
}
