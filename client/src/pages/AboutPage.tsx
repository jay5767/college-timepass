import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useMotionValue, useSpring } from "framer-motion";
import { FeedbackBlock } from "../feedback/FeedbackBlock";
import { SpringSwitch } from "../components/SpringSwitch";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Flame,
  Gamepad2,
  Github,
  Globe,
  Layers,
  Linkedin,
  Mail,
  Monitor,
  Play,
  Send,
  Share2,
  Smartphone,
  Sparkles,
  Users,
  Vibrate,
  Zap,
} from "lucide-react";
import { DEFAULT_AVATAR_ID, PLANNED_GAME_CATALOG, SITE_CONFIG, sanitizeAvatarId, type AboutInfo } from "@ctp/shared";
import { LOCKED_GAME_IDS, isSecretGamesUnlocked } from "../utils/secretGames";
import { useToast } from "../components/Toast";
import { useSound } from "../context/SoundContext";
import { AvatarPicker } from "../components/AvatarPicker";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { LAST_AVATAR_KEY, LAST_NICKNAME_KEY } from "../context/SocketContext";
import { copyToClipboard } from "../utils/clipboard";
import { apiUrl } from "../utils/api";
import { useAuth } from "../auth/AuthContext";
import { isStandaloneApp } from "../utils/haptics";

function isPopulated(value?: string): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("<PASTE") || trimmed.includes("PLACEHOLDER")) return false;
  return true;
}

const TECH_STACK = [
  { name: "React 18", detail: "Interactive UI", color: "from-sky-500/20 to-cyan-500/20 border-sky-400/35 text-sky-300" },
  { name: "TypeScript", detail: "End-to-End Types", color: "from-blue-500/20 to-indigo-500/20 border-blue-400/35 text-blue-300" },
  { name: "Socket.IO", detail: "Real-Time Rooms", color: "from-emerald-500/20 to-teal-500/20 border-emerald-400/35 text-emerald-300" },
  { name: "Framer Motion", detail: "Smooth Animations", color: "from-fuchsia-500/20 to-purple-500/20 border-fuchsia-400/35 text-fuchsia-300" },
  { name: "Node + Express", detail: "Authoritative Server", color: "from-lime-500/20 to-emerald-500/20 border-lime-400/35 text-lime-300" },
  { name: "Tailwind CSS", detail: "Responsive Design", color: "from-cyan-500/20 to-sky-500/20 border-cyan-400/35 text-cyan-300" },
];

const REACTIONS = [
  { id: "fire", emoji: "🔥", label: "Fire" },
  { id: "gg", emoji: "🎮", label: "GG" },
  { id: "rocket", emoji: "🚀", label: "Hype" },
  { id: "love", emoji: "❤️", label: "Love" },
] as const;

interface FloatingBurst {
  id: number;
  emoji: string;
  x: number;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function InteractiveProfilePhoto({
  src,
  alt,
  hasPhoto,
  onError,
}: {
  src: string;
  alt: string;
  hasPhoto: boolean;
  onError: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const [glare, setGlare] = useState({ x: 50, y: 50 });
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const rotateX = useSpring(rawX, { stiffness: 220, damping: 20 });
  const rotateY = useSpring(rawY, { stiffness: 220, damping: 20 });

  useEffect(() => {
    const mq = window.matchMedia?.("(hover: none), (pointer: coarse)");
    setIsTouchDevice(Boolean(mq?.matches));
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isTouchDevice) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(1, rect.width);
    const py = (e.clientY - rect.top) / Math.max(1, rect.height);
    rawX.set((0.5 - py) * 12);
    rawY.set((px - 0.5) * 12);
    setGlare({ x: px * 100, y: py * 100 });
  };

  const handleMouseLeave = () => {
    setHovered(false);
    rawX.set(0);
    rawY.set(0);
  };

  return (
    <div
      className="relative shrink-0"
      style={{ perspective: 900 }}
      onMouseEnter={() => !isTouchDevice && setHovered(true)}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <motion.div
        style={isTouchDevice ? undefined : { rotateX, rotateY, transformStyle: "preserve-3d" }}
        animate={!isTouchDevice && hovered ? { scale: 1.03, y: -3 } : { scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 20 }}
        style-shadow="true"
        className="relative z-20"
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-1.5 rounded-2xl bg-gradient-to-tr from-sky-500 via-indigo-500 to-purple-500 blur-md transition-opacity duration-300 ${
            hovered && !isTouchDevice ? "opacity-85" : "opacity-35"
          }`}
        />

        <div className="relative rounded-2xl overflow-hidden">
          {hasPhoto ? (
            <img
              src={src}
              alt={alt}
              onError={onError}
              className="relative w-32 h-40 rounded-2xl object-cover object-top border-2 border-white/25 shadow-xl block"
            />
          ) : (
            <div
              aria-label="AP monogram"
              className="relative w-28 h-28 rounded-2xl border border-[var(--text)] bg-[var(--bg)] flex items-center justify-center text-3xl font-bold font-mono-tabular"
            >
              AP
            </div>
          )}

          {!isTouchDevice && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-2xl transition-opacity duration-200"
              style={{
                opacity: hovered ? 1 : 0,
                background: `radial-gradient(circle 95px at ${glare.x}% ${glare.y}%, rgba(255,255,255,0.26), rgba(139,92,246,0.12) 45%, transparent 75%)`,
              }}
            />
          )}
        </div>

        <motion.span
          animate={isTouchDevice ? undefined : { y: [0, -3, 0] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -bottom-2 -right-2 px-2 py-0.5 rounded-full bg-slate-950 border border-amber-400/60 text-amber-300 text-[10px] font-extrabold shadow-lg flex items-center gap-1"
        >
          <Sparkles className="w-3 h-3" /> Creator
        </motion.span>
      </motion.div>
    </div>
  );
}

function ScrollGradientStory({ text }: { text: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [progress, setProgress] = useState(0);

  const paragraphs = useMemo(
    () =>
      text
        .split("\n\n")
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => p.split(/\s+/)),
    [text]
  );

  const totalWords = useMemo(
    () => Math.max(1, paragraphs.reduce((sum, words) => sum + words.length, 0)),
    [paragraphs]
  );

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (mq?.matches) {
      setProgress(1);
      return;
    }

    let rafId = 0;
    const update = () => {
      rafId = 0;
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const startY = vh * 0.85;
      const endY = vh * 0.2;
      const raw = (startY - rect.top) / Math.max(1, startY - endY + rect.height * 0.45);
      const clamped = Math.max(0, Math.min(1, raw));
      setProgress(clamped);
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  let runningIndex = 0;

  return (
    <div
      ref={containerRef}
      aria-label="About RAGNAROK Story"
      className="border-t border-[var(--border)] pt-6"
    >
      <div className="space-y-6">
        {paragraphs.map((words, pIdx) => {
          const isFirst = pIdx === 0;
          const isLast = pIdx === paragraphs.length - 1;
          return (
            <p
              key={pIdx}
              className={`text-xl sm:text-2xl md:text-[26px] leading-[1.52] tracking-tight ${
                isLast ? "font-bold pt-2" : "font-semibold"
              }`}
            >
              {words.map((word, wIdx) => {
                const idx = runningIndex++;
                const wordStart = (idx / totalWords) * 0.7;
                const reveal = isFirst
                  ? 1
                  : Math.max(0, Math.min(1, (progress - wordStart) / 0.28));
                const t = totalWords > 1 ? idx / (totalWords - 1) : 0;
                const bgPos = `${Math.round(t * 100)}% 50%`;

                return (
                  <span key={`${pIdx}-${wIdx}`} className="relative inline-block mr-[0.28em]">
                    <span className="text-zinc-300/65 select-none">{word}</span>
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 transition-opacity duration-150"
                      style={{
                        opacity: reveal,
                        backgroundImage: isFirst
                          ? "linear-gradient(90deg, #8b5cf6 0%, #c026d3 50%, #ec4899 100%)"
                          : "linear-gradient(90deg, #60a5fa 0%, #8b5cf6 35%, #d946ef 70%, #f472b6 100%)",
                        backgroundSize: isFirst ? "100% 100%" : "280% 100%",
                        backgroundPosition: bgPos,
                        WebkitBackgroundClip: "text",
                        backgroundClip: "text",
                        color: "transparent",
                      }}
                    >
                      {word}
                    </span>
                  </span>
                );
              })}
            </p>
          );
        })}
      </div>
    </div>
  );
}

const WINDOWS_DOWNLOAD_URL =
  "https://github.com/jay5767/ragnarok-the-realm-of-rivals/releases/latest/download/Ragnarok-Windows.exe";
const ANDROID_DOWNLOAD_URL =
  "https://github.com/jay5767/ragnarok-the-realm-of-rivals/releases/latest/download/Ragnarok-Android.apk";

function CursorTrail({ count = 6 }: { count?: number }) {
  const dots = useRef<Array<HTMLSpanElement | null>>([]);
  const pts = useRef(Array.from({ length: count }, () => ({ x: -100, y: -100 })));
  const target = useRef({ x: -100, y: -100 });
  const [active, setActive] = useState(false);

  useEffect(() => {
    const finePointer =
      typeof window !== "undefined" &&
      window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!finePointer) return;

    let rafId = 0;
    let running = false;

    const tick = () => {
      let lead = target.current;
      let moving = false;
      pts.current.forEach((p, i) => {
        const dx = lead.x - p.x;
        const dy = lead.y - p.y;
        if (Math.abs(dx) > 0.15 || Math.abs(dy) > 0.15) moving = true;
        p.x += dx * 0.35;
        p.y += dy * 0.35;
        const el = dots.current[i];
        if (el) {
          el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0) translate(-50%, -50%)`;
        }
        lead = p;
      });
      if (moving) {
        rafId = requestAnimationFrame(tick);
      } else {
        running = false;
      }
    };

    const startLoop = () => {
      if (!running) {
        running = true;
        rafId = requestAnimationFrame(tick);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      target.current = { x: e.clientX, y: e.clientY };
      setActive((prev) => (prev ? prev : true));
      startLoop();
    };
    const onMouseLeave = () => {
      setActive(false);
      if (running) {
        cancelAnimationFrame(rafId);
        running = false;
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("mouseleave", onMouseLeave);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("mouseleave", onMouseLeave);
    };
  }, [count]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40 transition-opacity duration-200"
      style={{ opacity: active ? 1 : 0 }}
    >
      {Array.from({ length: count }).map((_, i) => (
        <span
          key={i}
          ref={(el) => {
            dots.current[i] = el;
          }}
          className="trail-dot"
        />
      ))}
    </div>
  );
}

function StarRating({
  count = 5,
  onRate,
}: {
  count?: number;
  onRate?: (n: number) => void;
}) {
  const [value, setValue] = useState<number>(() => {
    const saved = Number(localStorage.getItem("ctp-about-star-rating") ?? "0");
    return Number.isFinite(saved) && saved >= 0 && saved <= count ? saved : 0;
  });
  const [hover, setHover] = useState(0);
  const [popIndex, setPopIndex] = useState<number | null>(null);
  const popTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (popTimerRef.current !== null) window.clearTimeout(popTimerRef.current);
    };
  }, []);

  const handleSelect = (n: number) => {
    setValue(n);
    localStorage.setItem("ctp-about-star-rating", String(n));
    setPopIndex(n);
    if (popTimerRef.current !== null) window.clearTimeout(popTimerRef.current);
    popTimerRef.current = window.setTimeout(() => setPopIndex(null), 260);
    onRate?.(n);
  };

  return (
    <div
      className="inline-flex items-center gap-0.5"
      onMouseLeave={() => setHover(0)}
      role="radiogroup"
      aria-label="Rate Ragnarok"
    >
      {Array.from({ length: count }).map((_, i) => {
        const n = i + 1;
        const lit = (hover || value) >= n;
        const popping = popIndex === n;
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`Rate ${n} out of ${count} stars`}
            onMouseEnter={() => setHover(n)}
            onClick={() => handleSelect(n)}
            className={`star text-xl ${lit ? "on" : ""} ${popping ? "pop" : ""}`.trim()}
          >
            ★
          </button>
        );
      })}
    </div>
  );
}

export function AboutPage() {
  const { showToast } = useToast();
  const { playSound, hapticsOn, toggleHaptics } = useSound();
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [about, setAbout] = useState<AboutInfo>({
    name: "Ashutosh Pandey",
    tagline: "",
    bio: "",
    photo: "/about/ashutosh.jpg",
    github: "",
    linkedin: "",
    email: "",
  });
  const [imgFailed, setImgFailed] = useState(false);
  const { user, apiFetch } = useAuth();
  const [copiedEmail, setCopiedEmail] = useState(false);

  const trackAppDownload = (platform: "windows" | "android" | "pwa") => {
    void apiFetch("/api/app-downloads", {
      method: "POST",
      keepalive: true,
      body: JSON.stringify({
        platform,
        actorName: user?.displayName || defaultNickname.trim() || "Guest",
      }),
    }).catch(() => {});
  };

  const setDirectionEdge = (e: React.PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--edge-x", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--edge-y", `${e.clientY - r.top}px`);
  };
  const [showDownloadOptions, setShowDownloadOptions] = useState(false);
  const [defaultNickname, setDefaultNickname] = useState(
    () => localStorage.getItem(LAST_NICKNAME_KEY) ?? ""
  );
  const [defaultAvatarId, setDefaultAvatarId] = useState(() =>
    sanitizeAvatarId(localStorage.getItem(LAST_AVATAR_KEY) ?? DEFAULT_AVATAR_ID)
  );
  const [showDefaultAvatarPicker, setShowDefaultAvatarPicker] = useState(false);
  const [activeTab, setActiveTab] = useState<"games" | "stack" | "flow">("games");
  const [selectedGameId, setSelectedGameId] = useState<string>(
    PLANNED_GAME_CATALOG[0]?.id ?? "imposter"
  );
  const [reactionCounts, setReactionCounts] = useState<Record<string, number>>({
    fire: 12,
    gg: 9,
    rocket: 7,
    love: 15,
  });
  const [bursts, setBursts] = useState<FloatingBurst[]>([]);

  useEffect(() => {
    let active = true;
    fetch(apiUrl("/api/about"))
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AboutInfo | null) => {
        if (active && data) setAbout(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  const handleInstallPwa = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") {
        showToast("Installing RAGNAROK app...", "success");
      }
      setInstallPrompt(null);
      return;
    }
    showToast("Use browser menu → 'Install app' or 'Add to Home Screen'!", "info");
  };

  const hasPhoto = isPopulated(about.photo) && !imgFailed;
  const hasGithub = isPopulated(about.github);
  const hasLinkedin = isPopulated(about.linkedin);
  const hasEmail = isPopulated(about.email);

  const copyEmail = async () => {
    if (!hasEmail) return;
    const ok = await copyToClipboard(about.email);
    if (ok) {
      setCopiedEmail(true);
      playSound("success");
      showToast("Email copied to clipboard", "success");
      window.setTimeout(() => setCopiedEmail(false), 1600);
    } else {
      showToast("Could not copy email", "error");
    }
  };

  const triggerReaction = (id: string, emoji: string) => {
    playSound("notify");
    setReactionCounts((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
    const burstId = Date.now() + Math.random();
    const x = Math.round((Math.random() - 0.5) * 44);
    setBursts((prev) => [...prev.slice(-10), { id: burstId, emoji, x }]);
    window.setTimeout(() => {
      setBursts((prev) => prev.filter((b) => b.id !== burstId));
    }, 900);
  };

  const visibleCatalog = isSecretGamesUnlocked()
    ? PLANNED_GAME_CATALOG
    : PLANNED_GAME_CATALOG.filter((g) => !LOCKED_GAME_IDS.has(g.id));

  const selectedGame =
    visibleCatalog.find((g) => g.id === selectedGameId) ?? visibleCatalog[0];

  return (
    <div className="ctp-container py-8 sm:py-12 relative overflow-hidden">
      {/* Subtle static radial ambient background orbs (no continuous blur animation) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-24 w-80 h-80 rounded-full"
        style={{ background: "radial-gradient(circle, rgba(14,165,233,0.16) 0%, transparent 70%)" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-40 -right-24 w-96 h-96 rounded-full"
        style={{ background: "radial-gradient(circle, rgba(16,185,129,0.14) 0%, transparent 70%)" }}
      />

      <CursorTrail count={6} />
      <div className="max-w-3xl mx-auto space-y-6 relative z-10">
        <motion.div
          initial={{ opacity: 0, x: -12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.25 }}
          className="flex items-center justify-between gap-3"
        >
          <Link to="/" className="ctp-btn-secondary w-fit">
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
        </motion.div>

        {/* Hero Profile Card */}
        <motion.section
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className="ctp-card p-6 sm:p-7 space-y-6 relative overflow-hidden"
        >
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-7 sm:gap-8 text-center sm:text-left">
            <InteractiveProfilePhoto
              src={about.photo}
              alt={about.name}
              hasPhoto={hasPhoto}
              onError={() => setImgFailed(true)}
            />

            <div className="relative space-y-3 flex-1 rounded-2xl p-2 -m-2">
              <h1 className="fx-glitch block" data-text={about.name}>
                {about.name}
              </h1>
              <div className="relative space-y-1">
                <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text)]">
                  Ideas into experiences.
                </h2>
                <p className="text-lg sm:text-xl font-extrabold tracking-tight bg-gradient-to-r from-violet-500 via-fuchsia-500 to-pink-500 dark:from-violet-400 dark:via-fuchsia-400 dark:to-pink-400 bg-clip-text text-transparent">
                  Built to bring people together.
                </p>
              </div>
              <p className="relative text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed max-w-xl">
                I enjoy building interactive experiences, experimenting with technology and creating games people can enjoy together.
              </p>
              <div className="relative flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                <span className="rounded-full border border-violet-500/35 bg-violet-500/12 px-3 py-1 text-xs font-semibold text-violet-700 dark:text-violet-300">
                  AI &amp; ML
                </span>
                <span className="rounded-full border border-sky-500/35 bg-sky-500/12 px-3 py-1 text-xs font-semibold text-sky-700 dark:text-sky-300">
                  Game Development
                </span>
                <span className="rounded-full border border-emerald-500/35 bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  Creative Building
                </span>
              </div>
            </div>
          </div>

          {/* Contact & Social Actions */}
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 pt-4 border-t border-[var(--border)]">
            <motion.a
              whileTap={{ scale: 0.97 }}
              href="https://t.me/GaminggClips"
              target="_blank"
              rel="noopener noreferrer"
              onPointerEnter={setDirectionEdge}
              onPointerLeave={setDirectionEdge}
              className="btn fx-19 direction-btn"
              aria-label="Telegram Channel"
            >
              <i aria-hidden="true" />
              <span className="btn-label">
                <Send className="w-4 h-4 text-indigo-400" />
                <span>Telegram Channel</span>
              </span>
            </motion.a>
              {hasGithub && (
                <motion.a
                  whileTap={{ scale: 0.97 }}
                  href={about.github}
                  target="_blank"
                  rel="noopener noreferrer"
                  onPointerEnter={setDirectionEdge}
                  onPointerLeave={setDirectionEdge}
                  className="btn fx-19 direction-btn"
                  aria-label="GitHub"
                >
                  <i aria-hidden="true" />
                  <span className="btn-label">
                    <Github className="w-4 h-4" />
                    <span>GitHub</span>
                  </span>
                </motion.a>
              )}
              {hasLinkedin && (
                <motion.a
                  whileTap={{ scale: 0.97 }}
                  href={about.linkedin}
                  target="_blank"
                  rel="noopener noreferrer"
                  onPointerEnter={setDirectionEdge}
                  onPointerLeave={setDirectionEdge}
                  className="btn fx-19 direction-btn"
                  aria-label="LinkedIn"
                >
                  <i aria-hidden="true" />
                  <span className="btn-label">
                    <Linkedin className="w-4 h-4" />
                    <span>LinkedIn</span>
                  </span>
                </motion.a>
              )}
              {hasEmail && (
                <div className="inline-flex items-center gap-3">
                  <motion.a
                    whileTap={{ scale: 0.97 }}
                    href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(about.email)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onPointerEnter={setDirectionEdge}
                    onPointerLeave={setDirectionEdge}
                    className="btn fx-19 direction-btn"
                    aria-label={about.email}
                  >
                    <i aria-hidden="true" />
                    <span className="btn-label">
                      <Mail className="w-4 h-4" />
                      <span>{about.email}</span>
                    </span>
                  </motion.a>
                  <motion.button
                    whileTap={{ scale: 0.94 }}
                    type="button"
                    onClick={copyEmail}
                    onPointerEnter={setDirectionEdge}
                    onPointerLeave={setDirectionEdge}
                    aria-label="Copy email address"
                    className={`btn fx-19 direction-btn min-w-[44px] ${
                      copiedEmail ? "!text-emerald-400" : ""
                    }`}
                  >
                    <i aria-hidden="true" />
                    <span className="btn-label">
                      <AnimatePresence mode="wait" initial={false}>
                        {copiedEmail ? (
                          <motion.span
                            key="copied"
                            initial={{ opacity: 0, scale: 0.85 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.85 }}
                            transition={{ duration: 0.15 }}
                            className="inline-flex items-center gap-1.5 text-xs font-bold"
                          >
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Copied!</span>
                          </motion.span>
                        ) : (
                          <motion.span
                            key="copy"
                            initial={{ opacity: 0, scale: 0.85 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.85 }}
                            transition={{ duration: 0.15 }}
                            className="inline-flex items-center justify-center"
                          >
                            <Copy className="w-4 h-4" />
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </span>
                  </motion.button>
                </div>
              )}
            </div>

            {/* Apple-style Scroll-Driven Gradient Editorial Story inside the same box */}
            {isPopulated(about.bio) && <ScrollGradientStory text={about.bio} />}
        </motion.section>

        {/* Download Apps (Windows & Android) — hidden when already running inside the installed app */}
        {!isStandaloneApp() ? (
          <motion.section
            id="get-app"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.05 }}
          className="ctp-card-solid p-5 sm:p-6 space-y-4 scroll-mt-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2">
                <Download className="w-5 h-5 text-emerald-400" />
                Download App
              </h2>
              <p className="text-xs sm:text-sm text-[var(--muted)]">
                Same live multiplayer games, zero-lag local assets, and tactile haptics.
              </p>
            </div>
            <div className="inline-flex sm:hidden items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--muted)]">
                <Vibrate className="w-3.5 h-3.5" />
                Haptics
              </span>
              <SpringSwitch
                checked={hapticsOn}
                onChange={toggleHaptics}
                ariaLabel="Toggle haptics"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              type="button"
              onClick={() => setShowDownloadOptions((v) => !v)}
              data-testid="download-app-toggle-btn"
              className="ctp-btn-primary text-sm px-5 py-2.5 inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>{showDownloadOptions ? "Hide Download Options" : "Download App"}</span>
            </motion.button>
          </div>

          {showDownloadOptions && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
              <motion.a
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
                href={WINDOWS_DOWNLOAD_URL}
                onClick={() => trackAppDownload("windows")}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="download-windows-btn"
                className="rounded-xl border border-sky-500/35 bg-gradient-to-br from-sky-500/15 to-blue-600/10 p-4 flex items-center justify-between gap-3 hover:border-sky-400 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400/35 flex items-center justify-center shrink-0">
                    <Monitor className="w-5 h-5 text-sky-400" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold">Download on Windows</div>
                    <div className="text-[11px] text-[var(--muted)] truncate">
                      Portable .exe desktop app
                    </div>
                  </div>
                </div>
                <span className="px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-extrabold shrink-0">
                  .EXE
                </span>
              </motion.a>

              <motion.a
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
                href={ANDROID_DOWNLOAD_URL}
                onClick={() => trackAppDownload("android")}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="download-android-btn"
                className="rounded-xl border border-emerald-500/35 bg-gradient-to-br from-emerald-500/15 to-teal-600/10 p-4 flex items-center justify-between gap-3 hover:border-emerald-400 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/35 flex items-center justify-center shrink-0">
                    <Smartphone className="w-5 h-5 text-emerald-400" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold">Download on Android</div>
                    <div className="text-[11px] text-[var(--muted)] truncate">
                      Native .apk + Vibration Haptics
                    </div>
                  </div>
                </div>
                <span className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-extrabold shrink-0">
                  .APK
                </span>
              </motion.a>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[var(--muted)]">
            <span>Prefer instant install without downloading an installer?</span>
            <button
              type="button"
              onClick={() => {
                trackAppDownload("pwa");
                void handleInstallPwa();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-white/5 hover:bg-white/10 text-[var(--text)] font-bold transition"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              <span>Install Web App (PWA)</span>
            </button>
          </div>
          </motion.section>
        ) : (
          <section className="ctp-card-solid px-5 py-3.5 flex items-center justify-between gap-3">
            <span className="text-xs sm:text-sm font-semibold text-[var(--muted)]">
              Running in App Mode · Zero-lag local assets
            </span>
            <div className="inline-flex sm:hidden items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--muted)]">
                <Vibrate className="w-3.5 h-3.5" />
                Haptics
              </span>
              <SpringSwitch
                checked={hapticsOn}
                onChange={toggleHaptics}
                ariaLabel="Toggle haptics"
              />
            </div>
          </section>
        )}

        {/* Animated Quick Stats Strip */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.08 }}
          className="grid grid-cols-2 sm:grid-cols-4 gap-3"
        >
          {[
            { icon: Gamepad2, value: `${PLANNED_GAME_CATALOG.length}`, label: "Party Games", tint: "text-amber-400" },
            { icon: Zap, value: "Real-Time", label: "Socket.IO Sync", tint: "text-emerald-400" },
            { icon: Users, value: "Zero", label: "Login Required", tint: "text-sky-400" },
            { icon: Globe, value: "Any Device", label: "Phone & PC", tint: "text-fuchsia-400" },
          ].map((stat, idx) => (
            <motion.div
              key={stat.label}
              whileHover={{ y: -3, scale: 1.02 }}
              transition={{ type: "spring", stiffness: 320, damping: 20 }}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="ctp-card-solid p-4 flex flex-col items-center text-center gap-1 cursor-default"
            >
              <stat.icon className={`w-5 h-5 ${stat.tint}`} />
              <div className="text-lg sm:text-xl font-extrabold font-mono-tabular">
                {stat.value}
              </div>
              <div className="text-[11px] text-[var(--muted)] font-medium">{stat.label}</div>
              <span className="sr-only">{idx}</span>
            </motion.div>
          ))}
        </motion.section>

        {/* Interactive Explorer Tabs: Games / Tech Stack / How It Works */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.14 }}
          className="ctp-card-solid p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                Inside {SITE_CONFIG.name}
              </h2>
              <p className="text-xs sm:text-sm text-[var(--muted)]">
                Explore the games, tech stack, and instant multiplayer flow.
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-black/20 p-1 border border-[var(--border)] self-start">
              {[
                { id: "games" as const, label: "Games", icon: Gamepad2 },
                { id: "stack" as const, label: "Tech Stack", icon: Layers },
                { id: "flow" as const, label: "How It Works", icon: Share2 },
              ].map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      playSound("notify");
                      setActiveTab(tab.id);
                    }}
                    className={`relative px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                      active ? "text-white" : "text-[var(--muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="about-tab-pill"
                        transition={{ type: "spring", stiffness: 380, damping: 30 }}
                        className="absolute inset-0 rounded-lg bg-sky-600 shadow-sm"
                      />
                    )}
                    <tab.icon className="w-3.5 h-3.5 relative z-10" />
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <AnimatePresence mode="wait">
            {activeTab === "games" && (
              <motion.div
                key="games"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="space-y-4"
              >
                <div className="flex flex-wrap gap-2">
                  {visibleCatalog.map((g) => {
                    const isSel = g.id === selectedGame?.id;
                    return (
                      <motion.button
                        key={g.id}
                        whileTap={{ scale: 0.95 }}
                        type="button"
                        onClick={() => {
                          playSound("notify");
                          setSelectedGameId(g.id);
                        }}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                          isSel
                            ? "bg-sky-600 text-white border-sky-400 shadow-md"
                            : "bg-white/5 text-[var(--muted)] border-[var(--border)] hover:text-[var(--text)] hover:bg-white/10"
                        }`}
                      >
                        {g.name}
                      </motion.button>
                    );
                  })}
                </div>

                {selectedGame && (
                  <motion.div
                    key={selectedGame.id}
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.2 }}
                    className="rounded-xl bg-black/20 border border-[var(--border)] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base sm:text-lg font-extrabold">
                          {selectedGame.name}
                        </h3>
                        <p className="text-xs sm:text-sm text-[var(--muted)]">
                          {selectedGame.description}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-bold font-mono-tabular">
                        {selectedGame.minPlayers}–{selectedGame.maxPlayers} Players
                      </span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-[var(--muted)]">
                      {selectedGame.howToPlay.steps.slice(0, 3).map((step, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="w-4 h-4 rounded-full bg-sky-500/20 text-sky-400 text-[10px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                            {i + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="pt-1">
                      <Link
                        to={`/create?game=${selectedGame.id}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow transition"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Play {selectedGame.name} Now
                      </Link>
                    </div>
                  </motion.div>
                )}
              </motion.div>
            )}

            {activeTab === "stack" && (
              <motion.div
                key="stack"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-2 sm:grid-cols-3 gap-3"
              >
                {TECH_STACK.map((item, idx) => (
                  <motion.div
                    key={item.name}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.04 }}
                    whileHover={{ y: -3, scale: 1.02 }}
                    className={`rounded-xl bg-gradient-to-br ${item.color} border p-3.5 space-y-1`}
                  >
                    <div className="text-sm font-extrabold">{item.name}</div>
                    <div className="text-[11px] opacity-85">{item.detail}</div>
                  </motion.div>
                ))}
              </motion.div>
            )}

            {activeTab === "flow" && (
              <motion.div
                key="flow"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-1 sm:grid-cols-3 gap-3"
              >
                {[
                  {
                    step: "01",
                    title: "Create a Room",
                    desc: "Pick any game, choose bots or friends, and start in one tap.",
                  },
                  {
                    step: "02",
                    title: "Share Link or Code",
                    desc: "Send your 5-character room code across phones or laptops.",
                  },
                  {
                    step: "03",
                    title: "Play Live Together",
                    desc: "Server-authoritative sync keeps scores, turns, and timers fair.",
                  },
                ].map((card, i) => (
                  <motion.div
                    key={card.step}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.06 }}
                    whileHover={{ y: -3 }}
                    className="rounded-xl bg-black/20 border border-[var(--border)] p-4 space-y-1.5"
                  >
                    <span className="text-xs font-black font-mono-tabular text-sky-400">
                      STEP {card.step}
                    </span>
                    <div className="text-sm font-extrabold">{card.title}</div>
                    <p className="text-xs text-[var(--muted)] leading-relaxed">{card.desc}</p>
                  </motion.div>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.section>

        {/* Interactive Cheer / Reaction Bar */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.2 }}
          className="ctp-card p-5 flex flex-col sm:flex-row items-center justify-between gap-4 relative overflow-visible"
        >
          <div className="text-center sm:text-left space-y-1.5">
            <div className="text-sm font-extrabold flex items-center justify-center sm:justify-start gap-1.5">
              <Flame className="w-4 h-4 text-amber-400" />
              Enjoying {SITE_CONFIG.name}?
            </div>
            <p className="text-xs text-[var(--muted)]">
              Tap a reaction or leave a star rating!
            </p>
            <div className="pt-0.5">
              <StarRating
                onRate={(n) => {
                  playSound("success");
                  showToast(`Rated ${SITE_CONFIG.name} ${n}/5 ★`, "success");
                }}
              />
            </div>
          </div>

          <div className="relative flex flex-wrap items-center justify-center gap-2">
            {/* Floating emoji burst particles */}
            <AnimatePresence>
              {bursts.map((b) => (
                <motion.span
                  key={b.id}
                  initial={{ opacity: 1, y: 0, x: b.x, scale: 0.8 }}
                  animate={{ opacity: 0, y: -56, x: b.x * 1.4, scale: 1.5 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.85, ease: "easeOut" }}
                  className="pointer-events-none absolute -top-4 left-1/2 text-xl select-none z-30"
                >
                  {b.emoji}
                </motion.span>
              ))}
            </AnimatePresence>

            {REACTIONS.map((r) => (
              <motion.button
                key={r.id}
                whileHover={{ y: -2, scale: 1.05 }}
                whileTap={{ scale: 0.9 }}
                type="button"
                onClick={() => triggerReaction(r.id, r.emoji)}
                className="px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-[var(--border)] text-xs font-bold flex items-center gap-1.5 transition"
              >
                <span>{r.emoji}</span>
                <span>{r.label}</span>
                <span className="font-mono-tabular text-[var(--muted)]">
                  {reactionCounts[r.id] ?? 0}
                </span>
              </motion.button>
            ))}
          </div>
        </motion.section>

        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="ctp-card-solid p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <PlayerAvatar
                avatarId={defaultAvatarId}
                initials={(defaultNickname.trim().slice(0, 2) || "ME").toUpperCase()}
                size="md"
              />
              <div>
                <h2 className="fx-microchip text-sm sm:text-base font-bold tracking-tight">
                  Default Player Name &amp; Avatar
                </h2>
                <p className="text-xs text-[var(--muted)] mt-1">
                  Set this once here — it auto-fills whenever you create or join a game.
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-expanded={showDefaultAvatarPicker}
              onClick={() => setShowDefaultAvatarPicker((v) => !v)}
              className="btn fx-13 !min-h-[38px] !px-3 !py-1.5 !rounded-xl !text-xs !normal-case !tracking-normal !border-[var(--border)] hover:!border-[var(--bink)] font-bold"
            >
              <span className="btn-label">
                {showDefaultAvatarPicker ? "Hide Avatars" : "Choose Avatar"}
              </span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              maxLength={18}
              value={defaultNickname}
              onChange={(e) => {
                const v = e.target.value;
                setDefaultNickname(v);
                localStorage.setItem(LAST_NICKNAME_KEY, v.trim());
                localStorage.setItem(LAST_AVATAR_KEY, defaultAvatarId);
              }}
              placeholder="Your default nickname..."
              className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm text-[var(--text)] focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                localStorage.setItem(LAST_NICKNAME_KEY, defaultNickname.trim());
                localStorage.setItem(LAST_AVATAR_KEY, defaultAvatarId);
                playSound("success");
                showToast("Default name & avatar saved for games!");
              }}
              className="btn fx-26 !min-h-[40px] !px-4 !py-2 !rounded-xl !text-xs !normal-case !tracking-normal font-bold shrink-0"
            >
              <span className="btn-label">Save Default</span>
            </button>
          </div>

          <div className={`spring-avatar-drawer ${showDefaultAvatarPicker ? "expanded" : ""}`}>
            <div className="pt-2 border-t border-[var(--border)] h-[322px] overflow-y-auto">
              <AvatarPicker
                value={defaultAvatarId}
                onChange={(nextId) => {
                  setDefaultAvatarId(nextId);
                  localStorage.setItem(LAST_AVATAR_KEY, nextId);
                  playSound("notify");
                }}
                initialsPreview={(defaultNickname.trim().slice(0, 2) || "ME").toUpperCase()}
                compact
              />
            </div>
          </div>
        </motion.section>

        <FeedbackBlock />
      </div>
    </div>
  );
}
