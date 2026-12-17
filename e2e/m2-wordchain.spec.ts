import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR =
  "C:\\Users\\Ashutoshpandey\\.gemini\\antigravity\\brain\\1abad01b-95f2-4f45-85ee-b8e83bd6673d\\screenshots";

test("Word Chain E2E: 2 players, rejection reason, live typing preview, timeout elimination, results", async ({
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

  // 1. Create Word Chain room
  await p1.goto("/create?game=word-chain");
  await p1.getByLabel("Nickname").fill("HostA");
  await p1.getByRole("button", { name: "Create Room" }).click();
  await expect(p1).toHaveURL(/\/r\/[2-9A-HJ-NP-Z]{5}$/);
  const code = (await p1.getByTestId("room-code-display").textContent())!.trim();

  // Start disabled below 2 players
  await expect(p1.getByRole("button", { name: "Start Word Chain" })).toBeDisabled();

  // 2. Player 2 joins via link
  await p2.goto(`/r/${code}`);
  await p2.getByLabel("Nickname").fill("PlayerB");
  await p2.getByRole("button", { name: "Join Room" }).click();
  await expect(p1.getByTestId("lobby-player-list")).toContainText("PlayerB");

  // Configure Chosen Letter = A and 10s timer so test is deterministic and quick
  await p1.getByRole("button", { name: "Chosen Letter", exact: true }).click();
  await p1.getByRole("button", { name: "A", exact: true }).click();
  const timerSlider = p1.locator('input[type="range"]').first();
  await timerSlider.fill("10");

  await p1.getByRole("button", { name: "Start Word Chain" }).click();
  await expect(p1.getByTestId("wordchain-start-letter")).toHaveText("A");

  // Bottom live chat works while playing Word Chain
  await p2.getByLabel("Game chat message").fill("Good luck everyone!");
  await p2.getByRole("button", { name: "Send" }).click();
  await expect(p1.getByTestId("live-game-chat-list")).toContainText("Good luck everyone!");

  // 3. Test inline rejection reason + live typing preview
  const input1 = p1.getByLabel("Word Chain answer");
  await input1.fill("apple");
  await expect(p2.getByTestId("wordchain-live-preview")).toContainText("apple");

  await input1.fill("banana");
  await p1.getByRole("button", { name: "Submit" }).click();
  await expect(p1.getByTestId("wordchain-reject-reason")).toHaveText("Must start with A");

  await input1.fill("azqxw");
  await p1.getByRole("button", { name: "Submit" }).click();
  await expect(p1.getByTestId("wordchain-reject-reason")).toHaveText("Not in dictionary");

  // 4. Submit valid word ("apple") -> turn passes to PlayerB
  await input1.fill("apple");
  await p1.getByRole("button", { name: "Submit" }).click();
  await expect(p1.getByTestId("wordchain-total-words")).toHaveText("1");
  await expect(p2.getByLabel("Word Chain answer")).toBeVisible();

  // Screenshot Word Chain play screen
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "17-wordchain-play-1440-light.png") });

  // 5. PlayerB submits Gen Z / valid word ("aura"), then HostA plays "ant", then PlayerB times out (10s)
  await p2.getByLabel("Word Chain answer").fill("aura");
  await p2.getByRole("button", { name: "Submit" }).click();
  await expect(p1.getByTestId("wordchain-total-words")).toHaveText("2");

  await p1.getByLabel("Word Chain answer").fill("ant");
  await p1.getByRole("button", { name: "Submit" }).click();
  await expect(p2.getByTestId("wordchain-total-words")).toHaveText("3");

  // Wait for PlayerB's 10s turn to time out -> HostA wins and sees Final Results
  await expect(p1.getByText(/Final Results/i)).toBeVisible({ timeout: 15_000 });
  await expect(p1.getByText("HostA").first()).toBeVisible();
  await expect(p1.getByRole("button", { name: "Play Again" })).toBeVisible();
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "18-wordchain-results-1440-light.png") });

  expect(consoleErrors).toEqual([]);

  await ctx1.close();
  await ctx2.close();
});
