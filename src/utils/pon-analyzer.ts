import type { ClientData, Tier, Diagnostic, OnuStatus } from "@/types/olt";

export interface PonHealthSummary {
  excellentCount: number;
  goodCount: number;
  warningCount: number;
  criticalCount: number;
  avgOltRx: number;
  avgOnuRx: number;
  avgBias: number;
  avgTemp: number;
  totalClients: number;
  offlineCount: number;
}

export function analyzePonHealth(clients: ClientData[]): {
  clients: ClientData[];
  summary: PonHealthSummary;
} {
  const cleanedClients = cleanClientData(clients);
  let totalOltRx = 0,
    totalOnuRx = 0,
    totalBias = 0,
    totalTemp = 0;
  let countOnline = 0;
  let excellent = 0,
    good = 0,
    warning = 0,
    critical = 0,
    offline = 0;

  const analyzedClients = cleanedClients.map((client) => {
    const { score, tier, diagnostics } = calculateScoreAndTier(client);
    const updatedClient = { ...client, score, tier, diagnostics };

    if (client.status === "ON LINE") {
      countOnline++;
      totalOltRx += client.oltReceivePower;
      totalOnuRx += client.onuRxPower;
      totalBias += client.biasCurrent;
      totalTemp += client.temperature;
    } else {
      offline++;
    }

    if (tier === "S") excellent++;
    else if (tier === "A") good++;
    else if (tier === "B") good++;
    else if (tier === "C") warning++;
    else if (tier === "D") critical++;

    return updatedClient;
  });

  const summary: PonHealthSummary = {
    excellentCount: excellent,
    goodCount: good,
    warningCount: warning,
    criticalCount: critical + (offline > 0 ? offline : 0),
    avgOltRx: countOnline ? totalOltRx / countOnline : 0,
    avgOnuRx: countOnline ? totalOnuRx / countOnline : 0,
    avgBias: countOnline ? totalBias / countOnline : 0,
    avgTemp: countOnline ? totalTemp / countOnline : 0,
    totalClients: clients.length,
    offlineCount: offline,
  };

  // Sort: Tier (S > A > B > C > D) then score
  const tierOrder: Record<Tier, number> = { S: 0, A: 1, B: 2, C: 3, D: 4 };
  analyzedClients.sort((a, b) => {
    const tierA = tierOrder[a.tier || "D"];
    const tierB = tierOrder[b.tier || "D"];
    if (tierA !== tierB) return tierA - tierB;
    return b.score - a.score;
  });

  return { clients: analyzedClients, summary };
}

function calculateScoreAndTier(client: ClientData): {
  score: number;
  tier: Tier;
  diagnostics: Diagnostic[];
} {
  let score = 100;
  const diagnostics: Diagnostic[] = [];

  // OLT RX
  const oltRx = client.oltReceivePower;
  if (oltRx === 0) {
    // Handled by status
  } else if (oltRx < -27) {
    score -= 30;
    diagnostics.push({
      type: "error",
      message: "Sinal OLT Crítico",
      description: `OLT RX: ${oltRx} dBm (Alvo: > -27)`,
    });
  } else if (oltRx < -25) {
    score -= 15;
    diagnostics.push({
      type: "warning",
      message: "Sinal OLT Baixo",
      description: `OLT RX: ${oltRx} dBm`,
    });
  } else if (oltRx > -18) {
    score -= 5;
    diagnostics.push({
      type: "warning",
      message: "Sinal OLT Muito Forte",
      description: `OLT RX: ${oltRx} dBm (Saturação?)`,
    });
  }

  // ONU RX
  const onuRx = client.onuRxPower;
  if (onuRx === 0) {
    // Handled
  } else if (onuRx < -27) {
    score -= 20;
    diagnostics.push({
      type: "error",
      message: "Sinal ONU Crítico",
      description: `ONU RX: ${onuRx} dBm (Alvo: > -27)`,
    });
  } else if (onuRx < -25) {
    score -= 10;
    diagnostics.push({
      type: "warning",
      message: "Sinal ONU Baixo",
      description: `ONU RX: ${onuRx} dBm`,
    });
  }

  // LOS Detection
  if (onuRx < -28 && oltRx < -28 && onuRx !== 0 && oltRx !== 0) {
    diagnostics.push({
      type: "error",
      message: "Próximo ao LOS",
      description: "Sinal extremamente baixo em ambos os sentidos. Risco iminente de queda.",
    });
  }

  // Delta RX
  const delta = Math.abs(onuRx - oltRx);
  if (delta > 6) {
    score -= 25;
    diagnostics.push({
      type: "error",
      message: "Diferença Óptica Anormal",
      description: `Variação de ${delta.toFixed(2)} dB entre ONU e OLT`,
    });
    if (onuRx > -25 && oltRx < -28) {
      diagnostics.push({
        type: "error",
        message: "Falha no Retorno Óptico",
        description:
          "ONU recebe bem mas OLT recebe muito mal. Possível laser degradado ou sujeira no conector da ONU.",
      });
    }
  } else if (delta > 4) {
    score -= 10;
    diagnostics.push({
      type: "warning",
      message: "Atenção no Delta",
      description: `Variação de ${delta.toFixed(2)} dB`,
    });
  }

  // Bias
  const bias = client.biasCurrent;
  if (bias > 23) {
    score -= 20;
    diagnostics.push({
      type: "error",
      message: "Laser Sofrendo (Bias)",
      description: `Corrente de Bias: ${bias} mA. Acima do ideal (>23)`,
    });
  } else if (bias > 16) {
    score -= 5;
    diagnostics.push({
      type: "warning",
      message: "Bias em Atenção",
      description: `Bias: ${bias} mA`,
    });
  }

  // Temperature
  const temp = client.temperature;
  if (temp > 65) {
    score -= 15;
    diagnostics.push({
      type: "error",
      message: "Temperatura Crítica",
      description: `ONU operando a ${temp}°C`,
    });
  } else if (temp > 60) {
    score -= 5;
    diagnostics.push({
      type: "warning",
      message: "Temperatura Elevada",
      description: `ONU operando a ${temp}°C`,
    });
  }

  // State and Events
  if (client.status !== "ON LINE") {
    if (client.status === "DYINGGASP") {
      score -= 80;
      diagnostics.push({
        type: "error",
        message: "Evento: DYINGGASP",
        description: "Perda de energia repentina na ONU.",
      });
    } else if (client.status === "LINK LOSS") {
      score -= 90;
      diagnostics.push({
        type: "error",
        message: "Evento: LINK LOSS",
        description: "Perda de sincronismo óptico.",
      });
    } else {
      score = 0;
      diagnostics.push({
        type: "error",
        message: "Status: " + client.status,
        description: "ONU não está operacional.",
      });
    }
  }

  score = Math.max(0, score);

  let tier: Tier = "D";
  if (score >= 95 && delta <= 2) tier = "S";
  else if (score >= 85) tier = "A";
  else if (score >= 70) tier = "B";
  else if (score >= 50) tier = "C";

  return { score, tier, diagnostics };
}

export function cleanClientData(clients: ClientData[]): ClientData[] {
  // Extract all neighborhoods already present in the list to build a local "dictionary"
  const neighborhoodCounts = new Map<string, number>();
  clients.forEach((c) => {
    if (c.neighborhood && c.neighborhood.length > 2) {
      const normalized = c.neighborhood.trim();
      neighborhoodCounts.set(normalized, (neighborhoodCounts.get(normalized) || 0) + 1);
    }
  });

  // Sort neighborhoods by frequency and length to find the best "standard" names
  const commonNeighborhoods = Array.from(neighborhoodCounts.entries())
    .filter(([_, count]) => count >= 1)
    .map(([name]) => name)
    .sort((a, b) => b.length - a.length); // Longer names first to catch specific matches

  return clients.map((client) => {
    let { neighborhood, reference } = client;

    // If neighborhood is messy (looks like it contains a long string that might be a reference)
    // or if the reference is empty but neighborhood is long
    if (neighborhood && neighborhood.length > 20) {
      for (const standard of commonNeighborhoods) {
        // Skip very short standard names to avoid false positives
        if (standard.length < 5) continue;

        // If the messy neighborhood ends with or contains a known standard neighborhood
        if (neighborhood.includes(standard)) {
          const parts = neighborhood.split(standard);
          // If the part before or after the standard name is long, it's probably the reference
          const prefix = parts[0].trim();
          const suffix = parts.slice(1).join(standard).trim();

          if (prefix || suffix) {
            neighborhood = standard;
            // Append the extracted parts to the existing reference if they aren't already there
            const extractedRef = [prefix, suffix].filter(Boolean).join(" ").trim();
            if (extractedRef && !reference?.includes(extractedRef)) {
              reference = reference ? `${extractedRef} | ${reference}` : extractedRef;
            }
          }
          break;
        }
      }
    }

    return { ...client, neighborhood, reference };
  });
}
