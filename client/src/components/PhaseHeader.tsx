interface PhaseHeaderProps {
  gameName: string;
  phaseTitle: string;
  round?: number;
  totalRounds?: number;
  rightSlot?: React.ReactNode;
}

export function PhaseHeader({
  gameName,
  phaseTitle,
  round,
  totalRounds,
  rightSlot,
}: PhaseHeaderProps) {
  return (
    <div className="ctp-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-[var(--muted)] font-semibold">
          <span>{gameName}</span>
          {round !== undefined && totalRounds !== undefined && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                Round {round} of {totalRounds}
              </span>
            </>
          )}
        </div>
        <h2 className="text-lg sm:text-xl font-bold truncate mt-0.5">{phaseTitle}</h2>
      </div>
      {rightSlot && <div className="shrink-0">{rightSlot}</div>}
    </div>
  );
}
