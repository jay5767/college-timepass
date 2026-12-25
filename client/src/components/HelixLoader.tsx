export function HelixLoader({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`ld-helix ${className}`.trim()}
      viewBox="0 0 64 32"
      aria-hidden="true"
    >
      <path d="M16 16c0-6 4-10 8-10s16 20 24 20 8-4 8-10-4-10-8-10S24 26 16 26 8 22 8 16s4-10 8-10" />
    </svg>
  );
}
