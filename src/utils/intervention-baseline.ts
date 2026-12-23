import type { ClientData } from "@/types/olt";

/**
 * Baseline de intervenção (P3).
 *
 * O técnico marca "início de intervenção" antes de subir no poste; o estado
 * óptico atual de cada ONU é congelado neste aparelho (localStorage, por PON).
 * Na verificação de melhoria, o comparison prefere o baseline marcado ao
 * invés da primeira leitura genérica do histórico — a referência passa a ser
 * o momento exato em que a manutenção começou.
 *
 * Escopo deliberado: cache local por dispositivo, sem tabela nova. Se o
 * técnico trocar de aparelho no meio da intervenção, o baseline não viaja —
 * o fallback continua sendo a primeira leitura do histórico.
 */

const KEY = "noc-intervention-baselines";

export interface InterventionBaseline {
  /** portId ou id da analysis */
  analysisKey: string;
  /** ISO do momento em que a intervenção começou */
  startedAt: string;
  /** ONU id → RX no momento do início (0 = sem luz) */
  rxByClient: Record<string, number>;
}

type BaselineStore = Record<string, InterventionBaseline>;

function readStore(): BaselineStore {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as BaselineStore) : {};
  } catch {
    return {};
  }
}

function writeStore(store: BaselineStore): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // quota — ignora silenciosamente, mesma postura do restante do storage local
  }
}

export function getBaseline(analysisKey: string): InterventionBaseline | null {
  return readStore()[analysisKey] ?? null;
}

/**
 * Congela o estado óptico atual como baseline da intervenção.
 * Substitui um baseline anterior da mesma PON (nova intervenção = nova ref).
 */
export function markInterventionStart(analysisKey: string, clients: ClientData[]): InterventionBaseline {
  const rxByClient: Record<string, number> = {};
  for (const c of clients) {
    rxByClient[c.id] = c.onuRxPower || c.oltReceivePower || 0;
  }
  const baseline: InterventionBaseline = {
    analysisKey,
    startedAt: new Date().toISOString(),
    rxByClient,
  };
  const store = readStore();
  store[analysisKey] = baseline;
  writeStore(store);
  return baseline;
}

export function clearBaseline(analysisKey: string): void {
  const store = readStore();
  delete store[analysisKey];
  writeStore(store);
}

/** Todas as PONs com intervenção em andamento (para listagem futura). */
export function listActiveBaselines(): InterventionBaseline[] {
  return Object.values(readStore());
}
