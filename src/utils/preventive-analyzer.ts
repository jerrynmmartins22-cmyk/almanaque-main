import type { ClientData, TelemetryRecord } from "@/types/olt";

export interface ClientTrend {
  hasHistory: boolean;
  initialRx: number;
  currentRx: number;
  deltaDb: number; // Negativo significa que o sinal piorou (atenuação aumentou)
  isDegrading: boolean;
  isImproving: boolean;
  severity: "critical" | "warning" | "improved" | "stable";
  trendText: string;
  historyPoints: { label: string; rx: number }[];
}

export interface PreventiveReport {
  degradedClients: {
    client: ClientData;
    trend: ClientTrend;
    recommendation: string;
  }[];
  improvedClients: {
    client: ClientData;
    trend: ClientTrend;
  }[];
  stableCount: number;
  totalWithHistory: number;
}

/**
 * Calcula a tendência temporal de atenuação de um cliente individual
 */
export function getClientTrend(client: ClientData): ClientTrend {
  const currentRx = client.onuRxPower || client.oltReceivePower || 0;
  const history = client.telemetryHistory || [];

  const points: { label: string; rx: number }[] = [];

  // 1. Prioriza o histórico gravado em telemetryHistory
  if (history.length > 0) {
    history.forEach((h, idx) => {
      const rx = h.onuRxPower || h.oltReceivePower || 0;
      if (rx !== 0) {
        points.push({
          label: h.capturedAt
            ? new Date(h.capturedAt).toLocaleDateString("pt-BR", {
                day: "2-digit",
                month: "2-digit",
              })
            : `#${idx + 1}`,
          rx,
        });
      }
    });
  }

  // 2. Se não tem telemetryHistory suficiente, usa signalHistory do TOPSAPP (rxMedia vs rxPower)
  if (points.length < 2 && client.signalHistory) {
    const parts = client.signalHistory
      .split("|")
      .map((p) => parseFloat(p.trim()))
      .filter((n) => !isNaN(n));
    if (parts.length >= 4) {
      const [rxMedia, , rxPower] = parts;
      if (rxMedia !== 0 && rxPower !== 0) {
        points.length = 0; // redefine
        points.push({ label: "Média", rx: rxMedia });
        points.push({ label: "Atual", rx: rxPower });
      }
    }
  }

  // Garante que o ponto atual está no final
  if (points.length > 0 && currentRx !== 0) {
    const last = points[points.length - 1];
    if (Math.abs(last.rx - currentRx) > 0.05) {
      points.push({ label: "Hoje", rx: currentRx });
    }
  }

  if (points.length < 2) {
    return {
      hasHistory: false,
      initialRx: currentRx,
      currentRx,
      deltaDb: 0,
      isDegrading: false,
      isImproving: false,
      severity: "stable",
      trendText: "Leitura única",
      historyPoints: points,
    };
  }

  const initialRx = points[0].rx;
  const latestRx = points[points.length - 1].rx;
  // deltaDb = latestRx - initialRx
  // Se initial = -20 e latest = -24, deltaDb = -4.0 (perdeu 4 dB de sinal, piorou)
  const deltaDb = Number((latestRx - initialRx).toFixed(2));

  const isDegrading = deltaDb <= -1.5;
  const isImproving = deltaDb >= 1.0;

  let severity: ClientTrend["severity"] = "stable";
  let trendText = "Sinal estável";

  if (deltaDb <= -3.0) {
    severity = "critical";
    trendText = `Degradação Severa (-${Math.abs(deltaDb).toFixed(1)} dB: de ${initialRx.toFixed(1)} para ${latestRx.toFixed(1)} dBm)`;
  } else if (deltaDb <= -1.5) {
    severity = "warning";
    trendText = `Degradação Lenta (-${Math.abs(deltaDb).toFixed(1)} dB: de ${initialRx.toFixed(1)} para ${latestRx.toFixed(1)} dBm)`;
  } else if (deltaDb >= 1.0) {
    severity = "improved";
    trendText = `Sinal Recuperado (+${deltaDb.toFixed(1)} dB)`;
  }

  return {
    hasHistory: true,
    initialRx,
    currentRx: latestRx,
    deltaDb,
    isDegrading,
    isImproving,
    severity,
    trendText,
    historyPoints: points,
  };
}

/**
 * Analisa toda a base de clientes da PON e gera o relatório preventivo
 */
export function analyzePreventiveDegradation(clients: ClientData[]): PreventiveReport {
  const degradedClients: PreventiveReport["degradedClients"] = [];
  const improvedClients: PreventiveReport["improvedClients"] = [];
  let stableCount = 0;
  let totalWithHistory = 0;

  clients.forEach((c) => {
    const trend = getClientTrend(c);
    if (!trend.hasHistory) return;

    totalWithHistory++;

    if (trend.isDegrading) {
      let recommendation =
        "Inspecionar conector na CTO e curvatura no drop antes que o cliente fique sem sinal.";
      if (trend.currentRx < -26.0) {
        recommendation =
          "URGENTE: Próximo do limiar de desconexão. Realizar fusão ou troca de conector de campo.";
      }
      degradedClients.push({
        client: c,
        trend,
        recommendation,
      });
    } else if (trend.isImproving) {
      improvedClients.push({
        client: c,
        trend,
      });
    } else {
      stableCount++;
    }
  });

  // Ordena os degradados do mais crítico para o mais leve
  degradedClients.sort((a, b) => a.trend.deltaDb - b.trend.deltaDb);

  return {
    degradedClients,
    improvedClients,
    stableCount,
    totalWithHistory,
  };
}
