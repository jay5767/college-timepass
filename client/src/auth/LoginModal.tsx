import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { apiUrl } from "../utils/api";
import { useAuth } from "./AuthContext";

export function LoginModal() {
  const { loginModalOpen, closeLoginModal, providers, refreshAuth, apiFetch } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [resendLeft, setResendLeft] = useState(0);
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState("");

  const [adminOpen, setAdminOpen] = useState(false);
  const [adminPassword, setAdminPassword] = useState("");
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState("");

  useEffect(() => {
    if (resendLeft <= 0) return;
    const t = setTimeout(() => setResendLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendLeft]);

  if (!loginModalOpen) return null;

  const handleSendCode = async (e?: FormEvent) => {
    e?.preventDefault();
    if (emailBusy) return;
    setEmailBusy(true);
    setEmailError("");
    try {
      const res = await apiFetch("/api/auth/email/send", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        setEmailError(errData.error || "Could not send code. Check your email or try again later.");
      } else {
        setCodeSent(true);
        setResendLeft(30);
      }
    } catch {
      setEmailError("Could not send code. Please try again.");
    } finally {
      setEmailBusy(false);
    }
  };

  const handleVerifyCode = async (e: FormEvent) => {
    e.preventDefault();
    if (emailBusy) return;
    setEmailBusy(true);
    setEmailError("");
    try {
      const res = await apiFetch("/api/auth/email/verify", {
        method: "POST",
        body: JSON.stringify({ email, code }),
      });
      if (!res.ok) {
        setEmailError("Invalid or expired verification code.");
      } else {
        await refreshAuth();
        closeLoginModal();
      }
    } catch {
      setEmailError("Verification failed. Please try again.");
    } finally {
      setEmailBusy(false);
    }
  };

  const handleAdminSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (adminBusy) return;
    const pwd = adminPassword;
    setAdminPassword(""); // Clear password field immediately on submit
    setAdminBusy(true);
    setAdminError("");
    try {
      const res = await apiFetch("/api/admin/login", {
        method: "POST",
        body: JSON.stringify({ password: pwd }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; adminPath?: string; error?: string };
      if (!res.ok || !data.ok || !data.adminPath) {
        setAdminError(data.error || "Incorrect password.");
      } else {
        closeLoginModal();
        navigate(data.adminPath);
      }
    } catch {
      setAdminError("Incorrect password.");
    } finally {
      setAdminBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-modal-title"
    >
      <div className="relative flex h-full w-full flex-col justify-between overflow-y-auto bg-[var(--surface)] p-6 text-[var(--text)] shadow-2xl sm:h-auto sm:max-h-[92vh] sm:max-w-md sm:rounded-2xl sm:border sm:border-[var(--border)]">
        <div>
          <button
            type="button"
            onClick={closeLoginModal}
            aria-label="Close sign in"
            className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]"
          >
            <X className="h-4 w-4" />
          </button>

          <h2 id="login-modal-title" className="text-xl font-extrabold tracking-tight">
            Sign in to Ragnarok
          </h2>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Optional. Save your records, name, and avatar.
          </p>

          <div className="mt-5 space-y-2.5">
            <button
              type="button"
              onClick={closeLoginModal}
              className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-500 transition-colors"
            >
              Continue as guest
            </button>

            <button
              type="button"
              onClick={() => {
                if (providers.google) {
                  window.location.href = apiUrl("/api/auth/google/start");
                } else {
                  setEmailError("Google login needs GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in Render Environment.");
                }
              }}
              className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50 transition-colors"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
              </svg>
              <span>Continue with Google</span>
            </button>

            {providers.github && (
              <a
                href={apiUrl("/api/auth/github/start")}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 text-sm font-semibold hover:bg-[var(--surface)] transition-colors"
              >
                <span>Continue with GitHub</span>
              </a>
            )}
          </div>

          <div className="my-4 flex items-center gap-3">
            <div className="h-px flex-1 bg-[var(--border)]" />
            <span className="text-xs text-[var(--muted)]">or</span>
            <div className="h-px flex-1 bg-[var(--border)]" />
          </div>

          {!codeSent ? (
            <form onSubmit={(e) => void handleSendCode(e)} className="space-y-2.5">
              <label className="block text-xs font-semibold text-[var(--muted)]">
                Email address
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-indigo-500"
                />
              </label>
              {emailError && <p className="text-xs text-red-400">{emailError}</p>}
              <button
                type="submit"
                disabled={emailBusy}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-2 text-sm font-semibold hover:border-indigo-500 disabled:opacity-50"
              >
                {emailBusy ? "Sending..." : "Send code"}
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleVerifyCode(e)} className="space-y-2.5">
              <label className="block text-xs font-semibold text-[var(--muted)]">
                Enter 6-digit code
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="123456"
                  className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-center font-mono text-base tracking-widest text-[var(--text)] outline-none focus:border-indigo-500"
                />
              </label>
              {emailError && <p className="text-xs text-red-400">{emailError}</p>}
              <button
                type="submit"
                disabled={emailBusy}
                className="w-full rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {emailBusy ? "Verifying..." : "Verify"}
              </button>
              <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                <button type="button" onClick={() => setCodeSent(false)} className="underline">
                  Change email
                </button>
                <button
                  type="button"
                  disabled={resendLeft > 0 || emailBusy}
                  onClick={() => void handleSendCode()}
                  className="underline disabled:opacity-40"
                >
                  {resendLeft > 0 ? `Resend code (${resendLeft}s)` : "Resend code"}
                </button>
              </div>
            </form>
          )}

          <div className="my-4 h-px bg-[var(--border)]" />

          <div>
            <button
              type="button"
              onClick={() => setAdminOpen((o) => !o)}
              className="text-xs text-[var(--muted)] hover:underline"
            >
              Admin login
            </button>
            {adminOpen && (
              <form onSubmit={(e) => void handleAdminSubmit(e)} className="mt-2.5 flex gap-2">
                <input
                  type="password"
                  required
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Password"
                  className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  disabled={adminBusy}
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-bold hover:border-indigo-500 disabled:opacity-50"
                >
                  {adminBusy ? "..." : "Enter"}
                </button>
              </form>
            )}
            {adminError && <p className="mt-1.5 text-xs text-red-400">{adminError}</p>}
          </div>
        </div>

        <div className="mt-5 border-t border-[var(--border)] pt-3 text-[11px] text-[var(--muted)]">
          <div className="flex items-center gap-3 font-semibold">
            <Link to="/privacy" onClick={closeLoginModal} className="hover:underline">
              Privacy
            </Link>
            <Link to="/terms" onClick={closeLoginModal} className="hover:underline">
              Terms
            </Link>
          </div>
          <p className="mt-1 leading-relaxed">
            We store your email, display name, avatar, and match results. You can delete your account anytime.
          </p>
        </div>
      </div>
    </div>
  );
}
