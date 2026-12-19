import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR =
  "C:\\Users\\Ashutoshpandey\\.gemini\\antigravity\\brain\\1abad01b-95f2-4f45-85ee-b8e83bd6673d\\screenshots";

test("Agar Arena E2E: 2 players, mouse steer, skin switch, split/eject, leaderboard & results", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const ctx1 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });

  const p1 = await ctx1.newPage();
  const p2 = await ctx2.newPage();
  const consoleErrors: string[] = [];
  p1.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });
  p2.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });

  await p1.goto("/");
  await expect(p1.getByRole("button", { name: /Agar Arena/i })).toBeVisible();
  await p1.getByRole("button", { name: /Agar Arena/i }).click();
  await expect(p1).toHaveURL(/\/create\?game=agar-arena/);

  await p1.getByLabel("Nickname").fill("CellAlpha");
  await p1.getByRole("button", { name: "Create Room" }).click();
  await expect(p1).toHaveURL(/\/r\/[2-9A-HJ-NP-Z]{5}$/);
  const code = (await p1.getByTestId("room-code-display").textContent())!.trim();

  await p2.goto(`/r/${code}`);
  await p2.getByLabel("Nickname").fill("CellBeta");
  await p2.getByRole("button", { name: "Join Room" }).click();
  await expect(p1.getByTestId("lobby-player-list")).toContainText("CellBeta");

  // Start match
  await p1.getByRole("button", { name: "Start Agar Arena" }).click();

  await expect(p1.getByTestId("agar-canvas")).toBeVisible({ timeout: 8_000 });
  await expect(p2.getByTestId("agar-canvas")).toBeVisible({ timeout: 8_000 });
  await expect(p1.getByTestId("agar-leaderboard")).toContainText("CellAlpha");
  await expect(p1.getByTestId("agar-leaderboard")).toContainText("CellBeta");

  // Mouse steering across arena + switch Skin
  const box = (await p1.getByTestId("agar-canvas").boundingBox())!;
  await p1.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.35);
  await p1.getByRole("button", { name: "Skin" }).click();
  await p1.getByRole("button", { name: "Spiral" }).click();
  await p1.getByRole("button", { name: "Skin" }).click();

  // Exercise Split & Eject buttons + Space/W keys cleanly
  await p1.getByTestId("agar-split-btn").click();
  await p1.getByTestId("agar-eject-btn").click();
  await p2.keyboard.press("Space");

  // Capture light & dark arena screenshots
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await p1.waitForTimeout(350);
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "44-agar-play-1440-light.png") });

  await p2.getByRole("button", { name: /Switch to dark theme/i }).click();
  await p2.waitForTimeout(250);
  await p2.screenshot({ path: path.join(SCREENSHOT_DIR, "45-agar-play-1440-dark.png") });

  // Mobile width check
  await p2.setViewportSize({ width: 390, height: 844 });
  await p2.waitForTimeout(200);
  const mobileBox = await p2.getByTestId("agar-canvas").boundingBox();
  expect(mobileBox && mobileBox.width <= 390 && mobileBox.height >= 350).toBeTruthy();

  // Host ends match -> Results screen & Play Again check
  await p1.getByRole("button", { name: "End Match" }).click();
  await expect(p1.getByText("FINAL RESULTS")).toBeVisible({ timeout: 6_000 });
  await expect(p1.getByText("Play Again")).toBeVisible();
  await p1.waitForTimeout(250);
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "46-agar-results-1440-light.png") });

  expect(consoleErrors).toEqual([]);
  await ctx1.close();
  await ctx2.close();
});
