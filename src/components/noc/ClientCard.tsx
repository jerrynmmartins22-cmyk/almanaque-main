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
   MoreVertical,
   Layers
 } from "lucide-react";
 import type { ClientData } from "@/types/olt";
  import { StatusBadge, TierBadge } from "./StatusBadge";
  import { Badge } from "@/components/ui/badge";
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
import { OpticalPowerGauge } from "./OpticalPowerGauge";
 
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
   onReport,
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
     navigator.clipboard.writeText(text);
     setIsCopied(label);
     toast.success(`${label} copiado!`);
     setTimeout(() => setIsCopied(null), 2000);
   };
 
   const openMaps = () => {
     const address = `${client.street}, ${client.number}, ${client.neighborhood}`;
     window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`, '_blank');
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
 
   const getSignalLevel = (rx: number) => {
     if (rx === 0) return "offline";
    if (rx >= -22) return "excellent";
    if (rx >= -25.5) return "normal";
    if (rx >= -27) return "warning";
    return "critical";
   };
 
   const getTempLevel = (temp: number) => {
     if (temp === 0) return "offline";
     if (temp <= 45) return "good";
     if (temp <= 55) return "warning";
     return "critical";
   };
 
  const signalLevel = getSignalLevel(client.onuRxPower);
   const tempLevel = getTempLevel(client.temperature);
   
  const signalColors: Record<string, string> = {
    excellent: "text-emerald-300",
    normal: "text-cyan-300",
    warning: "text-amber-300",
    critical: "text-rose-300",
    offline: "text-slate-500"
  };
 
   const cascadeColors = [
     "bg-emerald-500/15 text-emerald-400",
     "bg-sky-500/15 text-sky-400",
     "bg-amber-500/15 text-amber-400",
     "bg-orange-500/15 text-orange-400",
     "bg-rose-500/15 text-rose-400",
     "bg-red-500/15 text-red-400"
   ];
 
   const getCascadeColor = (level?: number) => {
     if (level === undefined) return "";
     return cascadeColors[Math.min(level, 5)];
   };
 
 
   return (
     <Card className={cn(
       "relative overflow-hidden group transition-all duration-300 border-border bg-card/40 backdrop-blur-sm",
       isSelected ? "ring-2 ring-primary/50 border-primary/50 bg-primary/5" : "hover:border-primary/30 hover:bg-accent/20",
       "flex flex-col h-full"
     )}>
        {/* Selection Checkbox */}
        {onToggleSelect && (
          <div className={cn(
            "absolute top-4 left-4 z-20 transition-all duration-300",
            isSelected ? "scale-110 opacity-100" : "opacity-0 group-hover:opacity-100"
          )}>
            <Checkbox 
              checked={isSelected} 
              onCheckedChange={onToggleSelect}
              className="border-white/30 data-[state=checked]:bg-primary data-[state=checked]:border-primary"
            />
          </div>
        )}

       {/* Glow Effects */}
       <div className={cn(
         "absolute -top-12 -right-12 h-24 w-24 rounded-full blur-[40px] opacity-20 transition-colors duration-500",
         client.status === "ON LINE" ? "bg-emerald-500" : "bg-primary"
       )} />
       <div className="absolute -bottom-12 -left-12 h-24 w-24 rounded-full blur-[40px] opacity-10 bg-blue-500" />
 
       {/* Header */}
       <div className="p-4 pb-3 space-y-2 relative">
         <div className="flex justify-between items-start gap-2">
            <div className={cn("flex-1 min-w-0", onToggleSelect && "pl-8")}>
             <div className="flex items-center gap-2 mb-1">
               <h3 className="text-sm font-bold truncate tracking-tight">
                 {client.clientName || "Sem Nome - ONU Desconhecida"}
               </h3>
               <TierBadge tier={client.tier} />
                {client.serviceCode && (
                 <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted font-mono text-muted-foreground">
                   #{client.serviceCode}
                 </span>
               )}
             </div>
             <div className="flex items-center gap-2">
               <button 
                 onClick={() => copyToClipboard(client.ppoe, "PPPoE")}
                 className="text-[11px] font-mono text-muted-foreground hover:text-primary transition-colors flex items-center gap-1 group/ppoe"
               >
                 {client.ppoe || "—"}
                 {isCopied === "PPPoE" ? <CheckCircle2 className="h-3 w-3 text-emerald-400" /> : <Copy className="h-2.5 w-2.5 opacity-80 sm:opacity-0 sm:group-hover/ppoe:opacity-100" />}
               </button>
               {client.ppoeMatch?.wasAdjusted && (
                 <TooltipProvider>
                   <Tooltip>
                     <TooltipTrigger>
                       <AlertTriangle className="h-3 w-3 text-[color:var(--status-warning)]" />
                     </TooltipTrigger>
                     <TooltipContent className="text-[10px] bg-amber-500 text-black border-none font-bold">
                       Match Fuzzy: {Math.round(client.ppoeMatch.similarity * 100)}%
                     </TooltipContent>
                   </Tooltip>
                 </TooltipProvider>
               )}
             </div>
           </div>
           <div className="flex flex-col items-end gap-1.5">
             <StatusBadge status={client.status} />
             <div className="text-[9px] font-mono text-muted-foreground uppercase tracking-widest flex flex-col items-end">
               <span>{client.oltInfo?.name || "OLT"}</span>
               <span>S{client.oltInfo?.slot}/P{client.oltInfo?.pon}</span>
             </div>
           </div>
         </div>
 
         {/* Actions Hover */}
         {!readOnly && (
           <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
              <Button variant="ghost" size="icon" className="h-7 w-7 rounded-full bg-background/80" onClick={() => setShowEdit(true)}>
               <Edit2 className="h-3 w-3" />
             </Button>
             <Button variant="ghost" size="icon" className="h-7 w-7 rounded-full bg-background/80" onClick={() => onMigrate?.(client)}>
               <RefreshCw className="h-3 w-3" />
             </Button>
           </div>
         )}
       </div>
 
       {/* Address */}
       {(client.street || client.neighborhood) && (
         <div className="px-4 py-2 bg-muted/30 border-y border-border/40 relative group/addr">
           <div className="flex items-start gap-2 pr-6">
             <MapPin className="h-3 w-3 text-muted-foreground mt-0.5 shrink-0" />
             <div className="min-w-0">
               <p className="text-[11px] leading-tight font-medium">
                 {client.street}{client.number ? `, ${client.number}` : ""}
               </p>
               {client.reference && (
                 <p className="text-[10px] text-muted-foreground italic truncate mt-0.5">
                   {client.reference}
                 </p>
               )}
               {client.neighborhood && (
                 <p className="text-[9px] uppercase tracking-wider text-muted-foreground/70 font-mono mt-0.5">
                   {client.neighborhood}
                 </p>
               )}
             </div>
           </div>
           <div className="absolute right-2 top-1/2 -translate-y-1/2 flex gap-1 opacity-100 sm:opacity-0 sm:group-hover/addr:opacity-100 transition-opacity">
             <Button variant="ghost" size="icon" className="h-7 w-7" onClick={openMaps}>
               <ExternalLink className="h-3 w-3" />
             </Button>
             <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => copyToClipboard(`${client.street}, ${client.number}, ${client.neighborhood}`, "Endereço")}>
               <Copy className="h-3 w-3" />
             </Button>
           </div>
         </div>
       )}
 
       {/* Metrics Grid */}
       <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5 flex-1 items-center bg-slate-950/40">
         <div className="space-y-1.5 flex flex-col justify-center">
           <div className="flex justify-between items-center text-xs uppercase tracking-wider text-slate-300 font-mono">
             <span>Potência RX</span>
             <span className="text-[11px] text-slate-300">GPON B+</span>
           </div>
           <div className="flex justify-start">
             <OpticalPowerGauge
               rxPower={client.onuRxPower || client.oltReceivePower || 0}
               status={client.status}
               showGaugeBar={true}
               size="sm"
             />
           </div>
           <div className="flex items-center gap-1.5 mt-1">
             <div className={cn("h-2 w-2 rounded-full", 
               client.status === "ON LINE" ? "bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.8)]" : "bg-slate-600"
             )} />
             <span className="text-xs text-slate-300 font-mono">
               TX: {client.onuTxPower ? `${client.onuTxPower.toFixed(2)} dBm` : "—"}
             </span>
           </div>
         </div>
 
         <div className="space-y-2 border-t sm:border-t-0 sm:border-l border-border/50 pt-2 sm:pt-0 sm:pl-3">
           <div className="flex items-center justify-between text-xs">
             <div className="flex items-center gap-1.5">
               <Thermometer className="h-3.5 w-3.5 text-slate-400" />
               <span className="text-slate-300 uppercase font-mono">Temp</span>
             </div>
             <span className={cn("font-mono font-semibold", 
               tempLevel === "good" ? "text-emerald-400" : tempLevel === "warning" ? "text-amber-400" : "text-rose-400"
             )}>
               {client.temperature ? `${client.temperature.toFixed(1)}°C` : "—"}
             </span>
           </div>
           <div className="flex items-center justify-between text-xs">
             <div className="flex items-center gap-1.5">
               <Zap className="h-3.5 w-3.5 text-slate-400" />
               <span className="text-slate-300 uppercase font-mono">Tensão</span>
             </div>
             <span className="font-mono text-slate-200">
               {client.voltage ? `${client.voltage.toFixed(2)}V` : "—"}
             </span>
           </div>
           <div className="flex items-center justify-between text-xs">
             <div className="flex items-center gap-1.5">
               <Gauge className="h-3.5 w-3.5 text-slate-400" />
               <span className="text-slate-300 uppercase font-mono">Bias</span>
             </div>
             <span className={cn("font-mono font-semibold",
               client.biasCurrent > 22 ? "text-rose-400" : 
               client.biasCurrent > 16 ? "text-amber-400" : 
               client.biasCurrent > 0 ? "text-emerald-400" : "text-slate-400"
             )}>
               {client.biasCurrent ? `${client.biasCurrent.toFixed(1)} mA` : "—"}
             </span>
           </div>
         </div>
       </div>
 
       {/* Footer */}
       <div className="px-4 py-3 bg-slate-950/80 border-t border-border/50 flex items-center justify-between gap-2">
         <div className="flex items-center gap-2">
           <span className="text-xs font-bold bg-slate-800 border border-slate-700 px-2 py-0.5 rounded text-white font-mono">
             ONU #{client.onuNumber || "?"}
           </span>
           {cascadeLevel !== undefined && (
             <span className={cn("text-[11px] px-2 py-0.5 rounded font-bold uppercase tracking-wider flex items-center gap-1", getCascadeColor(cascadeLevel))}>
               <Layers className="h-3 w-3" /> N{cascadeLevel}
             </span>
           )}
           {isDefect && (
             <TooltipProvider>
               <Tooltip>
                 <TooltipTrigger>
                   <div className="animate-bounce">
                     <AlertTriangle className="h-4 w-4 text-rose-500 fill-rose-500/20" />
                   </div>
                 </TooltipTrigger>
                 <TooltipContent className="bg-rose-600 text-white border-none text-xs p-2 max-w-[200px]">
                   {defectReason || "Possível defeito físico detectado"}
                 </TooltipContent>
               </Tooltip>
             </TooltipProvider>
           )}
         </div>
         <div className="flex items-center gap-1.5">
           <button 
             onClick={() => copyToClipboard(client.serial, "Serial")}
             className="text-xs font-mono text-slate-300 hover:text-white transition-colors truncate max-w-[80px] hidden sm:inline"
             title="Clique para copiar Serial"
           >
             {client.serial || "—"}
           </button>
           <Button
             variant="outline"
             size="sm"
             className="h-9 text-xs px-2.5 gap-1 text-sky-400 border-sky-500/40 hover:bg-sky-950/40 font-bold rounded-xl"
             onClick={copySummaryForOs}
             title="Copiar diagnóstico técnico de rede para equipe de estrutura"
           >
             {isCopied === "Diagnóstico de Rede" ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
             <span>Rede</span>
           </Button>
           <Button 
             variant="outline" 
             size="sm" 
             className="h-9 text-xs px-3 gap-1.5 text-emerald-400 border-emerald-500/40 hover:bg-emerald-950/40 font-bold rounded-xl"
             onClick={() => setShowTelemetry(true)}
           >
             <FileText className="h-3.5 w-3.5" /> Relatório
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