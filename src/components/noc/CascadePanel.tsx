import { useMemo, useState } from "react";
import type { ClientData } from "@/types/olt";
import { analyzeCascade, type CascadeClassification } from "@/utils/cascade-analyzer";
import { cn } from "@/lib/utils";
import {
  GitBranch,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Layers,
  CheckCircle2,
} from "lucide-react";
import { ClientCard } from "./ClientCard";

export function CascadePanel({ clients }: { clients: ClientData[] }) {
  const report = useMemo(() => analyzeCascade(clients), [clients]);
  const [expandedLevels, setExpandedLevels] = useState<Record<number, boolean>>({ 0: true });

  if (!report.levels.length) {
    return (
      <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
        Sem ONUs válidas para inferência de cascata. Importe telemetria primeiro.
      </div>
    );
  }

  const levelStyles = [
    {
      bg: "bg-emerald-500/5",
      border: "border-emerald-500/20",
      text: "text-emerald-400",
      line: "bg-emerald-500/30",
      dot: "bg-emerald-500",
    },
    {
      bg: "bg-sky-500/5",
      border: "border-sky-500/20",
      text: "text-sky-400",
      line: "bg-sky-500/30",
      dot: "bg-sky-500",
    },
    {
      bg: "bg-amber-500/5",
      border: "border-amber-500/20",
      text: "text-amber-400",
      line: "bg-amber-500/30",
      dot: "bg-amber-500",
    },
    {
      bg: "bg-orange-500/5",
      border: "border-orange-500/20",
      text: "text-orange-400",
      line: "bg-orange-500/30",
      dot: "bg-orange-500",
    },
    {
      bg: "bg-rose-500/5",
      border: "border-rose-500/20",
      text: "text-rose-400",
      line: "bg-rose-500/30",
      dot: "bg-rose-500",
    },
    {
      bg: "bg-red-500/5",
      border: "border-red-500/20",
      text: "text-red-400",
      line: "bg-red-500/30",
      dot: "bg-red-500",
    },
  ];

  const getLevelStyle = (lvl: number) => levelStyles[Math.min(lvl, 5)];

  return (
    <div className="space-y-6 relative pb-12">
      {/* Header with Icon */}
      <div className="flex items-center gap-3 mb-8">
        <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center ring-1 ring-primary/20">
          <GitBranch className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h2 className="text-lg font-bold tracking-tight uppercase">Topologia Lógica Estimada</h2>
          <p className="text-xs text-muted-foreground">
            Inferida através da atenuação de sinal (gaps ≥ 2.7 dB)
          </p>
        </div>
      </div>

      {/* Vertical Guide Line */}
      <div className="absolute left-[19px] top-24 bottom-12 w-0.5 bg-gradient-to-b from-primary/40 to-transparent z-0" />

      <div className="space-y-12 relative z-10">
        {report.levels.map((lvl) => {
          const style = getLevelStyle(lvl.level);
          const isExpanded = expandedLevels[lvl.level] ?? false;

          return (
            <div key={lvl.level} className="space-y-6">
              {/* Level Header */}
              <div
                className={cn(
                  "flex items-center justify-between p-3 rounded-lg border transition-all cursor-pointer",
                  style.bg,
                  style.border,
                )}
                onClick={() => setExpandedLevels((prev) => ({ ...prev, [lvl.level]: !isExpanded }))}
              >
                <div className="flex items-center gap-4">
                  <div
                    className={cn(
                      "h-4 w-4 rounded-full border-2 border-black shadow-[0_0_10px_rgba(0,0,0,0.5)] z-20",
                      style.dot,
                    )}
                  />
                  <div className="flex items-baseline gap-3">
                    <span className={cn("text-sm font-bold uppercase tracking-wider", style.text)}>
                      Nível {lvl.level}
                    </span>
                    <span className="text-[11px] text-muted-foreground font-mono">
                      [{lvl.medianRx.toFixed(2)} dBm mediana] · {lvl.nodes.length} Clientes
                    </span>
                  </div>
                </div>
                {isExpanded ? (
                  <ChevronUp className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                )}
              </div>

              {/* Groups and Cards */}
              {isExpanded && (
                <div className="ml-10 space-y-8">
                  {lvl.groups.map((group) => (
                    <div key={group.id} className="space-y-3">
                      <div className="flex items-center gap-2 px-2">
                        <div className="h-px w-4 bg-muted-foreground/30" />
                        <h4 className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/80">
                          {group.name}
                        </h4>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {group.nodes.map((node) => (
                          <ClientCard
                            key={node.client.id}
                            client={node.client}
                            cascadeLevel={node.level}
                            isDefect={node.classification === "POSSIBLE_DEFECT"}
                            defectReason={node.reason}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Connector line between levels */}
              {lvl.level < report.levels.length - 1 && (
                <div className="ml-[19px] h-8 border-l-2 border-dashed border-muted-foreground/20" />
              )}
            </div>
          );
        })}
      </div>

      {report.excluded.length > 0 && (
        <div className="mt-12 p-4 rounded-lg bg-muted/20 border border-border/40 text-[11px] text-muted-foreground text-center">
          <span className="font-bold">{report.excluded.length} ONUs</span> foram excluídas da
          análise por apresentarem telemetria instável ou status Offline.
        </div>
      )}
    </div>
  );
}
