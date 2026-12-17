import { AVATAR_CATALOG } from "@ctp/shared";
import { Check } from "lucide-react";
import { PlayerAvatar } from "./PlayerAvatar";

interface AvatarPickerProps {
  value: string;
  onChange: (avatarId: string) => void;
  initialsPreview?: string;
  compact?: boolean;
}

export function AvatarPicker({
  value,
  onChange,
  initialsPreview = "ME",
  compact = false,
}: AvatarPickerProps) {
  return (
    <div className="space-y-2">
      <div
        role="radiogroup"
        aria-label="Choose avatar"
        className={`grid gap-1.5 ${
          compact ? "grid-cols-6" : "grid-cols-4 sm:grid-cols-6"
        }`}
      >
        {AVATAR_CATALOG.map((preset) => {
          const selected = value === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`Avatar: ${preset.label}`}
              onClick={() => onChange(preset.id)}
              className={`relative flex flex-col items-center justify-center gap-1 rounded-xl border p-1.5 transition-[border-color,transform] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text)] ${
                selected
                  ? "border-2 border-[var(--text)] bg-[var(--surface)] scale-[1.03]"
                  : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--muted)]"
              }`}
            >
              <PlayerAvatar
                avatarId={preset.id}
                initials={initialsPreview}
                size={compact ? "xs" : "sm"}
              />
              {!compact && (
                <span className="text-[10px] font-medium truncate max-w-full">
                  {preset.label}
                </span>
              )}
              {selected && (
                <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[var(--text)] text-[var(--bg)] flex items-center justify-center">
                  <Check className="w-2.5 h-2.5" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
