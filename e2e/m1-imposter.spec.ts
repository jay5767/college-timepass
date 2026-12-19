import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SCREENSHOT_DIR =
  "C:\\Users\\Ashutoshpandey\\.gemini\\antigravity\\brain\\1abad01b-95f2-4f45-85ee-b8e83bd6673d\\screenshots";

async function snap(page: Page, name: string) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${name}.png`), fullPage: false });
}

test("Imposter E2E: 2 full rounds across 3 browsers, Light/Dark & 1440/390 screenshots, secret isolation & Play Again", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const ctx1 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctx3 = await browser.newContext({ viewport: { width: 1440, height: 900 } });

  const p1 = await ctx1.newPage();
  const p2 = await ctx2.newPage();
  const p3 = await ctx3.newPage();
  const pages: { name: string; page: Page }[] = [
    { name: "Alice", page: p1 },
    { name: "Bob", page: p2 },
    { name: "Carol", page: p3 },
  ];

  const consoleErrors: string[] = [];
  for (const { page } of pages) {
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
  }

  // Home screenshots: Light 1440, Dark 1440, Dark 390
  await p1.goto("/");
  await snap(p1, "01-home-1440-light");
  await p1.getByRole("button", { name: /Switch to dark/i }).click();
  await snap(p1, "02-home-1440-dark");
  await p1.setViewportSize({ width: 390, height: 844 });
  await snap(p1, "03-home-390-dark");
  await p1.setViewportSize({ width: 1440, height: 900 });
  await p1.getByRole("button", { name: /Switch to light/i }).click();

  // Create Room with chosen avatar
  await p1.getByRole("button", { name: /Imposter/i }).click();
  await p1.getByRole("radio", { name: "Avatar: Sensei Panda" }).click();
  await snap(p1, "04-create-1440-light");
  await p1.getByLabel("Nickname").fill("Alice");
  await p1.getByRole("button", { name: "Create Room" }).click();
  await expect(p1).toHaveURL(/\/r\/[2-9A-HJ-NP-Z]{5}$/);
  const code = (await p1.getByTestId("room-code-display").textContent())!.trim();

  // Start button disabled below 3 players
  await expect(p1.getByRole("button", { name: "Start Imposter" })).toBeDisabled();
  await expect(p1.getByTestId("start-disabled-reason")).toContainText("Need at least 3");

  // Bob opens /r/CODE directly (Link flow) and picks Ninja avatar
  await p2.goto(`/r/${code}`);
  await p2.getByRole("radio", { name: "Avatar: Leaf Ninja" }).click();
  await snap(p2, "05-join-link-1440-light");
  await p2.getByLabel("Nickname").fill("Bob");
  await p2.getByRole("button", { name: "Join Room" }).click();
  await expect(p1.getByTestId("lobby-player-list")).toContainText("Bob");

  // Carol joins by typing lowercase code on Home and picks Six Eyes avatar
  await p3.goto("/");
  await p3.getByLabel("Join with code").fill(code.toLowerCase());
  await p3.getByLabel("Join with code").press("Enter");
  await p3.getByRole("radio", { name: "Avatar: Six Eyes" }).click();
  await p3.getByLabel("Nickname").fill("Carol");
  await p3.getByRole("button", { name: "Join Room" }).click();
  await expect(p1.getByTestId("lobby-player-list")).toContainText("Carol");

  // Lobby screenshots: Light 1440, Dark 1440, Dark 390
  await snap(p1, "06-lobby-1440-light");
  await p1.getByRole("button", { name: /Switch to dark/i }).click();
  await snap(p1, "07-lobby-1440-dark");
  await p1.setViewportSize({ width: 390, height: 844 });
  await snap(p1, "08-lobby-390-dark");
  await p1.setViewportSize({ width: 1440, height: 900 });
  await p1.getByRole("button", { name: /Switch to light/i }).click();

  // Set 2 rounds using stepper buttons (test 3 -> 2 -> 1 -> 2), select 2 clue passes & Sentence / Phrase clue format
  await p1.getByRole("button", { name: "Sentence / Phrase" }).click();
  await p1.getByRole("button", { name: "2", exact: true }).click();
  await p1.getByRole("button", { name: "Decrease Rounds" }).click();
  await p1.getByRole("button", { name: "Decrease Rounds" }).click();
  await expect(p1.locator('input[type="range"]').last()).toHaveValue("1");
  await p1.getByRole("button", { name: "Increase Rounds" }).click();
  await expect(p1.locator('input[type="range"]').last()).toHaveValue("2");

  // Start Imposter
  await expect(p1.getByRole("button", { name: "Start Imposter" })).toBeEnabled();
  await p1.getByRole("button", { name: "Start Imposter" }).click();

  for (let round = 1; round <= 2; round++) {
    let imposterIdx = -1;
    let secretWord = "";

    for (let i = 0; i < pages.length; i++) {
      const pg = pages[i].page;
      await expect(pg.getByRole("heading", { name: "Role Reveal" })).toBeVisible();
      await pg.getByRole("button", { name: "Reveal secret role card" }).click();
      const impVisible = await pg.getByTestId("imposter-role-display").isVisible();
      if (impVisible) {
        imposterIdx = i;
        await expect(pg.getByTestId("secret-word-display")).toHaveCount(0);
      } else {
        const w = (await pg.getByTestId("secret-word-display").textContent())!.trim();
        expect(w.length).toBeGreaterThan(0);
        secretWord = w;
      }
    }
    expect(imposterIdx).toBeGreaterThanOrEqual(0);
    if (round === 1) {
      await p1.waitForTimeout(450);
      await snap(p1, "09-role-reveal-1440-light");
      await pages[imposterIdx].page.waitForTimeout(450);
      await snap(pages[imposterIdx].page, "09b-imposter-breach-1440-light");
      // Mid-game refresh on Player 2 rejoins seat cleanly
      await p2.reload();
      await expect(p2.getByRole("heading", { name: "Role Reveal" })).toBeVisible();
    }

    for (const item of pages) {
      await item.page.getByRole("button", { name: "I've seen it" }).click();
    }

    // Clues phase: 2 passes * 3 players = 6 turns (sentence clues)
    for (const item of pages) {
      await expect(item.page.getByRole("heading", { name: "Evidence Clues" })).toBeVisible();
    }
    if (round === 1) await snap(p1, "10-clues-1440-light");

    const sampleClues =
      round === 1
        ? [
            "Seen in sunny places often",
            "Reminds me of weekend trips",
            "Very popular across generations",
            "Goes well with evening snacks",
            "Easy to spot in a crowd",
            "Everyone recognizes this fast",
          ]
        : [
            "Classic staple in daily life",
            "Brings back fond childhood memories",
            "Found almost everywhere around town",
            "Simple yet iconic in style",
            "Always sparks friendly debates",
            "Hard to miss at celebrations",
          ];

    for (let turn = 0; turn < 6; turn++) {
      for (const item of pages) {
        await expect(item.page.getByText(`Evidence Board (${turn})`)).toBeVisible();
      }
      let submitted = false;
      for (const item of pages) {
        const input = item.page.getByLabel("Sentence clue");
        if (await input.isVisible()) {
          await input.fill(sampleClues[turn]);
          await item.page.getByRole("button", { name: "Submit Clue" }).click();
          submitted = true;
          break;
        }
      }
      expect(submitted).toBe(true);
    }

    // Discussion phase + in-game bottom live chat
    await expect(p1.getByRole("heading", { name: "Table Debate", exact: true })).toBeVisible();
    await expect(p1.getByRole("button", { name: /Ready to Vote/i })).toHaveCount(0);
    if (round === 1) {
      await p2.getByLabel("Game chat message").fill("Check that last clue!");
      await p2.getByRole("button", { name: "Send" }).click();
      await expect(p1.getByTestId("live-game-chat-list")).toContainText("Check that last clue!");
      await p1.getByRole("button", { name: /Switch to dark/i }).click();
      await snap(p1, "11-discussion-1440-dark");
      await p1.getByRole("button", { name: /Switch to light/i }).click();
    }
    await p1.getByRole("button", { name: "Start Voting" }).click();

    // Voting phase
    await expect(p1.getByRole("heading", { name: "Secret Ballot" })).toBeVisible();
    if (round === 1) await snap(p1, "12-voting-1440-light");

    const imposterName = pages[imposterIdx].name;
    const crewFallbackName = pages[(imposterIdx + 1) % 3].name;

    for (let i = 0; i < pages.length; i++) {
      const pg = pages[i].page;
      const targetName = i === imposterIdx ? crewFallbackName : imposterName;
      await pg.getByRole("button", { name: targetName, exact: true }).click();
      await pg.getByRole("button", { name: "Lock Vote" }).click();
    }

    // Vote Reveal -> Imposter Last Chance
    await expect(p1.getByRole("heading", { name: "Ballot Reveal" })).toBeVisible();
    if (round === 1) {
      await p1.waitForTimeout(900);
      await snap(p1, "12b-vote-reveal-1440-light");
    }
    await expect(p1.getByRole("heading", { name: "Imposter Last Chance" })).toBeVisible({
      timeout: 10_000,
    });
    if (round === 1) {
      await p1.waitForTimeout(350);
      await snap(p1, "12c-imposter-caught-1440-light");
    }

    const impPage = pages[imposterIdx].page;
    await impPage.getByPlaceholder("Type the secret word...").fill("wrongguess");
    await impPage.getByRole("button", { name: "Submit Final Guess" }).click();

    // Round Results -> Next Round / Final Results
    await expect(p1.getByRole("heading", { name: "Case Closed" })).toBeVisible();
    await expect(p1.getByText(`Secret Word: ${secretWord}`)).toBeVisible();
    if (round === 1) {
      await snap(p1, "13-round-result-1440-light");
      await p1.getByRole("button", { name: "Next Round" }).click();
    } else {
      await p1.getByRole("button", { name: "Show Final Results" }).click();
    }
  }

  await expect(p1.getByText(/Final Results/i)).toBeVisible();
  await snap(p1, "14-final-results-1440-light");

  // Play Again works cleanly
  await p1.getByRole("button", { name: "Play Again" }).click();
  await expect(p1.getByRole("heading", { name: "Role Reveal" })).toBeVisible();

  // About page check
  await p1.goto("/about");
  await snap(p1, "15-about-1440-light");
  await p1.setViewportSize({ width: 390, height: 844 });
  await snap(p1, "16-about-390-light");

  expect(consoleErrors).toEqual([]);

  await ctx1.close();
  await ctx2.close();
  await ctx3.close();
});
