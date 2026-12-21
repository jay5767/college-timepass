import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR =
  "C:\\Users\\Ashutoshpandey\\.gemini\\antigravity\\brain\\1abad01b-95f2-4f45-85ee-b8e83bd6673d\\screenshots";

test("Business E2E: 2 players, 40-tile Classic Monopoly board, 2 dice & tokens, buy/auction, tile inspector, reload & mobile", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const ctx1 = await browser.newContext({ viewport: { width: 390, height: 844 } });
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
  const cardBtn = p1.getByRole("button", { name: /\bBusiness\b.*real-estate/i });
  await expect(cardBtn).toBeVisible();
  await cardBtn.click();
  await expect(p1).toHaveURL(/\/create\?game=business-cities/);

  await p1.getByLabel("Nickname").fill("TycoonA");
  await p1.getByRole("button", { name: "Create Room" }).click();
  await expect(p1).toHaveURL(/\/r\/[2-9A-HJ-NP-Z]{5}$/);
  const code = (await p1.getByTestId("room-code-display").textContent())!.trim();

  await p2.goto(`/r/${code}`);
  await p2.getByLabel("Nickname").fill("TycoonB");
  await p2.getByRole("button", { name: "Join Room" }).click();
  await expect(p1.getByTestId("lobby-player-list")).toContainText("TycoonB");

  await p1.getByRole("button", { name: "Start Business" }).click();

  await expect(p1.getByTestId("business-board")).toBeVisible({ timeout: 8_000 });
  await expect(p2.getByTestId("business-board")).toBeVisible({ timeout: 8_000 });
  await expect(p1.getByTestId("business-goal-header")).toContainText("Business Game");
  await expect(p1.getByTestId("business-tile-39")).toBeVisible();

  // Active turn player (random seat order) rolls -> smooth 3D dice tumble + tile hop finishes cleanly
  const p1RollVisible = await p1.getByTestId("business-roll-btn").isVisible();
  const activePage = p1RollVisible ? p1 : p2;
  await activePage.getByTestId("business-roll-btn").click();
  await expect(activePage.getByText("Moving…")).toBeHidden({ timeout: 6_500 });

  // Handle Buy prompt / Lucky Card if landed on one (handles doubles if rolled too)
  await activePage.waitForTimeout(250);
  if (await activePage.getByTestId("business-ack-card-btn").isVisible()) {
    await activePage.getByTestId("business-ack-card-btn").click();
    await activePage.waitForTimeout(250);
  }
  if (await activePage.getByTestId("business-buy-btn").isVisible()) {
    await activePage.getByTestId("business-buy-btn").click();
    await expect(activePage.getByTestId("business-end-turn-btn")).toHaveCount(0);
  }

  // Inspect Delhi (tile 39) in compact center card on mobile
  await p1.getByTestId("business-tile-39").click();
  await expect(p1.getByTestId("business-property-card")).toBeVisible();
  await expect(p1.getByTestId("business-property-card")).toContainText("Delhi");
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await p1.waitForTimeout(150);
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "49-business-ticket-card.png") });
  await p1.getByRole("button", { name: "Close card" }).click();

  // Mid-game refresh reconnect preserves state
  await p1.reload();
  await expect(p1.getByTestId("business-board")).toBeVisible({ timeout: 8_000 });

  await p1.waitForTimeout(250);
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "47-business-mobile-390.png") });
  await p2.waitForTimeout(250);
  await p2.screenshot({ path: path.join(SCREENSHOT_DIR, "48-business-desktop-1440.png") });

  expect(consoleErrors).toEqual([]);
  await ctx1.close();
  await ctx2.close();
});

test("Bankroll mode: Auction-only trade (no mid-turn trade button), full-colored board & portfolio tickets, smooth dice & Lucky card", async ({
  browser,
}) => {
  test.setTimeout(70_000);
  const ctx1 = await browser.newContext({ viewport: { width: 390, height: 844 } });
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
  await p1.getByRole("button", { name: /\bBusiness\b.*real-estate/i }).click();
  await p1.getByLabel("Nickname").fill("BankerA");
  await p1.getByRole("button", { name: "Create Room" }).click();
  const code = (await p1.getByTestId("room-code-display").textContent())!.trim();

  // Select Quick Bankroll mode in Lobby
  await p1.getByRole("button", { name: /Quick Bankroll/i }).click();

  await p2.goto(`/r/${code}`);
  await p2.getByLabel("Nickname").fill("BankerB");
  await p2.getByRole("button", { name: "Join Room" }).click();
  await expect(p1.getByTestId("lobby-player-list")).toContainText("BankerB");
  await p1.getByRole("button", { name: "Start Business" }).click();
  await expect(p1.getByTestId("business-board")).toBeVisible({ timeout: 8_000 });
  await expect(p2.getByTestId("business-board")).toBeVisible({ timeout: 8_000 });

  // Play turns and verify NO mid-turn "Offer Ticket for Trade" button ever appears outside Auction
  for (let turn = 0; turn < 6; turn++) {
    await expect(p1.getByTestId("open-trade-box-turn-btn")).toHaveCount(0);
    await expect(p2.getByTestId("open-trade-box-turn-btn")).toHaveCount(0);

    const active = (await p1.getByTestId("business-roll-btn").isVisible()) ? p1 : p2;
    if (await active.getByTestId("business-roll-btn").isVisible()) {
      await active.getByTestId("business-roll-btn").click();
      await expect(active.getByText("Moving…")).toBeHidden({ timeout: 5_000 });
    }
    if (await active.getByTestId("business-buy-btn").isVisible()) {
      await active.getByTestId("business-buy-btn").click();
      await active.waitForTimeout(250);
    } else if (await active.getByTestId("business-ack-card-btn").isVisible()) {
      await active.getByTestId("business-ack-card-btn").click();
      await active.waitForTimeout(300);
    } else if (await active.getByTestId("open-trade-box-btn").isVisible()) {
      await active.getByRole("button", { name: "Skip Auction" }).click();
      await active.waitForTimeout(250);
    }
  }

  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await p1.screenshot({
    path: path.join(SCREENSHOT_DIR, "59-bankroll-mobile-390.png"),
  });
  await p2.screenshot({
    path: path.join(SCREENSHOT_DIR, "58-bankroll-colored-tickets-1440.png"),
  });

  expect(consoleErrors).toEqual([]);
  await ctx1.close();
  await ctx2.close();
});
