import { Link } from "react-router-dom";

export function PrivacyPage() {
  return (
    <div className="ctp-container py-10 max-w-3xl space-y-4">
      <div className="ctp-card p-6 space-y-4 text-sm leading-relaxed">
        <h1 className="text-2xl font-extrabold">Privacy Policy — RAGNAROK</h1>
        <p>
          Signing in is completely optional. Guests can host, join, and play every game on RAGNAROK without creating an account.
        </p>
        <h2 className="text-base font-bold">What We Store</h2>
        <ul className="list-disc pl-5 space-y-1 text-[var(--muted)]">
          <li>Email address (if you sign in with email code, Google, or GitHub)</li>
          <li>Display name and chosen/uploaded avatar</li>
          <li>Match results, game records, and optional feedback you submit</li>
          <li>Masked IP addresses and hashed email identifiers in security/login logs</li>
        </ul>
        <h2 className="text-base font-bold">Why & Retention</h2>
        <p className="text-[var(--muted)]">
          We use this data solely to operate accounts, save records, protect against abuse, and reply to feedback if you provide a contact email.
          Login logs and room join events are automatically deleted after <strong>90 days</strong>. Other players only ever see your display name and avatar—never your email.
        </p>
        <h2 className="text-base font-bold">Delete Your Account</h2>
        <p className="text-[var(--muted)]">
          You can delete your account anytime from your{" "}
          <Link to="/profile" className="text-indigo-400 underline">
            Profile page
          </Link>
          , which removes your user record, sessions, saved records, and match links immediately.
        </p>
      </div>
    </div>
  );
}
