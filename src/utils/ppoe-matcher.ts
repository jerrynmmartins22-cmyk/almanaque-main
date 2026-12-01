import type { PpoeMatch } from "@/types/olt";

const norm = (s: string): string => {
  if (!s) return "";
  const lower = s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const local = lower.split("@")[0];
  return local.replace(/[^a-z0-9.]/g, "");
};

function levenshtein(a: string, b: string): number {
  const m = a.length,
    n = b.length;
  if (!m) return n;
  if (!n) return m;
  const dp = new Array(n + 1).fill(0).map((_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[n];
}

function seqSim(a: string, b: string): number {
  if (!a || !b) return 0;
  let i = 0,
    j = 0,
    common = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      common++;
      i++;
      j++;
    } else if (a.length - i > b.length - j) i++;
    else j++;
  }
  return (2 * common) / (a.length + b.length);
}

/** Find the best UNM PPPoE match for a (possibly truncated) TOPSAPP PPPoE. */
export function findBestPpoeMatch(topsappPpoe: string, unmPpoes: string[]): PpoeMatch | null {
  if (!topsappPpoe || unmPpoes.length === 0) return null;
  const a = norm(topsappPpoe);
  if (!a) return null;

  let best: { ppoe: string; score: number } | null = null;
  for (const u of unmPpoes) {
    const b = norm(u);
    if (!b) continue;
    let score = 0;
    if (a === b) score = 1;
    else if ((b.startsWith(a) || a.startsWith(b)) && Math.min(a.length, b.length) >= 5) {
      score = 0.92;
    } else if (b.includes(a) || a.includes(b)) {
      score = 0.82;
    } else {
      const lev = levenshtein(a, b);
      const levSim = 1 - lev / Math.max(a.length, b.length);
      score = 0.7 * seqSim(a, b) + 0.3 * Math.max(0, levSim);
    }
    if (!best || score > best.score) best = { ppoe: u, score };
  }
  if (!best) return null;
  return {
    topsappPpoe,
    unmPpoe: best.ppoe,
    similarity: best.score,
    autoLinked: best.score >= 0.6,
    wasAdjusted: best.score < 0.9 && best.score >= 0.6,
  };
}
