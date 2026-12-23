import type { ClientData } from "@/types/olt";

/**
 * Comparador Antes × Depois para a equipe de estrutura.
 *
 * A comparação usa a PRIMEIRA leitura do histórico de telemetria da ONU como
 * baseline (o momento mais antigo que o sistema conhece) e a leitura atual
 * como estado pós-manutenção. Quando o callcenter atualiza a telemetria de uma
 * PON, o técnico que pediu a atualização vê o ganho real por rua e por ponto.
 */

export interface ImprovementClientResult {
  client: ClientData;
  /** RX mais antigo conhecido (baseline). 0 = sem leitura anterior válida. */
  baselineRx: number;
  /** RX atual. 0 = offline / sem luz. */
  currentRx: number;
  /** currentRx - baselineRx, em dB. Positivo = melhorou. */
  deltaDb: number;
  /** Estava crítico (< -26.9) no baseline e agora tem sinal normal. */
  recovered: boolean;
  /** Estava sem luz no baseline e segue sem luz agora. */
  stillOffline: boolean;
  /** Offline no baseline e voltou com luz agora. */
  cameBackOnline: boolean;
  hasComparison: boolean;
}

export interface ImprovementStreetResult {
  street: string;
  neighborhood: string;
  results: ImprovementClientResult[];
  avgBaselineRx: number;
  avgCurrentRx: number;
  /** Média de ganho apenas dos pontos comparáveis (delta válido). */
  avgGainDb: number;
  recoveredCount: number;
  improvedCount: number;
  degradedCount: number;
  comparableCount: number;
}

export interface ImprovementReport {
  streets: ImprovementStreetResult[];
  totalClients: number;
  comparableClients: number;
  recoveredTotal: number;
  improvedTotal: number;
  degradedTotal: number;
  /** Ganho médio de todos os pontos comparáveis da PON. */
  overallAvgGainDb: number;
  /** Timestamp da leitura de baseline mais antiga usada. */
  baselineCapturedAt: string | null;
  /** Timestamp da leitura atual. */
  currentCapturedAt: string | null;
}

const RX_CRITICAL = -26.9;

function pickCurrentRx(c: ClientData): number {
  return c.onuRxPower || c.oltReceivePower || 0;
}

/**
 * Extrai o baseline de um cliente: a leitura mais antiga do telemetryHistory
 * que tenha RX válido. Sem histórico comparável, retorna 0.
 */
function pickBaselineRx(c: ClientData, custom: Record<string, number> | null): number {
  if (custom && c.id in custom) return custom[c.id];
  const history = c.telemetryHistory || [];
  // Histórico é gravado em ordem crescente; o baseline é o primeiro válido.
  for (const rec of history) {
    const rx = rec.onuRxPower || rec.oltReceivePower || 0;
    if (rx !== 0) return rx;
  }
  return 0;
}

function pickBaselineCapturedAt(
  c: ClientData,
  custom: Record<string, number> | null,
  customStartedAt: string | null,
): string | null {
  if (custom && c.id in custom) return customStartedAt;
  const history = c.telemetryHistory || [];
  for (const rec of history) {
    const rx = rec.onuRxPower || rec.oltReceivePower || 0;
    if (rx !== 0 && rec.capturedAt) return rec.capturedAt;
  }
  return null;
}

export interface ImprovementOptions {
  /**
   * Baseline de intervenção (P3): quando o técnico marcou "início de
   * intervenção", o RX congelado por ONU vence a primeira leitura genérica
   * do histórico.
   */
  baseline?: { startedAt: string; rxByClient: Record<string, number> } | null;
}

export function analyzeImprovement(
  clients: ClientData[],
  options: ImprovementOptions = {},
): ImprovementReport {
  const customBaseline = options.baseline?.rxByClient ?? null;
  const streetsMap = new Map<
    string,
    {
      street: string;
      neighborhood: string;
      results: ImprovementClientResult[];
    }
  >();

  let comparableClients = 0;
  let recoveredTotal = 0;
  let improvedTotal = 0;
  let degradedTotal = 0;
  let gainSum = 0;
  let baselineCapturedAt: string | null = null;
  let currentCapturedAt: string | null = null;

  for (const c of clients) {
    const currentRx = pickCurrentRx(c);
    const baselineRx = pickBaselineRx(c, customBaseline);
    const hasComparison = baselineRx !== 0 && baselineRx !== currentRx;

    const deltaDb = hasComparison ? Number((currentRx - baselineRx).toFixed(2)) : 0;
    const wasOffline = baselineRx === 0;
    const isOfflineNow = currentRx === 0;

    const recovered =
      hasComparison &&
      !wasOffline &&
      baselineRx < RX_CRITICAL &&
      !isOfflineNow &&
      currentRx >= -26.9;
    const cameBackOnline = hasComparison && wasOffline && !isOfflineNow;
    const stillOffline = wasOffline && isOfflineNow;

    if (hasComparison) {
      comparableClients++;
      gainSum += deltaDb;
      if (deltaDb > 0.2) improvedTotal++;
      if (deltaDb < -0.2) degradedTotal++;
      if (recovered || cameBackOnline) recoveredTotal++;
    }

    const baselineAt = pickBaselineCapturedAt(c, customBaseline, options.baseline?.startedAt ?? null);
    if (baselineAt && (!baselineCapturedAt || baselineAt < baselineCapturedAt)) {
      baselineCapturedAt = baselineAt;
    }

    const key = c.street || "SEM RUA";
    let entry = streetsMap.get(key);
    if (!entry) {
      entry = { street: c.street || "SEM RUA", neighborhood: c.neighborhood || "", results: [] };
      streetsMap.set(key, entry);
    }
    entry.results.push({
      client: c,
      baselineRx,
      currentRx,
      deltaDb,
      recovered,
      stillOffline,
      cameBackOnline,
      hasComparison,
    });
  }

  // Datas da leitura atual: usa o telemetriaUploadedAt quando disponível.
  const nowCapture = clients
    .map((c) => c.telemetryHistory?.[c.telemetryHistory.length - 1]?.capturedAt)
    .filter((t): t is string => Boolean(t))
    .sort();
  currentCapturedAt = nowCapture.length ? nowCapture[nowCapture.length - 1] : null;

  const streets: ImprovementStreetResult[] = [];
  for (const entry of streetsMap.values()) {
    const comparable = entry.results.filter((r) => r.hasComparison);
    const baseVals = comparable.map((r) => r.baselineRx).filter((v) => v !== 0);
    const currVals = comparable.map((r) => r.currentRx).filter((v) => v !== 0);
    const avgBaselineRx =
      baseVals.length > 0 ? baseVals.reduce((a, b) => a + b, 0) / baseVals.length : 0;
    const avgCurrentRx =
      currVals.length > 0 ? currVals.reduce((a, b) => a + b, 0) / currVals.length : 0;
    const avgGainDb =
      comparable.length > 0
        ? Number((comparable.reduce((s, r) => s + r.deltaDb, 0) / comparable.length).toFixed(2))
        : 0;

    streets.push({
      street: entry.street,
      neighborhood: entry.neighborhood,
      results: entry.results,
      avgBaselineRx,
      avgCurrentRx,
      avgGainDb,
      recoveredCount: comparable.filter((r) => r.recovered || r.cameBackOnline).length,
      improvedCount: comparable.filter((r) => r.deltaDb > 0.2).length,
      degradedCount: comparable.filter((r) => r.deltaDb < -0.2).length,
      comparableCount: comparable.length,
    });
  }

  // Ruas com ganho médio no topo; depois por número de recuperados.
  streets.sort((a, b) => {
    if (b.avgGainDb !== a.avgGainDb) return b.avgGainDb - a.avgGainDb;
    if (b.recoveredCount !== a.recoveredCount) return b.recoveredCount - a.recoveredCount;
    return a.street.localeCompare(b.street);
  });

  return {
    streets,
    totalClients: clients.length,
    comparableClients,
    recoveredTotal,
    improvedTotal,
    degradedTotal,
    overallAvgGainDb: comparableClients > 0 ? Number((gainSum / comparableClients).toFixed(2)) : 0,
    baselineCapturedAt,
    currentCapturedAt,
  };
}

/**
 * Texto pronto para WhatsApp: resultado da verificação pós-manutenção,
 * no vocabulário da equipe de estrutura.
 */
export function formatImprovementWhatsApp(
  report: ImprovementReport,
  context: { cityName: string; oltName: string; pon: number | string },
): string {
  const { cityName, oltName, pon } = context;

  const fmt = (n: number) => (n > 0 ? `+${n.toFixed(1)}` : n.toFixed(1));
  const period = report.baselineCapturedAt
    ? `*Período:* ${new Date(report.baselineCapturedAt).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })} → ${
        report.currentCapturedAt
          ? new Date(report.currentCapturedAt).toLocaleString("pt-BR", {
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })
          : "agora"
      }`
    : null;

  let text = `✅ *RESULTADO DA MANUTENÇÃO — VERIFICAÇÃO DE MELHORIA*\n`;
  text += `🏢 *Rede:* ${cityName} | ${oltName} · PON ${pon}\n`;
  if (period) text += `${period}\n`;
  text += `\n`;
  text += `📈 *Ganho médio da PON:* ${fmt(report.overallAvgGainDb)} dB\n`;
  text += `🔁 *Pontos comparados:* ${report.comparableClients} de ${report.totalClients}\n`;
  text += `🟢 *Recuperados (voltaram com sinal):* ${report.recoveredTotal}\n`;
  text += `🔺 *Melhoraram (≥ +0.2 dB):* ${report.improvedTotal}\n`;
  if (report.degradedTotal > 0) {
    text += `🔻 *Pioraram (≤ -0.2 dB):* ${report.degradedTotal}\n`;
  }

  const streetsWithComparison = report.streets.filter((s) => s.comparableCount > 0);
  if (streetsWithComparison.length > 0) {
    text += `\n📍 *POR RUA*\n`;
    for (const s of streetsWithComparison.slice(0, 10)) {
      const label = s.neighborhood ? `${s.street} (${s.neighborhood})` : s.street;
      text += `• ${label}: ${fmt(s.avgGainDb)} dB médio`;
      if (s.recoveredCount > 0) text += ` · ${s.recoveredCount} recuperado(s)`;
      if (s.degradedCount > 0) text += ` · ${s.degradedCount} piorou`;
      text += `\n`;
    }
    if (streetsWithComparison.length > 10) {
      text += `_(+${streetsWithComparison.length - 10} ruas)_\n`;
    }
  }

  return text;
}
