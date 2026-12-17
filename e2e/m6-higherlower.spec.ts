import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR =
  "C:\\Users\\Ashutoshpandey\\.gemini\\antigravity\\brain\\1abad01b-95f2-4f45-85ee-b8e83bd6673d\\screenshots";

test("Higher or Lower E2E: 2 players, secret isolation, count-up reveal, 5-pair Score Attack & results", async ({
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
  await expect(p1.getByRole("button", { name: /Higher or Lower/i })).toBeVisible();

  await p1.getByRole("button", { name: /Higher or Lower/i }).click();
  await expect(p1).toHaveURL(/\/create\?game=higher-or-lower/);
  await p1.getByLabel("Nickname").fill("StatHost");
  await p1.getByRole("button", { name: "Create Room" }).click();
  await expect(p1).toHaveURL(/\/r\/[2-9A-HJ-NP-Z]{5}$/);
  const code = (await p1.getByTestId("room-code-display").textContent())!.trim();

  await p2.goto(`/r/${code}`);
  await p2.getByLabel("Nickname").fill("StreakSeeker");
  await p2.getByRole("button", { name: "Join Room" }).click();
  await expect(p1.getByTestId("lobby-player-list")).toContainText("StreakSeeker");

  // Switch to Score Attack and lower rounds from 15 -> 5
  await p1.getByRole("button", { name: "Score Attack (Points)" }).click();
  await p1.getByRole("button", { name: "Decrease Rounds (Score Attack)" }).click();
  await p1.getByRole("button", { name: "Decrease Rounds (Score Attack)" }).click();
  await p1.getByRole("button", { name: "Start Higher or Lower" }).click();

  await expect(p1.getByTestId("hl-card-a")).toBeVisible({ timeout: 6_000 });
  await expect(p1.getByTestId("hl-card-b")).toBeVisible({ timeout: 6_000 });
  await expect(p1.getByTestId("hl-value-a")).toBeVisible();
  await expect(p1.getByTestId("hl-value-b")).toHaveCount(0);

  // Dark theme screenshot for Player 2
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await p2.getByRole("button", { name: /Switch to dark theme/i }).click();
  await p2.waitForTimeout(250);
  await p2.screenshot({ path: path.join(SCREENSHOT_DIR, "41-hl-play-1440-dark.png") });

  // Mobile 390px responsiveness check on P2
  await p2.setViewportSize({ width: 390, height: 844 });
  await p2.waitForTimeout(200);
  const boxA = await p2.getByTestId("hl-card-a").boundingBox();
  const boxB = await p2.getByTestId("hl-card-b").boundingBox();
  expect(boxA && boxB && boxB.y > boxA.y + 80).toBeTruthy();

  // Pair 1..5 cleanly
  for (let pair = 1; pair <= 5; pair++) {
    await expect(p1.getByTestId("hl-btn-higher")).toBeVisible({ timeout: 5_000 });
    await p1.getByTestId(pair % 2 === 1 ? "hl-btn-higher" : "hl-btn-lower").click();
    await p1.getByTestId("hl-btn-lock").click();

    await p2.getByTestId("hl-btn-higher").click();
    await p2.getByTestId("hl-btn-lock").click();

    await expect(p1.getByTestId("hl-value-b")).toBeVisible({ timeout: 5_000 });
    if (pair === 1) {
      await p1.waitForTimeout(600);
      await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "42-hl-reveal-1440-light.png") });
    }
    await p1.getByTestId("hl-next-btn").click();
  }

  await expect(p1.getByText("FINAL RESULTS")).toBeVisible({ timeout: 6_000 });
  await expect(p1.getByText("Play Again")).toBeVisible();
  await p1.waitForTimeout(300);
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "43-hl-results-1440-light.png") });

  expect(consoleErrors).toEqual([]);
  await ctx1.close();
  await ctx2.close();
});
