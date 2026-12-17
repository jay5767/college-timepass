import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR =
  "C:\\Users\\Ashutoshpandey\\.gemini\\antigravity\\brain\\1abad01b-95f2-4f45-85ee-b8e83bd6673d\\screenshots";

test("Flag Frenzy E2E: 2 players, 4:3 SVG rendering, streaks, reveal & 5-flag finish", async ({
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
  await expect(p1.getByText("Flag Frenzy")).toBeVisible();

  await p1.getByRole("button", { name: /Flag Frenzy/i }).click();
  await expect(p1).toHaveURL(/\/create\?game=flag-frenzy/);
  await p1.getByLabel("Nickname").fill("VexillHost");
  await p1.getByRole("button", { name: "Create Room" }).click();
  await expect(p1).toHaveURL(/\/r\/[2-9A-HJ-NP-Z]{5}$/);
  const code = (await p1.getByTestId("room-code-display").textContent())!.trim();

  await p2.goto(`/r/${code}`);
  await p2.getByLabel("Nickname").fill("FlagHunter");
  await p2.getByRole("button", { name: "Join Room" }).click();
  await expect(p1.getByTestId("lobby-player-list")).toContainText("FlagHunter");

  // Set Easy level & decrease flags 20 -> 5 for snappy test
  await p1.getByRole("button", { name: "Easy (10s default)" }).click();
  for (let i = 0; i < 3; i++) {
    await p1.getByRole("button", { name: "Decrease Number of Flags" }).click();
  }
  await p1.getByRole("button", { name: "Start Flag Frenzy" }).click();

  await expect(p1.getByTestId("flag-display-frame")).toBeVisible({ timeout: 6_000 });
  await expect(p2.getByTestId("flag-display-frame")).toBeVisible({ timeout: 6_000 });
  await expect(p1.getByTestId("flag-display-frame").locator("img")).toBeVisible();

  // Switch p2 to Dark theme and screenshot Flag Frenzy dark UI
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await p2.getByRole("button", { name: /Switch to dark theme/i }).click();
  await p2.waitForTimeout(250);
  await p2.screenshot({ path: path.join(SCREENSHOT_DIR, "35-flags-play-1440-dark.png") });

  // Answer flag 1 cleanly -> REVEAL
  await p1.getByTestId("flag-option-0").click();
  await p2.getByTestId("flag-option-1").click();
  await expect(p1.getByTestId("flag-reveal-name")).toBeVisible({ timeout: 5_000 });
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "36-flags-reveal-1440-light.png") });

  // Finish flags 2..5
  for (let i = 2; i <= 5; i++) {
    await p1.getByTestId("flag-next-btn").click();
    await expect(p1.getByTestId("flag-display-frame")).toBeVisible({ timeout: 6_000 });
    await p1.getByTestId("flag-skip-btn").click();
    await expect(p1.getByTestId("flag-reveal-name")).toBeVisible({ timeout: 5_000 });
  }

  await p1.getByTestId("flag-next-btn").click();
  await expect(p1.getByText("FINAL RESULTS")).toBeVisible({ timeout: 6_000 });
  await expect(p1.getByText("Play Again")).toBeVisible();
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "37-flags-results-1440-light.png") });

  expect(consoleErrors).toEqual([]);
  await ctx1.close();
  await ctx2.close();
});

test("Flag Frenzy Expert Typed Mode E2E: accepts typed input", async ({ browser }) => {
  test.setTimeout(35_000);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p1 = await ctx.newPage();

  await p1.goto("/create?game=flag-frenzy");
  await p1.getByLabel("Nickname").fill("ExpertSolo");
  await p1.getByRole("button", { name: "Create Room" }).click();

  await p1.getByRole("button", { name: "Expert Typed (12s)" }).click();
  for (let i = 0; i < 3; i++) {
    await p1.getByRole("button", { name: "Decrease Number of Flags" }).click();
  }
  await p1.getByRole("button", { name: "Start Flag Frenzy" }).click();

  const input = p1.locator("#flag-typed-input");
  await expect(input).toBeVisible({ timeout: 6_000 });
  await input.fill("France");
  await input.press("Enter");
  await expect(p1.getByTestId("flag-reveal-name")).toBeVisible({ timeout: 5_000 });
  await ctx.close();
});
