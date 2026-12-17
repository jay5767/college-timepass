import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import {
  Camera,
  Check,
  CloudSun,
  Compass,
  Globe2,
  HelpCircle,
  Landmark,
  LogOut,
  MapPin,
  Navigation,
  SkipForward,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { PLANNED_GAME_CATALOG } from "@ctp/shared";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";
import { useSound } from "../../context/SoundContext";
import { CountdownRing } from "../../components/CountdownRing";
import { PlayerAvatar } from "../../components/PlayerAvatar";
import { HowToPlayModal } from "../../components/HowToPlayModal";
import { WorldGeoMap, type GeoPinMarker } from "./WorldGeoMap";

type GeoMode = "country_clues" | "capital" | "landmark" | "pin";
type GeoHintKind = "continent" | "climate" | "population" | "neighbors";

interface GeoRevealData {
  mode: GeoMode;
  answerLabel: string;
  country: string;
  continent: string;
  lat: number;
  lng: number;
  isoNumeric: string | null;
  correctOptionIndex: number | null;
  imageFile: string | null;
  attribution: string | null;
  pointsGained: Record<string, number>;
  pinsByPlayer: Record<
    string,
    { lat: number; lng: number; distanceKm: number; points: number; nickname: string }
  >;
  correctPlayerIds: string[];
}

interface GeoView {
  phase: "INTRO" | "PLAY" | "REVEAL";
  roundNumber: number;
  totalRounds: number;
  phaseStartedAt: number;
  phaseDeadline: number | null;
  phaseTotalSec: number;
  allowHints: boolean;
  mode: GeoMode;
  allCountryNames: string[];

  visibleClues: string[] | null;
  visibleClueCount: number;
  capitalTargetCountry: string | null;
  highlightIsoNumeric: string | null;
  highlightCenter: { lat: number; lng: number } | null;
  options: [string, string, string, string] | null;
  landmarkImage: string | null;
  landmarkAttribution: string | null;
  pinPrompt: string | null;
  pinIsCoordinates: boolean;

  submittedPlayerIds: string[];
  mySubmission: {
    points: number;
    correct: boolean;
    chosenOptionIndex: number | null;
    pinCoords: { lat: number; lng: number } | null;
    distanceKm: number | null;
  } | null;

  myUsedHints: GeoHintKind[];
  myHints: {
    continent: string | null;
    climate: string | null;
    population: string | null;
    neighbors: string | null;
  };
  scores: Record<string, number>;
  correctCount: Record<string, number>;
  reveal: GeoRevealData | null;
}

const MODE_LABELS: Record<GeoMode, string> = {
  country_clues: "Country Clues",
  capital: "Capital City",
  landmark: "Landmark Photo",
  pin: "Pin the Location",
};

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;
const OPTION_BADGE_THEMES = [
  "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/35",
  "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/35",
  "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/35",
  "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/35",
];

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

export function GeoPlay({ room, sendAction }: GamePlayProps) {
  const { leaveRoom } = useSocket();
  const { playSound } = useSound();
  const game = (room.gameView as GeoView | null | undefined) ?? null;

  const [howToOpen, setHowToOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const [bonusCountry, setBonusCountry] = useState("");
  const [pendingPin, setPendingPin] = useState<{ lat: number; lng: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const self = room.players.find((p) => p.id === room.selfId);
  const isHost = Boolean(self?.isHost);
  const isSpectator = Boolean(self?.spectator);
  const meta =
    room.availableGames.find((g) => g.id === "geo-detective") ??
    PLANNED_GAME_CATALOG.find((g) => g.id === "geo-detective")!;

  useEffect(() => {
    setCountrySearch("");
    setBonusCountry("");
    setPendingPin(null);
    setErrorMsg(null);
  }, [game?.roundNumber, game?.phase]);

  useEffect(() => {
    if (game?.phase === "REVEAL" && game.mySubmission) {
      playSound(game.mySubmission.correct ? "success" : "tick");
    }
  }, [game?.phase, game?.mySubmission, playSound]);

  const filteredCountries = useMemo(() => {
    if (!game) return [];
    const q = countrySearch.trim().toLowerCase();
    if (!q) return game.allCountryNames.slice(0, 12);
    return game.allCountryNames
      .filter((c) => c.toLowerCase().includes(q))
      .slice(0, 12);
  }, [countrySearch, game]);

  const sortedStandings = useMemo(() => {
    if (!game) return [];
    return [...room.players]
      .filter((p) => !p.spectator)
      .sort((a, b) => (game.scores[b.id] ?? 0) - (game.scores[a.id] ?? 0));
  }, [room.players, game]);

  const revealPinMarkers: GeoPinMarker[] = useMemo(() => {
    if (!game?.reveal || game.reveal.mode !== "pin") return [];
    return Object.entries(game.reveal.pinsByPlayer).map(([pid, info]) => ({
      id: pid,
      nickname: info.nickname,
      lat: info.lat,
      lng: info.lng,
      distanceKm: info.distanceKm,
      isSelf: pid === room.selfId,
    }));
  }, [game?.reveal, room.selfId]);

  const handleOptionPick = useCallback(
    async (optionIndex: number) => {
      if (!game || game.phase !== "PLAY" || isSpectator || game.mySubmission) return;
      setErrorMsg(null);
      const res = await sendAction("select_option", {
        optionIndex,
        bonusCountry: bonusCountry.trim() || undefined,
      });
      if (!res.ok) setErrorMsg(res.error ?? "Submission failed.");
    },
    [bonusCountry, game, isSpectator, sendAction]
  );

  // Keys 1-4 for Capital / Landmark options
  useEffect(() => {
    if (
      !game ||
      game.phase !== "PLAY" ||
      (game.mode !== "capital" && game.mode !== "landmark") ||
      isSpectator
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target) || game.mySubmission) return;
      const idx = ["1", "2", "3", "4"].indexOf(e.key);
      if (idx !== -1) {
        e.preventDefault();
        void handleOptionPick(idx);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [game, isSpectator, handleOptionPick]);

  if (!game) return null;

  const handleCountrySubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = countrySearch.trim();
    if (!cleaned || game.phase !== "PLAY" || isSpectator || game.mySubmission) return;
    setErrorMsg(null);
    const res = await sendAction("submit_country", { country: cleaned });
    if (!res.ok) setErrorMsg(res.error ?? "Submit failed.");
  };

  const handleConfirmPin = async () => {
    if (!pendingPin || game.phase !== "PLAY" || isSpectator || game.mySubmission) return;
    setErrorMsg(null);
    const res = await sendAction("submit_pin", pendingPin);
    if (!res.ok) setErrorMsg(res.error ?? "Pin submit failed.");
  };

  const handleHint = async (kind: GeoHintKind) => {
    if (game.phase !== "PLAY" || isSpectator || game.mySubmission) return;
    const res = await sendAction("use_hint", { kind });
    if (!res.ok) setErrorMsg(res.error ?? "Hint unavailable.");
    else playSound("tap");
  };

  const activePinCoords = game.mySubmission?.pinCoords ?? pendingPin;

  return (
    <div className="ctp-container py-6 space-y-6">
      {/* PhaseHeader */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular uppercase tracking-wider text-[var(--muted)]">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold">
              <Compass className="w-3 h-3" /> Geo Detective
            </span>
            <span className="px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)] font-semibold text-[var(--text)]">
              Round {game.roundNumber} / {game.totalRounds}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-sky-500/35 bg-sky-500/10 text-sky-600 dark:text-sky-400 font-semibold">
              <Globe2 className="w-3 h-3" /> {MODE_LABELS[game.mode]}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {game.phase === "INTRO" && `Preparing ${MODE_LABELS[game.mode]}...`}
            {game.phase === "PLAY" &&
              (game.mode === "country_clues"
                ? "Identify the Country from Progressive Clues"
                : game.mode === "capital"
                  ? `What is the Capital of ${game.capitalTargetCountry ?? "this Country"}?`
                  : game.mode === "landmark"
                    ? "Name This Famous Landmark"
                    : game.pinIsCoordinates
                      ? `Pin Coordinates: ${game.pinPrompt ?? ""}`
                      : `Drop a Pin Near: ${game.pinPrompt ?? ""}`)}
            {game.phase === "REVEAL" && `${game.reveal?.answerLabel ?? ""} (${game.reveal?.country ?? ""})`}
          </h1>
        </div>

        <div className="flex items-center gap-3">
          {game.phaseDeadline && (
            <CountdownRing deadline={game.phaseDeadline} totalSeconds={game.phaseTotalSec} size={56} />
          )}
          <button
            type="button"
            onClick={() => setHowToOpen(true)}
            className="ctp-btn-secondary min-h-[42px] px-3"
            aria-label="How to Play"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => leaveRoom()}
            className="ctp-btn-secondary min-h-[42px] px-3 text-xs"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Leave</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-5">
          {game.phase === "INTRO" && (
            <div className="rounded-2xl border border-emerald-500/35 bg-gradient-to-br from-emerald-500/15 via-sky-500/10 to-teal-500/10 p-10 text-center space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--bg)] border border-[var(--border)] text-xs font-mono-tabular uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                {MODE_LABELS[game.mode]}
              </div>
              <div className="text-3xl sm:text-4xl font-bold tracking-tight">
                Round {game.roundNumber} of {game.totalRounds}
              </div>
            </div>
          )}

          {game.phase !== "INTRO" && (
            <div className="space-y-5">
              {/* Personal Hints Bar */}
              {game.phase === "PLAY" && game.allowHints && !isSpectator && !game.mySubmission && (
                <div className="ctp-card-solid p-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-mono-tabular uppercase tracking-wider text-[var(--muted)]">
                    Hints:
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      data-testid="geo-hint-continent"
                      disabled={game.myUsedHints.includes("continent")}
                      onClick={() => void handleHint("continent")}
                      className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      <Globe2 className="w-3 h-3 text-emerald-500" /> Continent (-10)
                    </button>
                    <button
                      type="button"
                      data-testid="geo-hint-climate"
                      disabled={game.myUsedHints.includes("climate")}
                      onClick={() => void handleHint("climate")}
                      className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      <CloudSun className="w-3 h-3 text-amber-500" /> Climate (-10)
                    </button>
                    <button
                      type="button"
                      data-testid="geo-hint-population"
                      disabled={game.myUsedHints.includes("population")}
                      onClick={() => void handleHint("population")}
                      className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      <Users className="w-3 h-3 text-sky-500" /> Population (-15)
                    </button>
                    <button
                      type="button"
                      data-testid="geo-hint-neighbors"
                      disabled={game.myUsedHints.includes("neighbors")}
                      onClick={() => void handleHint("neighbors")}
                      className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      <Navigation className="w-3 h-3 text-indigo-500" /> Borders (-15)
                    </button>
                  </div>
                </div>
              )}

              {(game.myHints.continent ||
                game.myHints.climate ||
                game.myHints.population ||
                game.myHints.neighbors) && (
                <div className="flex flex-wrap gap-2">
                  {game.myHints.continent && (
                    <span className="px-3 py-1 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      Continent: {game.myHints.continent}
                    </span>
                  )}
                  {game.myHints.climate && (
                    <span className="px-3 py-1 rounded-xl border border-amber-500/35 bg-amber-500/10 text-xs font-semibold text-amber-600 dark:text-amber-400">
                      Climate: {game.myHints.climate}
                    </span>
                  )}
                  {game.myHints.population && (
                    <span className="px-3 py-1 rounded-xl border border-sky-500/35 bg-sky-500/10 text-xs font-semibold text-sky-600 dark:text-sky-400">
                      Population: {game.myHints.population}
                    </span>
                  )}
                  {game.myHints.neighbors && (
                    <span className="px-3 py-1 rounded-xl border border-indigo-500/35 bg-indigo-500/10 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      Borders: {game.myHints.neighbors}
                    </span>
                  )}
                </div>
              )}

              {/* MODE 1: COUNTRY CLUES */}
              {game.mode === "country_clues" && (
                <div className="space-y-4">
                  <div className="ctp-card space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono-tabular uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-semibold">
                        Clue {game.visibleClueCount} / 5 (Worth {120 - game.visibleClueCount * 20} pts)
                      </span>
                      <div className="flex items-center gap-2">
                        {game.phase === "PLAY" &&
                          game.visibleClueCount < 5 &&
                          !isSpectator &&
                          !game.mySubmission && (
                            <button
                              type="button"
                              data-testid="geo-next-clue-btn"
                              onClick={() => void sendAction("next_clue")}
                              className="ctp-btn-secondary min-h-[36px] px-3 py-1 text-xs"
                            >
                              Next Clue (-20 pts)
                            </button>
                          )}
                        {game.phase === "PLAY" && isHost && (
                          <button
                            type="button"
                            data-testid="geo-skip-btn"
                            onClick={() => void sendAction("skip_round")}
                            className="ctp-btn-secondary min-h-[36px] px-3 py-1 text-xs"
                          >
                            <SkipForward className="w-3.5 h-3.5" /> Skip
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      {(game.visibleClues ?? []).map((clue, idx) => (
                        <motion.div
                          key={idx}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 text-sm flex items-start gap-2.5"
                        >
                          <span className="font-mono-tabular text-xs font-bold text-emerald-500 mt-0.5">
                            #{idx + 1}
                          </span>
                          <span>{clue}</span>
                        </motion.div>
                      ))}
                    </div>
                  </div>

                  {game.phase === "PLAY" && !isSpectator && !game.mySubmission && (
                    <form onSubmit={handleCountrySubmit} className="ctp-card space-y-3">
                      <label htmlFor="geo-country-search" className="block text-xs font-mono-tabular text-[var(--muted)]">
                        Search or pick the matching country
                      </label>
                      <div className="flex flex-col sm:flex-row gap-3">
                        <input
                          id="geo-country-search"
                          type="text"
                          value={countrySearch}
                          onChange={(e) => setCountrySearch(e.target.value)}
                          placeholder="Type country name..."
                          autoComplete="off"
                          className="ctp-input flex-1 text-base"
                        />
                        <button
                          type="submit"
                          disabled={!countrySearch.trim()}
                          className="ctp-btn-primary sm:w-36 shrink-0 disabled:opacity-45"
                        >
                          Lock Country
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {filteredCountries.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setCountrySearch(c)}
                            className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs hover:border-emerald-500 transition-colors"
                          >
                            {c}
                          </button>
                        ))}
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* MODE 2: CAPITAL CITY */}
              {game.mode === "capital" && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-mono-tabular">
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold uppercase tracking-wider">
                        Highlighted Country: {game.capitalTargetCountry}
                      </span>
                      {game.phase === "PLAY" && isHost && (
                        <button
                          type="button"
                          data-testid="geo-skip-btn"
                          onClick={() => void sendAction("skip_round")}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]"
                        >
                          <SkipForward className="w-3.5 h-3.5" /> Skip
                        </button>
                      )}
                    </div>
                    <WorldGeoMap
                      highlightIsoNumeric={game.highlightIsoNumeric}
                      highlightCenter={game.highlightCenter}
                      heightClass="h-[240px] sm:h-[300px]"
                    />
                  </div>
                </div>
              )}

              {/* MODE 3: LANDMARK PHOTO */}
              {game.mode === "landmark" && game.landmarkImage && (
                <div className="ctp-card space-y-3">
                  <div className="flex items-center justify-between text-xs font-mono-tabular">
                    <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold uppercase tracking-wider">
                      <Landmark className="w-3.5 h-3.5" /> Identify Landmark (+25 optional country bonus)
                    </span>
                    {game.phase === "PLAY" && isHost && (
                      <button
                        type="button"
                        data-testid="geo-skip-btn"
                        onClick={() => void sendAction("skip_round")}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]"
                      >
                        <SkipForward className="w-3.5 h-3.5" /> Skip
                      </button>
                    )}
                  </div>
                  <div className="rounded-xl overflow-hidden border border-[var(--border)] bg-[var(--bg)] flex justify-center max-h-72">
                    <img
                      src={game.landmarkImage}
                      alt={game.reveal ? game.reveal.answerLabel : "Famous World Landmark"}
                      className="max-h-72 w-auto object-contain"
                    />
                  </div>
                  <p className="text-[11px] text-[var(--muted)] flex items-center gap-1.5 break-all">
                    <Camera className="w-3.5 h-3.5 shrink-0" />
                    <span>{game.reveal?.attribution ?? game.landmarkAttribution}</span>
                  </p>
                  {game.phase === "PLAY" && !isSpectator && !game.mySubmission && (
                    <div className="pt-1">
                      <label htmlFor="geo-bonus-country" className="block text-xs text-[var(--muted)] mb-1">
                        Optional Country Bonus (+25 pts if landmark &amp; country match):
                      </label>
                      <input
                        id="geo-bonus-country"
                        type="text"
                        list="geo-countries-datalist"
                        value={bonusCountry}
                        onChange={(e) => setBonusCountry(e.target.value)}
                        placeholder="Optional: e.g. India, France, Peru..."
                        className="ctp-input w-full text-sm"
                      />
                      <datalist id="geo-countries-datalist">
                        {game.allCountryNames.map((c) => (
                          <option key={c} value={c} />
                        ))}
                      </datalist>
                    </div>
                  )}
                </div>
              )}

              {/* MULTIPLE CHOICE GRID FOR CAPITAL & LANDMARK */}
              {(game.mode === "capital" || game.mode === "landmark") && game.options && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {game.options.map((optText, idx) => {
                    const isReveal = game.phase === "REVEAL" && game.reveal;
                    const isCorrect = isReveal && game.reveal!.correctOptionIndex === idx;
                    const isMyPick = game.mySubmission?.chosenOptionIndex === idx;

                    let cardClass =
                      "border-[var(--border)] bg-[var(--surface)] hover:border-emerald-500/50";
                    if (isReveal) {
                      if (isCorrect) cardClass = "border-2 border-emerald-500 bg-emerald-500/12";
                      else if (isMyPick) cardClass = "border-2 border-rose-500 bg-rose-500/12";
                      else cardClass = "border-[var(--border)] bg-[var(--surface)] opacity-55";
                    } else if (isMyPick) {
                      cardClass = "border-2 border-emerald-500 bg-emerald-500/12";
                    }

                    return (
                      <button
                        key={`${idx}-${optText}`}
                        type="button"
                        data-testid={`geo-option-${idx}`}
                        disabled={game.phase !== "PLAY" || isSpectator || Boolean(game.mySubmission)}
                        onClick={() => void handleOptionPick(idx)}
                        className={`rounded-2xl border p-4 text-left transition-all flex items-center justify-between gap-3 ${cardClass}`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-8 h-8 rounded-xl border font-mono-tabular text-sm font-bold flex items-center justify-center shrink-0 ${
                              isReveal && isCorrect
                                ? "bg-emerald-500 text-white border-emerald-500"
                                : isReveal && isMyPick && !isCorrect
                                  ? "bg-rose-500 text-white border-rose-500"
                                  : OPTION_BADGE_THEMES[idx]
                            }`}
                          >
                            {OPTION_LETTERS[idx]}
                          </span>
                          <span className="font-semibold text-base truncate">{optText}</span>
                        </div>
                        {isReveal && isCorrect && <Check className="w-5 h-5 text-emerald-500 shrink-0" />}
                        {isReveal && isMyPick && !isCorrect && (
                          <X className="w-5 h-5 text-rose-500 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* MODE 4: PIN THE LOCATION */}
              {game.mode === "pin" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tabular">
                    <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold uppercase tracking-wider">
                      <MapPin className="w-3.5 h-3.5" />
                      {game.phase === "REVEAL"
                        ? `Target: ${game.reveal?.answerLabel}, ${game.reveal?.country}`
                        : `Click anywhere on the map to drop your pin (${game.pinPrompt})`}
                    </span>
                    {game.phase === "PLAY" && isHost && (
                      <button
                        type="button"
                        data-testid="geo-skip-btn"
                        onClick={() => void sendAction("skip_round")}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]"
                      >
                        <SkipForward className="w-3.5 h-3.5" /> Skip
                      </button>
                    )}
                  </div>

                  <WorldGeoMap
                    interactive={game.phase === "PLAY" && !isSpectator && !game.mySubmission}
                    selectedPin={activePinCoords}
                    onSelectPin={(coords) => setPendingPin(coords)}
                    targetPin={
                      game.reveal
                        ? {
                            lat: game.reveal.lat,
                            lng: game.reveal.lng,
                            label: game.reveal.answerLabel,
                          }
                        : null
                    }
                    revealPins={revealPinMarkers}
                    heightClass="h-[300px] sm:h-[380px]"
                  />

                  {game.phase === "PLAY" && !isSpectator && !game.mySubmission && (
                    <div className="ctp-card-solid p-4 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-sm font-mono-tabular text-[var(--muted)]">
                        {pendingPin
                          ? `Selected pin: ${pendingPin.lat.toFixed(2)}°, ${pendingPin.lng.toFixed(2)}°`
                          : "Click/tap on the world map to place your pin."}
                      </span>
                      <button
                        type="button"
                        data-testid="geo-confirm-pin-btn"
                        disabled={!pendingPin}
                        onClick={() => void handleConfirmPin()}
                        className="ctp-btn-primary px-6 disabled:opacity-45"
                      >
                        Confirm Pin
                      </button>
                    </div>
                  )}

                  {game.phase === "REVEAL" && revealPinMarkers.length > 0 && (
                    <div className="ctp-card space-y-2">
                      <div className="text-xs font-mono-tabular uppercase tracking-wider text-[var(--muted)] font-semibold">
                        Pin Distances
                      </div>
                      {revealPinMarkers
                        .slice()
                        .sort((a, b) => (a.distanceKm ?? 99999) - (b.distanceKm ?? 99999))
                        .map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between text-sm px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg)]"
                          >
                            <span className="font-semibold">{m.nickname}</span>
                            <span className="font-mono-tabular text-[var(--muted)]">
                              {m.distanceKm} km away ·{" "}
                              <strong className="text-emerald-600 dark:text-emerald-400">
                                +{game.reveal?.pointsGained[m.id] ?? 0}
                              </strong>
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {/* Bottom Status & Next Round Bar */}
              <div className="ctp-card-solid p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm font-medium">
                  {errorMsg ? (
                    <span className="text-rose-500">{errorMsg}</span>
                  ) : game.phase === "PLAY" ? (
                    isSpectator ? (
                      <span className="text-[var(--muted)]">Spectating this round.</span>
                    ) : game.mySubmission ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        Submitted!{" "}
                        {game.mySubmission.distanceKm !== null
                          ? `(${game.mySubmission.distanceKm} km away)`
                          : ""}
                      </span>
                    ) : (
                      <span className="text-[var(--muted)]">
                        Make your deduction before time expires.
                      </span>
                    )
                  ) : game.reveal ? (
                    <span data-testid="geo-reveal-banner">
                      Answer: <strong>{game.reveal.answerLabel}</strong> ({game.reveal.country}) ·{" "}
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        +{game.reveal.pointsGained[room.selfId] ?? 0} pts
                      </span>
                    </span>
                  ) : null}
                </div>

                {game.phase === "REVEAL" && isHost && (
                  <button
                    type="button"
                    data-testid="geo-next-btn"
                    onClick={() => void sendAction("next_round")}
                    className="ctp-btn-primary px-6"
                  >
                    <span>
                      {game.roundNumber >= game.totalRounds ? "Finish Match" : "Next Round"}
                    </span>
                  </button>
                )}
                {game.phase === "REVEAL" && !isHost && (
                  <span className="text-xs font-mono-tabular text-[var(--muted)]">
                    Waiting for host...
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Standings Sidebar */}
        <aside className="lg:col-span-4 ctp-card space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <h2 className="text-xs font-mono-tabular uppercase tracking-wider font-semibold text-emerald-600 dark:text-emerald-400">
              Standings
            </h2>
            <span className="text-xs font-mono-tabular text-[var(--muted)]">
              {game.phase === "PLAY"
                ? `${game.submittedPlayerIds.length}/${sortedStandings.length} submitted`
                : `${sortedStandings.length} players`}
            </span>
          </div>

          <div className="space-y-2">
            {sortedStandings.map((p, idx) => {
              const score = game.scores[p.id] ?? 0;
              const locked = game.submittedPlayerIds.includes(p.id);
              const gained = game.reveal?.pointsGained[p.id] ?? 0;
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border ${
                    p.id === room.selfId
                      ? "border-emerald-500/45 bg-emerald-500/8"
                      : "border-[var(--border)] bg-[var(--bg)]"
                  }`}
                >
                  <div className={`flex items-center gap-2.5 min-w-0 ${!p.connected ? "opacity-50" : ""}`}>
                    <span className="font-mono-tabular text-xs font-bold text-[var(--muted)] w-5">
                      #{idx + 1}
                    </span>
                    <PlayerAvatar initials={p.initials} avatarId={p.avatarId} size="xs" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{p.nickname}</div>
                      <div className="text-[11px] font-mono-tabular text-[var(--muted)]">
                        {game.phase === "REVEAL" && gained > 0
                          ? `+${gained} pts`
                          : locked
                            ? "✓ Submitted"
                            : "Investigating..."}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono-tabular text-sm font-bold">{score}</span>
                </div>
              );
            })}
          </div>
        </aside>
      </div>

      <HowToPlayModal
        open={howToOpen}
        onClose={() => setHowToOpen(false)}
        gameName={meta.name}
        info={meta.howToPlay}
      />
    </div>
  );
}
