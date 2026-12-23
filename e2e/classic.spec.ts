// Fonts that people make in one design of the app, and the way to the other design and back. Runs with both behind the real web server.
import { readFileSync } from "node:fs";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { button, listen, open, press, shows, stored } from "./both/steps";

// A finger and a mouse on the same page.
test.use({ hasTouch: true });

type Point = readonly [x: number, y: number];
/** A slanted stroke across the middle of the board. Points are shares of the box, 0 to 1. */
const stroke: readonly Point[] = Array.from({ length: 12 }, (_, step): Point => [0.3 + step * 0.035, 0.72 - step * 0.04]);

async function placesOn(board: Locator): Promise<{ x: number; y: number }[]> {
  const box = await board.boundingBox();
  if (!box) throw new Error("The board is not on screen.");
  return stroke.map(([x, y]) => ({ x: box.x + x * box.width, y: box.y + y * box.height }));
}
const ways: Record<"a mouse" | "a finger" | "the keyboard", (page: Page, board: Locator) => Promise<void>> = {
  "a mouse": async (page, board) => {
    const [first, ...others] = await placesOn(board);
    await page.mouse.move(first.x, first.y);
    await page.mouse.down();
    for (const { x, y } of others) await page.mouse.move(x, y);
    await page.mouse.up();
  },
  "a finger": async (page, board) => {
    const [first, ...others] = await placesOn(board);
    const devtools = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", at?: { x: number; y: number }) => devtools.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [at] : [] });
    await touch("touchStart", first);
    for (const at of others) await touch("touchMove", at);
    await touch("touchEnd");
  },
  "the keyboard": async (page) => {
    await page.locator(".stage.drawing").focus();
    for (const key of ["ArrowUp", "Space", "Shift+ArrowUp", "Space"]) await page.keyboard.press(key);
  },
};

/** The classic editor. It opens with letters of its own and keeps nothing for the next visit. */
const there = (page: Page) => {
  const board = page.getByRole("img", { name: "Drawing board for A" });
  return { board, ink: () => board.locator("path[fill=currentColor]").getAttribute("d"), name: page.getByRole("textbox", { name: "Font family" }) };
};
/** The editor of the new design. */
const here = (page: Page) => ({
  board: page.getByRole("application", { name: /^Drawing board for/ }),
  ink: () => page.locator(".field .board-ink").first().getAttribute("d"),
  name: page.getByRole("textbox", { name: "Font family" }),
  count: page.locator(".letters-count"),
  ready: () => expect(page.locator(".studio")).toHaveAttribute("aria-busy", "false"),
});

test("a font of the new design is still there after a visit to the classic one", async ({ page }) => {
  const faults = listen(page);
  const { board, ink, name, count, ready } = here(page);
  await open(page, "/editor/", "new");
  await ready();
  await page.getByRole("button", { name: "Project", exact: true }).click();
  await page.getByRole("button", { name: "Start blank" }).click();
  await expect(count).toHaveText("0 of 87");
  await name.fill("Both Ways");
  await ways["a mouse"](page, board);
  await expect(count).toHaveText("1 of 87");
  await expect(page.getByText("Saved on this device")).toBeVisible();
  const drawn = await ink();

  // The classic editor opens as ever, and leaves nothing behind.
  await press(page, "new");
  await expect(page.getByRole("heading", { name: "Typeface editor" })).toBeVisible();
  await expect(there(page).name).toHaveValue("Jetstream");
  expect(Object.keys(await stored(page)).filter((key) => key.startsWith("database"))).toEqual([]);

  // Nobody has begun anything there, so the way back stays in this tab.
  await press(page, "classic");
  await ready();
  await expect(name).toHaveValue("Both Ways");
  await expect(count).toHaveText("1 of 87");
  expect(await ink()).toBe(drawn);
  expect(faults).toEqual([]);
});

for (const [way, drawWith] of Object.entries(ways))
  test(`a letter drawn with ${way} in the classic design stays open in its tab`, async ({ page, context }) => {
    const faults = listen(page);
    await open(page, "/editor/", "classic");
    const { board, ink } = there(page);
    const before = await ink();
    await drawWith(page, board);
    await expect.poll(ink).not.toBe(before);
    const drawn = await ink();
    const opened = context.waitForEvent("page");
    await button(page, "classic").filter({ visible: true }).first().click();
    const beside = await opened;
    await shows(beside, "new");
    await here(beside).ready();
    await shows(page, "classic");
    expect(await ink()).toBe(drawn);
    expect(faults).toEqual([]);
  });

test("a project saved in the classic design opens in the new one, with every letter", async ({ page }) => {
  const faults = listen(page);
  await open(page, "/editor/", "classic");
  const classic = there(page);
  await classic.name.fill("Old Hand");
  await ways["a mouse"](page, classic.board);
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save project" }).click()]);
  const project = readFileSync(await file.path());
  const letters = Object.keys(JSON.parse(project.toString("utf8")).letters).length;
  expect(letters).toBeGreaterThan(20);

  const { name, count, ready } = here(page);
  await open(page, "/editor/", "new");
  await ready();
  await page.locator("input[type=file][accept*='.json']").setInputFiles({ name: file.suggestedFilename(), mimeType: "application/json", buffer: project });
  await expect(name).toHaveValue("Old Hand");
  // The new alphabet has 87 characters, the old one all 94 of a keyboard.
  await expect(count).toHaveText(/^\d+ of \d+$/);
  const [drawn] = ((await count.textContent()) ?? "").split(" ").map(Number);
  expect(drawn).toBeGreaterThanOrEqual(Math.min(87, letters));
  expect(faults).toEqual([]);
});
