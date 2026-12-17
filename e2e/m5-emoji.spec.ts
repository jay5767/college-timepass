import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR =
  "C:\\Users\\Ashutoshpandey\\.gemini\\antigravity\\brain\\1abad01b-95f2-4f45-85ee-b8e83bd6673d\\screenshots";

test("Emoji Decoder E2E: 2 players, unlimited guesses, private hints, reveal explanation & results", async ({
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

  // 1. Home shows Emoji Decoder card
  await p1.goto("/");
  await expect(p1.getByText("Emoji Decoder")).toBeVisible();

  // 2. Host creates Emoji Decoder room & Player 2 joins
  await p1.getByRole("button", { name: /Emoji Decoder/i }).click();
  await expect(p1).toHaveURL(/\/create\?game=emoji-decoder/);
  await p1.getByLabel("Nickname").fill("EmojiHost");
  await p1.getByRole("button", { name: "Create Room" }).click();
  await expect(p1).toHaveURL(/\/r\/[2-9A-HJ-NP-Z]{5}$/);
  const code = (await p1.getByTestId("room-code-display").textContent())!.trim();

  await p2.goto(`/r/${code}`);
  await p2.getByLabel("Nickname").fill("DecoderTwo");
  await p2.getByRole("button", { name: "Join Room" }).click();
  await expect(p1.getByTestId("lobby-player-list")).toContainText("DecoderTwo");

  // Decrease Rounds 10 -> 5
  await p1.getByRole("button", { name: "Decrease Rounds" }).click();
  await p1.getByRole("button", { name: "Start Emoji Decoder" }).click();

  // Wait for 1.5s INTRO -> SOLVE
  await expect(p1.getByTestId("emoji-clue-display")).toBeVisible({ timeout: 6_000 });
  await expect(p2.getByTestId("emoji-clue-display")).toBeVisible({ timeout: 6_000 });
  await expect(p1.getByTestId("emoji-clue-display").locator("img").first()).toBeVisible();
  await expect(p1.getByTestId("emoji-blanks")).toBeVisible();

  // Switch p2 to Dark theme and buy private Meaning Hint
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await p2.getByRole("button", { name: /Switch to dark theme/i }).click();
  await p2.getByTestId("emoji-hint-meaning").click();
  await expect(p2.getByTestId("emoji-meaning-chip")).toBeVisible();
  await expect(p1.getByTestId("emoji-meaning-chip")).toHaveCount(0);

  // Wrong guess triggers shake & feedback without eliminating player
  const input1 = p1.locator("#emoji-guess-input");
  await input1.fill("completelywrongguess");
  await input1.press("Enter");
  await expect(p1.getByTestId("emoji-guess-feedback")).toBeVisible();

  await p2.screenshot({ path: path.join(SCREENSHOT_DIR, "32-emoji-play-1440-dark.png") });

  // Host skips round 1 -> REVEAL shows decoded answer & explanation
  await p1.getByTestId("emoji-skip-btn").click();
  await expect(p1.getByTestId("emoji-reveal-answer")).toBeVisible({ timeout: 5_000 });
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "33-emoji-reveal-1440-light.png") });

  // Skip through rounds 2-5
  for (let round = 2; round <= 5; round++) {
    await p1.getByTestId("emoji-next-btn").click();
    await expect(p1.getByTestId("emoji-clue-display")).toBeVisible({ timeout: 6_000 });
    await p1.getByTestId("emoji-skip-btn").click();
    await expect(p1.getByTestId("emoji-reveal-answer")).toBeVisible({ timeout: 5_000 });
  }

  await p1.getByTestId("emoji-next-btn").click();
  await expect(p1.getByText("FINAL RESULTS")).toBeVisible({ timeout: 6_000 });
  await expect(p1.getByText("Play Again")).toBeVisible();
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "34-emoji-results-1440-light.png") });

  expect(consoleErrors).toEqual([]);
  await ctx1.close();
  await ctx2.close();
});
