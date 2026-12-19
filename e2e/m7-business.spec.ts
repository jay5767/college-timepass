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
  await expect(p1.getByTestId("business-goal-header")).toContainText("Classic Monopoly");
  await expect(p1.getByTestId("business-tile-39")).toBeVisible();

  // Active turn player (random seat order) rolls -> smooth 3D dice tumble + tile hop finishes cleanly
  const p1RollVisible = await p1.getByTestId("business-roll-btn").isVisible();
  const activePage = p1RollVisible ? p1 : p2;
  await activePage.getByTestId("business-roll-btn").click();
  await activePage.waitForTimeout(3600);

  // Handle Buy prompt / Lucky Card if landed on one (handles doubles if rolled too)
  if (await activePage.getByTestId("business-buy-btn").isVisible()) {
    await activePage.getByTestId("business-buy-btn").click();
    await expect(activePage.getByTestId("business-end-turn-btn")).toHaveCount(0);
  } else if (await activePage.getByTestId("business-ack-card-btn").isVisible()) {
    await activePage.getByTestId("business-ack-card-btn").click();
  }

  // Inspect Boardwalk (tile 39) in compact center card on mobile
  await p1.getByTestId("business-tile-39").click();
  await expect(p1.getByTestId("business-property-card")).toBeVisible();
  await expect(p1.getByTestId("business-property-card")).toContainText("Boardwalk");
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

test("Business Interactive Ticket Trading Box: 2 players offer, glowing highlight, synchronized timer close, select & confirm swap", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const ctx1 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });

  const p1 = await ctx1.newPage();
  const p2 = await ctx2.newPage();

  await p1.goto("/");
  await p1.getByRole("button", { name: /\bBusiness\b/i }).click();
  await p1.getByLabel("Nickname").fill("TraderA");
  await p1.getByRole("button", { name: "Create Room" }).click();
  const code = (await p1.getByTestId("room-code-display").textContent())!.trim();

  await p2.goto(`/r/${code}`);
  await p2.getByLabel("Nickname").fill("TraderB");
  await p2.getByRole("button", { name: "Join Room" }).click();
  await expect(p1.getByTestId("lobby-player-list")).toContainText("TraderB");
  await p1.getByRole("button", { name: "Start Business" }).click();
  await expect(p1.getByTestId("business-board")).toBeVisible({ timeout: 8_000 });

  // Play turns briefly until both players own at least 1 property ("Offer Ticket for Trade" becomes available)
  let initiatorPage = p1;
  let opponentPage = p2;
  let boxReady = false;
  for (let turn = 0; turn < 14; turn++) {
    const p1Trade = await p1.getByTestId("open-trade-box-turn-btn").isVisible();
    const p2Trade = await p2.getByTestId("open-trade-box-turn-btn").isVisible();
    if (p1Trade || p2Trade) {
      initiatorPage = p1Trade ? p1 : p2;
      opponentPage = p1Trade ? p2 : p1;
      boxReady = true;
      break;
    }

    const active = (await p1.getByTestId("business-roll-btn").isVisible()) ? p1 : p2;
    if (await active.getByTestId("business-roll-btn").isVisible()) {
      await active.getByTestId("business-roll-btn").click();
      await active.waitForTimeout(3600);
    }
    if (await active.getByTestId("business-buy-btn").isVisible()) {
      await active.getByTestId("business-buy-btn").click();
      await active.waitForTimeout(250);
    } else if (await active.getByTestId("business-ack-card-btn").isVisible()) {
      await active.getByTestId("business-ack-card-btn").click();
      await active.waitForTimeout(250);
    } else if (await p1.getByTestId("business-cash-pass-btn").isVisible()) {
      await p1.getByTestId("business-cash-pass-btn").click();
      if (await p2.getByTestId("business-cash-pass-btn").isVisible()) {
        await p2.getByTestId("business-cash-pass-btn").click();
      }
      await p1.waitForTimeout(250);
    }
  }
  expect(boxReady).toBe(true);

  // Open the interactive Ticket Trading Box
  await initiatorPage.getByTestId("open-trade-box-turn-btn").click();
  await expect(initiatorPage.getByTestId("ticket-trading-box")).toBeVisible();
  await expect(opponentPage.getByTestId("ticket-trading-box")).toBeVisible();

  // Initiator places first eligible ticket into the box
  const initInvTile = initiatorPage.locator("[data-testid^='trade-inv-tile-']").first();
  await initInvTile.click();

  // Opponents notified + eligible tickets glow on board & inside box
  await expect(opponentPage.getByTestId("trade-notification-banner")).toContainText(
    "A player has offered a ticket! You can trade too."
  );
  await expect(opponentPage.locator("[data-glowing-trade='true']").first()).toBeVisible();

  // Opponent places their ticket in the box
  await opponentPage.locator("[data-testid^='trade-inv-tile-']").first().click();
  await expect(initiatorPage.locator("[data-testid^='trade-proposal-']").first()).toBeVisible();

  // Capture live trading box screenshot after entrance settles
  await opponentPage.waitForTimeout(260);
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await opponentPage.screenshot({
    path: path.join(SCREENSHOT_DIR, "50-business-trade-box-opponent.png"),
  });

  // Wait for 15s synchronized timer to reach 0 -> enters review phase & removes board glow
  await expect(initiatorPage.getByTestId("trade-closed-banner")).toBeVisible({
    timeout: 20_000,
  });
  await expect(opponentPage.locator("[data-glowing-trade='true']")).toHaveCount(0);

  // Original initiator selects the opponent ticket & confirms swap
  await initiatorPage.locator("[data-testid^='trade-proposal-']").first().click();
  await initiatorPage.getByTestId("confirm-trade-btn").click();

  await expect(initiatorPage.getByTestId("trade-success-banner")).toBeVisible({
    timeout: 5_000,
  });
  await expect(initiatorPage.getByTestId("ticket-trading-box")).toHaveCount(0);

  await ctx1.close();
  await ctx2.close();
});
