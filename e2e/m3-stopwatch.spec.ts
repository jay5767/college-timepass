import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR =
  "C:\\Users\\Ashutoshpandey\\.gemini\\antigravity\\brain\\1abad01b-95f2-4f45-85ee-b8e83bd6673d\\screenshots";

test("Stopwatch Challenge E2E: solo-enabled check, 2-player masked timing, chat, reveal, results & play again", async ({
  browser,
}) => {
  test.setTimeout(45_000);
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

  // 1. Home page shows Stopwatch Challenge with Solo OK
  await p1.goto("/");
  await expect(p1.getByText("Stopwatch Challenge")).toBeVisible();
  await expect(p1.getByRole("button", { name: /Stopwatch Challenge/i }).getByText("Solo OK")).toBeVisible();
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await p1.waitForTimeout(350);
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "22-home-stopwatch-thumb-1440-light.png") });

  // 2. Create room with Stopwatch Challenge -> Solo Start works immediately
  await p1.getByRole("button", { name: /Stopwatch Challenge/i }).click();
  await expect(p1).toHaveURL(/\/create\?game=stopwatch/);
  await p1.getByLabel("Nickname").fill("ChronoHost");
  await p1.getByRole("button", { name: "Create Room" }).click();
  await expect(p1).toHaveURL(/\/r\/[2-9A-HJ-NP-Z]{5}$/);
  const code = (await p1.getByTestId("room-code-display").textContent())!.trim();

  await expect(p1.getByRole("button", { name: "Start Stopwatch Challenge" })).toBeEnabled();

  // 3. Second player joins via link
  await p2.goto(`/r/${code}`);
  await p2.getByLabel("Nickname").fill("TimerFriend");
  await p2.getByRole("button", { name: "Join Room" }).click();
  await expect(p1.getByTestId("lobby-player-list")).toContainText("TimerFriend");

  // Set Rounds = 1 using Decrease stepper (3 -> 2 -> 1)
  const decRounds = p1.getByRole("button", { name: "Decrease Rounds" });
  await decRounds.click();
  await decRounds.click();
  await expect(p1.getByText("1", { exact: true }).first()).toBeVisible();

  await p1.getByRole("button", { name: "Start Stopwatch Challenge" }).click();
  await expect(p1.getByTestId("stopwatch-digits")).toHaveText("••.••");
  await expect(p2.getByTestId("stopwatch-digits")).toHaveText("••.••");

  // Test live chat while playing (including Spacebar inside chat input!)
  await p2.getByLabel("Game chat message").fill("counting in my head");
  await p2.getByRole("button", { name: "Send" }).click();
  await expect(p1.getByTestId("live-game-chat-list")).toContainText("counting in my head");

  // Switch p2 to dark mode and capture active play screenshot
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await p2.getByRole("button", { name: /Switch to dark theme/i }).click();
  await p2.waitForTimeout(300);
  await p2.screenshot({ path: path.join(SCREENSHOT_DIR, "20-stopwatch-play-1440-dark.png") });

  // 4. Player 1 starts and stops the hidden clock -> digits stay masked and reveal waits for Player 2
  const btn1 = p1.getByTestId("stopwatch-chrono-btn");
  await btn1.dispatchEvent("pointerdown");
  await expect(btn1).toContainText("STOP");
  await expect(p1.getByTestId("stopwatch-digits")).toHaveText("••.••");
  await p1.waitForTimeout(550);
  await btn1.dispatchEvent("pointerdown");
  await expect(p1.getByText("Submitted")).toBeVisible();
  // Reveal has NOT happened yet while Player 2 is still waiting
  await expect(p1.getByTestId("stopwatch-next-btn")).toHaveCount(0);

  // 5. Player 2 starts and stops -> simultaneous Reveal appears on both screens
  const btn2 = p2.getByTestId("stopwatch-chrono-btn");
  await btn2.dispatchEvent("pointerdown");
  await p2.waitForTimeout(300);
  await p2.screenshot({ path: path.join(SCREENSHOT_DIR, "20b-stopwatch-running-1440-dark.png") });
  await p2.waitForTimeout(220);
  await btn2.dispatchEvent("pointerdown");

  await expect(p1.getByTestId("stopwatch-next-btn")).toBeVisible({ timeout: 5_000 });
  await expect(p1.getByTestId("stopwatch-next-btn")).toContainText("Show Final Results");
  await expect(p1.getByText(/early|late|dead on/i).first()).toBeVisible();
  await expect(p2.getByText(/early|late|dead on/i).first()).toBeVisible();
  await p1.waitForTimeout(350);
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "19-stopwatch-reveal-1440-light.png") });

  // 6. Host clicks Show Final Results -> Dedicated Stopwatch Precision Results & Play Again work
  await p1.getByTestId("stopwatch-next-btn").click();
  await expect(p1.getByText(/Final Results/i)).toBeVisible({ timeout: 5_000 });
  await expect(p2.getByText(/Final Results/i)).toBeVisible({ timeout: 5_000 });
  await expect(p1.getByTestId("stopwatch-personal-verdict")).toBeVisible();
  await expect(p1.getByTestId("stopwatch-results-rounds")).toContainText(/early|late|dead on/i);
  await expect(p1.getByRole("button", { name: "Play Again" })).toBeVisible();
  await p1.waitForTimeout(350);
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "21-stopwatch-results-1440-light.png") });
  await p2.screenshot({ path: path.join(SCREENSHOT_DIR, "21b-stopwatch-results-1440-dark.png") });

  await p1.getByRole("button", { name: "Play Again" }).click();
  await expect(p1.getByTestId("stopwatch-chrono-btn")).toBeVisible();
  await expect(p2.getByTestId("stopwatch-chrono-btn")).toBeVisible();

  expect(consoleErrors).toEqual([]);

  await ctx1.close();
  await ctx2.close();
});

test("Don't Go Over mode shows live turn timer digits while keeping cumulative shared total hidden", async ({
  browser,
}) => {
  test.setTimeout(30_000);
  const ctx1 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p1 = await ctx1.newPage();

  await p1.goto("/create?game=stopwatch");
  await p1.getByLabel("Nickname").fill("DgoPlayer");
  await p1.getByRole("button", { name: "Create Room" }).click();
  await p1.getByRole("button", { name: "Don't Go Over", exact: true }).click();
  await p1.getByRole("button", { name: "Start Stopwatch Challenge" }).click();

  // Shows 0.00s initially and Shared Total stays hidden
  await expect(p1.getByTestId("stopwatch-digits")).toHaveText("0.00s");
  await expect(p1.getByText(/Shared Total: ••\.•• \(Hidden\)/i)).toBeVisible();

  const btn = p1.getByTestId("stopwatch-chrono-btn");
  await btn.dispatchEvent("pointerdown");
  await p1.waitForTimeout(350);
  await expect(p1.getByTestId("stopwatch-digits")).toHaveText(/0\.\d{2}s|1\.\d{2}s/);
  await expect(p1.getByText("Min 0.20s cleared ✓")).toBeVisible();

  await ctx1.close();
});
