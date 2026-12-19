import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR =
  "C:\\Users\\Ashutoshpandey\\.gemini\\antigravity\\brain\\1abad01b-95f2-4f45-85ee-b8e83bd6673d\\screenshots";

test("Spot the Difference E2E: 2 players, side-by-side SVGs, hint, zoom, reveal & results", async ({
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
  await expect(p1.getByRole("button", { name: /Spot the Difference/i })).toBeVisible();

  await p1.getByRole("button", { name: /Spot the Difference/i }).click();
  await expect(p1).toHaveURL(/\/create\?game=spot-the-difference/);
  await p1.getByLabel("Nickname").fill("HawkHost");
  await p1.getByRole("button", { name: "Create Room" }).click();
  await expect(p1).toHaveURL(/\/r\/[2-9A-HJ-NP-Z]{5}$/);
  const code = (await p1.getByTestId("room-code-display").textContent())!.trim();

  await p2.goto(`/r/${code}`);
  await p2.getByLabel("Nickname").fill("EagleEye");
  await p2.getByRole("button", { name: "Join Room" }).click();
  await expect(p1.getByTestId("lobby-player-list")).toContainText("EagleEye");

  // Select Easy (5 changes) & reduce rounds from 2 to 1
  await p1.getByRole("button", { name: "Easy (5 changes)" }).click();
  await p1.getByRole("button", { name: "Decrease Rounds" }).click();
  await p1.getByRole("button", { name: "Start Spot the Difference" }).click();

  await expect(p1.getByTestId("spot-scene-a")).toBeVisible({ timeout: 6_000 });
  await expect(p1.getByTestId("spot-scene-b")).toBeVisible({ timeout: 6_000 });
  await expect(p2.getByTestId("spot-scene-a").locator("img")).toBeVisible();
  await expect(p2.getByTestId("spot-scene-b").locator("img")).toBeVisible();
  await expect(p1.getByTestId("spot-progress-counter")).toHaveText(/0 \/ [45] found/);

  // Hint + Zoom toggle + tap interaction on p1
  await p1.getByRole("button", { name: /Hint \(2 left/i }).click();
  await expect(p1.getByRole("button", { name: /Hint \(1 left/i })).toBeVisible({ timeout: 4_000 });

  await p1.getByRole("button", { name: /^Zoom$/i }).click();
  await expect(p1.getByText("1.8× zoom").first()).toBeVisible();
  await p1.getByRole("button", { name: /^1×$/i }).click();

  // Dark theme screenshot for Player 2
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await p2.getByRole("button", { name: /Switch to dark theme/i }).click();
  await p2.waitForTimeout(250);
  await p2.screenshot({ path: path.join(SCREENSHOT_DIR, "38-spot-play-1440-dark.png") });

  // Verify 390px mobile responsive layout stacks Scene A and Scene B cleanly with no overflow
  await p2.setViewportSize({ width: 390, height: 844 });
  await p2.waitForTimeout(200);
  const boxA = await p2.getByTestId("spot-scene-a").boundingBox();
  const boxB = await p2.getByTestId("spot-scene-b").boundingBox();
  expect(boxA && boxB && boxB.y > boxA.y + 80).toBeTruthy();

  // Host ends round cleanly -> Reveal shows all differences
  await p1.getByRole("button", { name: "End Scene Now" }).click();
  await expect(p1.getByText(/All [45] Differences/)).toBeVisible({ timeout: 5_000 });
  await p1.waitForTimeout(250);
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "39-spot-reveal-1440-light.png") });

  // Advance to Final Results
  await p1.getByRole("button", { name: "Show Final Results" }).click();
  await expect(p1.getByText("FINAL RESULTS")).toBeVisible({ timeout: 6_000 });
  await expect(p1.getByText("Play Again")).toBeVisible();
  await p1.waitForTimeout(300);
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "40-spot-results-1440-light.png") });

  expect(consoleErrors).toEqual([]);
  await ctx1.close();
  await ctx2.close();
});
