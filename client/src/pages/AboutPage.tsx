import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, Copy, Github, Linkedin, Mail } from "lucide-react";
import { SITE_CONFIG, type AboutInfo } from "@ctp/shared";
import { useToast } from "../components/Toast";
import { copyToClipboard } from "../utils/clipboard";
import { apiUrl } from "../utils/api";

function isPopulated(value?: string): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("<PASTE") || trimmed.includes("PLACEHOLDER")) return false;
  return true;
}

export function AboutPage() {
  const { showToast } = useToast();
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

  const hasPhoto = isPopulated(about.photo) && !imgFailed;
  const hasGithub = isPopulated(about.github);
  const hasLinkedin = isPopulated(about.linkedin);
  const hasEmail = isPopulated(about.email);

  const copyEmail = async () => {
    if (!hasEmail) return;
    const ok = await copyToClipboard(about.email);
    if (ok) {
      setCopiedEmail(true);
      showToast("Email copied to clipboard", "success");
      window.setTimeout(() => setCopiedEmail(false), 1600);
    } else {
      showToast("Could not copy email", "error");
    }
  };

  return (
    <div className="ctp-container py-12">
      <div className="max-w-2xl mx-auto space-y-8">
        <Link to="/" className="ctp-btn-secondary w-fit">
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </Link>

        <section className="ctp-card p-6 space-y-6">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 text-center sm:text-left">
            {hasPhoto ? (
              <img
                src={about.photo}
                alt={about.name}
                onError={() => setImgFailed(true)}
                className="w-32 h-40 rounded-2xl object-cover object-top border border-[var(--border)] shrink-0"
              />
            ) : (
              <div
                aria-label="AP monogram"
                className="w-28 h-28 rounded-xl border border-[var(--text)] bg-[var(--bg)] flex items-center justify-center text-3xl font-bold font-mono-tabular shrink-0"
              >
                AP
              </div>
            )}

            <div className="space-y-2">
              <h1 className="text-[40px] font-bold tracking-tight leading-tight">{about.name}</h1>
              {isPopulated(about.tagline) && (
                <p className="text-sm font-medium text-[var(--muted)]">{about.tagline}</p>
              )}
              {isPopulated(about.bio) && (
                <p className="text-base leading-relaxed">{about.bio}</p>
              )}
            </div>
          </div>

          {(hasGithub || hasLinkedin || hasEmail) && (
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 pt-4 border-t border-[var(--border)]">
              {hasGithub && (
                <a
                  href={about.github}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ctp-btn-secondary"
                >
                  <Github className="w-4 h-4" />
                  <span>GitHub</span>
                </a>
              )}
              {hasLinkedin && (
                <a
                  href={about.linkedin}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ctp-btn-secondary"
                >
                  <Linkedin className="w-4 h-4" />
                  <span>LinkedIn</span>
                </a>
              )}
              {hasEmail && (
                <div className="inline-flex items-center gap-2">
                  <a href={`mailto:${about.email}`} className="ctp-btn-secondary">
                    <Mail className="w-4 h-4" />
                    <span>{about.email}</span>
                  </a>
                  <button
                    type="button"
                    onClick={copyEmail}
                    aria-label="Copy email address"
                    className="ctp-btn-secondary min-w-[44px] p-0"
                  >
                    {copiedEmail ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="ctp-card-solid p-6 space-y-3">
          <h2 className="text-2xl font-semibold tracking-tight">About this project</h2>
          <p className="text-base leading-relaxed text-[var(--muted)]">
            <strong className="text-[var(--text)]">{SITE_CONFIG.name}</strong> is a real-time multiplayer party game collection built for quick sessions with friends across phones and laptops—no accounts, no sign-up, just share a 5-character code or link and play.
          </p>
          <p className="text-sm text-[var(--muted)] pt-1 font-mono-tabular">
            React · Vite · TypeScript · Tailwind CSS · Node.js · Express · Socket.IO
          </p>
        </section>
      </div>
    </div>
  );
}
