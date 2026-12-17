import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR =
  "C:\\Users\\Ashutoshpandey\\.gemini\\antigravity\\brain\\1abad01b-95f2-4f45-85ee-b8e83bd6673d\\screenshots";

test("Guess the Logo E2E: 2 players, private hints, multiple-choice completion & screenshots", async ({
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

  // 1. Home shows Guess the Logo card
  await p1.goto("/");
  await expect(p1.getByText("Guess the Logo")).toBeVisible();

  // 2. Host creates room & Player 2 joins
  await p1.getByRole("button", { name: /Guess the Logo/i }).click();
  await expect(p1).toHaveURL(/\/create\?game=guess-the-logo/);
  await p1.getByLabel("Nickname").fill("LogoHost");
  await p1.getByRole("button", { name: "Create Room" }).click();
  await expect(p1).toHaveURL(/\/r\/[2-9A-HJ-NP-Z]{5}$/);
  const code = (await p1.getByTestId("room-code-display").textContent())!.trim();

  await p2.goto(`/r/${code}`);
  await p2.getByLabel("Nickname").fill("BrandSpotter");
  await p2.getByRole("button", { name: "Join Room" }).click();
  await expect(p1.getByTestId("lobby-player-list")).toContainText("BrandSpotter");

  // Decrease Rounds from 15 -> 10 -> 5 for brisk E2E run
  await p1.getByRole("button", { name: "Decrease Rounds" }).click();
  await p1.getByRole("button", { name: "Decrease Rounds" }).click();
  await p1.getByRole("button", { name: "Start Guess the Logo" }).click();

  // Wait for INTRO (1.5s) -> GUESS
  await expect(p1.getByTestId("logo-option-0")).toBeVisible({ timeout: 6_000 });
  await expect(p2.getByTestId("logo-option-0")).toBeVisible({ timeout: 6_000 });

  // Trademark attribution visible
  await expect(
    p1.getByText(
      "Logos are trademarks of their respective owners and are used here only for a guessing game."
    )
  ).toBeVisible();

  // Switch p2 to Dark theme and buy private Category + Pattern hints
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await p2.getByRole("button", { name: /Switch to dark theme/i }).click();
  await p2.getByTestId("logo-hint-category").click();
  await p2.getByTestId("logo-hint-pattern").click();
  await expect(p2.getByTestId("logo-hint-category-chip")).toBeVisible();
  await expect(p2.getByTestId("logo-hint-pattern-chip")).toBeVisible();
  await expect(p1.getByTestId("logo-hint-category-chip")).toHaveCount(0);

  await p2.getByRole("button", { name: "React Sus" }).first().click();
  await p1.getByRole("button", { name: "React GG" }).first().click();
  await p2.getByLabel("Game chat message").fill("Nice!");
  await p2.getByRole("button", { name: "Send" }).click();
  await expect(p2.getByTestId("live-game-chat-list")).toContainText("Nice!");
  await p2.waitForTimeout(350);
  await p2.screenshot({ path: path.join(SCREENSHOT_DIR, "31-default-comments-fx-1440-dark.png") });
  await p2.screenshot({ path: path.join(SCREENSHOT_DIR, "27-logo-play-1440-dark.png") });

  // Finish round 1
  await p1.getByTestId("logo-option-0").click();
  await p2.getByTestId("logo-option-1").click();
  await expect(p1.getByTestId("logo-reveal-brand")).toBeVisible({ timeout: 5_000 });
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "29-logo-reveal-1440-light.png") });

  // Finish remaining 4 rounds
  for (let round = 2; round <= 5; round++) {
    await p1.getByTestId("logo-next-btn").click();
    await expect(p1.getByTestId("logo-option-0")).toBeVisible({ timeout: 6_000 });
    await p1.getByTestId("logo-skip-btn").click();
    await expect(p1.getByTestId("logo-reveal-brand")).toBeVisible({ timeout: 5_000 });
  }

  // Finish Match -> Results
  await p1.getByTestId("logo-next-btn").click();
  await expect(p1.getByText("FINAL RESULTS")).toBeVisible({ timeout: 6_000 });
  await expect(p1.getByText("Play Again")).toBeVisible();
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "30-logo-results-1440-light.png") });

  expect(consoleErrors).toEqual([]);
  await ctx1.close();
  await ctx2.close();
});

test("Guess the Logo Typed Mode E2E: 3-attempt wrong shake & pass", async ({ browser }) => {
  test.setTimeout(35_000);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p1 = await ctx.newPage();

  await p1.goto("/create?game=guess-the-logo");
  await p1.getByLabel("Nickname").fill("SoloTyper");
  await p1.getByRole("button", { name: "Create Room" }).click();

  await p1.getByRole("button", { name: "Decrease Rounds" }).click();
  await p1.getByRole("button", { name: "Decrease Rounds" }).click();
  // Select Static (No Effects) & Typed (3 attempts) mode
  await p1.getByRole("button", { name: "Static (No Effects)" }).click();
  await p1.getByRole("button", { name: "Typed (3 attempts)" }).click();
  await p1.getByRole("button", { name: "Start Guess the Logo" }).click();

  const input = p1.locator("#logo-typed-input");
  await expect(input).toBeVisible({ timeout: 6_000 });
  await expect(p1.getByText("Static Logo", { exact: true })).toBeVisible();
  await expect(p1.getByTestId("logo-hint-clear")).toHaveCount(0);

  await input.fill("notabrandname123");
  await input.press("Enter");
  await expect(p1.getByText(/2 attempts left/i)).toBeVisible();

  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "28-logo-typed-1440-light.png") });

  await p1.getByRole("button", { name: "Pass" }).click();
  await expect(p1.getByTestId("logo-reveal-brand")).toBeVisible({ timeout: 5_000 });
  await ctx.close();
});
