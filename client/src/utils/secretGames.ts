export const LOCKED_GAME_IDS = new Set(["football", "tennis"]);

let secretGamesUnlocked = false;

export function isSecretGamesUnlocked(): boolean {
  return secretGamesUnlocked;
}

export function unlockSecretGames(password: string): boolean {
  if (password.trim().toUpperCase() === "ASHUTOSH") {
    secretGamesUnlocked = true;
    return true;
  }
  return false;
}

export function lockSecretGames(): void {
  secretGamesUnlocked = false;
}
