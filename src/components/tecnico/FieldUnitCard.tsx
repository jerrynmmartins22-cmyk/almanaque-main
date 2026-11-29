import {
  Copy,
  ExternalLink,
  Home,
  Ruler,
  TrendingDown,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ClientData } from "@/types/olt";
import type { ClientDiagnostic } from "@/utils/fault-diagnostics";
import type { ClientTrend } from "@/utils/preventive-analyzer";

interface FieldUnitCardProps {
  client: ClientData;
  isBuildingUnit?: boolean;
  buildingPartialDefect?: boolean;
  clientDiag: ClientDiagnostic;
  clientTrend: ClientTrend;
  sunMode: boolean;
  onCopyPpoe: (ppoe: string) => void;
  onOpenMaps: (client: ClientData) => void;
}

export function FieldUnitCard({
  client,
  isBuildingUnit = false,
  buildingPartialDefect = false,
  clientDiag,
  clientTrend,
  sunMode,
  onCopyPpoe,
  onOpenMaps,
}: FieldUnitCardProps) {
  const rx = client.onuRxPower || client.oltReceivePower || 0;
  const isOffline = rx === 0 || client.status !== "ON LINE";
  const isCritical = !isOffline && rx < -26.9;
  const isWarning = !isOffline && rx >= -26.9 && rx < -23;

  const leftBarClass = isCritical
    ? "border-l-rose-500"
    : isWarning
      ? "border-l-amber-400"
      : isOffline
        ? "border-l-slate-500"
        : "border-l-emerald-500";

  const statusBadge = isOffline
    ? {
        label: client.status === "DYINGGASP" ? "DyingGasp" : "Sem Luz",
        cls: sunMode
          ? "bg-slate-200 text-slate-800 border-slate-400"
          : "bg-slate-500/15 text-slate-300 border-slate-500/30",
      }
    : isCritical
      ? {
          label: "Crítico",
          cls: sunMode
            ? "bg-rose-100 text-rose-800 border-rose-400"
            : "bg-rose-500/15 text-rose-300 border-rose-500/35",
        }
      : isWarning
        ? {
            label: "Atenção",
            cls: sunMode
              ? "bg-amber-100 text-amber-800 border-amber-400"
              : "bg-amber-500/15 text-amber-300 border-amber-500/35",
          }
        : {
            label: "Normal",
            cls: sunMode
              ? "bg-emerald-100 text-emerald-800 border-emerald-400"
              : "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
          };

  const rxTextColor = isOffline
    ? sunMode
      ? "text-slate-600"
      : "text-slate-400"
    : isCritical
      ? sunMode
        ? "text-rose-700"
        : "text-rose-400"
      : isWarning
        ? sunMode
          ? "text-amber-700"
          : "text-amber-300"
        : sunMode
          ? "text-emerald-700"
          : "text-emerald-400";

  const primaryTitle = isBuildingUnit
    ? client.reference || `Unidade / ONU #${client.onuNumber}`
    : `Nº ${client.number || "S/N"} · ${client.clientName || "Sem nome"}`;

  const secondaryInfo = isBuildingUnit
    ? client.clientName || "Assinante"
    : client.reference || "";

  return (
    <div
      className={cn(
        "rounded-xl border border-l-4 px-3.5 py-3 transition-colors",
        leftBarClass,
        sunMode
          ? "bg-white border-slate-300 text-slate-950"
          : "bg-[#111827] border-white/[0.08] text-slate-100",
      )}
    >
      {/* Linha 1: Número + Nome à esquerda | Potência Ótica + Badge à direita */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 flex items-start gap-2">
          {!isBuildingUnit && (
            <Home
              className={cn(
                "h-4 w-4 mt-0.5 shrink-0",
                sunMode ? "text-slate-600" : "text-slate-400",
              )}
            />
          )}
          <div className="min-w-0 flex-1">
            <div
              className={cn(
                "text-[14px] font-bold leading-snug break-words",
                sunMode ? "text-slate-950" : "text-slate-100",
              )}
            >
              {primaryTitle}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={cn(
              "text-[15px] font-mono font-bold tabular-nums",
              rxTextColor,
            )}
          >
            {rx !== 0 ? `${rx.toFixed(2)} dBm` : "—"}
          </span>
          <span
            className={cn(
              "px-2 py-0.5 rounded-full text-xs font-medium border",
              statusBadge.cls,
            )}
          >
            {statusBadge.label}
          </span>
        </div>
      </div>

      {/* Linha 2: Complemento/Ref + PPPoE com copiar (36x36) + Maps/Detalhes */}
      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {secondaryInfo && (
              <span
                className={cn(
                  "font-medium truncate max-w-[210px] sm:max-w-none",
                  sunMode ? "text-slate-700" : "text-slate-300",
                )}
              >
                {secondaryInfo}
              </span>
            )}
            <span
              className={cn(
                "font-mono",
                sunMode ? "text-slate-600" : "text-slate-400",
              )}
            >
              ONU #{client.onuNumber || "?"}
            </span>
            {client.distance != null && client.distance > 0 && (
              <span
                className={cn(
                  "font-mono inline-flex items-center gap-1",
                  sunMode ? "text-sky-700" : "text-sky-300",
                )}
              >
                <Ruler className="h-3 w-3" />
                {client.distance >= 1000
                  ? `${(client.distance / 1000).toFixed(2)} km`
                  : `${client.distance} m`}
              </span>
            )}
          </div>

          {/* Badges de diagnóstico pontual */}
          {(buildingPartialDefect && isCritical) ||
          clientDiag.type === "ISOLATED_DROP" ||
          clientDiag.type === "LASER_ANOMALY" ||
          clientTrend.isDegrading ? (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {buildingPartialDefect && isCritical && (
                <Badge
                  variant="outline"
                  className="text-xs px-2 py-0 border-amber-500/40 text-amber-300 bg-amber-500/15"
                >
                  Cabo interno do apto
                </Badge>
              )}
              {clientDiag.type === "ISOLATED_DROP" && (
                <Badge
                  variant="outline"
                  className="text-xs px-2 py-0 border-amber-500/40 text-amber-300 bg-amber-500/15"
                >
                  Drop / Conector
                </Badge>
              )}
              {clientDiag.type === "LASER_ANOMALY" && (
                <Badge
                  variant="outline"
                  className="text-xs px-2 py-0 border-rose-500/40 text-rose-300 bg-rose-500/15"
                >
                  Laser ONU Anômalo
                </Badge>
              )}
              {clientTrend.isDegrading && (
                <Badge
                  variant="outline"
                  className="text-xs px-2 py-0 border-amber-500/40 text-amber-300 bg-amber-500/15 font-mono inline-flex items-center gap-1"
                >
                  <TrendingDown className="h-3 w-3" />
                  {clientTrend.deltaDb} dB
                </Badge>
              )}
            </div>
          ) : null}
        </div>

        {/* Ações rápidas (36x36 copiar PPPoE + Maps) */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center gap-1">
            <span
              className={cn(
                "text-xs font-mono truncate max-w-[110px] hidden sm:inline",
                sunMode ? "text-slate-700" : "text-slate-300",
              )}
            >
              {client.ppoe || "Sem login"}
            </span>
            <button
              type="button"
              onClick={() => onCopyPpoe(client.ppoe)}
              className={cn(
                "h-9 w-9 rounded-lg border flex items-center justify-center transition-colors active:scale-95",
                sunMode
                  ? "bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200"
                  : "bg-[#0B1120] border-white/[0.1] text-slate-200 hover:bg-white/[0.08]",
              )}
              title={`Copiar PPPoE: ${client.ppoe || "—"}`}
              aria-label="Copiar login PPPoE"
            >
              <Copy className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onOpenMaps(client)}
            className={cn(
              "h-9 w-9 rounded-lg border flex items-center justify-center transition-colors active:scale-95",
              sunMode
                ? "bg-emerald-50 border-emerald-400 text-emerald-700 hover:bg-emerald-100"
                : "bg-[#0B1120] border-white/[0.1] text-emerald-400 hover:bg-emerald-500/15",
            )}
            title="Abrir localização no Google Maps"
            aria-label="Abrir localização no Google Maps"
          >
            <ExternalLink className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
