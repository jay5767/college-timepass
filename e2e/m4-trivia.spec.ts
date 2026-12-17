import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SCREENSHOT_DIR =
  "C:\\Users\\Ashutoshpandey\\.gemini\\antigravity\\brain\\1abad01b-95f2-4f45-85ee-b8e83bd6673d\\screenshots";

async function pickFirstEnabledOptionAndLock(page: Page) {
  for (let i = 0; i < 4; i++) {
    const btn = page.getByTestId(`trivia-option-${i}`);
    if (await btn.isEnabled()) {
      await btn.click();
      break;
    }
  }
  await page.getByTestId("trivia-lock-btn").click();
}

test("Trivia Blitz E2E: 2 players, private 50:50 lifeline, chat safety, reveal & distribution, 5-question finish & results", async ({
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

  // 1. Home page shows Trivia Blitz card
  await p1.goto("/");
  await expect(p1.getByText("Trivia Blitz")).toBeVisible();

  // 2. Host creates Trivia Blitz room -> Solo start enabled immediately
  await p1.getByRole("button", { name: /Trivia Blitz/i }).click();
  await expect(p1).toHaveURL(/\/create\?game=trivia-blitz/);
  await p1.getByLabel("Nickname").fill("QuizHost");
  await p1.getByRole("button", { name: "Create Room" }).click();
  await expect(p1).toHaveURL(/\/r\/[2-9A-HJ-NP-Z]{5}$/);
  const code = (await p1.getByTestId("room-code-display").textContent())!.trim();

  await expect(p1.getByRole("button", { name: "Start Trivia Blitz" })).toBeEnabled();

  // 3. Player 2 joins via link
  await p2.goto(`/r/${code}`);
  await p2.getByLabel("Nickname").fill("QuizWiz");
  await p2.getByRole("button", { name: "Join Room" }).click();
  await expect(p1.getByTestId("lobby-player-list")).toContainText("QuizWiz");

  // Set Questions = 5 (step down from 10 -> 5) and enable 50:50 Lifeline
  await p1.getByRole("button", { name: "Decrease Questions" }).click();
  const switches = p1.getByRole("switch");
  await switches.nth(1).click(); // lifeline5050 is the 2nd switch after difficultyRamp

  await p1.getByRole("button", { name: "Start Trivia Blitz" }).click();
  await expect(p1.getByTestId("trivia-intro-category")).toBeVisible();

  // Wait for 2s INTRO -> QUESTION phase
  await expect(p1.getByTestId("trivia-question-text")).toBeVisible({ timeout: 6_000 });
  await expect(p2.getByTestId("trivia-question-text")).toBeVisible({ timeout: 6_000 });

  // Switch p2 to Dark theme for dark screenshot
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await p2.getByRole("button", { name: /Switch to dark theme/i }).click();

  // Bottom live chat check (including digit '1' so keyboard shortcut doesn't leak into chat!)
  await p2.getByLabel("Game chat message").fill("good luck round 1!");
  await p2.getByRole("button", { name: "Send" }).click();
  await expect(p1.getByTestId("live-game-chat-list")).toContainText("good luck round 1!");

  // 4. Player 1 activates 50:50 lifeline, Hint, and Double or Nothing -> all strictly private!
  await p1.getByTestId("trivia-5050-btn").click();
  await expect(p1.getByTestId("trivia-5050-btn")).toHaveText(/50:50 Used/);
  await p1.getByTestId("trivia-hint-btn").click();
  await expect(p1.getByTestId("trivia-hint-text")).toBeVisible();
  await expect(p2.getByTestId("trivia-hint-text")).toHaveCount(0);
  await p1.getByTestId("trivia-double-btn").click();
  await expect(p1.getByTestId("trivia-double-btn")).toHaveText(/2× ACTIVE!/);
  let p1DisabledCount = 0;
  for (let i = 0; i < 4; i++) {
    if (await p1.getByTestId(`trivia-option-${i}`).isDisabled()) p1DisabledCount++;
    await expect(p2.getByTestId(`trivia-option-${i}`)).toBeEnabled();
  }
  expect(p1DisabledCount).toBe(2);

  await p2.waitForTimeout(250);
  await p2.screenshot({ path: path.join(SCREENSHOT_DIR, "24-trivia-play-1440-dark.png") });

  // 5. P1 locks an answer, P2 clicks Pass -> Reveal appears with explanation & Next Question
  await pickFirstEnabledOptionAndLock(p1);
  await p2.getByTestId("trivia-pass-btn").click();

  await expect(p1.getByTestId("trivia-explanation")).toBeVisible({ timeout: 5_000 });
  await expect(p1.getByTestId("trivia-next-btn")).toBeVisible();
  await p1.waitForTimeout(300);
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "23-trivia-reveal-1440-light.png") });

  // 6. Advance Q2..Q5 quickly -> Final Results
  for (let q = 2; q <= 5; q++) {
    await p1.getByTestId("trivia-next-btn").click();
    await expect(p1.getByTestId("trivia-question-text")).toBeVisible({ timeout: 6_000 });
    await expect(p2.getByTestId("trivia-question-text")).toBeVisible({ timeout: 6_000 });
    await pickFirstEnabledOptionAndLock(p1);
    await pickFirstEnabledOptionAndLock(p2);
    await expect(p1.getByTestId("trivia-next-btn")).toBeVisible({ timeout: 5_000 });
  }

  await p1.getByTestId("trivia-next-btn").click();
  await expect(p1.getByText(/Final Results/i)).toBeVisible({ timeout: 5_000 });
  await expect(p2.getByText(/Final Results/i)).toBeVisible({ timeout: 5_000 });
  await expect(p1.getByRole("button", { name: "Play Again" })).toBeVisible();
  await p1.waitForTimeout(300);
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "25-trivia-results-1440-light.png") });

  await p1.getByRole("button", { name: "Play Again" }).click();
  await expect(p1.getByTestId("trivia-intro-category")).toBeVisible({ timeout: 5_000 });

  expect(consoleErrors).toEqual([]);

  await ctx1.close();
  await ctx2.close();
});

test("Picture Quiz renders SVG visual cards and Host Skip Question jumps to next question cleanly", async ({
  browser,
}) => {
  test.setTimeout(35_000);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();

  await page.goto("/create?game=trivia-blitz");
  await page.getByLabel("Nickname").fill("PicPlayer");
  await page.getByRole("button", { name: "Create Room" }).click();

  // Select ONLY Picture Quiz category
  await page.getByRole("button", { name: "Unselect All" }).click();
  await page.getByRole("button", { name: "Picture Quiz", exact: true }).click();
  await page.getByRole("button", { name: "Decrease Questions" }).click();
  await page.getByRole("button", { name: "Start Trivia Blitz" }).click();

  await expect(page.getByTestId("trivia-picture-visual")).toBeVisible({ timeout: 6_000 });
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "26-trivia-picture-quiz-1440-light.png") });

  const q1Text = await page.getByTestId("trivia-question-text").textContent();
  await page.getByTestId("trivia-host-skip-btn").click();
  await expect(page.getByText(/Q 2 \/ 5/)).toBeVisible({ timeout: 5_000 });
  await expect(page.getByTestId("trivia-picture-visual")).toBeVisible({ timeout: 6_000 });
  const q2Text = await page.getByTestId("trivia-question-text").textContent();
  expect(q2Text).not.toBe(q1Text);

  await ctx.close();
});
