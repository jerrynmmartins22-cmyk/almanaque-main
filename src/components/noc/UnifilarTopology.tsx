import { useState, useMemo } from "react";
import {
  Server,
  Split,
  MapPin,
  AlertTriangle,
  CheckCircle2,
  Layers,
  Zap,
  ArrowDown,
  ShieldAlert,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  Ruler,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ClientData } from "@/types/olt";
import { analyzeCascade, type CascadeLevel, type CascadeNode } from "@/utils/cascade-analyzer";

interface Props {
  clients: ClientData[];
  oltName?: string;
  slot?: number;
  pon?: number;
  onSelectStreet?: (street: string) => void;
}

export function UnifilarTopology({
  clients,
  oltName = "OLT CENTRAL",
  slot = 1,
  pon = 1,
  onSelectStreet,
}: Props) {
  const cascadeReport = useMemo(() => analyzeCascade(clients || []), [clients]);
  const [selectedBoxId, setSelectedBoxId] = useState<string | null>(null);

  if (!clients || clients.length === 0) {
    return (
      <div className="p-8 text-center bg-slate-900/40 rounded-2xl border border-slate-800 text-slate-500 text-xs">
        Nenhum dado óptico disponível para desenhar o diagrama unifilar.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* CABEÇALHO DO DIAGRAMA UNIFILAR */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-bold text-white flex items-center gap-2">
            <Split className="h-4 w-4 text-emerald-400" />
            Topologia Unifilar de Caixas (CTOs)
            <Badge
              variant="outline"
              className="text-[9px] px-1 py-0 border-emerald-500/40 text-emerald-400 font-mono"
            >
              GPON
            </Badge>
          </h3>
          <p className="text-[10px] text-slate-400">
            Esquema lógico de distribuição óptica por níveis de cascata e caixas de
            emenda/atendimento.
          </p>
        </div>

        <div className="text-right font-mono text-[11px] text-slate-300">
          <span className="text-slate-400 block text-[9px] uppercase">Níveis de Splitter</span>
          <span className="font-bold text-emerald-400">{cascadeReport.levels.length} Níveis</span>
        </div>
      </div>

      {/* ÁRVORE ESQUEMÁTICA INTERATIVA */}
      <div className="relative pl-4 sm:pl-6 space-y-6 before:absolute before:left-[19px] sm:before:left-[27px] before:top-6 before:bottom-6 before:w-0.5 before:bg-gradient-to-b before:from-emerald-500 before:via-sky-500 before:to-slate-700">
        {/* NÓ RAIZ: PORTA DA OLT */}
        <div className="relative flex items-start gap-3">
          <div className="h-8 w-8 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center font-bold shrink-0 shadow-lg shadow-emerald-500/20 z-10">
            <Server className="h-4 w-4" />
          </div>
          <div className="bg-slate-900 border border-emerald-500/40 rounded-xl p-3 flex-1 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-mono uppercase text-emerald-400 font-bold block">
                  Origem do Feeder
                </span>
                <h4 className="text-xs font-bold text-white">
                  OLT {oltName} · Slot {slot} / PON {pon}
                </h4>
              </div>
              <Badge
                variant="outline"
                className="text-[9px] px-1.5 py-0.5 border-emerald-500/40 text-emerald-300 bg-emerald-950/40 font-mono"
              >
                Tx OLT: +4.5 dBm
              </Badge>
            </div>
          </div>
        </div>

        {/* NÍVEIS DA CASCATA DE CTOs */}
        {cascadeReport.levels.map((level, lIdx) => {
          const isFirstLevel = lIdx === 0;
          const prevLevel = lIdx > 0 ? cascadeReport.levels[lIdx - 1] : null;
          const insertionLoss = prevLevel ? Math.abs(level.medianRx - prevLevel.medianRx) : 0;

          const criticalInLevel = level.nodes.filter((n) => {
            const rx = n.client.onuRxPower || n.client.oltReceivePower || 0;
            return (rx !== 0 && rx < -26.9) || n.client.status !== "ON LINE";
          }).length;

          const isLevelCritical = criticalInLevel > 0;
          const isSelected = selectedBoxId === `lvl-${level.level}`;

          return (
            <div key={level.level} className="relative flex items-start gap-3">
              {/* Marcador do Nível */}
              <div
                className={`h-8 w-8 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 z-10 shadow-md ${
                  isLevelCritical
                    ? "bg-rose-500 text-white shadow-rose-500/20"
                    : isFirstLevel
                      ? "bg-sky-500 text-slate-950 shadow-sky-500/20"
                      : "bg-slate-800 text-slate-200 border border-slate-700"
                }`}
              >
                L{level.level + 1}
              </div>

              {/* Cartão de Nível / CTO */}
              <div
                className={`rounded-xl border transition-all flex-1 overflow-hidden shadow-sm ${
                  isSelected
                    ? "bg-slate-900 border-emerald-500 ring-1 ring-emerald-500/50"
                    : isLevelCritical
                      ? "bg-slate-900/90 border-rose-500/40"
                      : "bg-slate-900/80 border-slate-800 hover:border-slate-700"
                }`}
              >
                {/* CABEÇALHO DO NÍVEL DE CTO */}
                <div
                  onClick={() => setSelectedBoxId(isSelected ? null : `lvl-${level.level}`)}
                  className="p-3 cursor-pointer select-none hover:bg-slate-800/40 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                        {isFirstLevel
                          ? "CTOs Primárias (1º Nível)"
                          : `CTOs em Cascata (Nível ${level.level + 1})`}
                      </h4>
                      {insertionLoss > 0 && (
                        <span className="text-[9px] font-mono text-amber-400 px-1 py-0.2 rounded bg-amber-950/40 border border-amber-800/40">
                          -Δ {insertionLoss.toFixed(1)} dB (Perda Splitter)
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                      Mediana:{" "}
                      <strong className="text-emerald-400">{level.medianRx.toFixed(1)} dBm</strong>{" "}
                      · {level.nodes.length} Casas atendidas
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {criticalInLevel > 0 ? (
                      <Badge
                        variant="outline"
                        className="text-[9px] px-1.5 py-0 border-rose-500/50 text-rose-400 bg-rose-950/30 font-mono"
                      >
                        {criticalInLevel} atenuados
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="text-[9px] px-1.5 py-0 border-emerald-500/50 text-emerald-400 bg-emerald-950/30 font-mono"
                      >
                        Balanceada
                      </Badge>
                    )}
                    {isSelected ? (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    )}
                  </div>
                </div>

                {/* RUAS ATENDIDAS NESTE NÍVEL DA CASCATA */}
                <div className="p-3 pt-0 space-y-2 border-t border-slate-800/60 bg-slate-950/40">
                  <span className="text-[10px] font-mono uppercase text-slate-400 block pt-2">
                    Ruas atendidas por esta caixa:
                  </span>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {level.groups.map((grp) => {
                      const criticalInGroup = grp.nodes.filter((n) => {
                        const rx = n.client.onuRxPower || n.client.oltReceivePower || 0;
                        return rx !== 0 && rx < -26.9;
                      }).length;

                      return (
                        <div
                          key={grp.id}
                          className="p-2 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-200 block truncate text-[11px]">
                              {grp.name}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              {grp.nodes.length} casas{" "}
                              {criticalInGroup > 0 ? `· ${criticalInGroup} com defeito` : ""}
                            </span>
                          </div>

                          {onSelectStreet && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => onSelectStreet(grp.name)}
                              className="h-6 px-2 text-[10px] text-emerald-400 hover:text-emerald-300 hover:bg-emerald-950/30"
                              title="Ver casas desta rua"
                            >
                              Ver Rua
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* LEGENDA EXPLICATIVA DO DIAGRAMA */}
      <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-[10px] text-slate-400 flex items-center justify-between flex-wrap gap-2">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          Caixa Balanceada (Dentro da margem de perda teórica de splitter)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-rose-500" />
          Caixa Atenuada (Atenuação severa ou clientes LOS no trecho)
        </span>
      </div>
    </div>
  );
}
