import type { ClientData } from "@/types/olt";
import { groupClientsByAddressPoint, extractBaseNumber } from "@/utils/street-normalizer";

export type FaultType =
  | "CABLE_CUT"
  | "MACROBEND"
  | "SPLITTER_DEFECT"
  | "ISOLATED_DROP"
  | "LASER_ANOMALY"
  | "BUILDING_INTERNAL_FAULT"
  | "BUILDING_GENERAL_FAULT"
  | "LOS"
  | "NORMAL";

export type FaultSeverity = "critical" | "warning" | "info" | "ok";

export interface StreetDiagnostic {
  type: FaultType;
  severity: FaultSeverity;
  title: string;
  summary: string;
  details: string;
  action: string;
  span?: {
    fromNumber: string;
    toNumber: string;
  };
}

export interface ClientDiagnostic {
  type: FaultType;
  severity: FaultSeverity;
  title: string;
  explanation: string;
  action: string;
}

/**
 * Analisa uma rua com clientes ordenados por número predial (acompanha o posteamento)
 * e detecta a causa raiz dos defeitos ópticos.
 */
export function diagnoseStreetFaults(clients: ClientData[]): StreetDiagnostic[] {
  if (!clients || clients.length === 0) return [];

  const diagnostics: StreetDiagnostic[] = [];
  const total = clients.length;

  // 1. Detecção de Ponto de Rompimento (CABLE_CUT)
  // Clientes anteriores ON LINE, e a partir de uma casa, todos os posteriores estão LOS/Sem Luz
  let lastOnlineIndex = -1;
  for (let i = 0; i < total; i++) {
    const rx = clients[i].onuRxPower || clients[i].oltReceivePower || 0;
    const isOnline = clients[i].status === "ON LINE" && rx !== 0;
    if (isOnline) {
      lastOnlineIndex = i;
    }
  }

  // Se tem pelo menos um online no início e pelo menos 2 consecutivos sem luz no fim
  if (lastOnlineIndex >= 0 && lastOnlineIndex < total - 1) {
    const cutCount = total - (lastOnlineIndex + 1);
    const allRemainingCut = clients.slice(lastOnlineIndex + 1).every((c) => {
      const rx = c.onuRxPower || c.oltReceivePower || 0;
      return c.status !== "ON LINE" || rx === 0;
    });

    if (allRemainingCut && cutCount >= 1) {
      const lastOnline = clients[lastOnlineIndex];
      const firstCut = clients[lastOnlineIndex + 1];
      diagnostics.push({
        type: "CABLE_CUT",
        severity: "critical",
        title: "Ponto Provável de Rompimento da Fibra",
        summary: `Interrupção entre nº ${lastOnline.number || "S/N"} e nº ${firstCut.number || "S/N"}`,
        details: `O sinal está ativo até o nº ${lastOnline.number || "S/N"} (${(lastOnline.onuRxPower || lastOnline.oltReceivePower || 0).toFixed(1)} dBm). A partir do nº ${firstCut.number || "S/N"}, todos os ${cutCount} clientes subsequentes estão sem luz (LOS).`,
        action: `Subir no poste entre o nº ${lastOnline.number || "?"} e o nº ${firstCut.number || "?"} com caneta óptica para identificar a quebra física no cabo.`,
        span: {
          fromNumber: lastOnline.number || "?",
          toNumber: firstCut.number || "?",
        },
      });
    }
  }

  // 2. Detecção de Macrocurvatura / Cabo Prensado no Vão (MACROBEND)
  for (let i = 0; i < total - 1; i++) {
    const c1 = clients[i];
    const c2 = clients[i + 1];

    // Se ambos pertencem ao mesmo número predial (mesmo condomínio/prédio), NÃO é degrau de poste na rua
    const b1 = extractBaseNumber(c1.number || "").baseNumber;
    const b2 = extractBaseNumber(c2.number || "").baseNumber;
    if (b1 !== "S/N" && b1 === b2) {
      continue;
    }

    const rx1 = c1.onuRxPower || c1.oltReceivePower || 0;
    const rx2 = c2.onuRxPower || c2.oltReceivePower || 0;

    if (rx1 !== 0 && rx2 !== 0 && Math.abs(rx1 - rx2) >= 3.5) {
      const drop = Math.abs(rx1 - rx2).toFixed(1);
      diagnostics.push({
        type: "MACROBEND",
        severity: "warning",
        title: "Suspeita de Macrocurvatura / Cabo Prensado",
        summary: `Degrau de ${drop} dB entre nº ${c1.number || "?"} e nº ${c2.number || "?"}`,
        details: `Salto brusco de atenuação de ${rx1.toFixed(1)} dBm para ${rx2.toFixed(1)} dBm entre dois pontos no posteamento.`,
        action: `Revisar o vão de postes entre o nº ${c1.number || "?"} e o nº ${c2.number || "?"}. Verificar curvatura em alça pré-formada, cabo prensado por galho de árvore ou amarração excessiva.`,
        span: {
          fromNumber: c1.number || "?",
          toNumber: c2.number || "?",
        },
      });
      break; // Reporta o primeiro grande degrau encontrado
    }
  }

  // 3. Detecção de Splitter ou CTO Atenuada em Bloco (SPLITTER_DEFECT)
  const criticalList = clients.filter((c) => {
    const rx = c.onuRxPower || c.oltReceivePower || 0;
    return rx !== 0 && rx < -26.9;
  });

  if (criticalList.length >= 3) {
    const avgCritRx =
      criticalList.reduce((acc, c) => acc + (c.onuRxPower || c.oltReceivePower || 0), 0) /
      criticalList.length;
    diagnostics.push({
      type: "SPLITTER_DEFECT",
      severity: "critical",
      title: "Atenuação em Bloco (Splitter / Caixa CTO)",
      summary: `${criticalList.length} casas com atenuação uniforme na mesma via`,
      details: `Vários clientes próximos estão atenuados com média de ${avgCritRx.toFixed(1)} dBm. Isso indica conector de entrada da CTO sujo, acoplador com folga ou splitter de segundo nível desbalanceado.`,
      action:
        "Testar com Power Meter o conector de entrada da CTO no poste antes de mexer nos drops individuais dos clientes.",
    });
  }

  // 4. Detecção de Falhas em Prédios / Condomínios Multifamiliares
  const points = groupClientsByAddressPoint(clients);
  points
    .filter((p) => p.isBuilding)
    .forEach((building) => {
      if (building.buildingStatus === "PARTIAL_DEFECT") {
        diagnostics.push({
          type: "BUILDING_INTERNAL_FAULT",
          severity: "warning",
          title: `Edifício nº ${building.displayNumber}: ${building.buildingDiagnostic?.title || "Defeito Interno"}`,
          summary: `${building.criticalCount + building.offlineCount} de ${building.clients.length} aptos atenuados`,
          details: building.buildingDiagnostic?.description || "",
          action: building.buildingDiagnostic?.action || "",
          span: {
            fromNumber: building.displayNumber,
            toNumber: building.displayNumber,
          },
        });
      } else if (
        building.buildingStatus === "BUILDING_FAILURE" ||
        building.buildingStatus === "ALL_OFFLINE"
      ) {
        diagnostics.push({
          type: "BUILDING_GENERAL_FAULT",
          severity: "critical",
          title: `Edifício nº ${building.displayNumber}: ${building.buildingDiagnostic?.title || "Falha Geral"}`,
          summary: `Todos os ${building.clients.length} aptos sem luz/atenuados`,
          details: building.buildingDiagnostic?.description || "",
          action: building.buildingDiagnostic?.action || "",
          span: {
            fromNumber: building.displayNumber,
            toNumber: building.displayNumber,
          },
        });
      }
    });

  // 5. Se a rua for 100% saudável
  if (diagnostics.length === 0 && total >= 2) {
    const allGood = clients.every((c) => {
      const rx = c.onuRxPower || c.oltReceivePower || 0;
      return c.status === "ON LINE" && rx >= -24.0;
    });

    if (allGood) {
      diagnostics.push({
        type: "NORMAL",
        severity: "ok",
        title: "Trecho Óptico Estável e Balanceado",
        summary: "Todos os clientes com sinal ideal",
        details:
          "Nenhum degrau ou atenuação detectada nesta via. O cabeamento e as caixas estão íntegros.",
        action: "Nenhuma intervenção necessária neste trecho.",
      });
    }
  }

  return diagnostics;
}

/**
 * Diagnóstico pontual para uma casa/cliente específica
 */
export function diagnoseClientFault(
  client: ClientData,
  allStreetClients: ClientData[],
): ClientDiagnostic {
  const rx = client.onuRxPower || client.oltReceivePower || 0;
  const isOffline = rx === 0 || client.status !== "ON LINE";

  // 1. Cliente Sem Luz (LOS)
  if (isOffline) {
    return {
      type: "LOS",
      severity: "critical",
      title: "Sem Luz / Fibra Desconectada (LOS)",
      explanation: "A ONU não está recebendo sinal óptico da OLT.",
      action: "Verificar se a fibra do drop está rompida no vão ou conector desconectado na CTO.",
    };
  }

  // 2. Anomalia de Laser da ONU (Tx anormal ou Bias alto)
  if (
    (client.onuTxPower !== 0 && (client.onuTxPower < 1.0 || client.onuTxPower > 5.0)) ||
    client.biasCurrent > 35
  ) {
    return {
      type: "LASER_ANOMALY",
      severity: "warning",
      title: "Laser da ONU Sobrecarregado / Degradado",
      explanation: `Potência de envio da ONU fora dos parâmetros ideais (Tx: ${client.onuTxPower.toFixed(2)} dBm, Corrente de Bias: ${client.biasCurrent} mA).`,
      action:
        "Substituir a fonte de alimentação da ONU ou o equipamento do cliente antes que queime por completo.",
    };
  }

  // 3. Atenuação Crítica Isolada (Problema exclusivo do cliente)
  if (rx < -26.9) {
    // Verificar vizinhos imediatos na rua
    const sorted = [...allStreetClients].sort(
      (a, b) => (parseInt(a.number) || 0) - (parseInt(b.number) || 0),
    );
    const idx = sorted.findIndex((c) => c.id === client.id);
    const neighbors = [sorted[idx - 1], sorted[idx + 1]].filter(Boolean);
    const healthyNeighbors = neighbors.filter((n) => {
      const nRx = n.onuRxPower || n.oltReceivePower || 0;
      return nRx >= -24.5;
    });

    if (healthyNeighbors.length > 0) {
      const avgNeighbor =
        healthyNeighbors.reduce((acc, n) => acc + (n.onuRxPower || n.oltReceivePower || 0), 0) /
        healthyNeighbors.length;
      return {
        type: "ISOLATED_DROP",
        severity: "warning",
        title: "Defeito Pontual no Drop / Conector",
        explanation: `Os vizinhos mais próximos no poste estão com sinal normal (~${avgNeighbor.toFixed(1)} dBm). O cabo tronco está 100% íntegro.`,
        action:
          "Limpar o conector SC/APC na porta da CTO, verificar se o acoplador está firme ou reclivar a ponta do drop do cliente.",
      };
    }

    return {
      type: "SPLITTER_DEFECT",
      severity: "critical",
      title: "Atenuação Severa na Porta",
      explanation: `Sinal óptico atenuado em ${rx.toFixed(2)} dBm.`,
      action: "Testar conector na caixa de atendimento e verificar perda de inserção do splitter.",
    };
  }

  // 4. Degradação Leve
  if (rx < -23.0) {
    return {
      type: "NORMAL",
      severity: "info",
      title: "Degradação Leve",
      explanation: `Sinal em ${rx.toFixed(2)} dBm, funcional mas próximo do limiar de alerta.`,
      action: "Monitorar ou inspecionar conector se houver manutenção programada na rua.",
    };
  }

  return {
    type: "NORMAL",
    severity: "ok",
    title: "Sinal Óptico Saudável",
    explanation: `Sinal excelente em ${rx.toFixed(2)} dBm.`,
    action: "Nenhuma ação necessária.",
  };
}
