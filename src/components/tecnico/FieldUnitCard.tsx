import { Copy, ExternalLink, Home, Ruler, TrendingDown } from "lucide-react";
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

  /* O semáforo físico usa exclusivamente os tokens de estado do enlace:
   * cinza (sem luz) → verde (normal) → âmbar (atenção) → vermelho (crítico). */
  const statusBadge = isOffline
    ? {
        label: client.status === "DYINGGASP" ? "DyingGasp" : "Sem Luz",
        cls: "border-[color:var(--status-offline)]/45 text-[color:var(--status-offline)]",
      }
    : isCritical
      ? {
          label: "Crítico",
          cls: "border-[color:var(--status-critical)]/45 text-[color:var(--status-critical)]",
        }
      : isWarning
        ? {
            label: "Atenção",
            cls: "border-[color:var(--status-warning)]/45 text-[color:var(--status-warning)]",
          }
        : {
            label: "Normal",
            cls: "border-[color:var(--status-online)]/45 text-[color:var(--status-online)]",
          };

  const rxTextColor = isOffline
    ? "text-[color:var(--status-offline)]"
    : isCritical
      ? "text-[color:var(--status-critical)]"
      : isWarning
        ? "text-[color:var(--status-warning)]"
        : "text-[color:var(--status-online)]";

  const primaryTitle = isBuildingUnit
    ? client.reference || `Unidade / ONU #${client.onuNumber}`
    : `Nº ${client.number || "S/N"} · ${client.clientName || "Sem nome"}`;

  const secondaryInfo = isBuildingUnit ? client.clientName || "Assinante" : client.reference || "";

  return (
    <div
      className={cn(
        "rounded-lg border border-l-4 px-3.5 py-3 transition-colors",
        leftBarClass,
        sunMode
          ? "border-slate-300 bg-white text-slate-950"
          : "border-border bg-card text-foreground",
      )}
    >
      {/* Linha 1: Número + Nome à esquerda | Potência Ótica + Badge à direita */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 flex items-start gap-2">
          {!isBuildingUnit && (
            <Home className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold leading-snug break-words text-foreground">
              {primaryTitle}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className={cn("text-[15px] font-mono font-bold tabular-nums", rxTextColor)}>
            {rx !== 0 ? `${rx.toFixed(2)} dBm` : "—"}
          </span>
          <span
            className={cn("rounded-md border px-2 py-0.5 text-[11px] font-medium", statusBadge.cls)}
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
              <span className="max-w-[210px] truncate font-medium text-muted-foreground sm:max-w-none">
                {secondaryInfo}
              </span>
            )}
            <span className="font-mono text-muted-foreground">ONU #{client.onuNumber || "?"}</span>
            {client.distance != null && client.distance > 0 && (
              <span className="inline-flex items-center gap-1 font-mono text-muted-foreground">
                <Ruler className="h-3 w-3" aria-hidden="true" />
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
                "flex h-11 w-11 items-center justify-center rounded-md border border-border bg-surface-sunken text-foreground transition-colors hover:bg-accent active:scale-95",
              )}
              title={`Copiar PPPoE: ${client.ppoe || "—"}`}
              aria-label="Copiar login PPPoE"
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onOpenMaps(client)}
            className={cn(
              "flex h-11 w-11 items-center justify-center rounded-md border border-border bg-surface-sunken text-primary transition-colors hover:bg-accent active:scale-95",
            )}
            title="Abrir localização no Google Maps"
            aria-label="Abrir localização no Google Maps"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
