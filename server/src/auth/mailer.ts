export async function sendLoginCodeEmail(params: {
  apiKey: string;
  from: string;
  to: string;
  code: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!params.apiKey) {
    // In local dev/test without RESEND_API_KEY configured, skip external HTTP
    return { ok: true };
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
    return { ok: false, error: `Email delivery failed (${res.status})` };
  }
  return { ok: true };
}
