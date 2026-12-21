import { useCallback, useEffect, useRef, useState } from "react";

export interface FootballInputPayload {
  moveX: number;
  moveY: number;
  kickPower?: number;
  triggerPower?: boolean;
}

interface UseFootballInputOptions {
  enabled: boolean;
  onSendInput: (payload: FootballInputPayload) => void;
}

export interface TouchJoystickState {
  active: boolean;
  baseX: number;
  baseY: number;
  knobX: number;
  knobY: number;
}

const MAX_CHARGE_MS = 650;
const JOYSTICK_RADIUS = 46;

export function useFootballInput({ enabled, onSendInput }: UseFootballInputOptions) {
  const keysRef = useRef<Set<string>>(new Set());
  const touchMoveRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const joystickTouchIdRef = useRef<number | null>(null);
  const joystickOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const chargeStartRef = useRef<number | null>(null);
  const [kickCharge, setKickCharge] = useState(0);
  const [joystickUI, setJoystickUI] = useState<TouchJoystickState>({
    active: false,
    baseX: 0,
    baseY: 0,
    knobX: 0,
    knobY: 0,
  });

  const lastSentRef = useRef<{ x: number; y: number; at: number }>({ x: 0, y: 0, at: 0 });

  const computeMoveVector = useCallback(() => {
    const k = keysRef.current;
    let kx = 0;
    let ky = 0;
    if (k.has("KeyA") || k.has("ArrowLeft")) kx -= 1;
    if (k.has("KeyD") || k.has("ArrowRight")) kx += 1;
    if (k.has("KeyW") || k.has("ArrowUp")) ky -= 1;
    if (k.has("KeyS") || k.has("ArrowDown")) ky += 1;

    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky);
      return { x: kx / len, y: ky / len };
    }
    return touchMoveRef.current;
  }, []);

  const flushMove = useCallback(
    (force = false) => {
      if (!enabled) return;
      const { x, y } = computeMoveVector();
      const now = performance.now();
      const prev = lastSentRef.current;
      const changed = Math.abs(x - prev.x) > 0.04 || Math.abs(y - prev.y) > 0.04;
      if (force || changed || (now - prev.at >= 45 && (x !== 0 || y !== 0))) {
        lastSentRef.current = { x, y, at: now };
        onSendInput({ moveX: x, moveY: y });
      }
    },
    [computeMoveVector, enabled, onSendInput]
  );

  const beginKickCharge = useCallback(() => {
    if (!enabled) return;
    if (chargeStartRef.current === null) {
      chargeStartRef.current = performance.now();
    }
  }, [enabled]);

  const releaseKickCharge = useCallback(() => {
    if (!enabled || chargeStartRef.current === null) {
      chargeStartRef.current = null;
      setKickCharge(0);
      return;
    }
    const elapsed = performance.now() - chargeStartRef.current;
    chargeStartRef.current = null;
    setKickCharge(0);
    const power = Math.min(1, Math.max(0.2, elapsed / MAX_CHARGE_MS));
    const { x, y } = computeMoveVector();
    onSendInput({ moveX: x, moveY: y, kickPower: power });
  }, [computeMoveVector, enabled, onSendInput]);

  const triggerPowerUp = useCallback(() => {
    if (!enabled) return;
    const { x, y } = computeMoveVector();
    onSendInput({ moveX: x, moveY: y, triggerPower: true });
  }, [computeMoveVector, enabled, onSendInput]);

  // Charge meter animation + periodic input heartbeat
  useEffect(() => {
    if (!enabled) {
      keysRef.current.clear();
      chargeStartRef.current = null;
      setKickCharge(0);
      return;
    }

    let rafId = 0;
    const loop = () => {
      if (chargeStartRef.current !== null) {
        const pct = Math.min(1, (performance.now() - chargeStartRef.current) / MAX_CHARGE_MS);
        setKickCharge(pct);
      }
      flushMove(false);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [enabled, flushMove]);

  // Keyboard bindings: WASD / Arrows, Space kick, Shift / Q power
  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (
        ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(
          e.code
        )
      ) {
        e.preventDefault();
        if (!keysRef.current.has(e.code)) {
          keysRef.current.add(e.code);
          flushMove(true);
        }
      } else if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat) beginKickCharge();
      } else if (e.code === "ShiftLeft" || e.code === "ShiftRight" || e.code === "KeyQ") {
        e.preventDefault();
        if (!e.repeat) triggerPowerUp();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (keysRef.current.has(e.code)) {
        keysRef.current.delete(e.code);
        flushMove(true);
      }
      if (e.code === "Space") {
        e.preventDefault();
        releaseKickCharge();
      }
    };

    const onBlur = () => {
      keysRef.current.clear();
      touchMoveRef.current = { x: 0, y: 0 };
      chargeStartRef.current = null;
      setKickCharge(0);
      flushMove(true);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [beginKickCharge, enabled, flushMove, releaseKickCharge, triggerPowerUp]);

  // Multi-touch joystick handlers for left-side touch zone
  const onJoystickTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (!enabled || joystickTouchIdRef.current !== null) return;
      const touch = e.changedTouches[0];
      if (!touch) return;
      joystickTouchIdRef.current = touch.identifier;
      joystickOriginRef.current = { x: touch.clientX, y: touch.clientY };
      touchMoveRef.current = { x: 0, y: 0 };
      setJoystickUI({
        active: true,
        baseX: touch.clientX,
        baseY: touch.clientY,
        knobX: touch.clientX,
        knobY: touch.clientY,
      });
    },
    [enabled]
  );

  const onJoystickTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (joystickTouchIdRef.current === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];
        if (touch && touch.identifier === joystickTouchIdRef.current) {
          const ox = joystickOriginRef.current.x;
          const oy = joystickOriginRef.current.y;
          const dx = touch.clientX - ox;
          const dy = touch.clientY - oy;
          const dist = Math.hypot(dx, dy);
          const clamped = Math.min(JOYSTICK_RADIUS, dist);
          const angle = Math.atan2(dy, dx);
          const kx = ox + Math.cos(angle) * clamped;
          const ky = oy + Math.sin(angle) * clamped;
          const norm = clamped / JOYSTICK_RADIUS;
          touchMoveRef.current =
            dist < 4 ? { x: 0, y: 0 } : { x: Math.cos(angle) * norm, y: Math.sin(angle) * norm };
          setJoystickUI({
            active: true,
            baseX: ox,
            baseY: oy,
            knobX: kx,
            knobY: ky,
          });
          flushMove(true);
          break;
        }
      }
    },
    [flushMove]
  );

  const onJoystickTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (joystickTouchIdRef.current === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];
        if (touch && touch.identifier === joystickTouchIdRef.current) {
          joystickTouchIdRef.current = null;
          touchMoveRef.current = { x: 0, y: 0 };
          setJoystickUI((prev) => ({ ...prev, active: false }));
          flushMove(true);
          break;
        }
      }
    },
    [flushMove]
  );

  return {
    kickCharge,
    joystickUI,
    beginKickCharge,
    releaseKickCharge,
    triggerPowerUp,
    onJoystickTouchStart,
    onJoystickTouchMove,
    onJoystickTouchEnd,
  };
}
