import type { TelemetryRecord } from "@/types/olt";

const num = (s: string): number => {
  if (!s) return 0;
  const v = parseFloat(s.replace(",", ".").trim());
  return isNaN(v) ? 0 : v;
};

export type OltCliVendor = "huawei" | "fiberhome" | "zte" | "datacom" | "generic";

export interface ParsedCliResult {
  vendor: OltCliVendor;
  records: TelemetryRecord[];
  totalFound: number;
}

/**
 * Parser Universal de Saídas CLI de Terminal de OLTs (Huawei, Fiberhome, ZTE, Datacom)
 * Permite colar direto do Putty / MobaXterm / SecureCRT sem formatar planilha.
 */
export function parseOltCliOutput(text: string): ParsedCliResult {
  if (!text || !text.trim()) {
    return { vendor: "generic", records: [], totalFound: 0 };
  }

  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const now = new Date().toISOString();

  // 1. Detectar Fabricante/Formato
  let vendor: OltCliVendor = "generic";
  const lowerText = text.toLowerCase();
  if (
    lowerText.includes("display ont") ||
    lowerText.includes("smartax") ||
    lowerText.includes("rx optical power(dbm)")
  ) {
    vendor = "huawei";
  } else if (
    lowerText.includes("an5516") ||
    lowerText.includes("fiberhome") ||
    lowerText.includes("show pon optical-power")
  ) {
    vendor = "fiberhome";
  } else if (
    lowerText.includes("c300") ||
    lowerText.includes("c320") ||
    lowerText.includes("gpon-olt") ||
    lowerText.includes("onu-index")
  ) {
    vendor = "zte";
  } else if (
    lowerText.includes("datacom") ||
    lowerText.includes("dm4610") ||
    lowerText.includes("show interface gpon")
  ) {
    vendor = "datacom";
  }

  const records: TelemetryRecord[] = [];

  // 2. Parser para Huawei (display ont optical-info ...)
  // Padrão tabular: "0  -21.45  2.35  -20.12  1450" ou com ONT ID
  const huaweiTabularRe = /^\s*(\d+)\s+([-\d.,]+)\s+([-\d.,]+)\s+([-\d.,]+)(?:\s+(\d+))?/;
  // Padrão linha única Huawei por ONT:
  // Rx optical power(dBm) : -21.45
  // Tx optical power(dBm) : 2.35
  let curHuaweiOnu: Partial<TelemetryRecord> | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (
      !line ||
      line.startsWith("-") ||
      line.startsWith("=") ||
      line.startsWith("ONT") ||
      line.startsWith("Index")
    ) {
      continue;
    }

    // Huawei tabular
    const hm = line.match(huaweiTabularRe);
    if (hm) {
      const onuNumber = parseInt(hm[1], 10);
      const rx = num(hm[2]);
      const tx = num(hm[3]);
      const oltRx = num(hm[4]);
      const distance = hm[5] ? parseInt(hm[5], 10) : undefined;

      if (onuNumber >= 0 && (rx !== 0 || tx !== 0 || oltRx !== 0)) {
        records.push({
          onuNumber,
          onuState: 1,
          oltReceivePower: oltRx,
          opticalModuleType: 0,
          temperature: 0,
          voltage: 3.3,
          biasCurrent: 15,
          onuTxPower: tx,
          onuRxPower: rx,
          distance,
          capturedAt: now,
        });
        continue;
      }
    }

    // Huawei detalhado por bloco (display ont optical-info x/y z)
    if (/ONT\s*ID\s*:\s*(\d+)/i.test(line)) {
      if (curHuaweiOnu && curHuaweiOnu.onuNumber !== undefined) {
        records.push(curHuaweiOnu as TelemetryRecord);
      }
      const m = line.match(/ONT\s*ID\s*:\s*(\d+)/i);
      curHuaweiOnu = {
        onuNumber: m ? parseInt(m[1], 10) : 0,
        onuState: 1,
        voltage: 3.3,
        biasCurrent: 15,
        opticalModuleType: 0,
        temperature: 0,
        capturedAt: now,
      };
      continue;
    }
    if (curHuaweiOnu) {
      if (/Rx\s*optical\s*power.*:\s*([-\d.,]+)/i.test(line)) {
        const m = line.match(/Rx\s*optical\s*power.*:\s*([-\d.,]+)/i);
        if (m) curHuaweiOnu.onuRxPower = num(m[1]);
      } else if (/Tx\s*optical\s*power.*:\s*([-\d.,]+)/i.test(line)) {
        const m = line.match(/Tx\s*optical\s*power.*:\s*([-\d.,]+)/i);
        if (m) curHuaweiOnu.onuTxPower = num(m[1]);
      } else if (/OLT\s*Rx\s*optical\s*power.*:\s*([-\d.,]+)/i.test(line)) {
        const m = line.match(/OLT\s*Rx\s*optical\s*power.*:\s*([-\d.,]+)/i);
        if (m) curHuaweiOnu.oltReceivePower = num(m[1]);
      } else if (/Distance.*:\s*(\d+)/i.test(line)) {
        const m = line.match(/Distance.*:\s*(\d+)/i);
        if (m) curHuaweiOnu.distance = parseInt(m[1], 10);
      }
    }

    // ZTE (gpon-olt_1/1/1:1  -20.8 dBm  2.1 dBm  -20.1 dBm  1400m)
    const zteMatch = line.match(
      /(?:gpon[\w\-_/]+:(\d+)|\b(\d+)\/(\d+)\/(\d+):(\d+))\s+([-\d.,]+)(?:\s*dBm)?\s+([-\d.,]+)(?:\s*dBm)?\s+([-\d.,]+)(?:\s*dBm)?(?:\s+(\d+)(?:m)?)?/i,
    );
    if (zteMatch) {
      const onuNumber = parseInt(zteMatch[1] || zteMatch[5], 10);
      const rx = num(zteMatch[6]);
      const tx = num(zteMatch[7]);
      const oltRx = num(zteMatch[8]);
      const distance = zteMatch[9] ? parseInt(zteMatch[9], 10) : undefined;

      if (!isNaN(onuNumber) && (rx !== 0 || tx !== 0)) {
        records.push({
          onuNumber,
          onuState: 1,
          oltReceivePower: oltRx,
          opticalModuleType: 0,
          temperature: 0,
          voltage: 3.3,
          biasCurrent: 15,
          onuTxPower: tx,
          onuRxPower: rx,
          distance,
          capturedAt: now,
        });
        continue;
      }
    }

    // Generic / Fiberhome tabular (ONU No, Rx, Tx, OLT Rx, etc.)
    const tokens = line.split(/\t|\s{2,}|\s+/).filter(Boolean);
    if (tokens.length >= 3) {
      const firstNum = parseInt(tokens[0], 10);
      if (!isNaN(firstNum) && firstNum >= 0 && firstNum < 256) {
        // Encontrar números de potência negativa (ex: -19.4 dBm)
        const dbms = tokens.map(num).filter((n) => n !== 0);
        const rxCandidate = dbms.find((n) => n <= -10 && n >= -45);
        const txCandidate = dbms.find((n) => n >= 0.5 && n <= 8);
        const distCandidate = tokens
          .map((t) => parseInt(t.replace(/m$/i, ""), 10))
          .find((n) => !isNaN(n) && n >= 20 && n <= 30000);

        if (rxCandidate !== undefined) {
          records.push({
            onuNumber: firstNum,
            onuState: 1,
            oltReceivePower: rxCandidate,
            opticalModuleType: 0,
            temperature: 0,
            voltage: 3.3,
            biasCurrent: 15,
            onuTxPower: txCandidate || 2.2,
            onuRxPower: rxCandidate,
            distance: distCandidate,
            capturedAt: now,
          });
        }
      }
    }
  }

  if (curHuaweiOnu && curHuaweiOnu.onuNumber !== undefined) {
    records.push(curHuaweiOnu as TelemetryRecord);
  }

  // Remove duplicados de ONU mantendo a última leitura
  const map = new Map<number, TelemetryRecord>();
  records.forEach((r) => map.set(r.onuNumber, r));
  const uniqueRecords = Array.from(map.values()).sort((a, b) => a.onuNumber - b.onuNumber);

  return {
    vendor,
    records: uniqueRecords,
    totalFound: uniqueRecords.length,
  };
}
