import { useMemo, useState } from "react";
import type { ClientData } from "@/types/olt";
import { getCanonicalStreetKey } from "@/services/addressNormalizationService";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  MapPin,
  AlertOctagon,
  Gauge,
  WifiOff,
  Ruler,
  Copy,
  Check,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";

interface StructureStreetsRankingProps {
  clients: ClientData[];
  ponAvgRx: number;
  onSelectStreet?: (street: string) => void;
}

interface StreetImpactRow {
  streetKey: string;
  displayName: string;
  neighborhood: string;
  totalPoints: number;
  highAttenuationCount: number; // RX < -27 dBm (sinal alto / crítico)
  warningRxCount: number; // RX -25 a -27 dBm
  biasCriticalCount: number; // BIAS > 23 mA
  biasWarningCount: number; // BIAS > 16 mA
  offlineCount: number; // Sem luz / LOS / DyingGasp
  avgRx: number;
  minDist?: number;
  maxDist?: number;
  severityScore: number;
}

export function StructureStreetsRanking({
  clients,
  ponAvgRx,
  onSelectStreet,
}: StructureStreetsRankingProps) {
  const [copiedStreet, setCopiedStreet] = useState<string | null>(null);

  const rankedStreets = useMemo<StreetImpactRow[]>(() => {
    const groups = new Map<
      string,
      { displayName: string; neighborhood: string; items: ClientData[] }
    >();

    clients.forEach((c) => {
      const rawStreet = (c.street || "").trim();
      if (!rawStreet) return;
      const key = getCanonicalStreetKey(rawStreet);
      if (!groups.has(key)) {
        groups.set(key, { displayName: rawStreet, neighborhood: c.neighborhood || "", items: [] });
      }
      const g = groups.get(key)!;
      g.items.push(c);
      if (rawStreet.length > g.displayName.length) {
        g.displayName = rawStreet;
      }
      if (!g.neighborhood && c.neighborhood) {
        g.neighborhood = c.neighborhood;
      }
    });

    const rows: StreetImpactRow[] = [];

    groups.forEach((g, streetKey) => {
      let highAttenuationCount = 0;
      let warningRxCount = 0;
      let biasCriticalCount = 0;
      let biasWarningCount = 0;
      let offlineCount = 0;
      const validRx: number[] = [];
      const distances: number[] = [];

      g.items.forEach((c) => {
        const rx = c.onuRxPower || c.oltReceivePower || 0;
        const isOff = c.status !== "ON LINE" || rx === 0;
        if (isOff) {
          offlineCount++;
        } else {
          validRx.push(rx);
          if (rx < -27) highAttenuationCount++;
          else if (rx < -25) warningRxCount++;
        }

        const bias = c.biasCurrent || 0;
        if (bias > 23) biasCriticalCount++;
        else if (bias > 16) biasWarningCount++;

        if (c.distance && c.distance > 0) {
          distances.push(c.distance);
        }
      });

      const avgRx = validRx.length > 0 ? validRx.reduce((a, b) => a + b, 0) / validRx.length : 0;
      const minDist = distances.length > 0 ? Math.min(...distances) : undefined;
      const maxDist = distances.length > 0 ? Math.max(...distances) : undefined;

      // Peso focado no objetivo da Equipe de Estrutura:
      // Sinal Alto (atenuação crítica) e BIAS fora do padrão + quedas ópticas
      const severityScore =
        highAttenuationCount * 5 +
        biasCriticalCount * 4 +
        offlineCount * 4 +
        warningRxCount * 2 +
        biasWarningCount * 2;

      rows.push({
        streetKey,
        displayName: g.displayName,
        neighborhood: g.neighborhood,
        totalPoints: g.items.length,
        highAttenuationCount,
        warningRxCount,
        biasCriticalCount,
        biasWarningCount,
        offlineCount,
        avgRx,
        minDist,
        maxDist,
        severityScore,
      });
    });

    return rows
      .filter((r) => r.severityScore > 0)
      .sort((a, b) => b.severityScore - a.severityScore || b.totalPoints - a.totalPoints);
  }, [clients]);

  const copyStreetReport = (row: StreetImpactRow) => {
    const distTxt =
      row.minDist !== undefined && row.maxDist !== undefined
        ? `${row.minDist}m ~ ${row.maxDist}m da OLT`
        : "—";
    const text = [
      `📍 RUA PRIORITÁRIA (ESTRUTURA): ${row.displayName}`,
      row.neighborhood ? `🏘️ Bairro: ${row.neighborhood}` : null,
      `📏 Distância: ${distTxt} · Total na via: ${row.totalPoints} pontos`,
      `🔴 Sinal Alto (<-27 dBm): ${row.highAttenuationCount} | 🟡 Atenção: ${row.warningRxCount}`,
      `⚡ BIAS Fora do Padrão: ${row.biasCriticalCount + row.biasWarningCount} (${row.biasCriticalCount} críticos >23mA)`,
      `❌ Sem Luz / OFF: ${row.offlineCount}`,
      `📡 Média RX da Rua: ${row.avgRx !== 0 ? `${row.avgRx.toFixed(1)} dBm` : "—"} (Média PON: ${ponAvgRx !== 0 ? `${ponAvgRx.toFixed(1)} dBm` : "—"})`,
    ]
      .filter(Boolean)
      .join("\n");

    navigator.clipboard.writeText(text);
    setCopiedStreet(row.streetKey);
    toast.success(`Resumo da ${row.displayName} copiado para a equipe!`);
    setTimeout(() => setCopiedStreet(null), 2000);
  };

  if (clients.length === 0) return null;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5 sm:p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
            <MapPin className="h-4 w-4 text-rose-400 shrink-0" />
            Principais Ruas Afetadas — Foco de Estrutura
          </h3>
          <p className="text-xs text-slate-400">
            Vias ordenadas por concentração de{" "}
            <strong className="text-slate-200">sinal alto (&lt; -27 dBm)</strong>,{" "}
            <strong className="text-slate-200">BIAS fora do padrão (&gt; 16 mA)</strong> e pontos
            sem luz.
          </p>
        </div>

        <Badge
          variant="outline"
          className="self-start sm:self-auto border-slate-700 text-slate-300 font-mono text-xs"
        >
          {rankedStreets.length}{" "}
          {rankedStreets.length === 1 ? "rua com anomalia" : "ruas com anomalias"}
        </Badge>
      </div>

      {rankedStreets.length === 0 ? (
        <div className="p-4 rounded-xl bg-emerald-950/20 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>
            Nenhuma rua com sinal alto (&lt; -27 dBm), BIAS fora do padrão ou perda de sinal nesta
            PON.
          </span>
        </div>
      ) : (
        <div className="space-y-2">
          {rankedStreets.slice(0, 8).map((row, idx) => {
            const totalBias = row.biasCriticalCount + row.biasWarningCount;
            const deltaVsPon = row.avgRx !== 0 && ponAvgRx !== 0 ? row.avgRx - ponAvgRx : 0;

            return (
              <div
                key={row.streetKey}
                className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 hover:border-slate-700 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="h-5 w-5 rounded-md bg-slate-800 text-slate-300 font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="font-bold text-sm text-white truncate">{row.displayName}</span>
                    {row.neighborhood && (
                      <span className="text-[11px] font-mono text-slate-400 uppercase">
                        {row.neighborhood}
                      </span>
                    )}
                    <span className="text-[11px] font-mono text-slate-500">
                      ({row.totalPoints} pontos)
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                    {row.highAttenuationCount > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/40 text-rose-300 font-bold flex items-center gap-1">
                        <AlertOctagon className="h-3 w-3" />
                        {row.highAttenuationCount} Sinal Alto (&lt;-27)
                      </span>
                    )}
                    {totalBias > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 font-bold flex items-center gap-1">
                        <Gauge className="h-3 w-3" />
                        {totalBias} BIAS alterado{" "}
                        {row.biasCriticalCount > 0 ? `(${row.biasCriticalCount} >23mA)` : ""}
                      </span>
                    )}
                    {row.offlineCount > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300 font-bold flex items-center gap-1">
                        <WifiOff className="h-3 w-3" />
                        {row.offlineCount} Sem Luz
                      </span>
                    )}
                    {row.avgRx !== 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-slate-300">
                        Média RX:{" "}
                        <strong className={row.avgRx < -27 ? "text-rose-400" : "text-white"}>
                          {row.avgRx.toFixed(1)} dBm
                        </strong>
                        {deltaVsPon <= -2 && (
                          <span className="text-rose-400 ml-1">
                            ({deltaVsPon.toFixed(1)} dB vs PON)
                          </span>
                        )}
                      </span>
                    )}
                    {row.minDist !== undefined && row.maxDist !== undefined && (
                      <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-sky-400 flex items-center gap-1">
                        <Ruler className="h-3 w-3" />
                        {row.minDist}m ~ {row.maxDist}m
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => copyStreetReport(row)}
                    className="h-8 px-2.5 text-xs gap-1 border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                    title="Copiar resumo desta rua para a equipe de estrutura"
                  >
                    {copiedStreet === row.streetKey ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>Copiar</span>
                  </Button>

                  {onSelectStreet && (
                    <Button
                      size="sm"
                      onClick={() => onSelectStreet(row.displayName)}
                      className="h-8 px-3 text-xs gap-1 bg-sky-600 hover:bg-sky-500 text-white font-semibold"
                    >
                      <span>Filtrar Rua</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
