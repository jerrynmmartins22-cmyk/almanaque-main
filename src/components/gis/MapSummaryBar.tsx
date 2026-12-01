import type { OutageCluster, StreetGeometryData } from "@/types/gis";
import {
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  MapPin,
  Eye,
  ChevronRight,
  Route,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";

interface MapSummaryBarProps {
  totalCount: number;
  onlineCount: number;
  offlineCount: number;
  criticalCount: number;
  warningCount: number;
  selectedStreet?: string;
  streetGeometry?: StreetGeometryData | null;
  outageClusters: OutageCluster[];
  onSelectOutageCluster?: (cluster: OutageCluster) => void;
  onClearStreet?: () => void;
}

export function MapSummaryBar({
  totalCount,
  onlineCount,
  offlineCount,
  criticalCount,
  warningCount,
  selectedStreet,
  streetGeometry,
  outageClusters,
  onSelectOutageCluster,
  onClearStreet,
}: MapSummaryBarProps) {
  const availabilityRate = totalCount > 0 ? Math.round((onlineCount / totalCount) * 100) : 0;
  const topOutage = outageClusters.length > 0 ? outageClusters[0] : null;

  return (
    <div className="space-y-2 pointer-events-auto">
      {/* 1. ALERTA DE POSSÍVEL FALHA COLETIVA (SE DETECTADA) */}
      {topOutage && (
        <div className="p-3 rounded-2xl bg-rose-950/95 border-2 border-rose-500 text-rose-100 shadow-xl backdrop-blur-md flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 animate-in fade-in slide-in-from-top-2 duration-300">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="p-1.5 rounded-xl bg-rose-500/20 text-rose-400 shrink-0 mt-0.5">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-extrabold text-xs sm:text-sm uppercase text-white tracking-tight">
                  Concentração de Falha Coletiva
                </span>
                <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white font-mono text-[10px] font-bold">
                  {topOutage.offlineCount} de {topOutage.totalInGroup} OFF (
                  {topOutage.percentageOffline}%)
                </span>
              </div>
              <p className="text-xs text-rose-200/90 leading-snug">
                Detectada alta concentração de clientes sem luz na{" "}
                <strong>{topOutage.street}</strong>.
                {topOutage.sharedPon && (
                  <span>
                    {" "}
                    Todos compartilham a OLT{" "}
                    <strong>
                      {topOutage.sharedPon.olt} (PON {topOutage.sharedPon.pon})
                    </strong>
                    . Possível rompimento de cabo tronco ou fusão atenuada.
                  </span>
                )}
                {topOutage.sharedCto && (
                  <span>
                    {" "}
                    Todos atendidos pela <strong>{topOutage.sharedCto}</strong>.
                  </span>
                )}
              </p>
            </div>
          </div>

          {onSelectOutageCluster && (
            <Button
              size="sm"
              onClick={() => onSelectOutageCluster(topOutage)}
              className="h-9 sm:h-8 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shrink-0 gap-1.5 active:scale-95 transition-transform w-full sm:w-auto"
            >
              <Eye className="h-3.5 w-3.5" />
              Ver no Mapa
            </Button>
          )}
        </div>
      )}

      {/* 2. BARRA DE RESUMO OPERACIONAL EM CHIPS */}
      <div className="p-2.5 rounded-2xl bg-slate-900/95 border border-slate-800 text-slate-100 shadow-lg backdrop-blur-md flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-wrap">
          {selectedStreet ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-xs">
                <MapPin className="h-3.5 w-3.5" />
                <span>Rua: {selectedStreet}</span>
                {onClearStreet && (
                  <button
                    onClick={onClearStreet}
                    className="ml-1 text-slate-400 hover:text-white text-[11px] font-mono underline cursor-pointer"
                  >
                    ✕
                  </button>
                )}
              </div>

              {streetGeometry?.status === "found" && (
                <span className="px-2 py-0.5 rounded-lg bg-sky-500/20 border border-sky-500/40 text-sky-300 text-[10px] font-mono font-bold flex items-center gap-1">
                  <Route className="h-3 w-3" /> Malha Viária Real
                </span>
              )}

              {streetGeometry?.status === "not_found" && (
                <span
                  className="px-2 py-0.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-mono font-bold flex items-center gap-1"
                  title="Geometria viária não cadastrada no OSM. Exibindo clientes pontuais."
                >
                  <AlertCircle className="h-3 w-3" /> Modo Pontual
                </span>
              )}
            </div>
          ) : (
            <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Visão Regional
            </span>
          )}

          <div className="h-4 w-[1px] bg-slate-800 hidden sm:block" />

          {/* CONTADORES */}
          <div className="flex items-center gap-2 text-xs font-mono">
            <span className="text-slate-300 font-semibold">
              Total: <strong className="text-white">{totalCount}</strong>
            </span>
            <span className="text-emerald-400 font-semibold">
              • ON: <strong>{onlineCount}</strong>
            </span>
            <span className="text-rose-400 font-semibold">
              • OFF: <strong>{offlineCount}</strong>
            </span>
            {criticalCount > 0 && (
              <span className="text-rose-400 font-semibold">
                • Críticos: <strong>{criticalCount}</strong>
              </span>
            )}
            {warningCount > 0 && (
              <span className="text-amber-400 font-semibold">
                • Atenção: <strong>{warningCount}</strong>
              </span>
            )}
          </div>
        </div>

        {/* DISPONIBILIDADE DA ÁREA */}
        <div className="flex items-center gap-1.5 font-mono text-xs">
          <span className="text-[11px] text-slate-400 uppercase">Disponibilidade:</span>
          <span
            className={`font-extrabold px-2 py-0.5 rounded-lg border text-xs ${
              availabilityRate >= 90
                ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-300"
                : availabilityRate >= 70
                  ? "bg-amber-500/20 border-amber-500/40 text-amber-300"
                  : "bg-rose-500/20 border-rose-500/40 text-rose-300"
            }`}
          >
            {availabilityRate}%
          </span>
        </div>
      </div>
    </div>
  );
}
