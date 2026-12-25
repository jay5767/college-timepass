import { Volume2, VolumeX } from "lucide-react";
import { useSound } from "../context/SoundContext";

export function SoundToggle() {
  const { soundOn, toggleSound } = useSound();

  return (
    <button
      type="button"
      onClick={toggleSound}
      aria-label={soundOn ? "Mute sound effects" : "Enable sound effects"}
      title={soundOn ? "Sound: On" : "Sound: Muted"}
      className="btn fx-50 !min-h-[40px] !min-w-[36px] sm:!min-h-[44px] sm:!min-w-[44px] !p-0 !rounded-xl !border-[var(--border)] hover:!border-[var(--bink)]"
    >
      <span className="btn-label">
        {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
      </span>
    </button>
  );
}
