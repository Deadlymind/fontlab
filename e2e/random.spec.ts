// Somebody without a plan. Random steps in a fixed order find what no journey thinks of.
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { report, settle, shoot, watch } from "./site";

const words = ["", "a", "abba bab", "Ärger? 100 % Öl & “Zitat” – ça va!", "漢字 και ωραία 🙂 عربي", "The quick brown fox\n\njumps, over", "AVATo ".repeat(300)];
const names = ["", "   ", "Zoë/’s: \"Hand\" <b>", "名前", "x".repeat(200)];
const numbers = ["-9999", "0", "77", "1e9", "", "3.7"];
const keys = ["z", "z", "z", "y", "Shift+Z", "a", "a", "c"].map((key) => `ControlOrMeta+${key}`).concat("Delete", "Backspace", "Escape", "Space", "PageUp", "PageDown", "ArrowLeft", "ArrowUp", "Shift+ArrowRight", "Shift+ArrowDown", "q", "Q", "7");

type Box = { x: number; y: number; width: number; height: number };
type Kinds = Record<string, () => Promise<unknown>>;
type Pace = Record<string, { times: number; longest: number }>;

/** The same row of numbers from 0 to 1 for the same seed. */
function dice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** What random steps are made of. */
function hands(page: Page, seed: number) {
  const roll = dice(seed);
  const under = (count: number) => Math.floor(roll() * count);
  const pick = <T>(of: readonly T[]): T => of[under(of.length)];
  const sheet = page.getByRole("application");
  const drag = async (box: Box | null, turns: number) => {
    if (!box) return;
    const at = () => [box.x + (0.04 + 0.92 * roll()) * box.width, box.y + (0.04 + 0.92 * roll()) * box.height] as const;
    await page.mouse.move(...at());
    await page.mouse.down();
    for (let turn = 0; turn < turns; turn += 1) await page.mouse.move(...at(), { steps: 5 });
    await page.mouse.up();
  };
  const stroke = async () => {
    if (!(await sheet.isVisible())) return;
    await sheet.scrollIntoViewIfNeeded();
    await drag(await sheet.boundingBox(), 1 + under(6));
  };
  const click = async (within: string) => {
    const buttons = page.locator(within).locator("button:visible:enabled, label:has(input:is([type=radio], [type=checkbox])):visible");
    const count = await buttons.count();
    if (!count) return;
    // What a message covers, or what goes away just now, is not clicked.
    await buttons
      .nth(under(count))
      .click({ force: true, timeout: 2000 })
      .catch(() => undefined);
  };
  const number = async (within: string) => {
    const fields = page.locator(within).locator("input[type=number]:visible");
    const count = await fields.count();
    if (!count) return;
    await fields.nth(under(count)).fill(pick(numbers));
    await page.keyboard.press("Enter");
  };
  return { under, pick, sheet, drag, stroke, click, number };
}

/** How long the page was busy at a stretch since the last question, in milliseconds. */
const busy = (page: Page) => page.evaluate(() => Math.max(0, ...((Reflect.get(window, "busyTimes") as number[] | undefined)?.splice(0) ?? [])));

async function open(page: Page, address: string): Promise<{ problems: string[]; pace: Pace }> {
  const problems = watch(page);
  page.on("filechooser", () => undefined);
  await page.addInitScript(() => {
    const times: number[] = [];
    Reflect.set(window, "busyTimes", times);
    new PerformanceObserver((list) => times.push(...list.getEntries().map((entry) => Math.round(entry.duration)))).observe({ type: "longtask", buffered: true });
  });
  await page.goto(address);
  await settle(page, 900);
  return { problems, pace: { opening: { times: 1, longest: await busy(page) } } };
}

async function walk(page: Page, kinds: Kinds, order: readonly string[], problems: readonly string[], pace: Pace): Promise<void> {
  for (const [step, kind] of order.entries()) {
    await kinds[kind]();
    pace[kind] = { times: (pace[kind]?.times ?? 0) + 1, longest: Math.max(pace[kind]?.longest ?? 0, await busy(page)) };
    expect(problems, `step ${step}, ${kind}`).toEqual([]);
  }
}

/** The saved project, without the letter that happens to be on the board. */
async function project(page: Page): Promise<unknown> {
  const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("ControlOrMeta+s")]);
  return { ...JSON.parse(readFileSync(await download.path(), "utf8")), current: null };
}
const leaveField = (page: Page) => page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));

for (const [device, width, height, seed] of [
  ["a laptop", 1280, 720, 7],
  ["a laptop", 1280, 720, 8],
  ["a laptop", 1280, 720, 9],
  ["a phone", 390, 844, 11],
  ["a phone", 390, 844, 12],
  ["a phone", 390, 844, 13],
] as const) {
  test(`random steps on ${device} leave a working font (${seed})`, async ({ page }) => {
    test.setTimeout(170_000);
    await page.setViewportSize({ width, height });
    const { problems, pace } = await open(page, "/editor/");
    const { under, pick, sheet, drag, stroke, click, number } = hands(page, seed);
    const kinds: Kinds = {
      stroke,
      click: () => click(pick([".pens", ".pens", ".field", ".field", ".letters", ".line", ".line", ".tabs"])),
      key: () => page.keyboard.press(pick(keys)),
      number: () => number(".studio"),
      words: async () => {
        const text = page.locator(".line textarea");
        if (await text.isVisible()) await text.fill(pick(words));
      },
      name: () => page.locator(".bar-name").fill(pick(names)),
      space: async () => {
        const whites = page.locator(".pairs-hold:visible");
        const count = await whites.count();
        if (!count) return;
        const one = whites.nth(under(count));
        await one.scrollIntoViewIfNeeded();
        const box = await one.boundingBox();
        await drag(box && { ...box, x: box.x - 30, width: box.width + 60 }, 2);
      },
      menu: async () => {
        await page.locator(".bar-file").click();
        const rows = page.locator(".menu-row:enabled:visible", { hasText: /Start blank|Load sample|Go back to/ });
        await rows.nth(under(await rows.count())).click();
      },
      reload: async () => {
        await page.reload();
        await settle(page, 600);
      },
    };
    const mix = ["stroke", "stroke", "stroke", "click", "click", "click", "click", "key", "key", "key", "number", "number", "words", "space", "space", "name", "menu"];
    const some = () => Array.from({ length: 110 }, () => pick(mix));
    await walk(page, kinds, [...some(), "reload", ...some()], problems, pace);
    report(`pace-${width}-${seed}`, pace);
    await page.keyboard.press("Escape");
    await leaveField(page);
    await settle(page, 900);
    await shoot(page, `random-${width}-${seed}`);

    // One stroke for certain, by the keyboard because a message may lie over the sheet.
    const before = await project(page);
    await page.keyboard.press("a");
    await page.locator(".pens-tools button").first().dispatchEvent("click");
    await sheet.focus();
    for (const key of ["Space", "Shift+ArrowRight", "Shift+ArrowUp", "Shift+ArrowUp", "Space"]) await page.keyboard.press(key);
    await settle(page, 900);
    await leaveField(page);
    const whole = await project(page);
    expect(whole).not.toEqual(before);
    // All the way back and forth again.
    for (let step = 0; step < 90; step += 1) await page.keyboard.press("ControlOrMeta+z");
    await expect(page.locator(".field-bar").getByRole("button", { name: "Undo" })).toBeDisabled();
    for (let step = 0; step < 90; step += 1) await page.keyboard.press("ControlOrMeta+y");
    await expect(page.locator(".field-bar").getByRole("button", { name: "Redo" })).toBeDisabled();
    expect(await project(page)).toEqual(whole);

    const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("ControlOrMeta+e")]);
    const font = readFileSync(await download.path()).toString("base64");
    const status = await page.evaluate(async (data) => (await new FontFace("Shuffled", Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))).load()).status, font);
    expect(status).toBe("loaded");

    await page.waitForTimeout(1500);
    await page.reload();
    await settle(page, 900);
    expect(await project(page)).toEqual(whole);
    expect(problems).toEqual([]);
  });
}

test("random steps on the front page leave a drawn letter in every headline", async ({ page }) => {
  test.setTimeout(120_000);
  const { problems, pace } = await open(page, "/");
  const { pick, sheet, stroke, click, number } = hands(page, 5);
  const kinds: Kinds = {
    stroke,
    tools: () => click(".missing-tools"),
    stages: () => click(".contours"),
    kerning: () => click(".whites"),
    number: () => number("main"),
    photo: () => click(".paper-tools"),
    key: async () => {
      await sheet.focus();
      await page.keyboard.press(pick(["Space", "ArrowUp", "Shift+ArrowLeft", "Escape", "ControlOrMeta+z"]));
    },
  };
  const mix = ["stroke", "stroke", "stroke", "tools", "tools", "tools", "stages", "kerning", "number", "number", "key", "key"];
  await walk(page, kinds, ["photo", ...Array.from({ length: 120 }, () => pick(mix)), "photo"], problems, pace);
  report("pace-home", pace);
  await page.keyboard.press("Escape");
  await stroke();
  await expect(page.locator(".missing-tools [role=status]")).toHaveText(/ on this page (is|are) now yours\.$/);
  await expect.poll(() => page.locator(".falls h2").evaluate((element) => getComputedStyle(element).fontFamily)).toContain("Own Hand");
  await expect(page.locator(".paper-tools [role=status]")).toHaveText(/^87 characters read in [\d.]+ seconds\.$/, { timeout: 40_000 });
  expect(problems).toEqual([]);
});
