import type { TopsappRecord, Unm2000Record, TelemetryRecord, OnuStatus } from "@/types/olt";
import { formatStreetForDisplay } from "@/utils/street-normalizer";

const num = (s: string): number => {
  if (!s) return 0;
  const v = parseFloat(s.replace(",", ".").trim());
  return isNaN(v) ? 0 : v;
};

/** Parse TOPSAPP signal report (.TXT). Handles "PORTA: SLOT X PON Y" and "PORTA: X-Y". */
export function parseTopsappFile(text: string): TopsappRecord[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const records: TopsappRecord[] = [];
  let curSlot: number | undefined;
  let curPon: number | undefined;

  const portaSlotPon = /PORTA:\s*SLOT\s*(\d+)\s*PON\s*(\d+)/i;
  const portaDash = /PORTA:\s*(\d+)\s*-\s*(\d+)/i;
  // Data line: DD/MM/YYYY  serviceCode  CLIENT NAME (truncated)  pppoe... /  rxMedia txMedia rxPower txPower [perfil]
  const dataLine = /^(\d{2}\/\d{2}\/\d{4})\s+(\d+)\s+(.+?)\s+(\S+@\S*|\S+\.\S*|\S+)\s*\/\s+(.+)$/;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m1 = line.match(portaSlotPon) || line.match(portaDash);
    if (m1) {
      curSlot = parseInt(m1[1], 10);
      curPon = parseInt(m1[2], 10);
      continue;
    }
    const md = line.match(dataLine);
    if (!md) continue;
    const [, date, serviceCode, rawName, rawPpoe, rest] = md;
    // split rest into numbers; first 4 numerics are signals
    const parts = rest.trim().split(/\s+/);
    const nums: number[] = [];
    for (const p of parts) {
      const n = parseFloat(p.replace(",", "."));
      if (!isNaN(n)) nums.push(n);
      if (nums.length >= 4) break;
    }
    const [rxMedia = 0, txMedia = 0, rxPower = 0, txPower = 0] = nums;

    // Address on next line(s)
    let street = "",
      number = "",
      reference = "",
      neighborhood = "";
    for (let j = 1; j <= 3 && i + j < lines.length; j++) {
      const next = lines[i + j];
      if (!next.trim()) continue;
      if (dataLine.test(next) || portaSlotPon.test(next) || portaDash.test(next)) break;
      // Address line: split by 2+ spaces into columns
      const cols = next
        .split(/\s{2,}/)
        .map((c) => c.trim())
        .filter(Boolean);
      if (cols.length >= 2) {
        street = formatStreetForDisplay(cols[0] || "");
        number = cols[1] || "";
        reference = cols.length >= 4 ? cols[2] : "";
        neighborhood = cols[cols.length - 1] || "";
        i += j;
        break;
      }
    }

    records.push({
      date,
      serviceCode,
      clientName: rawName.trim(),
      ppoe: rawPpoe.trim(),
      street,
      number,
      neighborhood,
      reference,
      rxMedia,
      txMedia,
      rxPower,
      txPower,
      slot: curSlot,
      pon: curPon,
    });
  }
  return records;
}

/** Parse UNM2000 pasted table (tab/space separated). */
export function parseUnm2000Data(text: string): Unm2000Record[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const recs: Unm2000Record[] = [];
  const statusRe = /(ON\s*LINE|DYING\s*GASP|LINK\s*LOSS|OFF\s*LINE)/i;
  for (const raw of lines) {
    if (!raw.trim()) continue;
    const sm = raw.match(statusRe);
    if (!sm) continue;
    const status = sm[1].toUpperCase().replace(/\s+/g, " ") as OnuStatus;
    const rest = raw.replace(sm[0], "").trim();
    const tokens = rest
      .split(/\t|\s{2,}/)
      .map((t) => t.trim())
      .filter(Boolean);

    let ppoe = "",
      model = "",
      serial = "",
      mac = "";
    let slot = 0,
      pon = 0,
      onuNumber = 0;
    const numericCandidates: number[] = [];

    for (const t of tokens) {
      if (!ppoe && (t.includes("@") || /^[a-z][\w.-]*\.[a-z]{2,}$/i.test(t))) {
        ppoe = t;
        continue;
      }
      if (!model && /(AN5506|HG\d|ONU|ONT|GPON|EPON)/i.test(t) && t.length < 32) {
        model = t;
        continue;
      }
      if (!serial && /^(FHTT|HUAW|ZTEG|CMSZ|ALCL)/i.test(t)) {
        serial = t;
        continue;
      }
      if (/^[\da-f]{12,16}$/i.test(t) && !serial) {
        serial = t;
        continue;
      }
      if (/^([\da-f]{2}[:-]){5}[\da-f]{2}$/i.test(t)) {
        mac = t;
        continue;
      }
      if (/^\d+$/.test(t)) {
        numericCandidates.push(parseInt(t, 10));
      }
    }
    // Heuristic: first three numerics in order = slot, pon, onuNumber
    if (numericCandidates.length >= 3) {
      [slot, pon, onuNumber] = numericCandidates;
    } else if (numericCandidates.length === 2) {
      [pon, onuNumber] = numericCandidates;
    } else if (numericCandidates.length === 1) {
      onuNumber = numericCandidates[0];
    }

    if (!ppoe && !serial) continue;
    recs.push({ status, ppoe, model, slot, pon, onuNumber, mac, serial });
  }
  return recs;
}

/** Parse telemetry table (tab separated), 9 numeric cols. */
export function parseTelemetryData(text: string): TelemetryRecord[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const recs: TelemetryRecord[] = [];
  const now = new Date().toISOString();
  for (const raw of lines) {
    const t = raw.trim();
    if (!t) continue;
    if (/^ONU\s*No/i.test(t)) continue;
    const cols = t.split(/\t|\s{2,}|\s+/).filter(Boolean);
    if (cols.length < 9) continue;
    const [a, b, c, d, e, f, g, h, i9] = cols;
    const onuNumber = parseInt(a, 10);
    if (isNaN(onuNumber)) continue;

    // Detectar metragem/distância óptica em metros (10ª coluna ou sufixo m/km)
    let distance: number | undefined;
    if (cols.length >= 10) {
      const candidate = cols[9].replace(/m$/i, "").trim();
      const distNum = parseFloat(candidate);
      if (!isNaN(distNum) && distNum >= 10 && distNum <= 30000) {
        distance = Math.round(distNum);
      }
    }

    recs.push({
      onuNumber,
      onuState: parseInt(b, 10) || 0,
      oltReceivePower: num(c),
      opticalModuleType: parseInt(d, 10) || 0,
      temperature: num(e),
      voltage: num(f),
      biasCurrent: num(g),
      onuTxPower: num(h),
      onuRxPower: num(i9),
      distance,
      capturedAt: now,
    });
  }
  return recs;
}

/** Decode an uploaded file as text, trying UTF-8 then Windows-1252. */
export async function readFileSmart(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const utf8 = new TextDecoder("utf-8", { fatal: false }).decode(buf);
  if (!utf8.includes("\uFFFD")) return utf8;
  return new TextDecoder("windows-1252").decode(buf);
}
