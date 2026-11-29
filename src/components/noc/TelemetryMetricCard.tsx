import { cn } from "@/lib/utils";
import { Activity, Gauge, Thermometer, Wifi, Zap, type LucideIcon } from "lucide-react";

export type MetricType = "oltRx" | "onuRx" | "difference" | "bias" | "temp" | "voltage";

interface Props {
  type: MetricType;
  value: number;
}

interface Zone {
  label: string;
  from: number;
  to: number;
  color: string;
  text: string;
  solid: string;
}

interface MetricConfig {
  title: string;
  unit: string;
  icon: LucideIcon;
  min: number;
  max: number;
  zones: Zone[];
  getDiagnosis: (val: number) => string;
  invertScale?: boolean; // For power metrics where more negative is worse
}

const getMetricConfig = (type: MetricType): MetricConfig => {
  switch (type) {
    case "oltRx":
    case "onuRx":
      return {
        title: type === "oltRx" ? "RX POWER (OLT)" : "RX POWER (ONU)",
        unit: "dBm",
        icon: Wifi,
        min: -35,
        max: -5,
        invertScale: true,
        zones: [
          {
            label: "EXCELENTE",
            from: -22,
            to: -5,
            color: "from-emerald-500/80 to-emerald-400/80",
            text: "text-emerald-300",
            solid: "bg-emerald-500",
          },
          {
            label: "NORMAL",
            from: -25.5,
            to: -22.01,
            color: "from-emerald-400/80 to-cyan-500/80",
            text: "text-cyan-300",
            solid: "bg-cyan-500",
          },
          {
            label: "ATENÇÃO",
            from: -27,
            to: -25.51,
            color: "from-cyan-500/80 to-amber-500/80",
            text: "text-amber-300",
            solid: "bg-amber-500",
          },
          {
            label: "CRÍTICO",
            from: -35,
            to: -27.01,
            color: "from-amber-500/80 to-rose-600/80",
            text: "text-rose-300",
            solid: "bg-rose-500",
          },
        ],
        getDiagnosis: (val) => {
          if (val >= -21.99) return "Enlace óptico excelente";
          if (val >= -25.49) return "Sinal óptico saudável";
          if (val >= -26.99) return "Perda óptica moderada";
          return "Enlace próximo do LOS";
        },
      };
    case "difference":
      return {
        title: "DIFERENÇA ENLACE",
        unit: "dB",
        icon: Activity,
        min: 0,
        max: 10,
        zones: [
          {
            label: "EXCELENTE",
            from: 0,
            to: 2,
            color: "from-emerald-500/80 to-emerald-400/80",
            text: "text-emerald-300",
            solid: "bg-emerald-500",
          },
          {
            label: "NORMAL",
            from: 2,
            to: 4,
            color: "from-cyan-500/80 to-blue-500/80",
            text: "text-cyan-300",
            solid: "bg-cyan-500",
          },
          {
            label: "ATENÇÃO",
            from: 4,
            to: 6,
            color: "from-amber-500/80 to-yellow-500/80",
            text: "text-amber-300",
            solid: "bg-amber-500",
          },
          {
            label: "CRÍTICO",
            from: 6,
            to: 10,
            color: "from-rose-500/80 to-red-600/80",
            text: "text-rose-300",
            solid: "bg-rose-500",
          },
        ],
        getDiagnosis: (val) => {
          if (val <= 2) return "Enlace óptico equilibrado";
          if (val <= 4) return "Pequena diferença entre upstream/downstream";
          if (val <= 6) return "Diferença óptica elevada";
          return "Possível falha no retorno óptico";
        },
      };
    case "bias":
      return {
        title: "BIAS CURRENT",
        unit: "mA",
        icon: Gauge,
        min: 0,
        max: 30,
        zones: [
          {
            label: "EXCELENTE",
            from: 0,
            to: 10,
            color: "from-emerald-500/80 to-emerald-400/80",
            text: "text-emerald-300",
            solid: "bg-emerald-500",
          },
          {
            label: "NORMAL",
            from: 10.01,
            to: 16,
            color: "from-cyan-500/80 to-blue-500/80",
            text: "text-cyan-300",
            solid: "bg-cyan-500",
          },
          {
            label: "ATENÇÃO",
            from: 16.01,
            to: 22,
            color: "from-amber-500/80 to-yellow-500/80",
            text: "text-amber-300",
            solid: "bg-amber-500",
          },
          {
            label: "CRÍTICO",
            from: 22.01,
            to: 30,
            color: "from-rose-500/80 to-red-600/80",
            text: "text-rose-300",
            solid: "bg-rose-500",
          },
        ],
        getDiagnosis: (val) => {
          if (val <= 10) return "Laser operando perfeitamente";
          if (val <= 16) return "Laser trabalhando normalmente";
          if (val <= 22) return "Laser sob esforço";
          return "Possível degradação óptica";
        },
      };
    case "temp":
      return {
        title: "TEMPERATURA",
        unit: "°C",
        icon: Thermometer,
        min: 20,
        max: 80,
        zones: [
          {
            label: "EXCELENTE",
            from: 20,
            to: 55,
            color: "from-emerald-500/80 to-emerald-400/80",
            text: "text-emerald-300",
            solid: "bg-emerald-500",
          },
          {
            label: "ATENÇÃO",
            from: 55,
            to: 65,
            color: "from-amber-500/80 to-yellow-500/80",
            text: "text-amber-300",
            solid: "bg-amber-500",
          },
          {
            label: "CRÍTICO",
            from: 65,
            to: 80,
            color: "from-rose-500/80 to-red-600/80",
            text: "text-rose-300",
            solid: "bg-rose-500",
          },
        ],
        getDiagnosis: (val) => {
          if (val <= 55) return "Temperatura estável";
          if (val <= 65) return "ONU aquecendo acima do ideal";
          return "Temperatura crítica detectada";
        },
      };
    case "voltage":
      return {
        title: "VOLTAGEM",
        unit: "V",
        icon: Zap,
        min: 2.8,
        max: 3.6,
        zones: [
          {
            label: "CRÍTICO",
            from: 2.8,
            to: 2.99,
            color: "from-rose-500/80 to-red-600/80",
            text: "text-rose-300",
            solid: "bg-rose-500",
          },
          {
            label: "ATENÇÃO",
            from: 3.0,
            to: 3.09,
            color: "from-amber-500/80 to-yellow-500/80",
            text: "text-amber-300",
            solid: "bg-amber-500",
          },
          {
            label: "EXCELENTE",
            from: 3.1,
            to: 3.45,
            color: "from-emerald-500/80 to-emerald-400/80",
            text: "text-emerald-300",
            solid: "bg-emerald-500",
          },
          {
            label: "ATENÇÃO ",
            from: 3.46,
            to: 3.55,
            color: "from-amber-500/80 to-yellow-500/80",
            text: "text-amber-300",
            solid: "bg-amber-500",
          },
          {
            label: "CRÍTICO ",
            from: 3.56,
            to: 3.6,
            color: "from-rose-500/80 to-red-600/80",
            text: "text-rose-300",
            solid: "bg-rose-500",
          },
        ],
        getDiagnosis: (val) => {
          if (val >= 3.1 && val <= 3.45) return "Alimentação estável";
          if ((val >= 3.0 && val <= 3.09) || (val >= 3.46 && val <= 3.55))
            return "Pequena oscilação de tensão";
          return "Possível problema energético";
        },
      };
    default:
      throw new Error("Invalid metric type");
  }
};

export function TelemetryMetricCard({ type, value }: Props) {
  const config = getMetricConfig(type);
  const currentZone =
    config.zones.find((z) => value >= z.from && value <= z.to) ||
    (value > config.max ? config.zones[config.zones.length - 1] : config.zones[0]);

  // Map a numeric value to a horizontal percentage (0% = left edge, 100% = right edge).
  const valueToPct = (v: number) => {
    if (type === "oltRx" || type === "onuRx") {
      // Left (-5) to Right (-35)
      const raw = ((v - -5) / (-35 - -5)) * 100;
      return Math.min(100, Math.max(0, raw));
    }
    if (config.invertScale) {
      const raw = ((v - config.max) / (config.min - config.max)) * 100;
      return Math.min(100, Math.max(0, raw));
    }
    const raw = ((v - config.min) / (config.max - config.min)) * 100;
    return Math.min(100, Math.max(0, raw));
  };

  const pct = valueToPct(value);

  // Score represents the quality fill (always 0 to 100, where 100 is best)
  let fillScore = 0;
  if (type === "oltRx" || type === "onuRx") {
    fillScore = ((value - -35) / (-5 - -35)) * 100;
  } else if (type === "difference" || type === "bias" || type === "temp") {
    fillScore = 100 - ((value - config.min) / (config.max - config.min)) * 100;
  } else if (type === "voltage") {
    fillScore = 100 - Math.abs(value - 3.275) * 300;
  }
  const finalFillScore = Math.round(Math.min(100, Math.max(0, fillScore)));

  const displayScore = finalFillScore;
  const scoreLabelText = currentZone.label.trim();

  // Keep the ruler in the same left → right order used by the visual scale.
  const orderedZones = config.zones;

  const diagnosis = config.getDiagnosis(value);
  const isCritical = currentZone.label === "CRÍTICO";
  const Icon = config.icon;

  return (
    <div
      className={cn(
        "relative p-3 rounded-xl border border-white/10 bg-gradient-to-br from-slate-900/80 via-slate-900/60 to-black/60 backdrop-blur-xl space-y-3 overflow-hidden group",
        "ring-1",
        isCritical ? "ring-rose-500/40" : "ring-white/5",
        isCritical && "animate-pulse-subtle",
      )}
    >
      {/* ambient glow */}
      <div
        className={cn(
          "pointer-events-none absolute -inset-px rounded-xl opacity-20 blur-2xl transition-all duration-700",
          `bg-gradient-to-br ${currentZone.color}`,
        )}
      />

      <div className="relative z-10 flex items-center justify-between">
        <div className="flex items-center gap-2 text-[10px] font-bold text-muted-foreground uppercase tracking-widest">
          <Icon className="h-3.5 w-3.5" /> {config.title}
        </div>
        <span
          className={cn(
            "text-[8px] font-mono font-bold uppercase px-1.5 py-0.5 rounded border bg-black/40",
            currentZone.text,
            "border-current",
          )}
        >
          {currentZone.label}
        </span>
      </div>

      <div className="relative z-10 flex items-end justify-between">
        <div
          className={cn(
            "text-3xl font-black font-mono tracking-tighter transition-colors duration-500",
            currentZone.text,
          )}
          style={{ textShadow: `0 0 18px currentColor` }}
        >
          {value.toFixed(type === "voltage" || type === "oltRx" || type === "onuRx" ? 2 : 1)}{" "}
          <span className="text-sm opacity-70">{config.unit}</span>
        </div>
        <div className="text-right leading-tight">
          <div className={cn("text-lg font-mono font-bold", currentZone.text)}>{displayScore}%</div>
          <div className="text-[8px] uppercase font-mono text-muted-foreground tracking-wider">
            {scoreLabelText}
          </div>
        </div>
      </div>

      {/* Comparison area */}
      <div className="relative z-10 pt-1 pb-4">
        {/* Top dynamic bar */}
        <div className="relative h-2.5 w-full rounded-full bg-white/5 border border-white/10 overflow-hidden">
          <div
            className={cn(
              "absolute inset-y-0 rounded-full bg-gradient-to-r transition-all duration-700 shadow-lg",
              currentZone.color,
            )}
            style={{ width: `${pct}%` }}
          />
          {isCritical && (
            <div
              className={cn(
                "absolute inset-y-0 rounded-full opacity-60 blur-sm bg-gradient-to-r animate-pulse",
                currentZone.color,
              )}
              style={{ width: `${pct}%` }}
            />
          )}
        </div>

        {/* Spacer */}
        <div className="h-2" />

        {/* Bottom GPON ruler */}
        <div className="flex h-2 w-full rounded-full overflow-hidden border border-white/10">
          {orderedZones.map((z, idx) => {
            const range = Math.abs(config.max - config.min);
            const w = (Math.abs(z.to - z.from) / range) * 100;
            return (
              <div
                key={idx}
                className={cn(
                  "h-full opacity-70 transition-colors duration-500",
                  // If it's the current zone, make it brighter
                  currentZone.label === z.label ? "opacity-100" : "opacity-40",
                  z.solid,
                )}
                style={{ width: `${w}%` }}
              />
            );
          })}
        </div>

        {/* Zone labels */}
        <div className="relative mt-1 h-3 w-full text-[7px] font-mono uppercase tracking-wider">
          {orderedZones.map((z, idx) => {
            const range = Math.abs(config.max - config.min);
            const w = (Math.abs(z.to - z.from) / range) * 100;

            // Calculate cumulative left position based on previous widths
            let left = 0;
            for (let i = 0; i < idx; i++) {
              left += (Math.abs(orderedZones[i].to - orderedZones[i].from) / range) * 100;
            }

            return (
              <span
                key={idx}
                className={cn(
                  "absolute top-0 text-center truncate transition-all duration-500",
                  currentZone.label === z.label ? "font-bold opacity-100 scale-110" : "opacity-40",
                  z.text,
                )}
                style={{ left: `${left}%`, width: `${w}%` }}
              >
                {z.label}
              </span>
            );
          })}
        </div>

        {/* Vertical comparator line spanning both bars */}
        <div
          className="absolute pointer-events-none transition-all duration-700"
          style={{ left: `calc(${pct}% - 1px)`, top: "4px", height: "26px" }}
        >
          <div
            className={cn("w-px h-full", currentZone.solid)}
            style={{ boxShadow: `0 0 8px currentColor`, color: "currentColor" }}
          />
          <div
            className={cn(
              "absolute -top-1 -left-[3px] w-2 h-2 rotate-45 rounded-sm",
              currentZone.solid,
            )}
            style={{ boxShadow: `0 0 8px currentColor` }}
          />
          <div
            className={cn(
              "absolute -bottom-1 -left-[3px] w-2 h-2 rotate-45 rounded-sm",
              currentZone.solid,
            )}
            style={{ boxShadow: `0 0 8px currentColor` }}
          />
        </div>
      </div>

      {/* Diagnostic */}
      <div className="relative z-10 flex items-start gap-2 p-2 rounded-lg bg-black/40 border border-white/5">
        <Activity className={cn("h-3.5 w-3.5 mt-0.5 shrink-0", currentZone.text)} />
        <p className={cn("text-[10px] leading-snug font-medium", currentZone.text)}>{diagnosis}</p>
      </div>
    </div>
  );
}
