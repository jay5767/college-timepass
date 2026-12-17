import { SITE_CONFIG } from "@ctp/shared";
import type { IRoomStore, RoomRecord } from "./IRoomStore.js";

export class MemoryRoomStore implements IRoomStore {
  private readonly rooms = new Map<string, RoomRecord>();

  get(code: string): RoomRecord | undefined {
    return this.rooms.get(code);
  }

  set(code: string, room: RoomRecord): void {
    this.rooms.set(code, room);
  }

  delete(code: string): void {
    this.rooms.delete(code);
  }

  has(code: string): boolean {
    return this.rooms.has(code);
  }

  codes(): Set<string> {
    return new Set(this.rooms.keys());
  }

  all(): RoomRecord[] {
    return Array.from(this.rooms.values());
  }

  purgeExpired(now: number = Date.now(), ttlMs: number = SITE_CONFIG.roomTtlMs): string[] {
    const removed: string[] = [];
    for (const [code, room] of this.rooms.entries()) {
      if (now - room.lastActivityAt >= ttlMs) {
        this.rooms.delete(code);
        removed.push(code);
      }
    }
    return removed;
  }
}
