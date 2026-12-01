import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Activity,
  Layers,
  AlertTriangle,
  CheckCircle2,
  Info,
  Clock,
  Thermometer,
  Gauge,
  Zap,
  Wifi,
  HelpCircle,
  TrendingDown,
  X,
} from "lucide-react";
import type { ClientData, TelemetryRecord } from "@/types/olt";
import { cn } from "@/lib/utils";
import { TelemetryMetricCard } from "./TelemetryMetricCard";
import { OpticalPowerGauge } from "./OpticalPowerGauge";
import { getClientTrend } from "@/utils/preventive-analyzer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  client: ClientData;
  cascadeLevel?: number;
  isDefect?: boolean;
  defectReason?: string;
}

export function TelemetryDialog({
  open,
  onOpenChange,
  client,
  cascadeLevel,
  isDefect,
  defectReason,
}: Props) {
  const currentRx = client.onuRxPower || client.oltReceivePower || 0;
  const isOnline = client.status === "ON LINE" && currentRx !== 0;
  const linkDiff = Math.abs((client.onuRxPower || 0) - (client.oltReceivePower || 0));

  // Análise temporal de tendência
  const trend = getClientTrend(client);
  const history = client.telemetryHistory || [];
  const prevRecord: TelemetryRecord | undefined =
    history.length >= 2 ? history[history.length - 2] : undefined;

  // Comparação com leitura anterior
  const prevTemp = prevRecord?.temperature;
  const deltaTemp =
    prevTemp !== undefined && client.temperature ? client.temperature - prevTemp : undefined;

  const prevBias = prevRecord?.biasCurrent;
  const deltaBias =
    prevBias !== undefined && client.biasCurrent ? client.biasCurrent - prevBias : undefined;

  // Classificação rigorosa dos 4 níveis de inteligência de diagnóstico
  const confirmedProblems: string[] = [];
  const identifiedAnomalies: string[] = [];
  const possibleCauses: string[] = [];
  const insufficientData: string[] = [];

  // 1. PROBLEMAS CONFIRMADOS (Fatos técnicos medidos fora dos parâmetros limites)
  if (!isOnline) {
    confirmedProblems.push(
      "Sem sinal óptico (LOS / Offline): A ONU não possui sincronismo com a OLT.",
    );
  } else if (currentRx < -26.9) {
    confirmedProblems.push(
      `Atenuação crítica confirmada: Potência de recepção em ${currentRx.toFixed(2)} dBm (limiar de desconexão).`,
    );
  }

  if (client.temperature > 65) {
    confirmedProblems.push(
      `Superaquecimento crítico de hardware: ${client.temperature.toFixed(1)}°C (limite seguro: 55°C).`,
    );
  }

  if (client.biasCurrent > 45 && client.onuTxPower < 1.0 && isOnline) {
    confirmedProblems.push(
      "Falência do emissor laser: Corrente de Bias em saturação (> 45 mA) com TX fraco (< 1.0 dBm).",
    );
  }

  if (linkDiff > 6.0 && isOnline) {
    confirmedProblems.push(
      `Assimetria severa de enlace: Diferença de ${linkDiff.toFixed(2)} dB entre Upstream e Downstream.`,
    );
  }

  // 2. ANORMALIDADES IDENTIFICADAS (Tendências e variações que requerem vigilância)
  if (trend.hasHistory && trend.isDegrading) {
    identifiedAnomalies.push(
      `Degradação óptica temporal contínua: Perda acumulada de ${Math.abs(trend.deltaDb).toFixed(1)} dB (${trend.initialRx.toFixed(1)} ➔ ${trend.currentRx.toFixed(1)} dBm).`,
    );
  }

  if (currentRx >= -26.9 && currentRx < -23.0 && isOnline) {
    identifiedAnomalies.push(
      `Sinal em faixa de alerta: ${currentRx.toFixed(2)} dBm (degrau de atenuação identificado).`,
    );
  }

  if (client.temperature > 50 && client.temperature <= 65) {
    identifiedAnomalies.push(`Temperatura em elevação: ${client.temperature.toFixed(1)}°C.`);
  }

  if (client.biasCurrent > 25 && client.biasCurrent <= 45) {
    identifiedAnomalies.push(
      `Corrente de polarização elevada: ${client.biasCurrent.toFixed(1)} mA (laser trabalhando sob maior carga).`,
    );
  }

  if (linkDiff > 3.0 && linkDiff <= 6.0 && isOnline) {
    identifiedAnomalies.push(
      `Assimetria moderada de enlace: ${linkDiff.toFixed(2)} dB de diferença.`,
    );
  }

  // 3. POSSÍVEIS CAUSAS (Hipóteses operacionais com base nos dados cruzados)
  if (confirmedProblems.length > 0 || identifiedAnomalies.length > 0) {
    if (client.oltReceivePower < -26.0 && client.onuTxPower >= 2.0) {
      possibleCauses.push(
        "Hipótese: O laser da ONU emite sinal forte, mas chega atenuado na OLT. Causa mais provável é conector de campo (APC/UPC) sujo ou fusão de drop com atenuação.",
      );
    }
    if (trend.isDegrading) {
      possibleCauses.push(
        "Hipótese: Degradação gradual costuma ser causada por curvatura em alça pré-formada no poste, tração do drop por galhos ou oxidação de acoplador óptico na CTO.",
      );
    }
    if (client.temperature > 50) {
      possibleCauses.push(
        "Hipótese: Equipamento instalado em ambiente fechado, forro, caixa hermética sem ventilação ou próximo a fontes de calor.",
      );
    }
  }

  // 4. INFORMAÇÃO INSUFICIENTE (Lacunas de dados para que o técnico não deduza precipitadamente)
  if (!trend.hasHistory && isOnline) {
    insufficientData.push(
      "Histórico temporal de telemetria indisponível ou leitura única: Não é possível afirmar se o sinal está estável ou em processo de degradação gradual.",
    );
  }
  if (client.onuRxPower === 0 && client.oltReceivePower !== 0) {
    insufficientData.push(
      "Telemetria da ONU não reportou RX Downstream. Somente leitura de OLT disponível.",
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[680px] bg-slate-900 border-slate-800 text-slate-100 max-h-[92vh] overflow-y-auto p-4 sm:p-6 shadow-2xl">
        <DialogHeader className="border-b border-slate-800 pb-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg sm:text-xl font-bold text-white">
                <Activity className="h-5 w-5 text-emerald-400" />
                Diagnóstico de Telemetria Óptica
              </DialogTitle>
              <DialogDescription className="font-mono text-xs text-slate-300 mt-1">
                {client.clientName || "ONU Desconhecida"} · PPPoE:{" "}
                <span className="text-white font-semibold">{client.ppoe || "—"}</span> · #
                {client.serviceCode || "—"}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {/* PAINEL SUPERIOR: INSTRUMENTAÇÃO ÓPTICA COM OPTICALPOWERGAUGE */}
          <div className="p-4 rounded-2xl bg-slate-950/90 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="text-xs uppercase font-mono font-bold text-slate-300 tracking-wider">
                Potência Óptica Recebida
              </span>
              <p className="text-xs text-slate-300 mt-0.5">
                {isOnline
                  ? "Enlace de fibra óptica sincronizado"
                  : "Enlace sem recepção de luz ou offline"}
              </p>
            </div>
            <OpticalPowerGauge
              rxPower={currentRx}
              status={client.status}
              showGaugeBar={true}
              showReferenceBands={true}
              size="lg"
            />
          </div>

          {/* MATRIZ DE INTELIGÊNCIA DIAGNÓSTICA (4 NÍVEIS) */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <Activity className="h-4 w-4 text-sky-400" />
              Matriz Técnica de Diagnóstico
            </h4>

            {/* 1. PROBLEMAS CONFIRMADOS */}
            {confirmedProblems.length > 0 && (
              <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl space-y-1.5">
                <div className="flex items-center gap-2 text-rose-300 font-bold text-xs uppercase tracking-wider">
                  <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
                  Problemas Confirmados ({confirmedProblems.length})
                </div>
                <ul className="space-y-1 pl-6 list-disc text-xs text-rose-200">
                  {confirmedProblems.map((prob, idx) => (
                    <li key={idx} className="leading-snug">
                      {prob}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* 2. ANORMALIDADES IDENTIFICADAS */}
            {identifiedAnomalies.length > 0 && (
              <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl space-y-1.5">
                <div className="flex items-center gap-2 text-amber-300 font-bold text-xs uppercase tracking-wider">
                  <TrendingDown className="h-4 w-4 text-amber-400 shrink-0" />
                  Anormalidades Identificadas ({identifiedAnomalies.length})
                </div>
                <ul className="space-y-1 pl-6 list-disc text-xs text-amber-200">
                  {identifiedAnomalies.map((anom, idx) => (
                    <li key={idx} className="leading-snug">
                      {anom}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* 3. POSSÍVEIS CAUSAS (HIPÓTESES) */}
            {possibleCauses.length > 0 && (
              <div className="p-3.5 bg-sky-500/10 border border-sky-500/30 rounded-xl space-y-1.5">
                <div className="flex items-center gap-2 text-sky-300 font-bold text-xs uppercase tracking-wider">
                  <HelpCircle className="h-4 w-4 text-sky-400 shrink-0" />
                  Possíveis Causas (Hipóteses Técnicas de Campo)
                </div>
                <ul className="space-y-1 pl-6 list-disc text-xs text-slate-300">
                  {possibleCauses.map((cause, idx) => (
                    <li key={idx} className="leading-snug">
                      {cause}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* 4. INFORMAÇÃO INSUFICIENTE */}
            {insufficientData.length > 0 && (
              <div className="p-3 bg-slate-800/40 border border-slate-700/60 rounded-xl space-y-1">
                <div className="flex items-center gap-2 text-slate-300 font-bold text-xs uppercase tracking-wider">
                  <Info className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  Informação Insuficiente / Dados Pendentes
                </div>
                <ul className="space-y-1 pl-6 list-disc text-xs text-slate-300">
                  {insufficientData.map((infoItem, idx) => (
                    <li key={idx} className="leading-snug">
                      {infoItem}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {confirmedProblems.length === 0 && identifiedAnomalies.length === 0 && (
              <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-center gap-2.5 text-xs text-emerald-300">
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                <div>
                  <span className="font-bold uppercase">Enlace Saudável:</span>
                  <p className="text-slate-300 mt-0.5">
                    Potência óptica, temperatura, corrente e simetria operando dentro dos padrões
                    ideais.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* COMPARAÇÃO ATUAL VS HISTÓRICO */}
          {trend.hasHistory && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-amber-400" />
                Comparação Temporal (Histórico vs Atual)
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-center font-mono">
                <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-800">
                  <span className="text-[10px] text-slate-300 block uppercase">1ª Medição</span>
                  <span className="text-sm font-bold text-white">
                    {trend.initialRx.toFixed(1)} dBm
                  </span>
                </div>
                <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-800">
                  <span className="text-[10px] text-slate-300 block uppercase">Última Leitura</span>
                  <span className="text-sm font-bold text-white">
                    {trend.currentRx.toFixed(1)} dBm
                  </span>
                </div>
                <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-800">
                  <span className="text-[10px] text-slate-300 block uppercase">
                    Variação (&Delta; dB)
                  </span>
                  <span
                    className={`text-sm font-bold ${trend.deltaDb < 0 ? "text-rose-400" : "text-emerald-400"}`}
                  >
                    {trend.deltaDb > 0 ? `+${trend.deltaDb.toFixed(1)}` : trend.deltaDb.toFixed(1)}{" "}
                    dB
                  </span>
                </div>
                <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-800">
                  <span className="text-[10px] text-slate-300 block uppercase">
                    Status da Tendência
                  </span>
                  <span className="text-xs font-bold text-amber-300 block truncate">
                    {trend.severity === "critical"
                      ? "Degradação Rápida"
                      : trend.severity === "warning"
                        ? "Degradação Lenta"
                        : "Estável"}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* TELEMETRIA DETALHADA DE COMPONENTES */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TelemetryMetricCard type="oltRx" value={client.oltReceivePower} />
            <TelemetryMetricCard type="onuRx" value={client.onuRxPower || 0} />
            <TelemetryMetricCard type="difference" value={linkDiff} />
            <TelemetryMetricCard type="bias" value={client.biasCurrent} />
            <TelemetryMetricCard type="temp" value={client.temperature} />
            <TelemetryMetricCard type="voltage" value={client.voltage} />
          </div>

          {/* NÍVEL DE CASCATA E SERIAL */}
          {cascadeLevel !== undefined && (
            <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <Layers className="h-4 w-4 text-sky-400" />
                <div>
                  <span className="font-bold text-slate-300 uppercase">Topologia de Cascata</span>
                  <p className="font-mono text-white font-bold">
                    Nível N{cascadeLevel} (Estimativa de atenuação)
                  </p>
                </div>
              </div>
              <div className="text-right font-mono">
                <span className="text-slate-300 text-[10px] uppercase">Serial ONU</span>
                <p className="text-slate-300">{client.serial || "—"}</p>
              </div>
            </div>
          )}

          {/* BOTÃO DE FECHAMENTO COM ALVO DE TOQUE CONVERSÍVEL (MIN 44PX) */}
          <div className="pt-2">
            <Button
              onClick={() => onOpenChange(false)}
              className="w-full h-11 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm"
            >
              Fechar Relatório
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
