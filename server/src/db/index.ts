import { MemoryDataStore } from "./memoryStore.js";
import { PgDataStore } from "./pgStore.js";
import type { IDataStore } from "./types.js";

export * from "./types.js";
export { MemoryDataStore } from "./memoryStore.js";
export { PgDataStore } from "./pgStore.js";

export function createDataStore(): IDataStore {
  const dbUrl = process.env.DATABASE_URL?.trim();
  if (dbUrl) {
    return new PgDataStore(dbUrl);
  }
  return new MemoryDataStore();
}
