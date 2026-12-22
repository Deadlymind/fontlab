// Somebody without a plan. Random steps in a fixed order find what no journey thinks of.
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { report, settle, shoot, watch } from "./site";

const steps = 220;
const words = ["", "a", "abba bab", "Ärger? 100 % Öl & “Zitat” – ça va!", "漢字 και ωραία 🙂 عربي", "The quick brown fox\n\njumps, over", "AVATo ".repeat(300)];
const names = ["", "   ", "Zoë/’s: \"Hand\" <b>", "名前", "x".repeat(200)];
const numbers = ["-9999", "0", "77", "1e9", "", "3.7"];
const keys = ["z", "z", "z", "y", "Shift+Z", "a", "a", "c"].map((key) => `ControlOrMeta+${key}`).concat("Delete", "Backspace", "Escape", "Space", "PageUp", "PageDown", "ArrowLeft", "ArrowUp", "Shift+ArrowRight", "Shift+ArrowDown", "q", "Q", "7");
const panels = [".pens", ".pens", ".field", ".field", ".letters", ".line", ".line", ".tabs"];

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

/** The saved project, without the letter that happens to be on the board. */
async function project(page: Page): Promise<unknown> {
  const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("ControlOrMeta+s")]);
  return { ...JSON.parse(readFileSync(await download.path(), "utf8")), current: null };
}
const leaveField = (page: Page) => page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
/** How long the page was busy since the last question, in milliseconds. */
const busy = (page: Page) => page.evaluate(() => (Reflect.get(window, "busyTimes") as number[] | undefined)?.splice(0) ?? []);

for (const [device, width, height, seed] of [
  ["a laptop", 1280, 720, 7],
  ["a phone", 390, 844, 11],
] as const) {
  test(`random steps on ${device} leave a working font`, async ({ page }) => {
    test.setTimeout(170_000);
    const problems = watch(page);
    page.on("filechooser", () => undefined);
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      const times: number[] = [];
      Reflect.set(window, "busyTimes", times);
      new PerformanceObserver((list) => times.push(...list.getEntries().map((entry) => Math.round(entry.duration)))).observe({ type: "longtask", buffered: true });
    });
    await page.goto("/editor/");
    await settle(page, 900);

    const roll = dice(seed);
    const under = (count: number) => Math.floor(roll() * count);
    const pick = <T>(of: readonly T[]): T => of[under(of.length)];
    const sheet = page.getByRole("application");
    const drag = async (box: { x: number; y: number; width: number; height: number } | null, turns: number) => {
      if (!box) return;
      const at = () => [box.x + (0.04 + 0.92 * roll()) * box.width, box.y + (0.04 + 0.92 * roll()) * box.height] as const;
      await page.mouse.move(...at());
      await page.mouse.down();
      for (let turn = 0; turn < turns; turn += 1) await page.mouse.move(...at(), { steps: 5 });
      await page.mouse.up();
    };
    const kinds: Record<string, () => Promise<unknown>> = {
      stroke: async () => {
        if (!(await sheet.isVisible())) return;
        await sheet.scrollIntoViewIfNeeded();
        await drag(await sheet.boundingBox(), 1 + under(6));
      },
      button: async () => {
        const buttons = page.locator(pick(panels)).locator("button:visible:enabled, label:has(input):visible");
        const count = await buttons.count();
        if (count)
          await buttons
            .nth(under(count))
            .click({ force: true, timeout: 2000 })
            .catch(() => undefined);
      },
      key: () => page.keyboard.press(pick(keys)),
      number: async () => {
        const fields = page.locator(".studio input[type=number]:visible");
        const count = await fields.count();
        if (!count) return;
        await fields.nth(under(count)).fill(pick(numbers));
        await page.keyboard.press("Enter");
      },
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
    };
    const order = ["stroke", "stroke", "stroke", "button", "button", "button", "button", "key", "key", "key", "number", "number", "words", "space", "space", "name", "menu"];
    const pace: Record<string, { times: number; longest: number }> = { opening: { times: 1, longest: Math.max(0, ...(await busy(page))) } };
    for (let step = 0; step < steps; step += 1) {
      const kind = pick(order);
      await kinds[kind]();
      if (step === 110) {
        await page.reload();
        await settle(page, 600);
      }
      const [times, longest] = [(pace[kind]?.times ?? 0) + 1, Math.max(pace[kind]?.longest ?? 0, ...(await busy(page)))];
      pace[kind] = { times, longest };
      expect(problems, `step ${step}, ${kind}`).toEqual([]);
    }
    await page.keyboard.press("Escape");
    await leaveField(page);
    await settle(page, 900);
    await shoot(page, `random-${width}`);

    // One letter for certain, and then all the way back and forth again.
    if (width < 1000) await page.locator(".tabs button").first().click();
    await leaveField(page);
    await page.keyboard.press("a");
    await page.locator(".pens-tools button").first().click();
    await sheet.scrollIntoViewIfNeeded();
    await drag(await sheet.boundingBox(), 5);
    await settle(page, 900);
    await leaveField(page);
    const whole = await project(page);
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
    report(`pace-${width}`, pace);
  });
}
