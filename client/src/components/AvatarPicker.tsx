import { useId, useRef, useState, type ChangeEvent } from "react";
import {
  AVATAR_CATALOG,
  AVATAR_CATEGORY_TABS,
  DEFAULT_AVATAR_ID,
  isCustomAvatarDataUrl,
  type AvatarCategory,
} from "@ctp/shared";
import { Camera, Check, Sparkles, Trash2, Upload } from "lucide-react";
import { PlayerAvatar } from "./PlayerAvatar";
import {
  loadSavedCustomAvatar,
  processCustomAvatarFile,
  saveCustomAvatar,
} from "../utils/avatarUpload";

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
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeCategory, setActiveCategory] = useState<"all" | AvatarCategory>("all");
  const [customPhoto, setCustomPhoto] = useState<string | null>(() =>
    isCustomAvatarDataUrl(value) ? value : loadSavedCustomAvatar()
  );
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const usingCustomPhoto = isCustomAvatarDataUrl(value);
  const displayedPhoto = usingCustomPhoto ? value : customPhoto;

  const filteredPresets =
    activeCategory === "all"
      ? AVATAR_CATALOG
      : AVATAR_CATALOG.filter((p) => p.categories.includes(activeCategory));

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadError(null);
    setUploading(true);
    try {
      const dataUrl = await processCustomAvatarFile(file);
      saveCustomAvatar(dataUrl);
      setCustomPhoto(dataUrl);
      onChange(dataUrl);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Failed to upload photo.");
    } finally {
      setUploading(false);
    }
  };

  const handleClearCustom = () => {
    saveCustomAvatar(null);
    setCustomPhoto(null);
    if (usingCustomPhoto) {
      onChange(DEFAULT_AVATAR_ID);
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Header + Category Filter Pills inspired by the Anime Avatar Collection */}
      <div className="rounded-xl border border-indigo-500/25 bg-gradient-to-r from-slate-950 via-indigo-950/90 to-purple-950/90 p-2.5 text-white space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase text-indigo-200">
            <Sparkles className="w-3.5 h-3.5 text-fuchsia-400 shrink-0" />
            <span>Anime Avatar Collection</span>
          </div>
          <span className="text-[10px] text-indigo-300/80 hidden sm:inline">
            Choose your hero or upload selfie
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveCategory("all")}
            className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              activeCategory === "all"
                ? "bg-fuchsia-500 text-white shadow-sm shadow-fuchsia-500/40"
                : "bg-white/10 text-indigo-100 hover:bg-white/20"
            }`}
          >
            All ({AVATAR_CATALOG.length})
          </button>
          {AVATAR_CATEGORY_TABS.map((tab) => {
            const active = activeCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveCategory(tab.id)}
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? "bg-fuchsia-500 text-white shadow-sm shadow-fuchsia-500/40"
                    : "bg-white/10 text-indigo-100 hover:bg-white/20"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Self Photo Avatar Upload Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5 transition-colors ${
          usingCustomPhoto
            ? "border-sky-500 bg-sky-500/10"
            : "border-[var(--border)] bg-[var(--bg)]"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {displayedPhoto ? (
            <button
              type="button"
              onClick={() => onChange(displayedPhoto)}
              aria-label="Avatar: Self Photo"
              className="relative shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            >
              <PlayerAvatar avatarId={displayedPhoto} initials={initialsPreview} size="sm" />
              {usingCustomPhoto && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-sky-500 text-white flex items-center justify-center">
                  <Check className="w-2.5 h-2.5" />
                </span>
              )}
            </button>
          ) : (
            <div className="w-8 h-8 rounded-full border border-dashed border-[var(--border)] flex items-center justify-center text-[var(--muted)] shrink-0">
              <Camera className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">
              {displayedPhoto ? "Your Self Photo" : "Self Avatar (Own Photo)"}
            </div>
            <div className="text-[11px] text-[var(--muted)] truncate">
              {usingCustomPhoto
                ? "Active — visible live to everyone"
                : displayedPhoto
                  ? "Click photo to use your selfie"
                  : "Upload a photo to use as your avatar"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <input
            id={inputId}
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="sr-only"
            data-testid="self-avatar-file-input"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="ctp-btn-secondary min-h-[32px] px-2.5 py-1 text-xs"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{uploading ? "Cropping..." : displayedPhoto ? "Change" : "Upload Photo"}</span>
          </button>
          {displayedPhoto && (
            <>
              {!usingCustomPhoto && (
                <button
                  type="button"
                  onClick={() => onChange(displayedPhoto)}
                  className="ctp-btn-primary min-h-[32px] px-2.5 py-1 text-xs"
                >
                  Use
                </button>
              )}
              <button
                type="button"
                onClick={handleClearCustom}
                aria-label="Remove self photo"
                title="Remove self photo"
                className="ctp-btn-secondary min-h-[32px] px-2 py-1 text-xs text-rose-500"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {uploadError && (
        <p className="text-xs font-medium text-rose-500" role="alert">
          {uploadError}
        </p>
      )}

      {/* Categorized Anime Avatar Grid */}
      <div
        role="radiogroup"
        aria-label="Choose anime avatar"
        className={`grid gap-1.5 overflow-y-auto pr-0.5 ${
          compact
            ? "grid-cols-5 sm:grid-cols-7 max-h-56"
            : "grid-cols-4 sm:grid-cols-6 max-h-64"
        }`}
      >
        {filteredPresets.map((preset) => {
          const selected = value === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`Avatar: ${preset.label}`}
              onClick={() => onChange(preset.id)}
              style={
                selected
                  ? {
                      borderColor: preset.glow,
                      boxShadow: `0 0 12px ${preset.glow}45`,
                    }
                  : undefined
              }
              className={`relative flex flex-col items-center justify-center gap-1 rounded-xl border p-1.5 transition-[border-color,transform,box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text)] ${
                selected
                  ? "border-2 bg-[var(--surface)] scale-[1.03]"
                  : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--muted)]"
              }`}
            >
              <PlayerAvatar
                avatarId={preset.id}
                initials={initialsPreview}
                size={compact ? "sm" : "md"}
                animated={selected}
              />
              {!compact && (
                <span className="text-[10px] font-medium truncate max-w-full">
                  {preset.label}
                </span>
              )}
              {selected && (
                <span
                  style={{ backgroundColor: preset.glow }}
                  className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full text-white flex items-center justify-center shadow"
                >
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
