import {
  ArrowRight,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  Send,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { OpticalPowerGauge } from "@/components/noc/OpticalPowerGauge";
import { cn } from "@/lib/utils";
import type { ImprovementReport } from "@/utils/improvement-analyzer";

interface ImprovementPanelProps {
  report: ImprovementReport;
  sunMode: boolean;
  /** Momento da última sincronização com o banco. */
  lastSync: Date;
  /** O sync está em andamento agora. */
  syncing: boolean;
  onRefresh: () => void;
  onShare: () => void;
}

const fmtDb = (n: number) => (n > 0 ? `+${n.toFixed(1)}` : n.toFixed(1));

function formatTimestamp(iso: string | null): string | null {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return null;
  }
}

/**
 * Painel "Antes × Depois" da visão do técnico de estrutura.
 *
 * Fluxo: o técnico chega na PON, executa a manutenção, pede para o callcenter
 * atualizar a telemetria no sistema e aperta "Comparar agora". O painel usa a
 * primeira leitura do histórico como "antes" e a atual como "depois".
 */
export function ImprovementPanel({
  report,
  sunMode,
  lastSync,
  syncing,
  onRefresh,
  onShare,
}: ImprovementPanelProps) {
  const baselineLabel = formatTimestamp(report.baselineCapturedAt);
  const currentLabel = formatTimestamp(report.currentCapturedAt);
  const comparableStreets = report.streets.filter((s) => s.comparableCount > 0);

  return (
    <div className="space-y-4 pt-1">
      {/* Cabeçalho explicativo do fluxo */}
      <div
        className={cn(
          "flex items-start gap-2.5 rounded-lg border p-3.5 text-xs",
          sunMode
            ? "border-slate-300 bg-white text-slate-700"
            : "border-primary/35 bg-primary/[0.06] text-muted-foreground",
        )}
      >
        <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <span className="font-semibold text-foreground">
            Verificação de melhoria — Antes × Depois
          </span>
          <p className="mt-0.5 leading-relaxed">
            Ao fim da manutenção, peça ao callcenter para atualizar a telemetria desta PON e toque
            em <strong className="text-foreground">Comparar agora</strong>. A comparação usa a
            primeira leitura do histórico como "antes" e a leitura atual como "depois".
          </p>
        </div>
      </div>

      {/* Ação principal: comparar (puxa os dados frescos do banco) */}
      <div
        className={cn(
          "flex flex-col gap-2 rounded-lg border p-3.5 sm:flex-row sm:items-center sm:justify-between",
          sunMode ? "border-slate-300 bg-white" : "border-border bg-card",
        )}
      >
        <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
          <Clock className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span>
            Última sincronização:{" "}
            <strong className="text-foreground">
              {lastSync.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
            </strong>
            {baselineLabel && (
              <>
                {" · Antes: "}
                <strong className="text-foreground">{baselineLabel}</strong>
              </>
            )}
            {currentLabel && (
              <>
                {" · Depois: "}
                <strong className="text-foreground">{currentLabel}</strong>
              </>
            )}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:w-auto sm:grid-cols-none">
          <Button
            onClick={onRefresh}
            disabled={syncing}
            className="h-11 gap-2 text-xs font-semibold sm:w-auto"
            aria-label="Buscar dados atualizados e comparar"
          >
            <RefreshCw className={cn("h-4 w-4", syncing && "animate-spin")} aria-hidden="true" />
            {syncing ? "Buscando…" : "Comparar agora"}
          </Button>
          <Button
            onClick={onShare}
            variant="outline"
            disabled={report.comparableClients === 0}
            className="h-11 gap-2 text-xs font-semibold sm:w-auto"
            aria-label="Compartilhar resultado no WhatsApp"
            title={
              report.comparableClients === 0
                ? "Sem histórico comparável ainda"
                : "Enviar resultado para a equipe"
            }
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            Enviar resultado
          </Button>
        </div>
      </div>

      {/* Estado sem comparação possível */}
      {report.comparableClients === 0 ? (
        <div
          className={cn(
            "rounded-lg border p-6 text-center text-xs",
            sunMode
              ? "border-slate-300 bg-slate-50 text-slate-600"
              : "border-border bg-surface-sunken text-muted-foreground",
          )}
        >
          <Clock className="mx-auto mb-2 h-8 w-8 opacity-50" aria-hidden="true" />
          <p className="font-semibold text-foreground">Sem leitura anterior para comparar</p>
          <p className="mx-auto mt-1 max-w-xs leading-relaxed">
            Esta PON ainda tem uma única leitura de telemetria. Depois que o callcenter fizer a
            próxima atualização, toque em <strong>Comparar agora</strong> para ver o ganho por rua.
          </p>
        </div>
      ) : (
        <>
          {/* Resumo da PON */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div
              className={cn(
                "rounded-lg border p-3",
                sunMode ? "border-slate-300 bg-white" : "border-border bg-card",
              )}
            >
              <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Ganho médio
              </div>
              <div
                className={cn(
                  "font-mono text-lg font-bold tabular-nums",
                  report.overallAvgGainDb > 0.2
                    ? "text-[color:var(--status-online)]"
                    : report.overallAvgGainDb < -0.2
                      ? "text-[color:var(--status-critical)]"
                      : "text-foreground",
                )}
              >
                {fmtDb(report.overallAvgGainDb)} dB
              </div>
            </div>
            <div
              className={cn(
                "rounded-lg border p-3",
                sunMode ? "border-slate-300 bg-white" : "border-border bg-card",
              )}
            >
              <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Recuperados
              </div>
              <div className="font-mono text-lg font-bold tabular-nums text-[color:var(--status-online)]">
                {report.recoveredTotal}
              </div>
            </div>
            <div
              className={cn(
                "rounded-lg border p-3",
                sunMode ? "border-slate-300 bg-white" : "border-border bg-card",
              )}
            >
              <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Melhoraram
              </div>
              <div className="font-mono text-lg font-bold tabular-nums text-primary">
                {report.improvedTotal}
              </div>
            </div>
            <div
              className={cn(
                "rounded-lg border p-3",
                sunMode ? "border-slate-300 bg-white" : "border-border bg-card",
              )}
            >
              <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Pioraram
              </div>
              <div
                className={cn(
                  "font-mono text-lg font-bold tabular-nums",
                  report.degradedTotal > 0
                    ? "text-[color:var(--status-critical)]"
                    : "text-foreground",
                )}
              >
                {report.degradedTotal}
              </div>
            </div>
          </div>

          {/* Por rua */}
          <div className="space-y-2">
            <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Ganho por rua
            </h3>
            {comparableStreets.map((s) => (
              <div
                key={s.street}
                className={cn(
                  "rounded-lg border p-3.5",
                  sunMode ? "border-slate-300 bg-white" : "border-border bg-card",
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span className="truncate text-sm font-semibold text-foreground">
                      {s.street}
                      {s.neighborhood && (
                        <span className="font-normal text-muted-foreground">
                          {" "}
                          ({s.neighborhood})
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-xs">
                    <span className="tabular-nums text-muted-foreground">
                      {s.avgBaselineRx.toFixed(1)}
                    </span>
                    <ArrowRight className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                    <span
                      className={cn(
                        "font-bold tabular-nums",
                        s.avgGainDb > 0.2
                          ? "text-[color:var(--status-online)]"
                          : s.avgGainDb < -0.2
                            ? "text-[color:var(--status-critical)]"
                            : "text-foreground",
                      )}
                    >
                      {fmtDb(s.avgGainDb)} dB
                    </span>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                  <span>{s.comparableCount} comparados</span>
                  {s.recoveredCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-[color:var(--status-online)]">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      {s.recoveredCount} recuperado(s)
                    </span>
                  )}
                  {s.degradedCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-[color:var(--status-critical)]">
                      <TriangleAlert className="h-3 w-3" aria-hidden="true" />
                      {s.degradedCount} piorou
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Pontos recuperados — prioridade de verificação para a estrutura */}
          {report.recoveredTotal > 0 && (
            <div className="space-y-2">
              <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Pontos que voltaram com sinal
              </h3>
              {report.streets
                .flatMap((s) => s.results)
                .filter((r) => r.recovered || r.cameBackOnline)
                .map((r) => (
                  <div
                    key={r.client.id}
                    className={cn(
                      "rounded-lg border p-3",
                      sunMode ? "border-slate-300 bg-white" : "border-border bg-card",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-foreground">
                          {r.client.street}, Nº {r.client.number || "S/N"}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {r.client.neighborhood} · ONU #{r.client.onuNumber || "?"}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono text-xs">
                        <span className="tabular-nums text-muted-foreground">
                          {r.baselineRx.toFixed(1)}
                        </span>
                        <ArrowRight className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                        <span className="font-bold tabular-nums text-[color:var(--status-online)]">
                          {r.currentRx.toFixed(1)} dBm
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          )}

          {/* Piores medidor */}
          {report.streets
            .flatMap((s) => s.results)
            .filter((r) => r.deltaDb <= -2.0 && r.hasComparison && r.currentRx !== 0).length >
            0 && (
            <div className="space-y-2">
              <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Ainda pioraram (verificar)
              </h3>
              {report.streets
                .flatMap((s) => s.results)
                .filter((r) => r.deltaDb <= -2.0 && r.hasComparison && r.currentRx !== 0)
                .sort((a, b) => a.deltaDb - b.deltaDb)
                .slice(0, 5)
                .map((r) => (
                  <div
                    key={r.client.id}
                    className={cn(
                      "rounded-lg border p-3",
                      sunMode
                        ? "border-slate-300 bg-white"
                        : "border-[color:var(--status-critical)]/40 bg-card",
                    )}
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-foreground">
                          {r.client.street}, Nº {r.client.number || "S/N"}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          ONU #{r.client.onuNumber || "?"}
                          {r.client.cto && ` · CTO ${r.client.cto}`}
                        </div>
                      </div>
                      <div className="shrink-0">
                        <OpticalPowerGauge
                          rxPower={r.currentRx}
                          status={r.client.status}
                          showGaugeBar
                          direction="ONU_RX"
                        />
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
