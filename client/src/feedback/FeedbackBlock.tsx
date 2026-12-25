import { useState, type FormEvent } from "react";
import { Check, ChevronDown, Send } from "lucide-react";
import { useAuth } from "../auth/AuthContext";

const CATEGORIES = ["Bug", "Idea", "Game request", "Other"] as const;

export function FeedbackBlock() {
  const { user, apiFetch } = useAuth();
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("Idea");
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [guestName, setGuestName] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sentMsg, setSentMsg] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setSentMsg("");
    try {
      const res = await apiFetch("/api/feedback", {
        method: "POST",
        body: JSON.stringify({
          category,
          message,
          contactEmail: contactEmail.trim() || undefined,
          displayName: user ? undefined : guestName.trim() || undefined,
          website,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Could not send feedback.");
      } else {
        setSentMsg("Thanks, your feedback was sent.");
        setMessage("");
        setContactEmail("");
        setGuestName("");
      }
    } catch {
      setError("Could not send feedback.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="ctp-card p-6 sm:p-8 space-y-4">
      <div>
        <h2 className="fx-microchip text-base sm:text-lg font-extrabold tracking-tight">Send feedback</h2>
        <p className="text-xs text-[var(--muted)] mt-1">
          Found a bug or want a new game? Messages go directly to the admin inbox and are never shown publicly.
        </p>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        {/* Hidden honeypot field */}
        <input
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          className="hidden"
          aria-hidden="true"
        />

        <div className="grid gap-3 sm:grid-cols-2 items-start">
          <div className="space-y-1">
            <span className="block text-xs font-semibold text-[var(--muted)]">Category</span>
            <div
              className={`spring-category-card ${
                categoryOpen ? "expanded" : ""
              } rounded-xl border border-[var(--border)] bg-[var(--bg)]`}
            >
              <button
                type="button"
                aria-expanded={categoryOpen}
                onClick={() => setCategoryOpen((o) => !o)}
                className="w-full h-[40px] px-3 flex items-center justify-between text-sm text-[var(--text)] cursor-pointer"
              >
                <span>{category}</span>
                <ChevronDown
                  className={`w-4 h-4 text-[var(--muted)] transition-transform duration-300 ${
                    categoryOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
              <div className="border-t border-[var(--border)] p-1.5 space-y-1">
                {CATEGORIES.map((c) => {
                  const active = c === category;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        setCategory(c);
                        setCategoryOpen(false);
                      }}
                      className={`w-full px-3 py-1.5 rounded-lg text-xs flex items-center justify-between transition-colors ${
                        active
                          ? "bg-[var(--surface)] text-[var(--text)] font-semibold"
                          : "text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]"
                      }`}
                    >
                      <span>{c}</span>
                      {active && <Check className="w-3.5 h-3.5" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {!user && (
            <label className="block text-xs font-semibold text-[var(--muted)]">
              Name (optional, defaults to Anonymous)
              <input
                type="text"
                maxLength={32}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Anonymous"
                className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
              />
            </label>
          )}
        </div>

        <label className="block text-xs font-semibold text-[var(--muted)]">
          <div className="flex items-center justify-between">
            <span>Message (10 to 1000 characters)</span>
            <span>{message.length}/1000</span>
          </div>
          <textarea
            required
            minLength={10}
            maxLength={1000}
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Share your bug report, idea, or game request..."
            className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
          />
        </label>

        <label className="block text-xs font-semibold text-[var(--muted)]">
          Email (optional, only if you want a reply)
          <input
            type="email"
            maxLength={254}
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
          />
        </label>

        {error && <p className="text-xs text-red-400">{error}</p>}
        {sentMsg && <p className="text-xs font-semibold text-emerald-400">{sentMsg}</p>}

        <button
          type="submit"
          disabled={busy}
          className="btn fx-26 !min-h-[44px] !px-5 !py-2 !rounded-xl !text-xs !normal-case !tracking-normal font-bold"
        >
          <span className="btn-label">
            <Send className="w-3.5 h-3.5" />
            <span>{busy ? "Sending..." : "Send feedback"}</span>
          </span>
        </button>
      </form>
    </section>
  );
}
