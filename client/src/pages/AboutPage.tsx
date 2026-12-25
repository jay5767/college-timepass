import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useMotionValue, useSpring } from "framer-motion";
import { FeedbackBlock } from "../feedback/FeedbackBlock";
import {
  ArrowLeft,
  Check,
  Code2,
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

const PHOTO_PARTICLES = [
  { id: 1, x: -12, y: -14, color: "bg-sky-400", size: "w-1.5 h-1.5", delay: 0 },
  { id: 2, x: 132, y: -10, color: "bg-violet-400", size: "w-2 h-2", delay: 0.15 },
  { id: 3, x: -14, y: 84, color: "bg-indigo-400", size: "w-1.5 h-1.5", delay: 0.3 },
  { id: 4, x: 136, y: 112, color: "bg-fuchsia-400", size: "w-1.5 h-1.5", delay: 0.2 },
  { id: 5, x: 56, y: -16, color: "bg-blue-400", size: "w-1.5 h-1.5", delay: 0.1 },
];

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
  const rotateX = useSpring(rawX, { stiffness: 240, damping: 20 });
  const rotateY = useSpring(rawY, { stiffness: 240, damping: 20 });

  useEffect(() => {
    const mq = window.matchMedia?.("(hover: none), (pointer: coarse)");
    setIsTouchDevice(Boolean(mq?.matches));
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isTouchDevice) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(1, rect.width);
    const py = (e.clientY - rect.top) / Math.max(1, rect.height);
    rawX.set((0.5 - py) * 16);
    rawY.set((px - 0.5) * 16);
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
      {/* Floating purple-blue particles on hover (desktop only) */}
      <AnimatePresence>
        {hovered &&
          !isTouchDevice &&
          PHOTO_PARTICLES.map((p) => (
            <motion.span
              key={p.id}
              aria-hidden="true"
              initial={{ opacity: 0, scale: 0.4, y: 4 }}
              animate={{
                opacity: [0, 0.9, 0.4, 0.9],
                scale: [0.6, 1.15, 0.85, 1.05],
                y: [0, -10, -4, -14],
              }}
              exit={{ opacity: 0, scale: 0.3 }}
              transition={{ duration: 2.2, delay: p.delay, repeat: Infinity, ease: "easeInOut" }}
              style={{ left: p.x, top: p.y }}
              className={`pointer-events-none absolute z-20 rounded-full ${p.color} ${p.size} shadow-[0_0_8px_rgba(139,92,246,0.9)]`}
            />
          ))}
      </AnimatePresence>

      <motion.div
        style={isTouchDevice ? undefined : { rotateX, rotateY, transformStyle: "preserve-3d" }}
        animate={!isTouchDevice && hovered ? { scale: 1.035 } : { scale: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 20 }}
        className="relative"
      >
        {/* Subtle blue-purple holographic glow around the border */}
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

          {/* Soft radial light reflection following the cursor */}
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

interface SmokeWisp {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
  phase: number;
  hue: "blue" | "violet" | "purple" | "pink";
}

function LucidSmokeName({ name }: { name: string }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const upperName = name.toUpperCase();

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const isMobile = window.innerWidth < 640;

    let width = 1;
    let height = 1;
    let dpr = 1;
    let emitterXs: number[] = [];
    let baselineTopY = 58;

    const measureEmitters = () => {
      const rect = wrap.getBoundingClientRect();
      width = Math.max(100, Math.round(rect.width));
      height = Math.max(90, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);

      const letters = wrap.querySelectorAll<HTMLElement>("[data-smoke-letter]");
      const xs: number[] = [];
      let minTop = height * 0.55;
      letters.forEach((el) => {
        const lr = el.getBoundingClientRect();
        if (lr.width > 2) {
          xs.push(lr.left - rect.left + lr.width * 0.5);
          minTop = Math.min(minTop, lr.top - rect.top + lr.height * 0.25);
        }
      });
      emitterXs = xs.length > 0 ? xs : [width * 0.25, width * 0.5, width * 0.75];
      baselineTopY = Math.max(38, minTop);
    };

    measureEmitters();

    const wisps: SmokeWisp[] = [];
    const maxWisps = isMobile ? 42 : 78;
    const hues: SmokeWisp["hue"][] = ["blue", "violet", "purple", "pink"];

    const spawnWisp = (randomInitialLife = false) => {
      const ex = emitterXs[Math.floor(Math.random() * emitterXs.length)] ?? width * 0.5;
      const maxLife = 1.3 + Math.random() * 1.4;
      wisps.push({
        x: ex + (Math.random() - 0.5) * 14,
        y: baselineTopY + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 9,
        vy: -(24 + Math.random() * 28),
        r: (isMobile ? 8 : 11) + Math.random() * 14,
        life: randomInitialLife ? Math.random() * maxLife : 0,
        maxLife,
        phase: Math.random() * Math.PI * 2,
        hue: hues[Math.floor(Math.random() * hues.length)]!,
      });
    };

    for (let i = 0; i < maxWisps; i++) spawnWisp(true);

    const colorStopFor = (hue: SmokeWisp["hue"], alpha: number) => {
      if (hue === "blue") return `rgba(56, 189, 248, ${alpha})`;
      if (hue === "violet") return `rgba(124, 58, 237, ${alpha})`;
      if (hue === "purple") return `rgba(168, 85, 247, ${alpha})`;
      return `rgba(244, 114, 182, ${alpha * 0.75})`;
    };

    let rafId = 0;
    let last = performance.now();

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";

      for (let i = wisps.length - 1; i >= 0; i--) {
        const w = wisps[i]!;
        if (!reducedMotion) {
          w.life += dt;
          if (w.life >= w.maxLife) {
            wisps.splice(i, 1);
            spawnWisp(false);
            continue;
          }
          const sway = Math.sin(w.life * 3.6 + w.phase) * 14;
          w.x += (w.vx + sway) * dt;
          w.y += w.vy * dt;
        }

        const t = w.life / w.maxLife;
        const flicker = 0.85 + 0.15 * Math.sin(now * 0.008 + w.phase);
        const alpha = Math.sin(t * Math.PI) * 0.24 * flicker;
        const radius = w.r * (0.7 + t * 0.9);

        const grad = ctx.createRadialGradient(w.x, w.y, 0, w.x, w.y, radius);
        grad.addColorStop(0, colorStopFor(w.hue, alpha));
        grad.addColorStop(0.5, colorStopFor(w.hue, alpha * 0.45));
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(w.x, w.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalCompositeOperation = "source-over";
      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    rafId = window.requestAnimationFrame(drawFrame);
    const ro = new ResizeObserver(measureEmitters);
    ro.observe(wrap);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [upperName]);

  return (
    <div ref={wrapRef} className="relative pt-10 sm:pt-12 pb-1">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full"
      />
      <h1
        className="relative z-10 text-3xl sm:text-[42px] font-black tracking-[0.05em] leading-[1.08] select-text"
        style={{
          color: "#0b0f1e",
          WebkitTextStroke: "1.4px rgba(139, 92, 246, 0.92)",
          textShadow:
            "0 0 12px rgba(56, 189, 248, 0.65), 0 0 24px rgba(139, 92, 246, 0.45), 0 -4px 18px rgba(244, 114, 182, 0.28)",
        }}
      >
        {upperName.split("").map((ch, idx) =>
          ch === " " ? (
            <span key={idx} className="inline-block w-[0.3em]">
              {" "}
            </span>
          ) : (
            <span key={idx} data-smoke-letter className="inline-block">
              {ch}
            </span>
          )
        )}
      </h1>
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
    <section
      ref={containerRef}
      aria-label="About RAGNAROK Story"
      className="rounded-3xl border border-white/10 bg-[#06070d] px-6 py-10 sm:px-10 sm:py-14 shadow-2xl"
    >
      <div className="max-w-2xl mx-auto space-y-6">
        {paragraphs.map((words, pIdx) => {
          const isLast = pIdx === paragraphs.length - 1;
          return (
            <p
              key={pIdx}
              className={`text-xl sm:text-2xl md:text-[26px] leading-[1.48] tracking-tight ${
                isLast ? "font-bold pt-2" : "font-semibold"
              }`}
            >
              {words.map((word, wIdx) => {
                const idx = runningIndex++;
                const wordStart = (idx / totalWords) * 0.72;
                const reveal = Math.max(0, Math.min(1, (progress - wordStart) / 0.28));
                // Map word position across Deep Violet -> Electric Purple -> Magenta -> Soft Pink
                const t = totalWords > 1 ? idx / (totalWords - 1) : 0;
                const bgPos = `${Math.round(t * 100)}% 50%`;

                return (
                  <span key={`${pIdx}-${wIdx}`} className="relative inline-block mr-[0.28em]">
                    <span className="text-zinc-500/45 select-none">{word}</span>
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        opacity: reveal,
                        backgroundImage:
                          "linear-gradient(90deg, #5b21b6 0%, #8b5cf6 35%, #d946ef 70%, #f472b6 100%)",
                        backgroundSize: "300% 100%",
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
    </section>
  );
}

const WINDOWS_DOWNLOAD_URL =
  "https://github.com/jay5767/ragnarok-the-realm-of-rivals/releases/latest/download/Ragnarok-Windows.exe";
const ANDROID_DOWNLOAD_URL =
  "https://github.com/jay5767/ragnarok-the-realm-of-rivals/releases/latest/download/Ragnarok-Android.apk";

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
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [showDownloadOptions, setShowDownloadOptions] = useState(false);
  const [bioGlow, setBioGlow] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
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
      {/* Subtle animated ambient background orbs */}
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.12, 1], opacity: [0.18, 0.28, 0.18] }}
        transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
        className="pointer-events-none absolute -top-24 -left-24 w-72 h-72 rounded-full bg-sky-500/20 blur-3xl"
      />
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.15, 1], opacity: [0.14, 0.24, 0.14] }}
        transition={{ duration: 10, repeat: Infinity, ease: "easeInOut", delay: 1 }}
        className="pointer-events-none absolute top-40 -right-24 w-80 h-80 rounded-full bg-emerald-500/20 blur-3xl"
      />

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
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-400 text-xs font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Live Multiplayer Hub
          </span>
        </motion.div>

        {/* Hero Profile Card */}
        <motion.section
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className="ctp-card p-6 sm:p-7 space-y-6 relative overflow-hidden"
        >
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 text-center sm:text-left">
            <InteractiveProfilePhoto
              src={about.photo}
              alt={about.name}
              hasPhoto={hasPhoto}
              onError={() => setImgFailed(true)}
            />

            <div
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setBioGlow({ x: e.clientX - rect.left, y: e.clientY - rect.top, active: true });
              }}
              onMouseLeave={() => setBioGlow((prev) => ({ ...prev, active: false }))}
              className="relative space-y-2.5 flex-1 rounded-2xl p-2 -m-2"
            >
              {/* Soft reactive smoke/glow aura following the cursor */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 transition-opacity duration-300 blur-xl"
                style={{
                  opacity: bioGlow.active ? 1 : 0,
                  background: `radial-gradient(210px circle at ${bioGlow.x}px ${bioGlow.y}px, rgba(56,189,248,0.22), rgba(168,85,247,0.16) 45%, rgba(52,211,153,0.1) 70%, transparent 100%)`,
                }}
              />
              <div className="relative inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/5 border border-[var(--border)] text-[11px] font-semibold text-[var(--muted)]">
                <Code2 className="w-3.5 h-3.5 text-sky-400" />
                Developer &amp; Game Designer
              </div>
              <LucidSmokeName name={about.name} />
              {isPopulated(about.tagline) && (
                <p
                  className="relative text-sm font-semibold transition-all duration-200 hover:tracking-[0.01em]"
                  style={{
                    backgroundImage: bioGlow.active
                      ? "linear-gradient(90deg, #38bdf8, #818cf8, #34d399)"
                      : "linear-gradient(90deg, #38bdf8, #38bdf8)",
                    WebkitBackgroundClip: "text",
                    backgroundClip: "text",
                    color: "transparent",
                  }}
                >
                  {about.tagline}
                </p>
              )}
            </div>
          </div>

          {/* Contact & Social Actions */}
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-4 border-t border-[var(--border)]">
            <motion.a
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.97 }}
              href="https://t.me/GaminggClips"
              target="_blank"
              rel="noopener noreferrer"
              className="ctp-btn-secondary"
            >
              <Send className="w-4 h-4 text-indigo-400" />
              <span>Telegram Channel</span>
            </motion.a>
              {hasGithub && (
                <motion.a
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.97 }}
                  href={about.github}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ctp-btn-secondary"
                >
                  <Github className="w-4 h-4" />
                  <span>GitHub</span>
                </motion.a>
              )}
              {hasLinkedin && (
                <motion.a
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.97 }}
                  href={about.linkedin}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ctp-btn-secondary"
                >
                  <Linkedin className="w-4 h-4" />
                  <span>LinkedIn</span>
                </motion.a>
              )}
              {hasEmail && (
                <div className="inline-flex items-center gap-2">
                  <motion.a
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.97 }}
                    href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(about.email)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ctp-btn-secondary"
                  >
                    <Mail className="w-4 h-4" />
                    <span>{about.email}</span>
                  </motion.a>
                  <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={copyEmail}
                    aria-label="Copy email address"
                    className="ctp-btn-secondary min-w-[44px] p-0"
                  >
                    {copiedEmail ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </motion.button>
                </div>
              )}
            </div>
        </motion.section>

        {/* Apple-style Scroll-Driven Gradient Editorial Story */}
        {isPopulated(about.bio) && <ScrollGradientStory text={about.bio} />}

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
            <button
              type="button"
              onClick={toggleHaptics}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition ${
                hapticsOn
                  ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-400"
                  : "bg-white/5 border-[var(--border)] text-[var(--muted)]"
              }`}
            >
              <Vibrate className="w-3.5 h-3.5" />
              <span>Haptics: {hapticsOn ? "ON" : "OFF"}</span>
            </button>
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
              onClick={() => void handleInstallPwa()}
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
            <button
              type="button"
              onClick={toggleHaptics}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition ${
                hapticsOn
                  ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-400"
                  : "bg-white/5 border-[var(--border)] text-[var(--muted)]"
              }`}
            >
              <Vibrate className="w-3.5 h-3.5" />
              <span>Haptics: {hapticsOn ? "ON" : "OFF"}</span>
            </button>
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
          <div className="text-center sm:text-left">
            <div className="text-sm font-extrabold flex items-center justify-center sm:justify-start gap-1.5">
              <Flame className="w-4 h-4 text-amber-400" />
              Enjoying {SITE_CONFIG.name}?
            </div>
            <p className="text-xs text-[var(--muted)]">
              Tap a reaction to send a live cheer!
            </p>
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
                <h2 className="text-base sm:text-lg font-bold tracking-tight">
                  Default Player Name &amp; Avatar
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  Set this once here — it auto-fills whenever you create or join a game.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowDefaultAvatarPicker((v) => !v)}
              className="ctp-btn-secondary min-h-[38px] px-3 text-xs font-bold"
            >
              {showDefaultAvatarPicker ? "Hide Avatars" : "Choose Avatar"}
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
              className="ctp-btn-primary text-xs px-4"
            >
              Save Default
            </button>
          </div>

          {showDefaultAvatarPicker && (
            <div className="pt-2 border-t border-[var(--border)]">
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
          )}
        </motion.section>

        <FeedbackBlock />
      </div>
    </div>
  );
}
