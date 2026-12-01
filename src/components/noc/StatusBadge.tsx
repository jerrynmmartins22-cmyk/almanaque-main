import type { OnuStatus, Tier } from "@/types/olt";
import { cn } from "@/lib/utils";
import { CheckCircle2, AlertTriangle, ZapOff, WifiOff, HelpCircle } from "lucide-react";

const map: Record<OnuStatus, { label: string; cls: string; icon: typeof CheckCircle2 }> = {
  "ON LINE": {
    label: "ONLINE",
    cls: "bg-emerald-500/15 text-emerald-400 border-emerald-500/40",
    icon: CheckCircle2,
  },
  DYINGGASP: {
    label: "DYINGGASP",
    cls: "bg-amber-500/15 text-amber-400 border-amber-500/40",
    icon: ZapOff,
  },
  "LINK LOSS": {
    label: "LINK LOSS",
    cls: "bg-rose-500/15 text-rose-400 border-rose-500/40",
    icon: WifiOff,
  },
  "OFF LINE": {
    label: "OFFLINE",
    cls: "bg-slate-800 text-slate-400 border-slate-700",
    icon: WifiOff,
  },
  UNKNOWN: { label: "—", cls: "bg-muted text-muted-foreground border-border", icon: HelpCircle },
};

export function StatusBadge({ status }: { status: OnuStatus }) {
  const m = map[status] ?? map.UNKNOWN;
  const Icon = m.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-xs font-mono font-bold uppercase tracking-wider",
        m.cls,
      )}
    >
      <Icon className="h-3 w-3 shrink-0" />
      {m.label}
    </span>
  );
}

/**
 * TierBadge descolidido: utiliza escala neutra monocromática para NUNCA
 * concorrer visualmente com o semáforo de status (verde/âmbar/vermelho).
 */
export function TierBadge({ tier }: { tier?: Tier | string }) {
  if (!tier) return null;
  return (
    <span
      className="inline-flex items-center rounded-lg border border-slate-600 bg-slate-800 px-2 py-0.5 text-xs font-mono font-bold text-slate-100 shadow-sm"
      title={`Classificação de Atendimento: Tier ${tier}`}
    >
      TIER {tier}
    </span>
  );
}

export function SignalChip({ rx }: { rx: number }) {
  let cls = "text-muted-foreground";
  let label = "—";
  if (rx === 0) {
    cls = "text-slate-500";
    label = "0.00";
  } else {
    label = rx.toFixed(2);
    if (rx >= -24) cls = "text-emerald-400 font-bold";
    else if (rx >= -26.9) cls = "text-amber-400 font-bold";
    else cls = "text-rose-400 font-bold";
  }
  return <span className={cn("font-mono text-xs tabular-nums", cls)}>{label} dBm</span>;
}
