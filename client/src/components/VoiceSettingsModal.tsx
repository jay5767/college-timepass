import { useEffect, useState } from "react";
import { Headphones, Keyboard, Mic, Volume2, X } from "lucide-react";
import { useVoice } from "../context/VoiceContext";

function captureCombo(e: KeyboardEvent): string | null {
  e.preventDefault();
  e.stopPropagation();
  if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return null;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  let key = e.key === " " ? "Space" : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (e.code?.startsWith("Key") && e.code.length === 4) {
    key = e.code.slice(3).toUpperCase();
  } else if (e.code?.startsWith("Digit") && e.code.length === 6) {
    key = e.code.slice(5);
  }
  parts.push(key);
  return parts.join("+");
}

export function VoiceSettingsModal() {
  const {
    settingsOpen,
    setSettingsOpen,
    inputDevices,
    outputDevices,
    selectedInputId,
    selectedOutputId,
    refreshDevices,
    switchInputDevice,
    switchOutputDevice,
    micTestActive,
    micTestLevel,
    startMicTest,
    stopMicTest,
    playSpeakerTest,
    shortcuts,
    updateShortcuts,
  } = useVoice();

  const [recordingKey, setRecordingKey] = useState<"toggleMute" | "toggleDeafen" | "pushToTalk" | null>(null);

  useEffect(() => {
    if (settingsOpen) {
      void refreshDevices();
    } else {
      stopMicTest();
      setRecordingKey(null);
    }
  }, [settingsOpen, refreshDevices, stopMicTest]);

  useEffect(() => {
    if (!recordingKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setRecordingKey(null);
        return;
      }
      const combo = captureCombo(e);
      if (combo) {
        updateShortcuts({ [recordingKey]: combo });
        setRecordingKey(null);
      }
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [recordingKey, updateShortcuts]);

  if (!settingsOpen) return null;

  return (
    <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="ctp-card w-full max-w-lg p-6 space-y-5 border border-purple-500/40 shadow-[0_0_50px_rgba(139,92,246,0.28)] max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2.5">
            <Volume2 className="w-5 h-5 text-purple-400" />
            <h2 className="text-lg font-black text-[var(--text)]">Voice & Audio Settings</h2>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            className="p-1.5 rounded-lg hover:bg-white/10 text-[var(--muted)]"
            aria-label="Close voice settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Input / Output Devices */}
        <div className="space-y-4">
          <div>
            <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--muted)] mb-1.5">
              <Mic className="w-3.5 h-3.5 text-purple-400" />
              Microphone Input
            </label>
            <select
              value={selectedInputId}
              onChange={(e) => void switchInputDevice(e.target.value)}
              className="ctp-input w-full text-sm"
            >
              {inputDevices.length === 0 ? (
                <option value="">Default Microphone</option>
              ) : (
                inputDevices.map((d, idx) => (
                  <option key={d.deviceId || idx} value={d.deviceId}>
                    {d.label || `Microphone ${idx + 1}`}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Mic Test Meter */}
          <div className="rounded-2xl border border-[var(--border)] bg-black/25 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--text)]">Input Level Test</span>
              <button
                type="button"
                onClick={() => (micTestActive ? stopMicTest() : void startMicTest())}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                  micTestActive
                    ? "bg-red-500/20 border-red-400/50 text-red-200"
                    : "bg-purple-500/20 border-purple-400/50 text-purple-200 hover:bg-purple-500/30"
                }`}
              >
                {micTestActive ? "Stop Mic Test" : "Test Microphone"}
              </button>
            </div>
            <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-purple-500 via-fuchsia-400 to-emerald-400 transition-all duration-75"
                style={{ width: `${micTestLevel}%` }}
              />
            </div>
          </div>

          <div>
            <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--muted)] mb-1.5">
              <Headphones className="w-3.5 h-3.5 text-purple-400" />
              Speaker / Output
            </label>
            <div className="flex items-center gap-2">
              <select
                value={selectedOutputId}
                onChange={(e) => void switchOutputDevice(e.target.value)}
                className="ctp-input flex-1 text-sm"
              >
                {outputDevices.length === 0 ? (
                  <option value="">Default Speaker</option>
                ) : (
                  outputDevices.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || `Speaker ${idx + 1}`}
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                onClick={playSpeakerTest}
                className="px-3.5 py-2.5 rounded-xl border border-purple-400/40 bg-purple-500/15 hover:bg-purple-500/25 text-xs font-bold text-purple-200 shrink-0"
              >
                Test Sound
              </button>
            </div>
          </div>
        </div>

        {/* Keyboard Shortcuts */}
        <div className="space-y-3 pt-2 border-t border-[var(--border)]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
              <Keyboard className="w-3.5 h-3.5 text-purple-400" />
              Voice Keyboard Shortcuts
            </div>
            <span className="text-[11px] text-[var(--muted)]">Ignored while typing</span>
          </div>

          <div className="space-y-2">
            {(
              [
                { field: "toggleMute", label: "Toggle Microphone" },
                { field: "toggleDeafen", label: "Toggle Deafen" },
                { field: "pushToTalk", label: "Push-to-Talk Key" },
              ] as const
            ).map((item) => (
              <div
                key={item.field}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] px-3 py-2 bg-black/20"
              >
                <span className="text-xs font-semibold text-[var(--text)]">{item.label}</span>
                <button
                  type="button"
                  onClick={() => setRecordingKey((cur) => (cur === item.field ? null : item.field))}
                  className={`px-3 py-1 rounded-lg font-mono text-xs border transition ${
                    recordingKey === item.field
                      ? "border-amber-400 bg-amber-500/20 text-amber-200 animate-pulse"
                      : "border-purple-400/35 bg-purple-500/15 text-purple-200 hover:bg-purple-500/25"
                  }`}
                >
                  {recordingKey === item.field ? "Press key combo… (Esc to cancel)" : shortcuts[item.field]}
                </button>
              </div>
            ))}

            <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] px-3 py-2.5 bg-black/20 cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-[var(--text)]">Enable Push-to-Talk Mode</div>
                <div className="text-[11px] text-[var(--muted)]">
                  Mic stays muted until you hold {shortcuts.pushToTalk}
                </div>
              </div>
              <input
                type="checkbox"
                checked={shortcuts.pttEnabled}
                onChange={(e) => updateShortcuts({ pttEnabled: e.target.checked })}
                className="accent-purple-500 w-4 h-4"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
