const ipCounts = new Map<string, { count: number; resetAt: number }>();
const activeSessions = new Set<string>();

export function checkRateLimit(ip: string): { allowed: boolean; reason?: string } {
  const maxPerHour = Number(process.env.MAX_CALLS_PER_IP_PER_HOUR) || 3;
  const maxConcurrent = Number(process.env.MAX_CONCURRENT_SESSIONS) || 10;

  if (activeSessions.size >= maxConcurrent) {
    return { allowed: false, reason: "Muitas sessões simultâneas. Tente novamente em instantes." };
  }

  const now = Date.now();
  const entry = ipCounts.get(ip);

  if (!entry || now > entry.resetAt) {
    ipCounts.set(ip, { count: 1, resetAt: now + 3600_000 });
    return { allowed: true };
  }

  if (entry.count >= maxPerHour) {
    return { allowed: false, reason: "Limite de chamadas por hora atingido." };
  }

  entry.count++;
  return { allowed: true };
}

export function addActiveSession(sessionId: string) {
  activeSessions.add(sessionId);
}

export function removeActiveSession(sessionId: string) {
  activeSessions.delete(sessionId);
}
