import React, { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Activity,
  Zap,
  ShieldCheck,
  AlertTriangle,
  Thermometer,
  Waves,
  Trophy,
  Target,
  Cpu,
  Radio,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { ClientData, Tier } from "@/types/olt";
import type { PonHealthSummary } from "@/utils/pon-analyzer";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface Props {
  clients: ClientData[];
  summary: PonHealthSummary;
}

type SeverityTone = "neutral" | "good" | "warning" | "critical";

function getOnuRxStatus(value: number): {
  label: string;
  tone: SeverityTone;
  pillClass: string;
} {
  if (value >= -22) {
    return {
      label: "Excelente",
      tone: "good",
      pillClass: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
    };
  }
  if (value >= -25) {
    return {
      label: "Bom",
      tone: "good",
      pillClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    };
  }
  if (value >= -27) {
    return {
      label: "Atenção",
      tone: "warning",
      pillClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    };
  }
  return {
    label: "Crítico",
    tone: "critical",
    pillClass: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  };
}

export function PonHealthDashboard({ clients, summary }: Props) {
  const tiers: Tier[] = ["S", "A", "B", "C", "D"];

  const healthPercent =
    summary.totalClients > 0
      ? Math.round(((summary.excellentCount + summary.goodCount) / summary.totalClients) * 100)
      : 0;

  const onuRxStatus = getOnuRxStatus(summary.avgOnuRx);
  const tempTone: SeverityTone =
    summary.avgTemp >= 60 ? "critical" : summary.avgTemp >= 50 ? "warning" : "neutral";
  const healthTone: SeverityTone =
    healthPercent < 70 ? "critical" : healthPercent < 85 ? "warning" : "neutral";

  const sortedRankingClients = useMemo(() => {
    return [...clients].sort((a, b) => {
      const aCritical = a.onuRxPower < -27;
      const bCritical = b.onuRxPower < -27;
      if (aCritical && !bCritical) return -1;
      if (!aCritical && bCritical) return 1;
      return b.score - a.score;
    });
  }, [clients]);

  const totalAnomalies = useMemo(
    () => clients.reduce((acc, c) => acc + (c.diagnostics?.length || 0), 0),
    [clients],
  );

  const tierBlockStyles: Record<Tier, string> = {
    S: "bg-cyan-500/20 text-cyan-200 border-cyan-500/35 hover:bg-cyan-500/30",
    A: "bg-emerald-500/20 text-emerald-200 border-emerald-500/35 hover:bg-emerald-500/30",
    B: "bg-blue-500/20 text-blue-200 border-blue-500/35 hover:bg-blue-500/30",
    C: "bg-amber-500/20 text-amber-200 border-amber-500/40 hover:bg-amber-500/30",
    D: "bg-rose-500/25 text-rose-200 border-rose-500/45 hover:bg-rose-500/35",
  };

  const tierDotStyles: Record<Tier, string> = {
    S: "bg-cyan-400",
    A: "bg-emerald-400",
    B: "bg-blue-400",
    C: "bg-amber-400",
    D: "bg-rose-400",
  };

  const tierPillStyles: Record<Tier, string> = {
    S: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
    A: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    B: "bg-blue-500/15 text-blue-300 border-blue-500/30",
    C: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    D: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  };

  const tierLabels: Record<Tier, string> = {
    S: "Premium",
    A: "Excelente",
    B: "Bom",
    C: "Atenção",
    D: "Crítico",
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* 5 Cartões Principais de KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <MetricCard
          label="Saúde Geral"
          value={`${healthPercent}%`}
          icon={<Activity className="w-4 h-4 text-slate-300" />}
          context="Meta ≥ 90%"
          subtext={`${summary.excellentCount + summary.goodCount} de ${summary.totalClients} estáveis`}
          tone={healthTone}
        />
        <MetricCard
          label="Média OLT RX"
          value={`${summary.avgOltRx.toFixed(1)} dBm`}
          icon={<Zap className="w-4 h-4 text-slate-300" />}
          context="Alvo -15 a -25"
          subtext="Recepção na OLT"
          tone={summary.avgOltRx < -27 ? "warning" : "neutral"}
        />
        <MetricCard
          label="Média ONU RX"
          value={`${summary.avgOnuRx.toFixed(1)} dBm`}
          icon={<Radio className="w-4 h-4 text-slate-300" />}
          context={onuRxStatus.label}
          subtext="Recepção no assinante"
          tone={onuRxStatus.tone === "critical" || onuRxStatus.tone === "warning" ? onuRxStatus.tone : "neutral"}
        />
        <MetricCard
          label="Média Bias"
          value={`${summary.avgBias.toFixed(1)} mA`}
          icon={<Waves className="w-4 h-4 text-slate-300" />}
          context="Ideal 10–40 mA"
          subtext="Corrente do laser"
          tone={summary.avgBias > 45 ? "warning" : "neutral"}
        />
        <MetricCard
          label="Temperatura Média"
          value={`${summary.avgTemp.toFixed(1)}°C`}
          icon={<Thermometer className="w-4 h-4 text-slate-300" />}
          context={summary.avgTemp >= 50 ? "Elevada" : "Ideal < 50°C"}
          subtext="Aquecimento das ONUs"
          tone={tempTone}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Coluna Principal: Heatmap + Ranking de Qualidade */}
        <div className="lg:col-span-8 space-y-6">
          {/* Heatmap da PON */}
          <Card className="p-5 bg-[#111827] border border-white/[0.08] shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-5 gap-3">
              <div className="flex items-center gap-2.5">
                <Target className="w-4 h-4 text-slate-300" />
                <h3 className="text-sm font-semibold tracking-wide text-slate-100">
                  Heatmap da PON
                </h3>
                <span className="text-xs text-slate-400 font-mono">
                  ({clients.length} ONUs)
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {tiers.map((t) => (
                  <div key={t} className="flex items-center gap-1.5">
                    <span className={cn("w-2.5 h-2.5 rounded-full", tierDotStyles[t])} />
                    <span className="text-xs text-slate-300 font-medium">
                      {tierLabels[t]}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-8 sm:grid-cols-10 md:grid-cols-12 gap-2">
              <TooltipProvider delayDuration={120}>
                {clients.map((c) => (
                  <Tooltip key={c.id}>
                    <TooltipTrigger asChild>
                      <div
                        className={cn(
                          "aspect-square rounded-lg border flex items-center justify-center text-xs font-mono font-semibold cursor-pointer transition-transform hover:scale-105",
                          tierBlockStyles[c.tier || "D"],
                        )}
                      >
                        {c.onuNumber}
                      </div>
                    </TooltipTrigger>
                    <TooltipContent
                      side="top"
                      className="p-0 border border-white/[0.1] bg-[#0B1120] text-slate-100 shadow-xl rounded-lg"
                    >
                      <div className="p-3 min-w-[210px] space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-xs text-white truncate max-w-[140px]">
                            {c.clientName || `ONU ${c.onuNumber}`}
                          </span>
                          <span
                            className={cn(
                              "px-2 py-0.5 rounded-full text-[11px] font-medium border",
                              tierPillStyles[c.tier || "D"],
                            )}
                          >
                            {tierLabels[c.tier || "D"]}
                          </span>
                        </div>
                        {c.street && (
                          <div className="text-xs text-slate-400 truncate">
                            {[c.street, c.number].filter(Boolean).join(", ")}
                          </div>
                        )}
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1 border-t border-white/[0.08] text-xs font-mono">
                          <span className="text-slate-400">ONU / Score</span>
                          <span className="text-right text-slate-100">
                            #{c.onuNumber} · {c.score} pts
                          </span>
                          <span className="text-slate-400">OLT RX</span>
                          <span className="text-right text-slate-100">{c.oltReceivePower} dBm</span>
                          <span className="text-slate-400">ONU RX</span>
                          <span
                            className={cn(
                              "text-right font-semibold",
                              c.onuRxPower < -27 ? "text-rose-400" : "text-slate-100",
                            )}
                          >
                            {c.onuRxPower} dBm
                          </span>
                          <span className="text-slate-400">Temperatura</span>
                          <span className="text-right text-slate-100">{c.temperature}°C</span>
                        </div>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                ))}
              </TooltipProvider>
            </div>
          </Card>

          {/* Ranking de Qualidade */}
          <Card className="bg-[#111827] border border-white/[0.08] shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-400" />
                Ranking de Qualidade
              </h3>
              <span className="text-xs text-slate-400">
                Ordenado por criticidade e score
              </span>
            </div>

            <ScrollArea className="h-[460px]">
              <div className="divide-y divide-white/[0.06]">
                {sortedRankingClients.map((c, i) => {
                  const status = getOnuRxStatus(c.onuRxPower);
                  const isCritical = status.tone === "critical";
                  const isWarning = status.tone === "warning";

                  return (
                    <div
                      key={c.id}
                      className={cn(
                        "px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors",
                        isCritical && "bg-rose-500/[0.07] border-l-2 border-l-rose-500",
                        !isCritical && isWarning && "border-l-2 border-l-amber-500/70",
                      )}
                    >
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        <div
                          className={cn(
                            "text-xs font-mono w-6 text-center shrink-0 tabular-nums",
                            isCritical ? "text-rose-400 font-bold" : "text-slate-400",
                          )}
                        >
                          {i + 1}
                        </div>

                        <div className="min-w-0 flex-1 space-y-1 leading-[1.4]">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={cn(
                                "text-[13px] font-semibold truncate max-w-[240px] sm:max-w-xs",
                                isCritical ? "text-rose-100" : "text-slate-100",
                              )}
                            >
                              {c.clientName || `ONU ${c.onuNumber}`}
                            </span>

                            <span
                              className={cn(
                                "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border",
                                status.pillClass,
                              )}
                            >
                              {status.label}
                            </span>

                            <span
                              className={cn(
                                "inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border",
                                tierPillStyles[c.tier || "D"],
                              )}
                            >
                              Tier {c.tier}
                            </span>
                          </div>

                          {(c.street || c.neighborhood) && (
                            <p className="text-xs text-slate-400 truncate leading-[1.4]">
                              {[c.street, c.number, c.neighborhood].filter(Boolean).join(", ")}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-slate-400 tabular-nums pt-0.5">
                            <span>ONU {c.onuNumber}</span>
                            <span className="inline-flex items-center gap-1">
                              <Zap className="w-3 h-3 text-slate-500" />
                              OLT {c.oltReceivePower} dBm
                            </span>
                            <span
                              className={cn(
                                "inline-flex items-center gap-1",
                                isCritical && "text-rose-400 font-semibold",
                                isWarning && "text-amber-300 font-medium",
                              )}
                            >
                              <Radio className="w-3 h-3" />
                              ONU {c.onuRxPower} dBm
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Thermometer className="w-3 h-3 text-slate-500" />
                              {c.temperature}°C
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0 pl-2">
                        <div
                          className={cn(
                            "text-lg font-mono font-bold tabular-nums leading-none",
                            isCritical ? "text-rose-400" : "text-slate-100",
                          )}
                        >
                          {c.score}
                        </div>
                        <div className="text-xs text-slate-400 mt-1">Score</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          </Card>
        </div>

        {/* Coluna Lateral: Painel de Saúde + Anomalias */}
        <div className="lg:col-span-4 space-y-6">
          <Card className="p-5 bg-[#111827] border border-white/[0.08] shadow-sm">
            <h3 className="text-sm font-semibold text-slate-100 mb-5 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-slate-300" />
              Painel de Saúde
            </h3>
            <div className="space-y-4">
              <TierStat
                label="Tier S · Premium"
                count={summary.excellentCount}
                total={summary.totalClients}
                color="cyan"
              />
              <TierStat
                label="Tier A · Excelente"
                count={summary.goodCount}
                total={summary.totalClients}
                color="green"
              />
              <TierStat
                label="Tier B · Bom"
                count={0}
                total={summary.totalClients}
                color="blue"
              />
              <TierStat
                label="Tier C · Atenção"
                count={summary.warningCount}
                total={summary.totalClients}
                color="amber"
              />
              <TierStat
                label="Tier D · Crítico"
                count={summary.criticalCount}
                total={summary.totalClients}
                color="rose"
              />
            </div>
          </Card>

          <Card
            className={cn(
              "p-5 bg-[#111827] shadow-sm",
              totalAnomalies > 0
                ? "border border-rose-500/35"
                : "border border-white/[0.08]",
            )}
          >
            <div className="flex items-center justify-between mb-4">
              <h3
                className={cn(
                  "text-sm font-semibold flex items-center gap-2",
                  totalAnomalies > 0 ? "text-rose-300" : "text-slate-100",
                )}
              >
                <AlertTriangle
                  className={cn(
                    "w-4 h-4",
                    totalAnomalies > 0 ? "text-rose-400" : "text-slate-400",
                  )}
                />
                Anomalias Detectadas
              </h3>
              {totalAnomalies > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-mono font-medium bg-rose-500/15 text-rose-300 border border-rose-500/30">
                  {totalAnomalies}
                </span>
              )}
            </div>

            <ScrollArea className="h-[310px] pr-3">
              <div className="space-y-3">
                {totalAnomalies === 0 && (
                  <div className="text-xs text-slate-400 text-center py-8 leading-[1.4]">
                    Nenhuma anomalia crítica detectada na PON.
                  </div>
                )}

                {clients.map((c) =>
                  (c.diagnostics || []).map((d, di) => (
                    <div
                      key={`${c.id}-${di}`}
                      className="p-3 rounded-lg bg-[#0B1120] border border-white/[0.06] flex gap-3 items-start leading-[1.4]"
                    >
                      <div
                        className={cn(
                          "w-1 self-stretch rounded-full shrink-0",
                          d.type === "error" ? "bg-rose-500" : "bg-amber-400",
                        )}
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-100">
                            {d.message}
                          </span>
                          <span className="text-xs font-mono text-slate-300 bg-white/[0.06] px-2 py-0.5 rounded">
                            ONU {c.onuNumber}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 leading-[1.4]">
                          {d.description}
                        </p>
                      </div>
                    </div>
                  )),
                )}
              </div>
            </ScrollArea>
          </Card>

          <div className="p-4 rounded-xl border border-white/[0.08] bg-[#111827] flex items-start gap-3">
            <Cpu className="w-5 h-5 text-slate-300 shrink-0 mt-0.5" />
            <div className="space-y-1 leading-[1.4]">
              <h4 className="text-xs font-semibold text-slate-200 uppercase tracking-wide">
                Resumo Operacional
              </h4>
              <p className="text-xs text-slate-400 leading-[1.4]">
                A PON opera com temperatura média de{" "}
                <span className="text-slate-200 font-mono">{summary.avgTemp.toFixed(1)}°C</span>,{" "}
                {summary.offlineCount > 0
                  ? `${summary.offlineCount} dispositivo(s) offline no momento.`
                  : "sem falhas críticas de energia detectadas."}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  icon,
  context,
  subtext,
  tone = "neutral",
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  context: string;
  subtext: string;
  tone?: SeverityTone;
}) {
  const cardBorderByTone: Record<SeverityTone, string> = {
    neutral: "border-white/[0.08]",
    good: "border-white/[0.08]",
    warning: "border-amber-500/45 bg-amber-500/[0.04]",
    critical: "border-rose-500/50 bg-rose-500/[0.05]",
  };

  const contextPillByTone: Record<SeverityTone, string> = {
    neutral: "bg-white/[0.06] text-slate-300 border-white/[0.08]",
    good: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    warning: "bg-amber-500/15 text-amber-300 border-amber-500/35",
    critical: "bg-rose-500/15 text-rose-300 border-rose-500/35",
  };

  return (
    <Card
      className={cn(
        "p-4 bg-[#111827] border shadow-sm flex flex-col justify-between gap-2.5",
        cardBorderByTone[tone],
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="p-1.5 rounded-lg bg-[#0B1120] border border-white/[0.08] shrink-0">
            {icon}
          </span>
          <span className="text-xs font-medium text-slate-300 truncate">{label}</span>
        </div>
        <span
          className={cn(
            "px-2 py-0.5 rounded-full text-[11px] font-medium border shrink-0 whitespace-nowrap",
            contextPillByTone[tone],
          )}
        >
          {context}
        </span>
      </div>

      <div>
        <div className="text-2xl font-mono font-bold tracking-tight text-white tabular-nums">
          {value}
        </div>
        <div className="text-xs text-slate-400 mt-0.5">{subtext}</div>
      </div>
    </Card>
  );
}

function TierStat({
  label,
  count,
  total,
  color,
}: {
  label: string;
  count: number;
  total: number;
  color: string;
}) {
  const progress = total > 0 ? Math.round((count / total) * 100) : 0;

  const colorClasses: Record<string, string> = {
    cyan: "bg-cyan-400",
    green: "bg-emerald-400",
    blue: "bg-blue-400",
    amber: "bg-amber-400",
    rose: "bg-rose-400",
  };

  return (
    <div className="space-y-1.5">
      <div className="flex justify-between items-center text-xs">
        <span className="text-slate-300 font-medium">{label}</span>
        <span className="text-slate-100 font-mono font-semibold tabular-nums">
          {progress}% <span className="text-slate-400 font-normal">({count})</span>
        </span>
      </div>
      <div className="h-2 w-full bg-white/[0.07] rounded-full overflow-hidden">
        <div
          className={cn("h-full rounded-full transition-all duration-700", colorClasses[color])}
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}
