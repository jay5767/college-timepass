import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

export type HapticKind =
  | "tap"
  | "tick"
  | "piece"
  | "dice"
  | "notify"
  | "success"
  | "error"
  | "heavy";

const HAPTICS_KEY = "ctp-haptics";

export function isStandaloneApp(): boolean {
  if (typeof window === "undefined") return false;
  if (Capacitor.isNativePlatform()) return true;
  if (typeof navigator !== "undefined" && navigator.userAgent.includes("CollegeTimePassDesktop")) {
    return true;
  }
  if (window.matchMedia?.("(display-mode: standalone)").matches) {
    return true;
  }
  return false;
}

export function isHapticsEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(HAPTICS_KEY) !== "off";
}

export function setHapticsEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(HAPTICS_KEY, enabled ? "on" : "off");
}

const WEB_PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 10,
  tick: 8,
  piece: 9,
  dice: [14, 24, 18],
  notify: [12, 20, 12],
  success: [14, 28, 22],
  error: [32, 25, 32],
  heavy: 28,
};

export function triggerHaptic(kind: HapticKind): void {
  if (!isHapticsEnabled() || typeof window === "undefined") return;

  if (Capacitor.isNativePlatform()) {
    switch (kind) {
      case "tap":
      case "tick":
      case "piece":
        void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
        return;
      case "dice":
      case "notify":
        void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
        return;
      case "heavy":
        void Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {});
        return;
      case "success":
        void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
        return;
      case "error":
        void Haptics.notification({ type: NotificationType.Error }).catch(() => {});
        return;
    }
  }

  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(WEB_PATTERNS[kind]);
    } catch {
      // ignore unsupported devices
    }
  }
}
