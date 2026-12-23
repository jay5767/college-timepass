export async function sendLoginCodeEmail(params: {
  apiKey: string;
  from: string;
  to: string;
  code: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!params.apiKey) {
    if (process.env.NODE_ENV === "test" || process.env.VITEST) {
      return { ok: true };
    }
    return { ok: false, error: "Email service not configured (missing RESEND_API_KEY)." };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: params.from,
      to: [params.to],
      subject: "Your Ragnarok sign-in code",
      text: `Your Ragnarok verification code is: ${params.code}\n\nThis code expires in 10 minutes. Never share it with anyone.`,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error("Resend email error:", res.status, body);
    return { ok: false, error: `Email delivery failed (${res.status}). Check RESEND_API_KEY and sender domain.` };
  }
  return { ok: true };
}
