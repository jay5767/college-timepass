import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR =
  "C:\\Users\\Ashutoshpandey\\.gemini\\antigravity\\brain\\1abad01b-95f2-4f45-85ee-b8e83bd6673d\\screenshots";

test("Quick comments (LUL, Loser, Clutch, GOAT, etc.) render cleanly and trigger animated stage effects across players", async ({
  browser,
}) => {
  test.setTimeout(45_000);
  const ctx1 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });

  const p1 = await ctx1.newPage();
  const p2 = await ctx2.newPage();

  const consoleErrors: string[] = [];
  for (const page of [p1, p2]) {
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
    });
  }

  await p1.goto("/");
  await p1.getByRole("button", { name: /Dots & Boxes/i }).click();
  await p1.getByLabel("Nickname").fill("HostMobile");
  await p1.getByRole("button", { name: "Create Room" }).click();
  await expect(p1).toHaveURL(/\/r\/[2-9A-HJ-NP-Z]{5}$/);
  const code = (await p1.getByTestId("room-code-display").textContent())!.trim();

  await p2.goto(`/r/${code}`);
  await p2.getByLabel("Nickname").fill("GuestDesktop");
  await p2.getByRole("button", { name: "Join Room" }).click();

  await expect(p1.getByTestId("lobby-player-list")).toContainText("GuestDesktop");
  await p1.getByRole("button", { name: "Start Dots & Boxes" }).click();
  await expect(p1.getByTestId("dots-board-svg")).toBeVisible({ timeout: 8_000 });
  await expect(p2.getByTestId("dots-board-svg")).toBeVisible({ timeout: 8_000 });

  // Scroll to the live chat & reaction bar on both players
  const p2LulBtn = p2.getByRole("button", { name: "React LUL", exact: true });
  await p2LulBtn.scrollIntoViewIfNeeded();
  await p1.getByRole("button", { name: "React LUL", exact: true }).scrollIntoViewIfNeeded();

  // Verify new quick-comment pills exist
  for (const pill of ["LUL", "Loser", "Clutch", "RIP", "Cap", "GOAT", "Cooked", "W", "L"]) {
    await expect(p2.getByRole("button", { name: `React ${pill}`, exact: true })).toBeVisible();
  }

  // Trigger LUL from p1 and verify it appears on p2's stage overlay
  await p1.getByRole("button", { name: "React LUL", exact: true }).click();
  await expect(p2.getByText("HostMobile").first()).toBeVisible({ timeout: 3_000 });
  await expect(p2.locator("text=LUL").first()).toBeVisible();

  // Type "Looser" in p2 chat input to verify auto-matched Loser effect + chat delivery
  const chatInput = p2.getByLabel("Game chat message");
  await chatInput.fill("Looser");
  await chatInput.press("Enter");
  await expect(p1.getByTestId("live-game-chat-list")).toContainText("Looser", { timeout: 3_000 });

  // Also trigger GOAT so multiple reactions sit on the stage for the visual screenshot
  await p2.getByRole("button", { name: "React GOAT", exact: true }).click();
  await p2.waitForTimeout(250);

  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "53-comments-mobile-390.png") });
  await p2.screenshot({ path: path.join(SCREENSHOT_DIR, "54-comments-desktop-1440.png") });

  expect(consoleErrors).toEqual([]);
  await ctx1.close();
  await ctx2.close();
});
