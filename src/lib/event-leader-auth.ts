import crypto from "node:crypto";

export const EVENT_LEADER_COOKIE = "troophub_event_leader";

function getSigningKey(): string {
  return (
    process.env.ENCRYPTION_KEY ||
    process.env.CRON_SECRET ||
    "troophub-event-leader-fallback"
  );
}

export function signEventLeaderToken(payload: {
  outingId: string;
  leaderId: string;
  leaderName: string;
  exp: number;
}): string {
  const data = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningKey())
    .update(data)
    .digest("base64url");
  return `${data}.${sig}`;
}

export function verifyEventLeaderToken(
  token: string | undefined
): { outingId: string; leaderId: string; leaderName: string; exp: number } | null {
  if (!token || !token.includes(".")) return null;
  const [data, sig] = token.split(".");
  const expectedSig = crypto
    .createHmac("sha256", getSigningKey())
    .update(data)
    .digest("base64url");
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(data, "base64url").toString("utf8")
    ) as { outingId: string; leaderId: string; leaderName: string; exp: number };
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}
