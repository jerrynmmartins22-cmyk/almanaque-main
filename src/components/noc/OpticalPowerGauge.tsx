import React from "react";
import { CheckCheck, Check, AlertTriangle, AlertOctagon, Zap, WifiOff, Clock } from "lucide-react";

export type OpticalTier = "SATURATION" | "EXCELLENT" | "GOOD" | "WARNING" | "CRITICAL" | "LOS";
export type OpticalDirection = "ONU_RX" | "OLT_RX";

export interface OpticalClassification {
  tier: OpticalTier;
  label: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  textColor: string;
  marginDb: number; // Margem operacional em dB acima do limiar de corte
  isOverload: boolean;
}

/**
 * Classifica a potência óptica de acordo com a norma ITU-T G.984.2 (GPON Classe B+)
 *
 * - ONU RX (Downstream - 1490nm):
 *   Sensibilidade nominal: -27.0 dBm (limiar de corte de serviço)
 *   Sobrecarga (Overload / Saturação de fotodiodo): > -8.0 dBm
 *   Excelente: -12.0 a -20.0 dBm
 *   Normal: -20.1 a -24.0 dBm
 *   Atenção: -24.1 a -26.9 dBm
 *   Crítico: <= -27.0 dBm
 *
 * - OLT RX (Upstream - 1310nm):
 *   Sensibilidade nominal: -28.0 dBm
 *   Sobrecarga: > -8.0 dBm
 *   Excelente: -12.0 a -21.0 dBm
 *   Normal: -21.1 a -25.0 dBm
 *   Atenção: -25.1 a -27.9 dBm
 *   Crítico: <= -28.0 dBm
 */
export function getOpticalClassification(
  rx: number,
  status = "ON LINE",
  direction: OpticalDirection = "ONU_RX",
): OpticalClassification {
  const isOnline = status === "ON LINE" && rx !== 0 && !isNaN(rx) && isFinite(rx);
  const cutThreshold = direction === "OLT_RX" ? -28.0 : -27.0;

  if (!isOnline) {
    return {
      tier: "LOS",
      label: "SEM LUZ / LOS",
      badgeBg: "bg-slate-800",
      badgeText: "text-slate-300 font-bold",
      badgeBorder: "border-slate-700",
      textColor: "text-slate-400",
      marginDb: 0,
      isOverload: false,
    };
  }

  // Margem operacional técnica (dB acima do corte)
  const marginDb = Number((rx - cutThreshold).toFixed(1));

  // 1. Risco de Sobrecarga / Saturação de fotodiodo (ITU-T G.984.2 define limite em -8 dBm)
  if (rx > -8.0) {
    return {
      tier: "SATURATION",
      label: "SATURAÇÃO (> -8 dBm)",
      badgeBg: "bg-purple-950/90",
      badgeText: "text-purple-200 font-extrabold",
      badgeBorder: "border-purple-500",
      textColor: "text-purple-400",
      marginDb,
      isOverload: true,
    };
  }

  // 2. Limiares específicos por sentido
  const excellentFloor = direction === "OLT_RX" ? -21.0 : -20.0;
  const normalFloor = direction === "OLT_RX" ? -25.0 : -24.0;
  const warningFloor = direction === "OLT_RX" ? -28.0 : -27.0;

  if (rx >= excellentFloor) {
    return {
      tier: "EXCELLENT",
      label: "EXCELENTE",
      badgeBg: "bg-emerald-950/80",
      badgeText: "text-emerald-300 font-bold",
      badgeBorder: "border-emerald-500/60",
      textColor: "text-emerald-400",
      marginDb,
      isOverload: false,
    };
  }

  if (rx >= normalFloor) {
    return {
      tier: "GOOD",
      label: "SINAL NORMAL",
      badgeBg: "bg-emerald-950/60",
      badgeText: "text-emerald-300 font-bold",
      badgeBorder: "border-emerald-600/50",
      textColor: "text-emerald-300",
      marginDb,
      isOverload: false,
    };
  }

  if (rx > warningFloor) {
    return {
      tier: "WARNING",
      label: "ATENÇÃO",
      badgeBg: "bg-amber-950/80",
      badgeText: "text-amber-300 font-bold",
      badgeBorder: "border-amber-500/60",
      textColor: "text-amber-400",
      marginDb,
      isOverload: false,
    };
  }

  return {
    tier: "CRITICAL",
    label: "CRÍTICO",
    badgeBg: "bg-rose-950/90",
    badgeText: "text-rose-200 font-extrabold",
    badgeBorder: "border-rose-500/80",
    textColor: "text-rose-400",
    marginDb,
    isOverload: false,
  };
}

export interface OpticalPowerGaugeProps {
  rxPower?: number;
  power?: number;
  status?: string;
  direction?: OpticalDirection; // ONU_RX ou OLT_RX
  showGaugeBar?: boolean;
  showGauge?: boolean;
  showMargin?: boolean; // Exibe a margem de dB em relação ao limiar de corte
  showReferenceBands?: boolean;
  size?: "sm" | "md" | "lg";
  compact?: boolean;
  historicalDelta?: number;
  capturedAt?: string | Date;
  className?: string;
}

/**
 * Medidor Óptico profissional GPON B+ (G.984.2) com margem de segurança,
 * verificação de sobrecarga/saturação e diferenciação para daltonismo.
 */
export const OpticalPowerGauge: React.FC<OpticalPowerGaugeProps> = ({
  rxPower,
  power,
  status = "ON LINE",
  direction = "ONU_RX",
  showGaugeBar,
  showGauge,
  showMargin = true,
  size = "md",
  compact = false,
  historicalDelta,
  capturedAt,
  className = "",
}) => {
  const actualPower = rxPower !== undefined ? rxPower : power !== undefined ? power : 0;
  const showBar = showGaugeBar ?? showGauge ?? true;
  const info = getOpticalClassification(actualPower, status, direction);
  const isLoss = info.tier === "LOS";

  // Ícone por forma para acessibilidade e daltonismo
  const StatusIcon = () => {
    switch (info.tier) {
      case "SATURATION":
        return <Zap className="h-3 w-3 text-purple-300 shrink-0" />;
      case "EXCELLENT":
        return <CheckCheck className="h-3 w-3 text-emerald-400 shrink-0" />;
      case "GOOD":
        return <Check className="h-3 w-3 text-emerald-300 shrink-0" />;
      case "WARNING":
        return <AlertTriangle className="h-3 w-3 text-amber-400 shrink-0" />;
      case "CRITICAL":
        return <AlertOctagon className="h-3 w-3 text-rose-400 shrink-0" />;
      case "LOS":
      default:
        return <WifiOff className="h-3 w-3 text-slate-400 shrink-0" />;
    }
  };

  // Cálculo de frescor dos dados
  const formatDataAge = (date?: string | Date) => {
    if (!date) return null;
    const capture = typeof date === "string" ? new Date(date) : date;
    if (isNaN(capture.getTime())) return null;

    const diffMin = Math.round((Date.now() - capture.getTime()) / (1000 * 60));
    if (diffMin < 1) return "agora";
    if (diffMin < 60) return `há ${diffMin} min`;
    const diffHours = Math.round(diffMin / 60);
    if (diffHours < 24) return `há ${diffHours}h`;
    return capture.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  };

  const dataAgeText = formatDataAge(capturedAt);

  // Modo compacto inline
  if (compact) {
    return (
      <div className={`inline-flex items-center gap-1.5 select-none ${className}`}>
        <span className={`font-mono font-bold text-xs sm:text-sm ${info.textColor}`}>
          {!isLoss ? `${actualPower.toFixed(2)} dBm` : "SEM LUZ"}
        </span>
        <span
          className={`px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase border font-mono flex items-center gap-1 ${info.badgeBg} ${info.badgeText} ${info.badgeBorder}`}
        >
          <StatusIcon />
          {info.label}
        </span>
      </div>
    );
  }

  const numTextClass =
    size === "lg"
      ? "text-lg sm:text-xl"
      : size === "sm"
        ? "text-xs sm:text-sm"
        : "text-base sm:text-lg";

  return (
    <div className={`flex flex-col items-end shrink-0 select-none ${className}`}>
      {/* CABEÇALHO COM SENTIDO E FRESCOR DOS DADOS */}
      <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-300">
        <span className="font-bold tracking-wider">
          {direction === "OLT_RX" ? "OLT RX (Up)" : "ONU RX (Down)"}
        </span>
        {dataAgeText && (
          <span
            className="flex items-center gap-0.5 text-slate-400 bg-slate-900 px-1 rounded border border-slate-800"
            title={`Capturado em: ${capturedAt}`}
          >
            <Clock className="h-2.5 w-2.5" />
            {dataAgeText}
          </span>
        )}
      </div>

      {/* VALOR NUMÉRICO EM DESTAQUE E DELTA HISTÓRICO */}
      <div className="flex items-center gap-1.5 mt-0.5">
        <span
          className={`font-mono font-extrabold tracking-tight ${numTextClass} ${info.textColor}`}
        >
          {!isLoss ? `${actualPower.toFixed(2)} dBm` : "SEM SINAL"}
        </span>
        {historicalDelta !== undefined && (
          <span
            className={`text-xs font-mono font-bold px-1.5 py-0.5 rounded ${
              historicalDelta < 0
                ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
            }`}
            title={`Variação temporal de potência: ${historicalDelta > 0 ? `+${historicalDelta.toFixed(1)}` : historicalDelta.toFixed(1)} dB`}
          >
            {historicalDelta > 0 ? `+${historicalDelta.toFixed(1)}` : historicalDelta.toFixed(1)} dB
          </span>
        )}
      </div>

      {/* CLASSIFICAÇÃO SEMAFÓRICA E ÍCONE DIFERENCIADO POR FORMA */}
      <div className="flex items-center gap-1 mt-1">
        <span
          className={`px-2 py-0.5 rounded-md text-xs font-bold tracking-wider uppercase border font-mono flex items-center gap-1.5 shadow-sm ${info.badgeBg} ${info.badgeText} ${info.badgeBorder}`}
        >
          <StatusIcon />
          {info.label}
        </span>
      </div>

      {/* MARGEM OPERACIONAL EM DBM (MUITO MAIS ÚTIL QUE PORCENTAGEM) */}
      {showMargin && !isLoss && (
        <div className="text-[11px] font-mono mt-1 text-right">
          {info.isOverload ? (
            <span className="text-purple-300 font-bold bg-purple-950/60 px-1.5 py-0.5 rounded border border-purple-500/40">
              ⚠️ Risco de saturação do laser
            </span>
          ) : (
            <span
              className={
                info.marginDb >= 3.0
                  ? "text-emerald-400 font-semibold"
                  : info.marginDb >= 0
                    ? "text-amber-400 font-semibold"
                    : "text-rose-400 font-extrabold"
              }
            >
              Margem: {info.marginDb >= 0 ? `+${info.marginDb} dB` : `${info.marginDb} dB`} corte
            </span>
          )}
        </div>
      )}

      {/* MICRO-BARRA DE REFERÊNCIA DINÂMICA GPON B+ */}
      {showBar && !isLoss && (
        <div
          className="w-24 sm:w-28 h-1.5 rounded-full bg-slate-900 border border-slate-700 overflow-hidden mt-1 flex"
          title={`Margem: ${info.marginDb} dB em relação ao limiar de corte (${direction === "OLT_RX" ? "-28 dBm" : "-27 dBm"})`}
        >
          <div
            className={`h-full transition-all duration-300 rounded-full ${
              info.isOverload
                ? "bg-purple-500"
                : info.tier === "EXCELLENT" || info.tier === "GOOD"
                  ? "bg-gradient-to-r from-emerald-500 to-emerald-400"
                  : info.tier === "WARNING"
                    ? "bg-gradient-to-r from-amber-500 to-amber-400"
                    : "bg-gradient-to-r from-rose-600 to-rose-400"
            }`}
            style={{
              width: `${Math.max(5, Math.min(100, Math.round(((actualPower + 30) / 22) * 100)))}%`,
            }}
          />
        </div>
      )}
    </div>
  );
};
