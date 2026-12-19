import { describe, expect, it } from "vitest";
import {
  ALLOWED_REACTIONS,
  SITE_CONFIG,
  extractRoomCode,
  generateRoomCode,
  getInitials,
  isValidRoomCode,
  makeUniqueNickname,
  reactionSchema,
  sanitizeNickname,
} from "../index.js";

describe("shared utils", () => {
  it("generates 5-char unambiguous room codes without 0/O/1/I/L", () => {
    const existing = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const code = generateRoomCode(existing);
      expect(code).toHaveLength(SITE_CONFIG.roomCodeLength);
      expect(code).not.toMatch(/[0O1IL]/);
      expect(isValidRoomCode(code)).toBe(true);
      existing.add(code);
    }
  });

  it("sanitizes nicknames and rejects profanity or invalid lengths", () => {
    expect(sanitizeNickname("  A  ")).toEqual({
      ok: false,
      error: expect.stringContaining("at least 2"),
    });
    expect(sanitizeNickname("  Ashutosh   Pandey  ")).toEqual({
      ok: true,
      nickname: "Ashutosh Pandey",
    });
    expect(sanitizeNickname("ThisNameIsWayTooLongForRoom")).toEqual({
      ok: false,
      error: expect.stringContaining("exceed 16"),
    });
    expect(sanitizeNickname("badword shit")).toEqual({
      ok: false,
      error: expect.stringContaining("friendlier"),
    });
  });

  it("auto-suffixes duplicate nicknames within 16 characters", () => {
    expect(makeUniqueNickname("Alex", ["Alex"])).toBe("Alex 2");
    expect(makeUniqueNickname("Alex", ["alex", "Alex 2"])).toBe("Alex 3");
    const longUnique = makeUniqueNickname("VeryLongNickname", ["VeryLongNickname"]);
    expect(longUnique.length).toBeLessThanOrEqual(16);
    expect(longUnique).toBe("VeryLongNickna 2");
  });

  it("computes initials for monochrome avatar", () => {
    expect(getInitials("Ashutosh Pandey")).toBe("AP");
    expect(getInitials("Riya")).toBe("RI");
  });

  it("extracts room code from raw input or full invite URL", () => {
    expect(extractRoomCode("kq7m2")).toBe("KQ7M2");
    expect(extractRoomCode("https://example.com/r/kq7m2")).toBe("KQ7M2");
    expect(extractRoomCode("http://localhost:3001/r/KQ7M2?x=1")).toBe("KQ7M2");
    expect(extractRoomCode("invalid")).toBeNull();
  });

  it("validates all allowed quick-comment reactions", () => {
    for (const label of ["Sus", "GG", "LUL", "Loser", "Clutch", "RIP", "Cap", "GOAT", "Cooked", "W", "L"]) {
      expect(ALLOWED_REACTIONS).toContain(label);
      expect(reactionSchema.safeParse({ emoji: label }).success).toBe(true);
    }
    expect(reactionSchema.safeParse({ emoji: "NotAllowedReaction" }).success).toBe(false);
  });
});
