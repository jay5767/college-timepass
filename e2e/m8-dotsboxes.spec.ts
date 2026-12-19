import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR =
  "C:\\Users\\Ashutoshpandey\\.gemini\\antigravity\\brain\\1abad01b-95f2-4f45-85ee-b8e83bd6673d\\screenshots";

test("Dots & Boxes 3-player E2E: room setup (maxPlayers, boardSize, startingPlayer), open slots, box capture extra turn, reload & mobile", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const ctx1 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctx3 = await browser.newContext({ viewport: { width: 1280, height: 800 } });

  const p1 = await ctx1.newPage();
  const p2 = await ctx2.newPage();
  const p3 = await ctx3.newPage();

  const consoleErrors: string[] = [];
  for (const page of [p1, p2, p3]) {
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
    });
  }

  await p1.goto("/");
  await p1.getByRole("button", { name: /Dots & Boxes/i }).click();
  await expect(p1).toHaveURL(/\/create\?game=dots-and-boxes/);

  await p1.getByLabel("Nickname").fill("BlueHost");
  await p1.getByRole("button", { name: "Create Room" }).click();
  await expect(p1).toHaveURL(/\/r\/[2-9A-HJ-NP-Z]{5}$/);
  const code = (await p1.getByTestId("room-code-display").textContent())!.trim();

  // Lobby shows 4 default slots with 3 open slots initially
  await expect(p1.getByTestId("lobby-open-slot")).toHaveCount(3);

  // Host configures 5 players, 4x4 board, Host Goes First
  await p1.getByRole("button", { name: "5 Players" }).click();
  await p1.getByRole("button", { name: /4×4/ }).click();
  await p1.getByRole("button", { name: "Host Goes First" }).click();
  await expect(p1.getByTestId("lobby-open-slot")).toHaveCount(4);

  // p2 & p3 join
  await p2.goto(`/r/${code}`);
  await p2.getByLabel("Nickname").fill("RedTwo");
  await p2.getByRole("button", { name: "Join Room" }).click();

  await p3.goto(`/r/${code}`);
  await p3.getByLabel("Nickname").fill("GreenThree");
  await p3.getByRole("button", { name: "Join Room" }).click();

  await expect(p1.getByTestId("lobby-player-list")).toContainText("RedTwo");
  await expect(p1.getByTestId("lobby-player-list")).toContainText("GreenThree");
  await expect(p1.getByTestId("lobby-open-slot")).toHaveCount(2);

  await p1.getByRole("button", { name: "Start Dots & Boxes" }).click();
  await expect(p1.getByTestId("dots-board-svg")).toBeVisible({ timeout: 8_000 });
  await expect(p2.getByTestId("dots-board-svg")).toBeVisible({ timeout: 8_000 });
  await expect(p3.getByTestId("dots-board-svg")).toBeVisible({ timeout: 8_000 });

  // Host goes first -> closes 3 sides of box (0,0) across p1, p2, p3, then p1 closes 4th side and gets EXTRA TURN!
  await expect(p1.getByTestId("dots-turn-banner")).toContainText("Your Turn");
  await p1.getByTestId("dots-edge-h-0-0").click({ force: true });

  await expect(p2.getByTestId("dots-turn-banner")).toContainText("Your Turn");
  await p2.getByTestId("dots-edge-v-0-0").click({ force: true });

  await expect(p3.getByTestId("dots-turn-banner")).toContainText("Your Turn");
  await p3.getByTestId("dots-edge-v-0-1").click({ force: true });

  // Back to p1 -> closes box (0,0) -> scores +1 AND keeps turn!
  await expect(p1.getByTestId("dots-turn-banner")).toContainText("Your Turn");
  await p1.getByTestId("dots-edge-h-1-0").click({ force: true });

  await expect(p1.getByTestId("dots-turn-banner")).toContainText("Extra Turn");
  await expect(p2.getByTestId("dots-desktop-scoreboard")).toContainText("1");

  // Reload p2 mid-game and confirm state & scoreboard restore cleanly
  await p2.reload();
  await expect(p2.getByTestId("dots-board-svg")).toBeVisible({ timeout: 8_000 });
  await expect(p2.getByTestId("dots-desktop-scoreboard")).toContainText("BlueHost");

  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "51-dots-mobile-390.png") });
  await p2.screenshot({ path: path.join(SCREENSHOT_DIR, "52-dots-desktop-1440.png") });

  expect(consoleErrors).toEqual([]);
  await ctx1.close();
  await ctx2.close();
  await ctx3.close();
});
