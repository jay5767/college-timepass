interface SpringSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
  title?: string;
  className?: string;
}

export function SpringSwitch({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
  title,
  className = "",
}: SpringSwitchProps) {
  return (
    <label
      title={title}
      className={`switch sw-11 ${disabled ? "opacity-50 cursor-not-allowed" : ""} ${className}`.trim()}
    >
      <input
        type="checkbox"
        tabIndex={-1}
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="track">
        <span className="thumb" />
      </span>
    </label>
  );
}
