import type {
  ClientData,
  TopsappRecord,
  Unm2000Record,
  TelemetryRecord,
  OnuStatus,
} from "@/types/olt";
import { findBestPpoeMatch } from "./ppoe-matcher";

const uid = () => Math.random().toString(36).slice(2, 10);

function scoreClient(c: ClientData): number {
  let s = 0;
  if (c.clientName) s += 20;
  if (c.ppoe) s += 20;
  if (c.status && c.status !== "UNKNOWN") s += 20;
  if (c.onuNumber) s += 10;
  if (c.serial) s += 10;
  if (c.oltReceivePower !== 0) s += 20;
  return s;
}

export function mergeData(opts: {
  topsapp: TopsappRecord[];
  unm: Unm2000Record[];
  telemetry: TelemetryRecord[];
  targetSlot?: number;
  targetPon?: number;
  existing?: ClientData[];
  oltInfo?: { name: string; slot: number; pon: number };
}): ClientData[] {
  const { topsapp, unm, telemetry, targetSlot, targetPon, existing = [], oltInfo } = opts;

  // Filter UNM and telemetry by slot/pon when present
  let unmF = unm.filter(
    (u) =>
      (targetSlot == null || u.slot === targetSlot) && (targetPon == null || u.pon === targetPon),
  );
  if (unmF.length === 0 && unm.length > 0) unmF = unm;

  let topsF = topsapp.filter(
    (t) =>
      (targetSlot == null || t.slot == null || t.slot === targetSlot) &&
      (targetPon == null || t.pon == null || t.pon === targetPon),
  );
  if (topsF.length === 0 && topsapp.length > 0) topsF = topsapp;

  const unmByPpoe = new Map<string, Unm2000Record>();
  unmF.forEach((u) => u.ppoe && unmByPpoe.set(u.ppoe, u));
  const unmPpoes = Array.from(unmByPpoe.keys());

  const telByOnu = new Map<number, TelemetryRecord>();
  telemetry.forEach((t) => telByOnu.set(t.onuNumber, t));

  const existingByPpoe = new Map<string, ClientData>();
  existing.forEach((c) => c.ppoe && existingByPpoe.set(c.ppoe, c));

  const usedUnm = new Set<string>();
  const out: ClientData[] = [];

  for (const t of topsF) {
    const match = findBestPpoeMatch(t.ppoe, unmPpoes);
    const linkedPpoe = match?.autoLinked ? match.unmPpoe : t.ppoe;
    const u = match?.autoLinked ? unmByPpoe.get(match.unmPpoe) : undefined;
    if (u) usedUnm.add(u.ppoe);
    const tel = u ? telByOnu.get(u.onuNumber) : undefined;
    const prev = existingByPpoe.get(linkedPpoe);

    const c: ClientData = {
      id: prev?.id ?? uid(),
      clientName: t.clientName,
      street: t.street,
      number: t.number,
      neighborhood: t.neighborhood,
      reference: t.reference,
      serviceCode: t.serviceCode,
      signalHistory: `${t.rxMedia}|${t.txMedia}|${t.rxPower}|${t.txPower}`,
      ppoe: linkedPpoe,
      status: u?.status ?? "UNKNOWN",
      onuNumber: u?.onuNumber ?? 0,
      mac: u?.mac ?? "",
      onuModel: u?.model ?? "",
      serial: u?.serial ?? "",
      oltReceivePower: tel?.oltReceivePower ?? 0,
      temperature: tel?.temperature ?? 0,
      voltage: tel?.voltage ?? 0,
      biasCurrent: tel?.biasCurrent ?? 0,
      onuTxPower: tel?.onuTxPower ?? 0,
      onuRxPower: tel?.onuRxPower ?? 0,
      distance: tel?.distance ?? u?.distance ?? prev?.distance,
      ppoeMatch: match ?? undefined,
      score: 0,
      telemetryHistory: prev?.telemetryHistory ?? [],
      oltInfo,
    };
    if (tel) c.telemetryHistory = [...c.telemetryHistory.slice(-20), tel];
    c.score = scoreClient(c);
    out.push(c);
  }

  // Orphan UNM records (no matching TOPSAPP)
  for (const u of unmF) {
    if (!u.ppoe || usedUnm.has(u.ppoe)) continue;
    const tel = telByOnu.get(u.onuNumber);
    const prev = existingByPpoe.get(u.ppoe);
    const c: ClientData = {
      id: prev?.id ?? uid(),
      clientName: prev?.clientName ?? "",
      street: prev?.street ?? "",
      number: prev?.number ?? "",
      neighborhood: prev?.neighborhood ?? "",
      reference: prev?.reference ?? "",
      serviceCode: prev?.serviceCode ?? "",
      signalHistory: prev?.signalHistory ?? "",
      ppoe: u.ppoe,
      status: u.status,
      onuNumber: u.onuNumber,
      mac: u.mac,
      onuModel: u.model,
      serial: u.serial,
      oltReceivePower: tel?.oltReceivePower ?? 0,
      temperature: tel?.temperature ?? 0,
      voltage: tel?.voltage ?? 0,
      biasCurrent: tel?.biasCurrent ?? 0,
      onuTxPower: tel?.onuTxPower ?? 0,
      onuRxPower: tel?.onuRxPower ?? 0,
      distance: tel?.distance ?? u?.distance ?? prev?.distance,
      score: 0,
      telemetryHistory: prev?.telemetryHistory ?? [],
      oltInfo,
    };
    if (tel) c.telemetryHistory = [...c.telemetryHistory.slice(-20), tel];
    c.score = scoreClient(c);
    out.push(c);
  }

  out.sort((a, b) => {
    if (!a.onuNumber && !b.onuNumber) return 0;
    if (!a.onuNumber) return 1;
    if (!b.onuNumber) return -1;
    return a.onuNumber - b.onuNumber;
  });
  return out;
}

export function getStatusSeverity(s: OnuStatus): number {
  switch (s) {
    case "ON LINE":
      return 0;
    case "DYINGGASP":
      return 2;
    case "LINK LOSS":
      return 3;
    case "OFF LINE":
      return 3;
    default:
      return 1;
  }
}

export type SignalLevel = "good" | "warning" | "critical" | "offline";
export function classifySignal(rx: number): SignalLevel {
  if (rx === 0) return "offline";
  if (rx >= -25) return "good";
  if (rx >= -28) return "warning";
  return "critical";
}
