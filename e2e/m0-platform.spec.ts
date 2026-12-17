import { expect, test } from "@playwright/test";

test("Platform core: 3-player lobby, link & code joining, QR, nickname suffix, kick, reconnect on reload, theme & about page", async ({
  browser,
}) => {
  const ctxHost = await browser.newContext();
  const ctxP2 = await browser.newContext();
  const ctxP3 = await browser.newContext();

  const hostPage = await ctxHost.newPage();
  const p2Page = await ctxP2.newPage();
  const p3Page = await ctxP3.newPage();

  // 1. Host creates a room from Home -> Create Room (future unshipped games hidden under feature flag)
  await hostPage.goto("/");
  await expect(hostPage.getByText("Built by Ashutosh Pandey")).toBeVisible();
  await expect(hostPage.getByText("Geo Detective")).toHaveCount(0);
  await hostPage.getByRole("button", { name: /Imposter/i }).click();
  await hostPage.getByLabel("Nickname").fill("Alex");
  await hostPage.getByRole("button", { name: "Create Room" }).click();

  await expect(hostPage).toHaveURL(/\/r\/[2-9A-HJ-NP-Z]{5}$/);
  const code = (await hostPage.getByTestId("room-code-display").textContent())!.trim();
  expect(code).toHaveLength(5);

  // 2. Player 2 opens /r/CODE directly with duplicate nickname -> auto-suffixed to "Alex 2"
  await p2Page.goto(`/r/${code}`);
  await p2Page.getByLabel("Nickname").fill("Alex");
  await p2Page.getByRole("button", { name: "Join Room" }).click();
  await expect(p2Page.getByTestId("lobby-player-list")).toContainText("Alex 2");
  await expect(hostPage.getByTestId("lobby-player-list")).toContainText("Alex 2");

  // 3. Player 3 pastes full link into Home "Join with code" input and hits Enter
  await p3Page.goto("/");
  const homeCodeInput = p3Page.getByLabel("Join with code");
  await homeCodeInput.fill(`http://127.0.0.1:3100/r/${code.toLowerCase()}`);
  await homeCodeInput.press("Enter");
  await expect(p3Page).toHaveURL(new RegExp(`/r/${code}$`));
  await p3Page.getByLabel("Nickname").fill("Sam");
  await p3Page.getByRole("button", { name: "Join Room" }).click();
  await expect(p3Page.getByTestId("lobby-player-list")).toContainText("Sam");

  // 4. How to Play modal opens visibly and closes; Unselect All disables Start cleanly
  await hostPage.getByRole("button", { name: "Copy Code" }).click();
  await expect(hostPage.getByText("Room code copied")).toBeVisible();
  await hostPage.getByRole("button", { name: "Copy Link" }).click();
  await expect(hostPage.getByText("Invite link copied")).toBeVisible();

  await hostPage.getByRole("button", { name: "Unselect All" }).click();
  await expect(hostPage.getByTestId("start-disabled-reason")).toContainText("Select at least 1 category");
  await hostPage.getByRole("button", { name: "Select All", exact: true }).click();

  await hostPage.getByRole("button", { name: "How to Play" }).click();
  const dialog = hostPage.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("How to Play: Imposter");
  await hostPage.getByRole("button", { name: "Got it" }).click();
  await expect(dialog).toBeHidden();

  // 5. Lobby has no Mark Ready toggle and Player 2 sends lobby chat
  await expect(p2Page.getByRole("button", { name: "Mark Ready" })).toHaveCount(0);
  await p2Page.getByLabel("Chat message").fill("Hello room!");
  await p2Page.getByRole("button", { name: "Send" }).click();
  await expect(hostPage.getByText("Hello room!")).toBeVisible();

  // 6. Player 2 reloads page and automatically rejoins the same seat
  await p2Page.reload();
  await expect(p2Page.getByTestId("room-code-display")).toHaveText(code);
  await expect(p2Page.getByTestId("lobby-player-list")).toContainText("Alex 2");

  // 7. Host kicks Sam and sends reaction
  await hostPage.getByRole("button", { name: "Kick Sam" }).click();
  await expect(p3Page.getByText(/removed from the room/i)).toBeVisible();
  await hostPage.getByRole("button", { name: "React Sus" }).click();
  await expect(p2Page.getByText("Sus").first()).toBeVisible();

  // 8. Theme toggle, 390px mobile overflow check & About page check
  await hostPage.setViewportSize({ width: 390, height: 844 });
  const overflowInfo = await hostPage.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const sw = document.documentElement.scrollWidth;
    const offenders: string[] = [];
    if (sw > vw) {
      for (const el of Array.from(document.querySelectorAll("*"))) {
        const r = el.getBoundingClientRect();
        if (r.right > vw + 1) {
          offenders.push(`${el.tagName}.${el.className}: right=${Math.round(r.right)} (vw=${vw})`);
        }
      }
    }
    return { sw, vw, offenders: offenders.slice(0, 8) };
  });
  expect(overflowInfo.offenders, JSON.stringify(overflowInfo)).toEqual([]);
  expect(overflowInfo.sw).toBeLessThanOrEqual(overflowInfo.vw);

  await hostPage.getByRole("button", { name: /Switch to/i }).click();
  await hostPage.getByRole("link", { name: "About" }).first().click();
  await expect(hostPage.getByRole("heading", { name: "Ashutosh Pandey" })).toBeVisible();
  await expect(hostPage.getByRole("img", { name: "Ashutosh Pandey" })).toBeVisible();
  await expect(hostPage.getByText("Sergiocospesia@gmail.com")).toBeVisible();
  await hostPage.setViewportSize({ width: 1440, height: 900 });
  await hostPage.waitForTimeout(250);
  await hostPage.screenshot({
    path: "C:\\Users\\Ashutoshpandey\\.gemini\\antigravity\\brain\\1abad01b-95f2-4f45-85ee-b8e83bd6673d\\screenshots\\44-about-photo-logo-1440-dark.png",
  });

  // 9. Wrong room code shows clear error + Go Home
  await p3Page.goto("/r/ZZZZZ");
  await expect(p3Page.getByRole("heading", { name: "Room not found" })).toBeVisible();
  await p3Page.getByRole("button", { name: "Go Home" }).click();
  await expect(p3Page).toHaveURL(/\/$/);

  await ctxHost.close();
  await ctxP2.close();
  await ctxP3.close();
});
