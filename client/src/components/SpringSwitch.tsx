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
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`spring-switch ${checked ? "on" : ""} ${className}`.trim()}
    >
      <span className="switch-knob" aria-hidden="true" />
    </button>
  );
}
