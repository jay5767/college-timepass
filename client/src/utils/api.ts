/// <reference types="vite/client" />

const rawServerUrl = (import.meta.env.VITE_SERVER_URL as string | undefined)?.trim() ?? "";

/** Base backend URL; empty string means same-origin (single-service deployment). */
export const SERVER_URL = rawServerUrl.replace(/\/+$/, "");

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return SERVER_URL ? `${SERVER_URL}${normalizedPath}` : normalizedPath;
}
