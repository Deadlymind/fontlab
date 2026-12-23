// The main journeys: draw a letter on the front page, work in the editor on a
// computer and on a phone, read a photographed sheet, download files.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { type Download, expect, type Locator, type Page, test } from "@playwright/test";
import { overflow, settle, shoot, sizes, watch } from "./site";

type Point = readonly [x: number, y: number];

/** A soft line through all points, the way a hand moves. */
function curve(points: readonly Point[]): Point[] {
  const at = (index: number) => points[Math.min(points.length - 1, Math.max(0, index))];
  return points.slice(1).flatMap((_, index) => {
    const [a, b, c, d] = [at(index - 1), at(index), at(index + 1), at(index + 2)];
    const between = (t: number, axis: 0 | 1) => b[axis] + 0.5 * t * (c[axis] - a[axis] + t * (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis] + t * (3 * (b[axis] - c[axis]) + d[axis] - a[axis])));
    return Array.from({ length: 9 }, (_, step): Point => [between((step + 1) / 9, 0), between((step + 1) / 9, 1)]);
  });
}
/** Draws with the mouse. Points are shares of the box, 0 to 1. */
async function draw(page: Page, board: Locator, points: readonly Point[]): Promise<void> {
  const box = await board.boundingBox();
  if (!box) throw new Error("The board is not on screen.");
  const at = ([x, y]: Point) => [box.x + x * box.width, box.y + y * box.height] as const;
  await page.mouse.move(...at(points[0]));
  await page.mouse.down();
  for (const point of curve(points)) await page.mouse.move(...at(point));
  await page.mouse.up();
}
// An a: the bowl, up to the shoulder, and down into the foot.
const round: readonly Point[] = [[0.64, 0.46], [0.54, 0.4], [0.4, 0.45], [0.31, 0.6], [0.36, 0.735], [0.5, 0.71], [0.61, 0.58], [0.66, 0.42], [0.63, 0.6], [0.65, 0.72], [0.74, 0.69]];
/** The same a on the front page, where the board shows only the room of one letter. */
const large = round.map(([x, y]): Point => [0.5 + (x - 0.525) * 1.55, (1200 * y - 140) / 992]);
const upright: readonly Point[] = [[0.42, 0.13], [0.39, 0.4], [0.37, 0.7], [0.4, 0.5], [0.52, 0.42], [0.62, 0.5], [0.58, 0.68], [0.46, 0.74], [0.37, 0.69]];

const editor = async (page: Page, path = "/editor/") => {
  await page.goto(path);
  await settle(page);
  await expect(page.locator(".studio")).toHaveAttribute("aria-busy", "false");
};
const board = (page: Page) => page.getByRole("application", { name: /^Drawing board for/ });
/** The letter on the drawing board, as a path. */
const inkOf = (page: Page) => page.locator(".field .board-ink").first();
const message = (page: Page, text: string) => page.locator(".k-toast", { hasText: text });
const boxOf = async (part: Locator) => {
  const box = await part.boundingBox();
  if (!box) throw new Error(`${part} is not on screen.`);
  return box;
};
const bytes = async (download: Download) => readFileSync(await download.path());
/** The characters of a font file, as the browser understands them. */
const loads = (page: Page, file: Buffer) =>
  page.evaluate(async (data) => {
    const face = new FontFace("Downloaded", Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0)));
    await face.load();
    return face.status;
  }, file.toString("base64"));
/** How much wider "aa" is with one form of the letter than with two that take turns, in pixels at a size of 400. */
const varies = (page: Page, family: string) =>
  page.evaluate((name) => {
    const probe = document.createElement("span");
    probe.textContent = "aa";
    probe.translate = false;
    probe.style.cssText = `position:absolute;visibility:hidden;font:400px "${name}";font-family:"${name}" !important`;
    document.body.append(probe);
    const turning = probe.getBoundingClientRect().width;
    probe.style.fontFeatureSettings = '"calt" 0';
    const still = probe.getBoundingClientRect().width;
    probe.remove();
    return still - turning;
  }, family);
const serious = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.filter((found) => found.impact === "serious" || found.impact === "critical").map((found) => `${found.id}: ${found.nodes[0]?.target.join(" ")}`);
};

test("the front page is set in the letter that a visitor draws", async ({ page }) => {
  const problems = watch(page);
  await page.goto("/");
  await settle(page, 1800);
  await shoot(page, "home-missing");
  const word = await boxOf(page.locator(".word"));
  await draw(page, board(page), large);
  await expect(page.locator(".missing-tools [role=status]")).toHaveText(/^\d+ letters on this page are now yours\.$/);
  await page.waitForTimeout(900);
  await shoot(page, "home-drawn");
  // The texts around the word change. The word stays where it is.
  expect(await boxOf(page.locator(".word"))).toEqual(word);
  // The headline further down really uses the font that was just made.
  expect(await page.locator(".falls h2").evaluate((element) => getComputedStyle(element).fontFamily)).toContain("Own Hand");
  expect(await page.evaluate(() => document.fonts.check("40px 'Own Hand'", "a"))).toBe(true);
  await page.locator(".falls").scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shoot(page, "home-specimen");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("[data-own]")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("every section of the front page shows something real", async ({ page }) => {
  const problems = watch(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await settle(page);
  const near = async (section: string, name: string) => {
    await page.locator(section).evaluate((element) => element.scrollIntoView({ block: "start", behavior: "instant" }));
    await settle(page, 300);
    await shoot(page, name);
  };
  await near(".falls", "section-sizes");
  await near(".poster", "section-poster");
  await page.locator(".contours").getByRole("button", { name: /^The nib follows them/ }).click();
  await near(".contours", "section-ink");
  await page.locator(".contours").getByRole("slider", { name: "Stage" }).fill("100");
  await expect(page.locator(".contours [aria-current] strong")).toHaveText(/^\d+ points are enough\.$/);
  await near(".contours", "section-outline");

  await near(".whites", "section-whites");
  const wide = await page.locator(".whites svg").first().boundingBox();
  await page.locator(".whites").getByRole("spinbutton", { name: "White between letters" }).fill("180");
  await expect.poll(async () => (await page.locator(".whites svg").first().boundingBox())?.width).toBeGreaterThan((wide?.width ?? 0) + 20);

  // Three forms that take turns, until the slider says that all letters are alike.
  await near(".turns", "section-turns");
  const forms = async () => new Set(await page.locator(".turns svg").nth(1).locator("path").evaluateAll((paths) => paths.map((path) => path.getAttribute("d")))).size;
  expect(await forms()).toBe(10);
  await page.locator(".turns").getByRole("spinbutton", { name: "Variation" }).fill("0");
  // b, o, o, k, k, e, e, p, e, r, s
  await expect.poll(forms).toBe(7);

  await page.locator(".paper").getByRole("button", { name: "Read this photo" }).click();
  await expect(page.locator(".paper [role=status]")).toHaveText(/^87 characters read in [\d.]+ seconds\.$/, { timeout: 40_000 });
  await page.waitForTimeout(1400);
  await near(".paper", "section-paper");
  await page.getByRole("button", { name: "Open this font in the editor" }).click();
  await page.waitForURL("**/editor/**");
  await expect(page.locator(".letters-count")).toHaveText("87 of 87");
  await expect(page.getByRole("textbox", { name: "Font family" })).toHaveValue("Paper Round");
  expect(problems).toEqual([]);
});

test("front page and editor hold at every width", async ({ page }) => {
  for (const [width, height] of [
    [320, 640],
    [360, 740],
    [768, 1024],
    [1024, 768],
    [1366, 650],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    for (const [path, name] of [
      ["/", "home"],
      ["/editor/", "editor"],
    ]) {
      await page.goto(path);
      await settle(page, 700);
      expect(await overflow(page), `${name} at ${width}`).toEqual([]);
      await shoot(page, `${name}-${width}`);
      // The name of the app stays in one piece beside the tools.
      expect((await boxOf(page.locator(".top-name"))).height, `name at ${width}`).toBeLessThan(50);
      // All tools of the drawing board stand in one row.
      if (name === "editor") expect(new Set(await page.locator(".field-bar .icon").evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().top)))).size, `tools at ${width}`).toBe(1);
      // The way on is part of the first screen, in every window.
      if (name === "home" && width > 320) await expect(page.getByRole("link", { name: "Draw the whole alphabet" }).first(), `button at ${width}`).toBeInViewport({ ratio: 1 });
      if (name === "editor" && width >= 1000) {
        // Every setting of the pen is in sight without scrolling.
        await expect(page.locator(".pens .dial").last(), `dials at ${width}`).toBeInViewport({ ratio: 1 });
        await page.locator(".line").getByRole("button", { name: "Spacing" }).click();
        await expect(page.locator(".pairs svg").first()).toBeVisible();
        await settle(page, 300);
        expect(await overflow(page), `spacing at ${width}`).toEqual([]);
        await shoot(page, `editor-spacing-${width}`);
      }
    }
  }
});

test("the widest letter fits the board in a high and narrow window", async ({ page }) => {
  for (const [width, height] of [
    [1280, 1300],
    [1024, 1366],
  ] as const) {
    await page.setViewportSize({ width, height });
    await editor(page);
    await page.getByRole("button", { name: "Edit W", exact: true }).click();
    await settle(page, 300);
    const [sheet, ink, red] = await Promise.all([board(page), page.locator(".field .board-ink").first(), page.locator(".field-rule-base")].map((part) => part.boundingBox()));
    if (!sheet || !ink || !red) throw new Error("no letter");
    expect(ink.x - sheet.x, `room on the left at ${width}`).toBeGreaterThan(30);
    expect(sheet.x + sheet.width - ink.x - ink.width, `room on the right at ${width}`).toBeGreaterThan(30);
    // Its foot stands on the red line, give or take half a pen.
    expect(Math.abs(ink.y + ink.height - red.y), `foot at ${width}`).toBeLessThan(sheet.height * 0.03);
    await shoot(page, `editor-high-${width}`);
    await page.goto("/");
    await settle(page);
    await shoot(page, `home-high-${width}`);
  }
});

test("high contrast mode shows what is chosen", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" });
  await editor(page);
  await settle(page, 400);
  await shoot(page, "editor-contrast");
  for (const chosen of [".pens-kinds label:has(:checked)", ".pens-tools [aria-pressed=true]", ".cell[aria-current]"]) await expect(page.locator(chosen).first(), chosen).toHaveCSS("outline-style", "solid");
});

test("front page and editor in German and Arabic", async ({ page }) => {
  for (const lang of ["de", "ar"]) {
    for (const [path, name] of [
      ["/", "home"],
      ["/editor/", "editor"],
    ]) {
      await page.goto(`${path}?lang=${lang}`);
      await settle(page, 900);
      await shoot(page, `${name}-${lang}`);
    }
    // The text of the visitor keeps the visitor's font, also where the page itself uses another script.
    for (const own of [".bar-name", ".line textarea"]) await expect.poll(() => page.locator(own).evaluate((element) => getComputedStyle(element).fontFamily), own).toContain("Working Hand");
  }
});

test("the letter goes along to the editor", async ({ page }) => {
  await page.goto("/");
  await settle(page);
  await draw(page, board(page), round);
  await page.getByRole("link", { name: "Draw the whole alphabet" }).first().click();
  await page.waitForURL("**/editor/**");
  await expect(page.locator(".letters-count")).toHaveText("1 of 87");
  await expect(board(page)).toHaveAccessibleName("Drawing board for b");
  // The specimen and the text below show it too, as soon as the font is made.
  await expect(page.locator(".cell[data-character=a]")).toHaveAttribute("data-drawn", "true");
  await expect(page.locator(".field-foot")).toContainText("26 characters of your text are not drawn yet.");
  await settle(page, 400);
  await shoot(page, "editor-from-home");
});

test("a letter from the front page does not replace one that is drawn already", async ({ page }) => {
  await editor(page, "/editor/#own");
  // The wish is granted, and a reload does not repeat it.
  await expect(page).toHaveURL(/\/editor\/$/);
  await draw(page, board(page), round);
  await expect(page.getByText("Saved on this device")).toBeVisible();
  const own = await inkOf(page).getAttribute("d");
  await page.goto("/");
  await settle(page);
  await draw(page, board(page), upright);
  await page.getByRole("link", { name: "Draw the whole alphabet" }).first().click();
  await page.waitForURL("**/editor/**");
  const asks = message(page, "“My Hand” already has a letter for a. It stays as it is.");
  await expect(asks).toBeVisible();
  await expect(board(page)).toHaveAccessibleName("Drawing board for a");
  await expect(inkOf(page)).toHaveAttribute("d", own ?? "");
  await asks.getByRole("button", { name: "Use the new one" }).click();
  await expect(inkOf(page)).not.toHaveAttribute("d", own ?? "");
  await message(page, "Added to “My Hand”").getByRole("button", { name: "Undo" }).click();
  await expect(inkOf(page)).toHaveAttribute("d", own ?? "");
});

test("the page writes the letter when asked, and clears it again", async ({ page }) => {
  await page.goto("/");
  await settle(page);
  await page.getByRole("button", { name: "Write it for me" }).click();
  const status = page.locator(".missing-tools [role=status]");
  await expect(status).toHaveText(/letters on this page are now yours/);
  await page.getByRole("button", { name: "Clear letter" }).click();
  await expect(page.getByRole("button", { name: "Write it for me" })).toBeVisible();
  await expect(page.locator("[data-own]")).toHaveCount(0);
});

test("somebody who comes back never sees the sample first", async ({ page }) => {
  await editor(page, "/editor/#own");
  await draw(page, board(page), round);
  await expect(page.getByText("Saved on this device")).toBeVisible();
  // Before the draft has been read the page still holds the sample, but hides it.
  await page.route("**/*.js", (route) => route.abort());
  await page.goto("/editor/", { waitUntil: "commit" });
  await page.waitForSelector(".studio");
  await expect(page.locator(".letters-count")).toBeHidden();
  await expect(page.locator(".bar-name")).toBeHidden();
});

test("the missing letter can be drawn with the keyboard", async ({ page }) => {
  await page.goto("/");
  await settle(page);
  await board(page).focus();
  await page.keyboard.press("Space");
  for (const key of ["ArrowLeft", "ArrowLeft", "ArrowDown", "ArrowDown", "ArrowRight", "ArrowRight", "ArrowUp"]) await page.keyboard.press(`Shift+${key}`);
  await shoot(page, "home-keyboard");
  await page.keyboard.press("Space");
  await expect(page.locator(".missing-tools [role=status]")).toHaveText(/letters on this page are now yours/);
});

test("draws, undoes, redoes and downloads a font", async ({ page }) => {
  const problems = watch(page);
  await editor(page);
  await settle(page, 900);
  await shoot(page, "editor-sample");
  await expect(page.locator(".pens-ink .btn").last()).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".letters-count")).toHaveText("87 of 87");
  await page.getByRole("button", { name: "Start your own" }).click();
  await expect(page.locator(".letters-count")).toHaveText("0 of 87");
  await settle(page, 500);
  await shoot(page, "editor-empty");
  await draw(page, board(page), round);
  await expect(page.locator(".letters-count")).toHaveText("1 of 87");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".letters-count")).toHaveText("0 of 87");
  await page.keyboard.press("ControlOrMeta+Shift+Z");
  await expect(page.locator(".letters-count")).toHaveText("1 of 87");
  // The strip below the field knows what the sample text still needs.
  const strip = page.locator(".field-foot");
  await expect(strip).toContainText("26 characters of your text are not drawn yet.");
  // There is one way on, to the first letter in the alphabet that the text needs.
  await expect(strip.getByRole("button", { name: /^(Next|Draw)/ })).toHaveCount(1);
  await strip.getByRole("button", { name: "Next: b" }).click();
  await expect(board(page)).toHaveAccessibleName("Drawing board for b");
  await expect(strip.getByRole("button", { name: "Next: c" })).toBeVisible();
  await draw(page, board(page), upright);
  await page.getByRole("textbox", { name: "Preview text" }).fill("abba bab");
  await page.getByRole("textbox", { name: "Font family" }).fill("Zoë’s Hand");
  await settle(page, 700);
  await shoot(page, "editor-two-letters");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download font" }).first().click()]);
  expect(download.suggestedFilename()).toBe("Zoë’s Hand.otf");
  const file = await bytes(download);
  expect(file.subarray(0, 4).toString("latin1")).toBe("OTTO");
  expect(file.includes(Buffer.from("ZoesHand-Regular", "latin1"))).toBe(true);
  expect(await loads(page, file)).toBe("loaded");
  expect(problems).toEqual([]);
});

test("asks for the letter behind an accented one, and gives a font without a name a name", async ({ page }) => {
  await editor(page, "/editor/#own");
  await draw(page, board(page), round);
  // The accent of the last e comes on its own, as in file names from a Mac.
  const text = page.getByRole("textbox", { name: "Preview text" });
  await text.fill("Äa ae\u0301");
  await expect(text).toHaveValue("Äa aé");
  const strip = page.locator(".field-foot");
  await expect(strip).toContainText("2 characters of your text are not drawn yet.");
  for (const needed of ["e", "A"]) {
    await strip.getByRole("button", { name: `Next: ${needed}` }).click();
    await expect(board(page)).toHaveAccessibleName(`Drawing board for ${needed}`);
  }

  const name = page.getByRole("textbox", { name: "Font family" });
  await name.fill("   ");
  await expect(name).toHaveValue("");
  const project = page.getByRole("button", { name: "Project", exact: true });
  await project.click();
  await page.getByRole("button", { name: "Load sample" }).click();
  await expect(name).toHaveValue("Shopping List");
  await project.click();
  await page.getByRole("button", { name: "Go back to “My Hand”" }).click();
  await expect(page.getByText("Opened “My Hand”")).toBeVisible();
  await expect(page.locator(".letters-count")).toHaveText("1 of 87");
});

test("finds the draft again after a reload", async ({ page }) => {
  await editor(page, "/editor/#own");
  await draw(page, board(page), round);
  await page.getByRole("textbox", { name: "Font family" }).fill("Kitchen Notes");
  await expect(page.getByText("Saved on this device")).toBeVisible();
  await page.waitForTimeout(900);
  await editor(page);
  await expect(page.getByRole("textbox", { name: "Font family" })).toHaveValue("Kitchen Notes");
  await expect(page.locator(".letters-count")).toHaveText("1 of 87");
  await page.goto("/privacy/");
  await page.getByRole("button", { name: "Clear saved work" }).click();
  await expect(page.getByText("Nothing is saved in this browser at the moment.")).toBeVisible();
  await editor(page);
  await expect(page.locator(".letters-count")).toHaveText("87 of 87");
});

test("two tabs with different letters lose neither", async ({ page, context }) => {
  const second = await context.newPage();
  const drawn = (tab: Page, character: string) => expect(tab.locator(`.cell[data-character=${character}]`)).toHaveAttribute("data-drawn", "true");
  await editor(page, "/editor/#own");
  await expect(page.getByText("Saved on this device")).toBeVisible();
  await editor(second);
  // Changes in the first moment after opening do not count as made by hand.
  await second.waitForTimeout(1200);
  for (const [tab, character] of [
    [page, "a"],
    [second, "b"],
  ] as const) {
    await tab.bringToFront();
    await tab.keyboard.press(character);
    await draw(tab, board(tab), character === "a" ? round : upright);
    await tab.waitForFunction(() => document.querySelector(".bar-saved")?.textContent === "Saving");
    await expect(tab.getByText("Saved on this device")).toBeVisible();
    await drawn(tab, character);
  }
  await editor(second);
  await drawn(second, "b");
  await second.getByRole("button", { name: "Show the other one" }).click();
  await drawn(second, "a");
  await expect(second.locator(".letters-count")).toHaveText("1 of 87");
  await second.close();
});

test("keeps the last fonts within reach, also the one that an earlier version has kept", async ({ page }) => {
  const project = page.getByRole("button", { name: "Project", exact: true });
  const count = page.locator(".letters-count");
  const name = page.getByRole("textbox", { name: "Font family" });
  await editor(page, "/editor/#own");
  await draw(page, board(page), round);
  await name.fill("First");
  await project.click();
  await page.getByRole("button", { name: "Start blank" }).click();
  await expect(count).toHaveText("0 of 87");
  await expect(page.getByText("Saved on this device")).toBeVisible();
  // Until now there was one such font, stored without a list.
  await page.evaluate(async () => {
    const answer = <T,>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const db = await answer(indexedDB.open("loadout"));
    const [only] = await answer(db.transaction("drafts").objectStore("drafts").get("editor-before"));
    await answer(db.transaction("drafts", "readwrite").objectStore("drafts").put(only, "editor-before"));
    db.close();
  });
  await editor(page);
  await draw(page, board(page), upright);
  await name.fill("Second");
  await project.click();
  await page.getByRole("button", { name: "Load sample" }).click();
  await expect(count).toHaveText("87 of 87");
  await project.click();
  await settle(page, 200);
  await shoot(page, "editor-project-menu");
  await expect(page.getByRole("button", { name: /^Go back to “(First|Second)”/ })).toHaveCount(2);
  await page.getByRole("button", { name: "Go back to “First”" }).click();
  await expect(name).toHaveValue("First");
  await expect(count).toHaveText("1 of 87");
  await project.click();
  await page.getByRole("button", { name: "Go back to “Second”" }).click();
  await expect(name).toHaveValue("Second");
  // Coming and going makes no copies.
  await project.click();
  await expect(page.getByRole("button", { name: /^Go back to/ })).toHaveCount(1);
});

test("a double click makes one file, and the message shows the way to install it", async ({ page, context }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await editor(page);
  await settle(page, 900);
  let files = 0;
  page.on("download", () => {
    files += 1;
  });
  await page.getByRole("button", { name: "Download font" }).first().dblclick();
  const saved = message(page, "Saved Shopping List.otf");
  await expect(saved).toBeVisible();
  await settle(page, 900);
  await shoot(page, "editor-saved");
  expect(files).toBe(1);
  // It hides neither the letter nor the text.
  const [toast, sheet, band] = await Promise.all([saved, board(page), page.locator(".line")].map(boxOf));
  expect(toast.x, "beside the drawing board").toBeGreaterThanOrEqual(sheet.x + sheet.width - 1);
  expect(toast.y + toast.height, "above the text").toBeLessThanOrEqual(band.y + 1);
  const [guide] = await Promise.all([context.waitForEvent("page"), saved.getByRole("button", { name: "How to install it" }).click()]);
  await expect(guide.locator("#install")).toBeInViewport();
  await expect(guide.getByText("Double-click the font file, then choose Install.")).toBeVisible();
  await guide.close();
  // A moment later the same button makes a second file.
  await page.waitForTimeout(1300);
  await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download font" }).first().click()]);
});

test("offers every format, and each file is what it says", async ({ page }) => {
  await editor(page);
  await settle(page, 1200);
  const more = page.getByRole("button", { name: "Other formats" });
  await more.click();
  await settle(page, 200);
  await expect(page.locator(".menu-facts")).toHaveText(/^87 characters drawn and \d{3} made from them$/);
  await shoot(page, "editor-export-menu");
  const start: Record<string, string> = { "TrueType font (.ttf)": "\u0000\u0001\u0000\u0000", "Web font (.woff)": "wOFF", "Light, regular and bold (.zip)": "PK\u0003\u0004", "Proof sheet (.pdf)": "%PDF" };
  for (const [name, magic] of Object.entries(start)) {
    if (!(await page.getByRole("button", { name }).isVisible())) await more.click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name }).click()]);
    const file = await bytes(download);
    expect(file.subarray(0, 4).toString("latin1"), name).toBe(magic);
    if (/ttf|woff/.test(name)) expect(await loads(page, file), name).toBe("loaded");
    if (name.includes("zip")) for (const style of ["Light", "Regular", "Bold"]) expect(file.includes(Buffer.from(`Shopping List ${style}.otf`)), style).toBe(true);
  }
});

test("reads our sample sheet and takes its letters", async ({ page }) => {
  const problems = watch(page);
  await editor(page, "/editor/#paper");
  const dialog = page.getByRole("dialog", { name: "Paper sheet" });
  await expect(dialog).toBeVisible();
  await settle(page, 700);
  await shoot(page, "paper-start");
  expect(await serious(page)).toEqual([]);
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Download PDF" }).click()]);
  expect((await bytes(download)).subarray(0, 5).toString("latin1")).toBe("%PDF-");
  await dialog.getByRole("button", { name: "Try it with our sample" }).click();
  await expect(dialog.getByText("87 characters were found.", { exact: false })).toBeVisible({ timeout: 40_000 });
  await settle(page, 300);
  await shoot(page, "paper-review");
  await dialog.getByRole("button", { name: "Keep a", exact: true }).click();
  await dialog.getByRole("button", { name: "Use 86 characters" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator(".letters-count")).toHaveText("86 of 87");
  await settle(page, 1200);
  await shoot(page, "editor-from-paper");
  expect(problems).toEqual([]);
});

test("looks at the sheet a second time when the writing is pale", async ({ page }) => {
  await editor(page, "/editor/#paper");
  const dialog = page.getByRole("dialog", { name: "Paper sheet" });
  // Our sample, as if somebody had written it with a faint pencil.
  const pencil = await page.evaluate(async () => {
    const photo = await createImageBitmap(await (await fetch("/samples/filled-sheet.jpg")).blob());
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [photo.width, photo.height];
    const context = canvas.getContext("2d");
    if (!context) return "";
    context.drawImage(photo, 0, 0);
    const picture = context.getImageData(0, 0, canvas.width, canvas.height);
    const { data } = picture;
    // The ink of the sample is dark blue. The title and the pattern above the boxes stay as they are.
    for (let at = Math.round(canvas.height * 0.24) * canvas.width * 4; at < data.length; at += 4) if (data[at + 2] - data[at] > 14 && data[at] < 170) data.fill(178 + (data[at] - 178) * 0.2, at, at + 3);
    context.putImageData(picture, 0, 0);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await dialog.locator("input[type=file]").setInputFiles({ name: "pencil.png", mimeType: "image/png", buffer: Buffer.from(pencil, "base64") });
  await expect(dialog.getByText("The writing is pale. Looking again:", { exact: false })).toBeVisible({ timeout: 40_000 });
  await expect(dialog.getByText("87 characters were found.", { exact: false })).toBeVisible({ timeout: 40_000 });
  await expect(dialog.getByText("The writing is pale. A dark felt pen gives cleaner letters.")).toBeVisible();
  await settle(page, 300);
  await shoot(page, "paper-pale");
  await dialog.getByRole("button", { name: "Use 87 characters" }).click();
  await expect(page.locator(".letters-count")).toHaveText("87 of 87");
});

test("the button on a message takes back what the message says, and goes with the next stroke", async ({ page }) => {
  await editor(page, "/editor/#own");
  await draw(page, board(page), round);
  const project = page.getByRole("button", { name: "Project", exact: true });
  const count = page.locator(".letters-count");
  const opened = message(page, "Opened the sample alphabet");
  const loadSample = async () => {
    await project.click();
    await page.getByRole("button", { name: "Load sample" }).click();
    await expect(count).toHaveText("87 of 87");
    await expect(opened).toBeVisible();
  };
  await loadSample();
  await opened.getByRole("button", { name: "Undo" }).click();
  await expect(count).toHaveText("1 of 87");
  await loadSample();
  await draw(page, board(page), upright);
  await expect(opened).toBeHidden();
  // The font of before is still one step away.
  await project.click();
  await page.getByRole("button", { name: "Go back to “My Hand”" }).click();
  await expect(count).toHaveText("1 of 87");
});

test("says what is wrong with a photo without marks", async ({ page }) => {
  await editor(page, "/editor/#paper");
  const dialog = page.getByRole("dialog", { name: "Paper sheet" });
  const picture = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 500;
    const context = canvas.getContext("2d");
    if (!context) return "";
    context.fillStyle = "#e8e6df";
    context.fillRect(0, 0, 400, 500);
    context.lineWidth = 46;
    context.beginPath();
    context.arc(200, 250, 120, 0, 7);
    context.stroke();
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await dialog.locator("input[type=file]").setInputFiles({ name: "ring.png", mimeType: "image/png", buffer: Buffer.from(picture, "base64") });
  await expect(dialog.getByText("of the 4 corner marks", { exact: false })).toBeVisible({ timeout: 20_000 });
  await shoot(page, "paper-error");
  await dialog.getByRole("button", { name: "Trace it as one letter instead" }).click();
  const trace = page.getByRole("dialog", { name: "Trace letter from image" });
  await expect(trace.locator(".trace-letter .sheet-ink")).toBeVisible();
  await trace.getByRole("textbox", { name: "Character" }).fill("o");
  await settle(page, 300);
  await shoot(page, "trace");
  expect(await serious(page)).toEqual([]);
  await trace.getByRole("button", { name: "Use letter" }).click();
  await expect(board(page)).toHaveAccessibleName("Drawing board for o");
});

test("sets the space between two letters by hand", async ({ page }) => {
  await editor(page);
  await page.getByRole("button", { name: "Spacing" }).first().click();
  await page.waitForSelector(".pairs-hold");
  const hold = page.getByRole("slider", { name: "Space between j and u" }).first();
  const before = Number(await hold.getAttribute("aria-valuenow"));
  const box = await hold.boundingBox();
  if (!box) throw new Error("no pair");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Number(await hold.getAttribute("aria-valuenow"))).toBeGreaterThan(before + 100);
  await settle(page, 300);
  await shoot(page, "editor-spacing");
  await hold.focus();
  await page.keyboard.press("Delete");
  await expect.poll(async () => Number(await hold.getAttribute("aria-valuenow"))).toBe(before);
  // The switch holds a nervous finger.
  const kerning = page.locator(".line-pair").getByRole("checkbox", { name: "Kerning" });
  for (let turn = 1; turn <= 6; turn += 1) {
    await page.locator(".line-pair .switch").click();
    await expect(kerning).toBeChecked({ checked: turn % 2 === 0 });
  }
});

test("a gap keeps the focus when its line breaks somewhere else", async ({ page }) => {
  await editor(page);
  await page.getByRole("button", { name: "Spacing" }).first().click();
  const holds = page.locator(".pairs-hold");
  await holds.first().waitFor();
  // Just the room that the longest line needs: with a little more white it breaks.
  await page.locator(".pairs").evaluate((box) => {
    box.style.width = `${Math.ceil(box.querySelector("svg")?.getBoundingClientRect().width ?? 0) + 3}px`;
  });
  await settle(page, 300);
  const lines = () => holds.evaluateAll((all) => all.map((hold) => hold.getAttribute("y")).join());
  const before = await lines();
  const longest = await holds.evaluateAll((all) => {
    const end = (hold: Element) => Number(hold.getAttribute("x")) + Number(hold.getAttribute("width"));
    const last = all.reduce((most, hold) => (end(hold) > end(most) ? hold : most));
    return all.findIndex((hold) => hold.getAttribute("y") === last.getAttribute("y"));
  });
  const hold = holds.nth(longest);
  const [name, white] = [await hold.getAttribute("aria-label"), Number(await hold.getAttribute("aria-valuenow"))];
  await hold.focus();
  for (let press = 0; press < 6; press += 1) await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(lines).not.toBe(before);
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => Number(await hold.getAttribute("aria-valuenow"))).toBe(white + 124);
  expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe(name);
  await expect(board(page)).toHaveAccessibleName("Drawing board for g");
});

test("a long text stays quick to space: only the lines in sight are on the page", async ({ page }) => {
  await editor(page);
  await page.getByRole("textbox", { name: "Preview text" }).fill("The five boxing wizards jump quickly over a lazy dog. ".repeat(36));
  await page.getByRole("button", { name: "Spacing" }).first().click();
  const holds = page.locator(".pairs-hold");
  await holds.first().waitFor();
  await settle(page, 500);
  const letters = page.locator(".pairs-ink");
  expect(await letters.count()).toBeLessThan(700);
  // The whole text has its room all the same.
  const frame = page.locator(".pairs").locator("..");
  const [seen, whole] = await frame.evaluate((element) => [element.clientHeight, element.scrollHeight]);
  expect(whole).toBeGreaterThan(seen * 3);
  // Whoever has reached a gap with the keyboard keeps it while the text scrolls away and back.
  const reached = holds.nth(3);
  await reached.focus();
  const label = await reached.getAttribute("aria-label");
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  await frame.evaluate((element) => element.scrollTo({ top: element.scrollHeight, behavior: "instant" }));
  await settle(page, 300);
  await shoot(page, "editor-spacing-long");
  expect(await focused()).toBe(label);
  // The last line is there, down to the g of the last dog.
  await expect(page.getByRole("slider", { name: "Space between o and g" }).last()).toBeInViewport();
  await page.keyboard.press("Tab");
  expect(await focused()).toMatch(/^Space between /);
  expect(await letters.count()).toBeLessThan(700);
});

test("lets the forms of a letter take turns, on the page and in the file", async ({ page }) => {
  await editor(page);
  await page.waitForFunction(() => [...document.fonts].some((face) => face.family.includes("Working Hand")));
  expect(Math.abs(await varies(page, "Working Hand"))).toBeGreaterThan(4);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download font" }).first().click()]);
  await page.evaluate(async (data) => {
    document.fonts.add(await new FontFace("Mine", Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))).load());
  }, (await bytes(download)).toString("base64"));
  expect(Math.abs(await varies(page, "Mine"))).toBeGreaterThan(4);
  await page.locator(".line").getByRole("spinbutton", { name: "Variation" }).fill("0");
  await expect.poll(() => varies(page, "Working Hand")).toBe(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".line").getByRole("spinbutton", { name: "Variation" })).toHaveValue("40");
});

test("drags the lines beside a letter to change its space", async ({ page }) => {
  await editor(page);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("button", { name: "Spacing" }).first().click();
  const right = page.locator(".line-pair").getByRole("spinbutton", { name: "Right of g" });
  const before = Number(await right.inputValue());
  await settle(page, 300);
  const [grip, sheet] = [await page.locator(".field-grip").nth(1).boundingBox(), await board(page).boundingBox()];
  if (!grip || !sheet) throw new Error("no line");
  const drawn = await page.locator(".field .board-ink").first().getAttribute("d");
  // High above the g, where there is only the line.
  const [x, y] = [grip.x + grip.width / 2, sheet.y + sheet.height * 0.22];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => Number(await right.inputValue())).toBeGreaterThan(before + 40);
  await shoot(page, "editor-sides");
  // The letter itself has not moved.
  expect(await page.locator(".field .board-ink").first().getAttribute("d")).toBe(drawn);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(right).toHaveValue(String(before));
});

test("picks up a stroke, moves it and changes its pen", async ({ page }) => {
  await editor(page);
  await page.keyboard.press("t");
  await expect(board(page)).toHaveAccessibleName("Drawing board for t");
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.keyboard.press("ControlOrMeta+a");
  await expect(page.locator(".field-held")).toHaveCount(2);
  await settle(page, 200);
  await shoot(page, "editor-selection");
  const before = await page.locator(".field .board-ink").first().getAttribute("d");
  await board(page).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".field .board-ink").first()).not.toHaveAttribute("d", before ?? "");
  // Space goes from one stroke to the next, and after the last one to none.
  for (const picked of [1, 1, 0]) {
    await page.keyboard.press("Space");
    await expect(page.locator(".field-held")).toHaveCount(picked);
  }
  // At the edge of the board the letter stays whole, and the page says why it stopped.
  for (let step = 0; step < 24; step += 1) await page.keyboard.press("Shift+ArrowLeft");
  await expect(page.getByText("Moving farther would cut off the letter.")).toBeVisible();
  await page.keyboard.press("Delete");
  await expect(page.locator(".letters-count")).toHaveText("86 of 87");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".letters-count")).toHaveText("87 of 87");
});

test("a finger draws, and the hand that holds a pen may rest on the screen", async ({ browser }) => {
  const context = await browser.newContext({ viewport: sizes.tablet, hasTouch: true, serviceWorkers: "block" });
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  await editor(page, "/editor/#own");
  const box = await board(page).boundingBox();
  if (!box) throw new Error("The board is not on screen.");
  const at = ([x, y]: Point) => ({ x: box.x + x * box.width, y: box.y + y * box.height });
  const devtools = await context.newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", ...points: Point[]) => devtools.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((point, id) => ({ ...at(point), id })) });
  const pen = (type: "mousePressed" | "mouseMoved" | "mouseReleased", point: Point) =>
    devtools.send("Input.dispatchMouseEvent", { type, ...at(point), button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, pointerType: "pen", force: 0.6 });
  const count = page.locator(".letters-count");

  await touch("touchStart", round[0]);
  for (const point of curve(round)) await touch("touchMove", point);
  await touch("touchEnd");
  await expect(count).toHaveText("1 of 87");

  // The hand lands first and stays while the pen writes. Then it comes down once more.
  await touch("touchStart", [0.8, 0.86]);
  await touch("touchMove", [0.78, 0.84]);
  await pen("mousePressed", [0.3, 0.2]);
  for (const point of curve([[0.3, 0.2], [0.5, 0.17], [0.7, 0.2]])) await pen("mouseMoved", point);
  await touch("touchMove", [0.77, 0.86]);
  await pen("mouseReleased", [0.7, 0.2]);
  await touch("touchEnd");
  await touch("touchStart", [0.8, 0.86]);
  await touch("touchMove", [0.7, 0.8]);
  await touch("touchEnd");
  await page.keyboard.press("ControlOrMeta+a");
  await expect(page.locator(".field-held")).toHaveCount(2);
  await settle(page, 200);
  await shoot(page, "tablet-pen");
  await context.close();
});

test("works on a phone", async ({ browser }) => {
  const context = await browser.newContext({ viewport: sizes.phone, hasTouch: true, isMobile: true, locale: "en-US", serviceWorkers: "block", acceptDownloads: true });
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  const problems = watch(page);
  await editor(page, "/editor/#own");
  await settle(page, 600);
  await shoot(page, "phone-draw");
  // The paper sheet has no button of its own in the top row here.
  await page.getByRole("button", { name: "Project", exact: true }).click();
  await page.getByRole("button", { name: "Paper sheet" }).click();
  const sheet = page.getByRole("dialog", { name: "Paper sheet" });
  await expect(sheet).toBeVisible();
  await settle(page, 500);
  await shoot(page, "phone-paper");
  await sheet.getByRole("button", { name: "Close" }).click();
  await draw(page, board(page), round);
  // The word around the letter now stands below the sheet, and must not widen the page.
  await expect(page.locator(".field-live")).toBeVisible();
  expect(await overflow(page)).toEqual([]);
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Redo" }).click();
  await page.getByRole("button", { name: "Characters", exact: true }).click();
  await expect(page.locator(".letters-count")).toHaveText("1 of 87");
  await settle(page, 400);
  await shoot(page, "phone-letters");
  // The word around the letter shows below the field and leads to the text.
  await page.getByRole("button", { name: "Edit a", exact: true }).click();
  await settle(page, 400);
  await shoot(page, "phone-drawn");
  await page.locator(".field-live").click();
  await expect(page.getByRole("textbox", { name: "Preview text" })).toBeVisible();
  await expect(board(page)).toBeHidden();
  await expect(page.locator(".line-missing").getByRole("button", { name: "Draw b" })).toBeVisible();
  await settle(page, 300);
  await shoot(page, "phone-text");
  await page.getByRole("button", { name: "Spacing", exact: true }).click();
  await settle(page, 300);
  await shoot(page, "phone-spacing");
  expect(await overflow(page)).toEqual([]);
  // Lying on its side, the phone still shows a board that is large enough to write on.
  await page.setViewportSize({ width: sizes.phone.height, height: sizes.phone.width });
  await page.getByRole("button", { name: "Draw", exact: true }).last().click();
  await page.locator(".field").evaluate((field) => field.scrollIntoView({ block: "start", behavior: "instant" }));
  await settle(page, 300);
  await shoot(page, "phone-side");
  expect((await board(page).boundingBox())?.height).toBeGreaterThan(240);
  expect(await overflow(page)).toEqual([]);
  await page.setViewportSize(sizes.phone);
  await page.getByRole("button", { name: "Download font" }).click();
  await settle(page, 200);
  await shoot(page, "phone-export");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "OpenType font (.otf)" }).click()]);
  expect(download.suggestedFilename()).toBe("My Hand.otf");
  await editor(page);
  await page.getByRole("button", { name: "Characters", exact: true }).click();
  await expect(page.locator(".letters-count")).toHaveText("1 of 87");
  expect(problems).toEqual([]);
  await context.close();
});

test("opens a saved project and refuses other files", async ({ page }) => {
  await editor(page);
  await page.keyboard.press("k");
  const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("ControlOrMeta+s")]);
  expect(download.suggestedFilename()).toBe("Shopping List.fontlab.json");
  const project = JSON.parse((await bytes(download)).toString("utf8"));
  expect(project).toMatchObject({ app: "fontlab", version: 2, current: "k" });
  expect(Object.keys(project.letters)).toHaveLength(87);
  const field = page.locator("input[type=file][accept*='.json']");
  await field.setInputFiles({ name: "mine.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ ...project, name: "Second Hand", current: "z" })) });
  await expect(page.getByRole("textbox", { name: "Font family" })).toHaveValue("Second Hand");
  await expect(board(page)).toHaveAccessibleName("Drawing board for z");
  await field.setInputFiles({ name: "other.json", mimeType: "application/json", buffer: Buffer.from('{"hello":"world"}') });
  await expect(page.getByText("This is not a FontLab project.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Font family" })).toHaveValue("Second Hand");
});

test.describe("without a connection", () => {
  test.use({ serviceWorkers: "allow" });
  test("the editor opens and still reads a photographed sheet", async ({ page, context }) => {
    await editor(page);
    await page.waitForFunction(() => document.documentElement.dataset.offline === "ready", undefined, { timeout: 50_000 });
    await context.setOffline(true);
    await page.goto("/");
    await editor(page, "/editor/#paper");
    const dialog = page.getByRole("dialog", { name: "Paper sheet" });
    await dialog.locator("input[type=file]").setInputFiles("public/samples/filled-sheet.jpg");
    await expect(dialog.getByText("87 characters were found.", { exact: false })).toBeVisible({ timeout: 40_000 });
  });
});
