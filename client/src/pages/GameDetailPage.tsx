import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Gamepad2, Users } from "lucide-react";
import { PUBLIC_GAME_CATALOG } from "@ctp/shared";

export function GameDetailPage() {
  const { gameId } = useParams<{ gameId: string }>();
  const navigate = useNavigate();

  const game = PUBLIC_GAME_CATALOG.find((g) => g.id === gameId);

  if (!game) {
    return (
      <div className="ctp-container py-14">
        <div className="max-w-2xl mx-auto ctp-card p-6 sm:p-8 text-center space-y-4">
          <h1 className="text-2xl font-bold tracking-tight">Game Not Found</h1>
          <p className="text-sm text-[var(--muted)]">
            That game page could not be found. Browse all free multiplayer games on RAGNAROK.
          </p>
          <div className="flex justify-center">
            <Link to="/" className="btn fx-26 !rounded-xl">
              <span className="btn-label">
                <ArrowLeft className="w-4 h-4" />
                <span>Back to All Games</span>
              </span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const otherGames = PUBLIC_GAME_CATALOG.filter((g) => g.id !== game.id);

  return (
    <div className="ctp-container py-10 space-y-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <Link to="/" className="ctp-btn-secondary w-fit">
          <ArrowLeft className="w-4 h-4" />
          <span>Back to All Games</span>
        </Link>

        <article className="ctp-card p-6 sm:p-8 space-y-6">
          <header className="space-y-3 border-b border-[var(--border)] pb-5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-[var(--muted)]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--bg)]">
                <Users className="w-3.5 h-3.5" />
                {game.minPlayers}-{game.maxPlayers} players
              </span>
              {game.soloAllowed && (
                <span className="px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--bg)]">
                  Solo &amp; Multiplayer
                </span>
              )}
              <span className="px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--bg)]">
                Free · No Sign-up
              </span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight flex items-center gap-3">
              <Gamepad2 className="w-7 h-7 text-indigo-400 shrink-0" />
              <span>{game.name}</span>
            </h1>
            <p className="text-base text-[var(--muted)] leading-relaxed">{game.description}</p>
          </header>

          <section className="space-y-3">
            <h2 className="text-lg font-bold tracking-tight">How to Play {game.name}</h2>
            <p className="text-sm text-[var(--muted)] leading-relaxed">{game.howToPlay.summary}</p>
            {game.howToPlay.steps.length > 0 && (
              <ol className="space-y-2.5 text-sm pt-1">
                {game.howToPlay.steps.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-3">
                    <span className="font-mono-tabular text-xs font-semibold w-6 h-6 rounded-full border border-[var(--border)] bg-[var(--bg)] flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed text-[var(--text)]">{step}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <div className="pt-4 border-t border-[var(--border)] flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/create?game=${encodeURIComponent(game.id)}`)}
              className="btn fx-26 !rounded-xl"
            >
              <span className="btn-label">
                <span>Play {game.name} Now</span>
                <ArrowRight className="w-4 h-4" />
              </span>
            </button>
            <Link to="/join" className="ctp-btn-secondary">
              Join With Room Code
            </Link>
          </div>
        </article>

        <section className="ctp-card-solid p-5 sm:p-6 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--muted)]">
            More Free Multiplayer Games on RAGNAROK
          </h2>
          <div className="flex flex-wrap gap-2">
            {otherGames.map((g) => (
              <Link
                key={g.id}
                to={`/games/${g.id}`}
                className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold hover:border-[var(--text)] transition-colors"
              >
                {g.name}
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
