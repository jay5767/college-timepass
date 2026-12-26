import { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus, Search } from "lucide-react";
import type { GameMeta, GameSettingField } from "@ctp/shared";
import { RubberSlider } from "./RubberSlider";
import { Scrubber } from "./Scrubber";
import { SpringSwitch } from "./SpringSwitch";

interface SettingsPanelProps {
  meta: GameMeta;
  settings: Record<string, unknown>;
  isHost: boolean;
  onChange: (patch: Record<string, unknown>) => void;
}

export function SchemaSettingsPanel({
  meta,
  settings,
  isHost,
  onChange,
}: SettingsPanelProps) {
  if (!meta.implemented) {
    return (
      <div className="ctp-card text-sm text-[var(--muted)]">
        Settings for <strong>{meta.name}</strong> are unavailable right now.
      </div>
    );
  }

  if (meta.settingsSchema.length === 0) {
    return (
      <div className="ctp-card text-sm text-[var(--muted)]">
        No extra settings required for {meta.name}.
      </div>
    );
  }

  return (
    <div className="ctp-card space-y-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold">Game Settings</h3>
        {!isHost && (
          <span className="text-xs text-[var(--muted)] border border-[var(--border)] rounded-lg px-2.5 py-1">
            Host only
          </span>
        )}
      </div>

      <div className="space-y-4">
        {meta.settingsSchema
          .filter((field) => {
            if (field.key === "voiceSpeakScope") {
              return Boolean(settings.voiceMode ?? meta.defaultSettings.voiceMode);
            }
            return true;
          })
          .map((field) => {
            const isVoiceField = field.key === "voiceMode" || field.key === "voiceSpeakScope";
            const row = (
              <SettingFieldRow
                key={field.key}
                field={field}
                value={settings[field.key] ?? meta.defaultSettings[field.key]}
                disabled={!isHost}
                onChange={(val) => onChange({ [field.key]: val })}
              />
            );
            if (!isVoiceField) return row;
            const voiceActive = Boolean(settings.voiceMode ?? meta.defaultSettings.voiceMode);
            return (
              <div
                key={field.key}
                className={`rounded-2xl border p-3.5 transition-all duration-300 ${
                  voiceActive
                    ? "border-purple-400/70 bg-purple-50/90 dark:border-purple-400/55 dark:bg-[linear-gradient(145deg,rgba(32,16,58,0.6),rgba(12,8,24,0.85))] shadow-[0_0_24px_rgba(139,92,246,0.18)]"
                    : "border-purple-300/60 bg-purple-50/40 dark:border-purple-500/25 dark:bg-purple-500/[0.04]"
                }`}
              >
                {row}
              </div>
            );
          })}
      </div>
    </div>
  );
}

function SettingFieldRow({
  field,
  value,
  disabled,
  onChange,
}: {
  field: GameSettingField;
  value: unknown;
  disabled: boolean;
  onChange: (val: unknown) => void;
}) {
  const [query, setQuery] = useState("");
  const numFallback = field.type === "number" ? field.min : 0;
  const externalNum =
    field.type === "number" && typeof value === "number" ? value : numFallback;
  const [draftNum, setDraftNum] = useState<number>(externalNum);
  const [bump, setBump] = useState(false);
  const draggingRef = useRef(false);
  const pendingTargetRef = useRef<number | null>(null);
  const pendingTimerRef = useRef<number | null>(null);
  const bumpTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (draggingRef.current) return;
    if (pendingTargetRef.current !== null) {
      if (externalNum === pendingTargetRef.current) {
        pendingTargetRef.current = null;
        if (pendingTimerRef.current !== null) {
          window.clearTimeout(pendingTimerRef.current);
          pendingTimerRef.current = null;
        }
      }
      return;
    }
    setDraftNum(externalNum);
  }, [externalNum]);

  useEffect(() => {
    return () => {
      if (bumpTimerRef.current !== null) window.clearTimeout(bumpTimerRef.current);
      if (pendingTimerRef.current !== null) window.clearTimeout(pendingTimerRef.current);
    };
  }, []);

  const filteredOptions = useMemo(() => {
    if (field.type !== "multiselect") return [];
    const q = query.trim().toLowerCase();
    if (!q) return field.options;
    return field.options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.group && opt.group.toLowerCase().includes(q))
    );
  }, [field, query]);

  if (field.type === "boolean") {
    const checked = Boolean(value);
    return (
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-sm font-medium">{field.label}</div>
          {field.description && (
            <div className="text-xs text-[var(--muted)]">{field.description}</div>
          )}
        </div>
        <SpringSwitch
          checked={checked}
          disabled={disabled}
          ariaLabel={field.label}
          onChange={(next) => onChange(next)}
        />
      </div>
    );
  }

  if (field.type === "number") {
    const step = field.step ?? 1;
    const displayVal = draftNum;
    const commitVal = (next: number) => {
      const clamped = Math.min(field.max, Math.max(field.min, next));
      pendingTargetRef.current = clamped;
      if (pendingTimerRef.current !== null) window.clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = window.setTimeout(() => {
        pendingTargetRef.current = null;
        pendingTimerRef.current = null;
      }, 1200);
      setDraftNum(clamped);
      onChange(clamped);
      setBump(true);
      if (bumpTimerRef.current !== null) window.clearTimeout(bumpTimerRef.current);
      bumpTimerRef.current = window.setTimeout(() => setBump(false), 350);
    };

    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="font-medium">{field.label}</span>
          <div className="flex items-center gap-1.5">
            {!disabled && (
              <button
                type="button"
                aria-label={`Decrease ${field.label}`}
                disabled={displayVal <= field.min}
                onClick={() => commitVal(displayVal - step)}
                className="step-btn btn fx-13 !w-8 !h-8 !min-h-0 !p-0 !rounded-lg !border-[var(--border)] bg-[var(--bg)] hover:!border-[var(--bink)]"
              >
                <span className="btn-label">
                  <Minus className="w-3.5 h-3.5" />
                </span>
              </button>
            )}
            <Scrubber
              value={displayVal}
              min={field.min}
              max={field.max}
              step={step}
              unit={field.unit}
              disabled={disabled}
              className={`step-val font-mono-tabular font-semibold min-w-[54px] text-center ${bump ? "bump" : ""}`}
              onChange={(next) => {
                draggingRef.current = true;
                setDraftNum(next);
              }}
              onCommit={(next) => {
                draggingRef.current = false;
                commitVal(next);
              }}
            />
            {!disabled && (
              <button
                type="button"
                aria-label={`Increase ${field.label}`}
                disabled={displayVal >= field.max}
                onClick={() => commitVal(displayVal + step)}
                className="step-btn btn fx-13 !w-8 !h-8 !min-h-0 !p-0 !rounded-lg !border-[var(--border)] bg-[var(--bg)] hover:!border-[var(--bink)]"
              >
                <span className="btn-label">
                  <Plus className="w-3.5 h-3.5" />
                </span>
              </button>
            )}
          </div>
        </div>
        <RubberSlider
          min={field.min}
          max={field.max}
          step={step}
          value={displayVal}
          disabled={disabled}
          ariaLabel={field.label}
          onDraftChange={(next) => {
            draggingRef.current = true;
            setDraftNum(next);
          }}
          onCommit={(next) => {
            draggingRef.current = false;
            commitVal(next);
          }}
        />
        {field.description && (
          <p className="text-xs text-[var(--muted)]">{field.description}</p>
        )}
      </div>
    );
  }

  if (field.type === "select") {
    const strVal = String(value ?? "");
    const activeOpt = field.options.find((o) => o.value === strVal);
    const describedOpts = field.options.filter((o) => Boolean(o.description));
    return (
      <div className="space-y-2">
        <label className="block text-sm font-medium">{field.label}</label>
        {field.description && (
          <p className="text-xs text-[var(--muted)]">{field.description}</p>
        )}
        <div className="flex flex-wrap gap-2">
          {field.options.map((opt) => {
            const active = strVal === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={disabled}
                title={opt.description}
                onClick={() => onChange(opt.value)}
                className={`btn fx-13 !min-h-[44px] !px-3.5 !py-2 !rounded-xl !text-xs !normal-case !tracking-normal font-medium ${
                  active
                    ? "!border-[var(--bink)] !bg-[var(--text)] !text-[var(--bg)] font-semibold"
                    : "!border-[var(--border)] bg-[var(--bg)] hover:!border-[var(--bink)]"
                }`}
              >
                <span className="btn-label">{opt.label}</span>
              </button>
            );
          })}
        </div>
        {activeOpt?.description && (
          <div className="text-xs text-[var(--muted)] rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
            <span className="font-semibold text-[var(--text)]">{activeOpt.label}:</span>{" "}
            {activeOpt.description}
          </div>
        )}
        {describedOpts.length > 1 && (
          <details className="text-xs text-[var(--muted)]">
            <summary className="cursor-pointer select-none hover:text-[var(--text)] transition-colors">
              View all {field.label.toLowerCase()} descriptions
            </summary>
            <div className="mt-1.5 space-y-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5">
              {describedOpts.map((opt) => (
                <div key={opt.value}>
                  <span className="font-semibold text-[var(--text)]">{opt.label}:</span>{" "}
                  {opt.description}
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    );
  }

  // multiselect
  const selected = Array.isArray(value) ? (value as string[]) : [];
  const selectedSet = new Set(selected);

  const toggleItem = (val: string) => {
    if (disabled) return;
    if (selectedSet.has(val)) {
      onChange(selected.filter((x) => x !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">
          {field.label} ({selected.length}/{field.options.length})
        </span>
        {!disabled && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onChange(field.options.map((o) => o.value))}
              className="btn fx-93 !min-h-[36px] !px-3 !py-1.5 !text-xs !normal-case !tracking-normal !border-[var(--border)] hover:!border-[var(--bink)]"
            >
              <span className="btn-label">Select All</span>
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              className="btn fx-93 !min-h-[36px] !px-3 !py-1.5 !text-xs !normal-case !tracking-normal !border-[var(--border)] hover:!border-[var(--bink)]"
            >
              <span className="btn-label">Unselect All</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const shuffled = [...field.options].sort(() => Math.random() - 0.5);
                onChange(shuffled.slice(0, 5).map((o) => o.value));
              }}
              className="btn fx-93 !min-h-[36px] !px-3 !py-1.5 !text-xs !normal-case !tracking-normal !border-[var(--border)] hover:!border-[var(--bink)]"
            >
              <span className="btn-label">Random 5</span>
            </button>
          </div>
        )}
      </div>
      {field.minSelected && selected.length < field.minSelected && (
        <p className="text-xs font-medium text-rose-500">
          Select at least {field.minSelected} option to start.
        </p>
      )}

      {field.searchable && (
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter categories..."
            className="ctp-input w-full pl-10 pr-4 text-sm"
          />
        </div>
      )}

      {field.description && (
        <p className="text-xs text-[var(--muted)]">{field.description}</p>
      )}

      {(() => {
        const groups = Array.from(
          new Set(filteredOptions.map((o) => o.group).filter((g): g is string => Boolean(g)))
        );
        const showGroups = field.key === "placementTopics" && groups.length > 0;
        if (!showGroups) {
          return (
            <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 pb-2 pr-1">
              {filteredOptions.map((opt) => {
                const active = selectedSet.has(opt.value);
                return (
                  <label
                    key={opt.value}
                    className={`check ck-7 btn fx-93 !w-full !min-h-[40px] !px-3 !py-1.5 !rounded-xl !justify-start ${
                      active
                        ? "!border-[var(--bink)]"
                        : "!border-[var(--border)] !text-[var(--muted)] hover:!border-[var(--bink)]"
                    } ${disabled ? "opacity-60 pointer-events-none" : ""}`}
                  >
                    <input
                      type="checkbox"
                      tabIndex={-1}
                      checked={active}
                      disabled={disabled}
                      onChange={() => toggleItem(opt.value)}
                    />
                    <span className="box" />
                    <span className="lbl truncate">{opt.label}</span>
                  </label>
                );
              })}
            </div>
          );
        }

        return (
          <div className="max-h-72 overflow-y-auto space-y-3 pt-1 pb-2 pr-1">
            {groups.map((groupName) => {
              const groupOpts = filteredOptions.filter((o) => o.group === groupName);
              const allGroupVals = field.options
                .filter((o) => o.group === groupName)
                .map((o) => o.value);
              const groupSelectedCount = allGroupVals.filter((v) => selectedSet.has(v)).length;
              return (
                <div
                  key={groupName}
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-purple-500">
                      {groupName} ({groupSelectedCount}/{allGroupVals.length})
                    </span>
                    {!disabled && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const next = Array.from(new Set([...selected, ...allGroupVals]));
                            onChange(next);
                          }}
                          className="px-2 py-0.5 rounded-md border border-[var(--border)] text-[11px] font-medium hover:border-[var(--bink)] transition-colors"
                        >
                          Select {groupName.split(" ")[0]}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const removeSet = new Set(allGroupVals);
                            onChange(selected.filter((x) => !removeSet.has(x)));
                          }}
                          className="px-2 py-0.5 rounded-md border border-[var(--border)] text-[11px] font-medium hover:border-[var(--bink)] transition-colors"
                        >
                          Clear
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {groupOpts.map((opt) => {
                      const active = selectedSet.has(opt.value);
                      return (
                        <label
                          key={opt.value}
                          className={`check ck-7 btn fx-93 !w-full !min-h-[38px] !px-2.5 !py-1 !rounded-lg !justify-start ${
                            active
                              ? "!border-[var(--bink)]"
                              : "!border-[var(--border)] !text-[var(--muted)] hover:!border-[var(--bink)]"
                          } ${disabled ? "opacity-60 pointer-events-none" : ""}`}
                        >
                          <input
                            type="checkbox"
                            tabIndex={-1}
                            checked={active}
                            disabled={disabled}
                            onChange={() => toggleItem(opt.value)}
                          />
                          <span className="box" />
                          <span className="lbl truncate text-xs">{opt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        );
      })()}
    </div>
  );
}
