import type { ClientData } from "@/types/olt";
import { clusterItemsByStreet } from "@/utils/street-normalizer";

export type CascadeClassification = "HEALTHY" | "ARCHITECTURAL_ATTENUATION" | "POSSIBLE_DEFECT";
export type Priority = "none" | "monitor" | "physical_check" | "network_reengineer";

export interface CascadeNode {
  client: ClientData;
  level: number;
  classification: CascadeClassification;
  deltaFromMedian: number;
  priority: Priority;
  reason: string;
}

export interface CascadeGroup {
  id: string;
  name: string;
  nodes: CascadeNode[];
}

export interface CascadeLevel {
  level: number;
  medianRx: number;
  nodes: CascadeNode[];
  groups: CascadeGroup[];
}

export interface CascadeReport {
  levels: CascadeLevel[];
  excluded: ClientData[];
  total: number;
}

const median = (arr: number[]): number => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

const CASCADE_GAP_DB = 2.7;
const OUTLIER_DEVIATION_DB = 3.5;

export function analyzeCascade(clients: ClientData[]): CascadeReport {
  const valid: ClientData[] = [];
  const excluded: ClientData[] = [];
  for (const c of clients) {
    const ok =
      c.status === "ON LINE" &&
      c.oltReceivePower !== 0 &&
      c.onuTxPower >= 1 &&
      c.onuTxPower <= 8 &&
      c.biasCurrent <= 40 &&
      c.voltage >= 3.0 &&
      c.voltage <= 3.6;
    if (ok) valid.push(c);
    else excluded.push(c);
  }

  // Sort best -> worst
  const sorted = [...valid].sort((a, b) => b.oltReceivePower - a.oltReceivePower);
  const levels: CascadeLevel[] = [];
  let cur: ClientData[] = [];
  let prev: number | null = null;

  for (const c of sorted) {
    if (prev != null && Math.abs(prev - c.oltReceivePower) >= CASCADE_GAP_DB) {
      levels.push(buildLevel(levels.length, cur));
      cur = [];
    }
    cur.push(c);
    prev = c.oltReceivePower;
  }
  if (cur.length) levels.push(buildLevel(levels.length, cur));

  return { levels, excluded, total: clients.length };
}

function buildLevel(level: number, group: ClientData[]): CascadeLevel {
  const med = median(group.map((g) => g.oltReceivePower));
  const nodes: CascadeNode[] = group.map((c) => {
    const delta = c.oltReceivePower - med;
    let classification: CascadeClassification = "HEALTHY";
    let priority: Priority = "none";
    let reason = `Nível ${level}: Normal`;

    if (Math.abs(delta) > OUTLIER_DEVIATION_DB) {
      classification = "POSSIBLE_DEFECT";
      priority = "physical_check";
      reason = `Desvio de ${Math.abs(delta).toFixed(1)} dB da mediana. Possível fusão ruim ou conector sujo.`;
    } else if (level >= 5) {
      classification = "POSSIBLE_DEFECT";
      priority = "network_reengineer";
      reason = `Nível ${level}: >=6x splitters 1x2 (Crítico/Arquitetural)`;
    } else if (level >= 4) {
      classification = "ARCHITECTURAL_ATTENUATION";
      priority = "monitor";
      reason = `Nível 4: Passou por 5x splitters 1x2 (Limite)`;
    } else if (level >= 3) {
      classification = "ARCHITECTURAL_ATTENUATION";
      priority = "none";
      reason = `Nível 3: Passou por 4x splitters 1x2 (Atenção)`;
    } else if (level === 0) {
      reason = "Nível 0: Derivado do 1º 1x2 (Ideal)";
    } else if (level === 1) {
      reason = "Nível 1: Passou por 2x splitters 1x2 (Normal)";
    } else if (level === 2) {
      reason = "Nível 2: Passou por 3x splitters 1x2 (Normal)";
    }

    return { client: c, level, classification, deltaFromMedian: delta, priority, reason };
  });

  // Group by street/virtual CTO using smart clustering
  const clusters = clusterItemsByStreet(nodes, (n) => n.client.street);

  const groups: CascadeGroup[] = [];
  clusters.forEach((cluster) => {
    const street = cluster.displayStreet;
    const streetNodes = [...cluster.items];

    // Sort by number
    streetNodes.sort((a, b) => {
      const numA = parseInt(a.client.number) || 0;
      const numB = parseInt(b.client.number) || 0;
      return numA - numB;
    });

    if (streetNodes.length <= 10) {
      groups.push({ id: `${level}-${cluster.canonicalKey}`, name: street, nodes: streetNodes });
    } else {
      // Split large streets into CTO-like chunks of 8
      for (let i = 0; i < streetNodes.length; i += 8) {
        const chunk = streetNodes.slice(i, i + 8);
        groups.push({
          id: `${level}-${cluster.canonicalKey}-${i}`,
          name: `CTO ${Math.floor(i / 8) + 1} - ${street}`,
          nodes: chunk,
        });
      }
    }
  });

  return { level, medianRx: med, nodes, groups };
}
