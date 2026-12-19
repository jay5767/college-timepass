import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR =
  "C:\\Users\\Ashutoshpandey\\.gemini\\antigravity\\brain\\1abad01b-95f2-4f45-85ee-b8e83bd6673d\\screenshots";

const SAMPLE_SELFIE_PATH = path.resolve(
  process.cwd(),
  "client/public/about/ashutosh.jpg"
);

test("Anime Avatar Collection categories, unique animations, and live Self-Photo upload across players", async ({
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

  // Host opens Create Room for Dots & Boxes, filters by Cool category, then uploads own Self Photo
  await p1.goto("/create?game=dots-and-boxes");
  await expect(p1.getByText("Anime Avatar Collection")).toBeVisible();

  await p1.getByRole("button", { name: "Cool", exact: true }).click();
  await expect(p1.getByRole("radio", { name: "Avatar: Six Eyes" })).toBeVisible();
  await p1.getByRole("button", { name: "Chibi", exact: true }).click();
  await expect(p1.getByRole("radio", { name: "Avatar: Bamboo Girl" })).toBeVisible();

  // Upload real photo as self-avatar
  await p1.getByTestId("self-avatar-file-input").setInputFiles(SAMPLE_SELFIE_PATH);
  await expect(p1.getByText("Active — visible live to everyone")).toBeVisible({ timeout: 5_000 });

  await p1.getByLabel("Nickname").fill("AshHost");

  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await p1.screenshot({ path: path.join(SCREENSHOT_DIR, "55-anime-picker-mobile-390.png") });

  await p1.getByRole("button", { name: "Create Room" }).click();
  await expect(p1).toHaveURL(/\/r\/[2-9A-HJ-NP-Z]{5}$/);
  const code = (await p1.getByTestId("room-code-display").textContent())!.trim();

  // Guest opens invite link, picks anime avatar Six Eyes, joins room
  await p2.goto(`/r/${code}`);
  await expect(p2.getByText("Anime Avatar Collection")).toBeVisible();
  await p2.getByRole("radio", { name: "Avatar: Six Eyes" }).click();
  await p2.getByLabel("Nickname").fill("GojoGuest");
  await p2.screenshot({ path: path.join(SCREENSHOT_DIR, "56-anime-picker-desktop-1440.png") });
  await p2.getByRole("button", { name: "Join Room" }).click();

  // Verify Guest sees Host's uploaded custom photo img live in the lobby player list
  const p2LobbyPlayers = p2.getByTestId("lobby-player-list");
  await expect(p2LobbyPlayers).toContainText("AshHost");
  await expect(p2LobbyPlayers.locator('img[src^="data:image/"]')).toHaveCount(1);

  // Guest opens inline lobby Avatar switcher and switches live to Straw Cap
  await p2.getByRole("button", { name: "Avatar", exact: true }).click();
  await p2.getByRole("radio", { name: "Avatar: Straw Cap" }).click();

  await p2.screenshot({ path: path.join(SCREENSHOT_DIR, "57-lobby-anime-selfphoto-1440.png") });

  expect(consoleErrors).toEqual([]);
  await ctx1.close();
  await ctx2.close();
});
