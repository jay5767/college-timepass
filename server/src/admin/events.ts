import { EventEmitter } from "node:events";

const adminBus = new EventEmitter();
adminBus.setMaxListeners(100);

export function emitAdminUpdate(scope = "all"): void {
  adminBus.emit("update", scope);
}

export function onAdminUpdate(listener: (scope: string) => void): () => void {
  adminBus.on("update", listener);
  return () => {
    adminBus.off("update", listener);
  };
}
