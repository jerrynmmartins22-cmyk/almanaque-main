import { useState } from "react";
import {
  Copy,
  ExternalLink,
  MapPin,
  Edit2,
  RefreshCw,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Thermometer,
  Zap,
  Gauge,
  Layers,
} from "lucide-react";
import type { ClientData } from "@/types/olt";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { toast } from "sonner";
import { TelemetryDialog } from "./TelemetryDialog";
import { EditClientDialog } from "./EditClientDialog";
import { Checkbox } from "@/components/ui/checkbox";

interface ClientCardProps {
  client: ClientData;
  isSelected?: boolean;
  onToggleSelect?: () => void;
  onEdit?: (client: ClientData, updated: Partial<ClientData>) => void;
  onMigrate?: (client: ClientData) => void;
  onReport?: (client: ClientData) => void;
  cascadeLevel?: number;
  isDefect?: boolean;
  defectReason?: string;
  readOnly?: boolean;
  ponVerdict?: string;
}

export function ClientCard({
  client,
  isSelected,
  onToggleSelect,
  onEdit,
  onMigrate,
  cascadeLevel,
  isDefect,
  defectReason,
  readOnly = false,
  ponVerdict,
}: ClientCardProps) {
  const [isCopied, setIsCopied] = useState<string | null>(null);
  const [showTelemetry, setShowTelemetry] = useState(false);
  const [showEdit, setShowEdit] = useState(false);

  const copyToClipboard = (text: string, label: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setIsCopied(label);
    toast.success(`${label} copiado!`);
    setTimeout(() => setIsCopied(null), 2000);
  };

  const openMaps = () => {
    const address = `${client.street}, ${client.number}, ${client.neighborhood}`;
    window.open(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`,
      "_blank",
    );
  };

  const copySummaryForOs = () => {
    const rxOnu = client.onuRxPower ? `${client.onuRxPower.toFixed(2)} dBm` : "—";
    const rxOlt = client.oltReceivePower ? `${client.oltReceivePower.toFixed(2)} dBm` : "—";
    const bias = client.biasCurrent ? `${client.biasCurrent.toFixed(1)} mA` : "—";
    const dist = client.distance ? `${client.distance} m` : "—";
    const lines = [
      `[DIAGNÓSTICO DE REDE - ESTRUTURA / PON]`,
      `Rua/Local: ${client.street || "—"}, ${client.number || "S/N"}${client.neighborhood ? ` - ${client.neighborhood}` : ""}`,
      `OLT/PON: ${client.oltInfo ? `${client.oltInfo.name} · S${client.oltInfo.slot}/P${client.oltInfo.pon}` : "—"} · ONU #${client.onuNumber || "?"}`,
      `Status: ${client.status} · RX ONU: ${rxOnu} · RX OLT: ${rxOlt} · BIAS: ${bias} · Dist: ${dist}`,
      client.cto ? `CTO: ${client.cto}${client.ctoPort ? ` (Porta ${client.ctoPort})` : ""}` : null,
      `Ponto: ${client.clientName || "—"} (${client.ppoe || "—"})`,
      ponVerdict ? `Diagnóstico PON: ${ponVerdict}` : null,
    ].filter(Boolean);
    copyToClipboard(lines.join("\n"), "Diagnóstico de Rede");
  };

  const rxValue = client.onuRxPower || client.oltReceivePower || 0;
  const getSignalInfo = (rx: number) => {
    if (rx === 0 || client.status !== "ON LINE") {
      return {
        level: "offline" as const,
        label: "OFFLINE",
        pill: "bg-slate-500/15 text-slate-300 border-slate-500/30",
        valueText: "text-slate-400",
      };
    }
    if (rx >= -22) {
      return {
        level: "excellent" as const,
        label: "EXCELENTE",
        pill: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
        valueText: "text-slate-100",
      };
    }
    if (rx >= -25.5) {
      return {
        level: "normal" as const,
        label: "NORMAL",
        pill: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
        valueText: "text-slate-100",
      };
    }
    if (rx >= -27) {
      return {
        level: "warning" as const,
        label: "ATENÇÃO",
        pill: "bg-amber-500/15 text-amber-300 border-amber-500/35",
        valueText: "text-amber-300",
      };
    }
    return {
      level: "critical" as const,
      label: "CRÍTICO",
      pill: "bg-rose-500/15 text-rose-300 border-rose-500/35",
      valueText: "text-rose-300",
    };
  };

  const signalInfo = getSignalInfo(rxValue);
  const isTempHigh = client.temperature > 50;
  const isTempCritical = client.temperature > 55;
  const isBiasWarning = client.biasCurrent > 16 && client.biasCurrent <= 22;
  const isBiasCritical = client.biasCurrent > 22;

  const isCardCritical =
    signalInfo.level === "critical" ||
    client.status === "LINK LOSS" ||
    client.status === "DYINGGASP" ||
    client.status === "OFF LINE" ||
    isTempCritical ||
    Boolean(isDefect);

  const isCardWarning =
    !isCardCritical && (signalInfo.level === "warning" || isTempHigh || isBiasWarning);

  const statusPillClass =
    client.status === "ON LINE"
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
      : client.status === "DYINGGASP"
        ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
        : "bg-rose-500/15 text-rose-300 border-rose-500/30";

  const statusShortLabel = client.status === "ON LINE" ? "ON" : "OFF";

  return (
    <Card
      className={cn(
        "relative overflow-hidden group transition-colors duration-200 bg-[#111827] flex flex-col h-full shadow-sm",
        isSelected
          ? "ring-2 ring-sky-500/60 border-sky-500/60"
          : isCardCritical
            ? "border border-rose-500/50 bg-rose-500/[0.03]"
            : isCardWarning
              ? "border border-amber-500/45 bg-amber-500/[0.03]"
              : "border border-white/[0.08] hover:border-white/[0.14]",
      )}
    >
      {/* Header: Nome completo em largura total + linha secundária com PPPoE e pills */}
      <div className="p-4 pb-3 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            {onToggleSelect && (
              <Checkbox
                checked={isSelected}
                onCheckedChange={onToggleSelect}
                className="mt-0.5 shrink-0 border-white/25 data-[state=checked]:bg-sky-500 data-[state=checked]:border-sky-500"
                aria-label={`Selecionar ${client.clientName || `ONU ${client.onuNumber}`}`}
              />
            )}
            <h3 className="text-[15px] font-bold text-slate-100 leading-snug break-words">
              {client.clientName || "Sem Nome - ONU Desconhecida"}
            </h3>
          </div>

          {!readOnly && (
            <div className="flex items-center gap-0.5 shrink-0 opacity-70 group-hover:opacity-100 transition-opacity">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06]"
                onClick={() => setShowEdit(true)}
                title="Editar dados do cliente"
              >
                <Edit2 className="h-3.5 w-3.5" />
              </Button>
              {onMigrate && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06]"
                  onClick={() => onMigrate(client)}
                  title="Migrar ONU"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Linha 2: Login PPPoE à esquerda + tags compactas estilo pill à direita */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => copyToClipboard(client.ppoe, "PPPoE")}
              className="text-xs font-mono text-slate-300 hover:text-white transition-colors inline-flex items-center gap-1.5 truncate max-w-[180px]"
              title="Copiar login PPPoE"
            >
              <span className="truncate">{client.ppoe || "—"}</span>
              {isCopied === "PPPoE" ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              ) : (
                <Copy className="h-3 w-3 text-slate-500 shrink-0" />
              )}
            </button>

            {client.ppoeMatch?.wasAdjusted && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger>
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                  </TooltipTrigger>
                  <TooltipContent className="text-xs bg-[#0B1120] text-amber-300 border border-amber-500/30 font-medium">
                    Match Fuzzy: {Math.round(client.ppoeMatch.similarity * 100)}%
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2 py-0.5 rounded-full text-xs font-mono font-medium bg-white/[0.06] text-slate-200 border border-white/[0.08]">
              ONU #{client.onuNumber || "?"}
            </span>
            {client.cto && (
              <span className="px-2 py-0.5 rounded-full text-xs font-mono font-medium bg-white/[0.06] text-slate-300 border border-white/[0.08]">
                {client.cto}
              </span>
            )}
            <span
              className={cn(
                "px-2 py-0.5 rounded-full text-xs font-mono font-semibold border",
                statusPillClass,
              )}
              title={client.status}
            >
              {statusShortLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Endereço (sem bordas externas, apenas linha divisória sutil) */}
      {(client.street || client.neighborhood) && (
        <div className="px-4 py-2.5 border-t border-white/[0.05] bg-[#0B1120]/40 flex items-center justify-between gap-2 group/addr">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <MapPin className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" />
            <div className="min-w-0 leading-[1.4]">
              <p className="text-xs text-slate-200 font-medium truncate">
                {client.street}
                {client.number ? `, ${client.number}` : ""}
              </p>
              {(client.neighborhood || client.reference) && (
                <p className="text-xs text-slate-400 truncate">
                  {[client.neighborhood, client.reference].filter(Boolean).join(" · ")}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0 opacity-80 sm:opacity-0 sm:group-hover/addr:opacity-100 transition-opacity">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-slate-400 hover:text-white"
              onClick={openMaps}
              title="Abrir no Google Maps"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-slate-400 hover:text-white"
              onClick={() =>
                copyToClipboard(
                  `${client.street}, ${client.number}, ${client.neighborhood}`,
                  "Endereço",
                )
              }
              title="Copiar endereço"
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* Área Central de Métricas: Grade limpa de 2 colunas (Sinal Ótico vs Hardware) */}
      <div className="p-4 border-t border-white/[0.05] bg-[#0B1120]/70 grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1 items-center">
        {/* Coluna Esquerda: Sinal Ótico */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Sinal Ótico
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "text-base font-mono font-bold tabular-nums",
                signalInfo.valueText,
              )}
            >
              {rxValue ? `${rxValue.toFixed(2)} dBm` : "Sem sinal"}
            </span>
            <span
              className={cn(
                "px-2 py-0.5 rounded-full text-[11px] font-medium border",
                signalInfo.pill,
              )}
            >
              {signalInfo.label}
            </span>
          </div>
          <div className="text-xs font-mono text-slate-400 tabular-nums">
            TX:{" "}
            <span className="text-slate-200">
              {client.onuTxPower ? `${client.onuTxPower.toFixed(2)} dBm` : "—"}
            </span>
          </div>
        </div>

        {/* Coluna Direita: Hardware */}
        <div className="space-y-1.5 border-t sm:border-t-0 sm:border-l border-white/[0.05] pt-3 sm:pt-0 sm:pl-4">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400 inline-flex items-center gap-1.5">
              <Thermometer className="h-3.5 w-3.5 text-slate-500" />
              Temp
            </span>
            <span
              className={cn(
                "font-mono tabular-nums font-medium",
                isTempCritical
                  ? "text-rose-400 font-semibold"
                  : isTempHigh
                    ? "text-amber-300 font-semibold"
                    : "text-slate-200",
              )}
            >
              {client.temperature ? `${client.temperature.toFixed(1)}°C` : "—"}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400 inline-flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5 text-slate-500" />
              Tensão
            </span>
            <span className="font-mono tabular-nums text-slate-200">
              {client.voltage ? `${client.voltage.toFixed(2)} V` : "—"}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400 inline-flex items-center gap-1.5">
              <Gauge className="h-3.5 w-3.5 text-slate-500" />
              Bias
            </span>
            <span
              className={cn(
                "font-mono tabular-nums font-medium",
                isBiasCritical
                  ? "text-rose-400 font-semibold"
                  : isBiasWarning
                    ? "text-amber-300 font-semibold"
                    : "text-slate-200",
              )}
            >
              {client.biasCurrent ? `${client.biasCurrent.toFixed(1)} mA` : "—"}
            </span>
          </div>
        </div>
      </div>

      {/* Rodapé limpo: Serial discreto à esquerda + ações Rede e Relatório à direita */}
      <div className="px-4 py-2.5 border-t border-white/[0.05] bg-[#0B1120] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => copyToClipboard(client.serial, "Serial")}
            className="text-xs font-mono text-slate-400 hover:text-slate-200 transition-colors inline-flex items-center gap-1.5 truncate"
            title="Copiar número serial"
          >
            <span className="truncate">{client.serial || "Sem serial"}</span>
            {client.serial &&
              (isCopied === "Serial" ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              ) : (
                <Copy className="h-3 w-3 text-slate-500 shrink-0" />
              ))}
          </button>

          {cascadeLevel !== undefined && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-white/[0.06] text-slate-300 inline-flex items-center gap-1 shrink-0">
              <Layers className="h-3 w-3" /> N{cascadeLevel}
            </span>
          )}

          {isDefect && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger>
                  <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
                </TooltipTrigger>
                <TooltipContent className="bg-[#0B1120] text-rose-200 border border-rose-500/40 text-xs p-2 max-w-[220px]">
                  {defectReason || "Possível defeito físico detectado"}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-2.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-white/[0.07] gap-1.5 rounded-lg"
            onClick={copySummaryForOs}
            title="Copiar diagnóstico técnico de rede para equipe de estrutura"
          >
            {isCopied === "Diagnóstico de Rede" ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-slate-400" />
            )}
            <span>Rede</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 px-3 text-xs font-medium text-slate-200 border-white/[0.1] bg-[#111827] hover:bg-white/[0.08] hover:text-white gap-1.5 rounded-lg"
            onClick={() => setShowTelemetry(true)}
          >
            <FileText className="h-3.5 w-3.5 text-slate-400" />
            <span>Relatório</span>
          </Button>
        </div>
      </div>

      <TelemetryDialog
        open={showTelemetry}
        onOpenChange={setShowTelemetry}
        client={client}
        cascadeLevel={cascadeLevel}
        isDefect={isDefect}
        defectReason={defectReason}
      />

      <EditClientDialog
        open={showEdit}
        onOpenChange={setShowEdit}
        client={client}
        onSave={(updated) => onEdit?.(client, updated)}
      />
    </Card>
  );
}
