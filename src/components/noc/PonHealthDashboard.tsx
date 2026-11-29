 import React, { useMemo } from "react";
 import { Card } from "@/components/ui/card";
 import { Progress } from "@/components/ui/progress";
 import { Badge } from "@/components/ui/badge";
 import { ScrollArea } from "@/components/ui/scroll-area";
 import { 
   Activity,
   Zap,
   ShieldCheck,
   AlertTriangle,
   Thermometer,
   Waves,
   Info,
   Trophy,
   Target,
   Cpu,
   Radio
 } from "lucide-react";
 import { cn } from "@/lib/utils";
 import type { ClientData, Tier } from "@/types/olt";
 import type { PonHealthSummary } from "@/utils/pon-analyzer";
 import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
 
 interface Props {
   clients: ClientData[];
   summary: PonHealthSummary;
 }
 
 export function PonHealthDashboard({ clients, summary }: Props) {
   const tiers: Tier[] = ["S", "A", "B", "C", "D"];

    const getOnuRxStatus = (value: number) => {
      if (value >= -22) return { label: "Excelente", color: "cyan", bg: "bg-cyan-500/20 text-cyan-400 border-cyan-500/50" };
      if (value >= -25) return { label: "Boa", color: "blue", bg: "bg-blue-500/20 text-blue-400 border-blue-500/50" };
      if (value >= -27) return { label: "Atenção", color: "amber", bg: "bg-amber-500/20 text-amber-400 border-amber-500/50" };
      return { label: "Crítico", color: "rose", bg: "bg-rose-500/20 text-rose-400 border-rose-500/50" };
    };

    const onuRxStatus = getOnuRxStatus(summary.avgOnuRx);

    const sortedRankingClients = useMemo(() => {
      return [...clients].sort((a, b) => {
        const aCritical = a.onuRxPower < -27;
        const bCritical = b.onuRxPower < -27;
        
        if (aCritical && !bCritical) return -1;
        if (!aCritical && bCritical) return 1;
        
        return b.score - a.score;
      });
    }, [clients]);

   const tierColors: Record<Tier, string> = {
     S: "from-cyan-400 to-blue-500 shadow-cyan-500/20",
     A: "from-emerald-400 to-green-500 shadow-green-500/20",
     B: "from-blue-400 to-indigo-500 shadow-blue-500/20",
     C: "from-orange-400 to-amber-500 shadow-orange-500/20",
     D: "from-rose-400 to-red-500 shadow-red-500/20",
   };
 
   const tierLabels: Record<Tier, string> = {
     S: "Premium",
     A: "Excelente",
     B: "Boa",
     C: "Atenção",
     D: "Crítica",
   };
 
   return (
     <div className="space-y-6 animate-in fade-in duration-700">
       {/* Summary Header */}
        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 md:gap-4">
         <MetricCard 
           label="Saúde Geral" 
           value={`${Math.round(((summary.excellentCount + summary.goodCount) / summary.totalClients) * 100) || 0}%`} 
           icon={<Activity className="w-4 h-4" />}
           subtext="Dispositivos estáveis"
           color="cyan"
         />
         <MetricCard 
           label="Média OLT RX" 
           value={`${summary.avgOltRx.toFixed(1)} dBm`} 
           icon={<Zap className="w-4 h-4 text-blue-400" />}
           subtext="Recepção OLT"
           color="blue"
         />
         <MetricCard
           label="Média ONU RX"
           value={`${summary.avgOnuRx.toFixed(1)} dBm`}
           icon={<Radio className="w-4 h-4 text-cyan-400" />}
           subtext="Recepção ONU"
           color={onuRxStatus.color}
           status={onuRxStatus.label}
         />
         <MetricCard 
           label="Média Bias" 
           value={`${summary.avgBias.toFixed(1)} mA`} 
           icon={<Waves className="w-4 h-4" />}
           subtext="Corrente do laser"
           color="indigo"
         />
         <MetricCard 
           label="Temperatura Média" 
           value={`${summary.avgTemp.toFixed(1)}°C`} 
           icon={<Thermometer className="w-4 h-4" />}
           subtext="Aquecimento ONUs"
           color="amber"
         />
       </div>
 
       <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
         {/* Heatmap & Ranking */}
            <div className="lg:col-span-8 space-y-4 md:space-y-6">
              <Card className="p-4 md:p-6 relative overflow-hidden group">
               <div className="absolute inset-0 bg-gradient-to-br from-blue-600/10 to-transparent opacity-40" />
             <div className="relative z-10">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 md:mb-6 gap-3">
                  <h3 className="text-xs md:text-sm font-mono font-bold tracking-widest text-cyan-400 flex items-center gap-2">
                   <Target className="w-4 h-4" /> HEATMAP DA PON
                 </h3>
                  <div className="flex flex-wrap gap-2">
                   {tiers.map(t => (
                     <div key={t} className="flex items-center gap-1">
                       <div className={cn("w-2 h-2 rounded-full bg-gradient-to-br", tierColors[t])} />
                       <span className="text-[10px] text-muted-foreground uppercase">{t}</span>
                     </div>
                   ))}
                 </div>
               </div>
               
               <div className="grid grid-cols-8 sm:grid-cols-10 md:grid-cols-12 gap-2">
                 <TooltipProvider>
                   {clients.map((c) => (
                     <Tooltip key={c.id}>
                       <TooltipTrigger asChild>
                         <div 
                           className={cn(
                             "aspect-square rounded-md flex items-center justify-center text-[10px] font-mono font-bold cursor-pointer transition-all hover:scale-110 hover:shadow-lg relative group/item",
                             "bg-gradient-to-br border border-white/10",
                             tierColors[c.tier || "D"]
                           )}
                         >
                           {c.onuNumber}
                           {c.tier === "S" && (
                             <div className="absolute -inset-0.5 bg-cyan-400/20 blur opacity-0 group-hover/item:opacity-100 rounded-md transition-opacity" />
                           )}
                         </div>
                       </TooltipTrigger>
                       <TooltipContent className="p-0 border-none">
                         <div className="bg-slate-900 border border-white/10 p-3 rounded-lg shadow-2xl max-w-[200px]">
                           <div className="font-bold text-xs mb-1 truncate">{c.clientName || "ONU " + c.onuNumber}</div>
                           <div className="grid grid-cols-2 gap-1 text-[10px] font-mono">
                             <div className="text-muted-foreground">Score:</div>
                             <div className="text-right text-cyan-400">{c.score}</div>
                             <div className="text-muted-foreground">OLT RX:</div>
                             <div className="text-right">{c.oltReceivePower} dBm</div>
                             <div className="text-muted-foreground">ONU RX:</div>
                             <div className="text-right">{c.onuRxPower} dBm</div>
                           </div>
                         </div>
                       </TooltipContent>
                     </Tooltip>
                   ))}
                 </TooltipProvider>
               </div>
             </div>
           </Card>
 
           <Card className="bg-black/40 border-white/5 backdrop-blur-xl">
             <div className="p-4 border-b border-white/5 flex items-center justify-between">
               <h3 className="text-xs font-mono font-bold flex items-center gap-2">
                 <Trophy className="w-3.5 h-3.5 text-amber-400" /> RANKING DE QUALIDADE
               </h3>
             </div>
              <ScrollArea className="h-[460px]">
                <div className="divide-y divide-white/5">
                  {sortedRankingClients.map((c, i) => {
                    const status = getOnuRxStatus(c.onuRxPower);
                    const isCritical = status.label === "Crítico";
                    return (
                      <div 
                        key={c.id} 
                        className={cn(
                          "p-3 flex items-center gap-4 hover:bg-white/5 transition-colors group relative",
                          isCritical && "bg-rose-500/10 border-l-2 border-l-rose-500 animate-pulse-subtle"
                        )}
                      >
                        <div className={cn(
                          "text-[10px] font-mono text-muted-foreground w-6 text-center",
                          isCritical && "text-rose-400 font-bold"
                        )}>
                          {i + 1}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                             <div className="flex flex-col min-w-0">
                               <span className={cn("text-xs font-medium truncate", isCritical && "text-rose-100")}>
                                 {c.clientName || "ONU " + c.onuNumber}
                               </span>
                               {(c.street || c.neighborhood) && (
                                 <span className="text-[9px] text-muted-foreground truncate opacity-70">
                                   {[c.street, c.number, c.neighborhood].filter(Boolean).join(", ")}
                                 </span>
                               )}
                             </div>
                            <Badge variant="outline" className={cn("text-[8px] h-4 border-none bg-gradient-to-br", tierColors[c.tier || "D"])}>
                              TIER {c.tier}
                            </Badge>
                            <Badge variant="outline" className={cn("text-[8px] h-4 border font-mono uppercase", status.bg)}>
                              {status.label}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-3 mt-1 text-[10px] font-mono text-muted-foreground">
                            <span>ONU {c.onuNumber}</span>
                            <span className="flex items-center gap-0.5"><Zap className="w-2.5 h-2.5" /> {c.oltReceivePower}</span>
                            <span className={cn("flex items-center gap-0.5", isCritical && "text-rose-400 font-bold")}>
                              <Radio className="w-2.5 h-2.5" /> {c.onuRxPower} dBm
                            </span>
                            <span className="flex items-center gap-0.5"><Thermometer className="w-2.5 h-2.5" /> {c.temperature}°</span>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className={cn("text-sm font-mono font-bold", isCritical ? "text-rose-500" : "text-cyan-400")}>
                            {c.score}
                          </div>
                          <div className="text-[9px] text-muted-foreground uppercase">Score</div>
                        </div>
                      </div>
                    );
                  })}
               </div>
             </ScrollArea>
           </Card>
         </div>
 
         {/* Health Panel & Alerts */}
         <div className="lg:col-span-4 space-y-6">
           <Card className="p-6 bg-gradient-to-br from-indigo-900/40 to-black/60 border-indigo-500/20 backdrop-blur-xl">
             <h3 className="text-sm font-mono font-bold text-indigo-400 mb-4 flex items-center gap-2">
               <ShieldCheck className="w-4 h-4" /> PAINEL DE SAÚDE
             </h3>
             <div className="space-y-4">
               <TierStat label="TIER S · Premium" count={summary.excellentCount} total={summary.totalClients} color="cyan" />
               <TierStat label="TIER A · Excelente" count={summary.goodCount} total={summary.totalClients} color="green" />
               <TierStat label="TIER B · Boa" count={0} total={summary.totalClients} color="blue" />
               <TierStat label="TIER C · Atenção" count={summary.warningCount} total={summary.totalClients} color="amber" />
               <TierStat label="TIER D · Crítica" count={summary.criticalCount} total={summary.totalClients} color="rose" />
             </div>
           </Card>
 
           <Card className="p-6 bg-black/40 border-rose-500/20 backdrop-blur-xl">
             <h3 className="text-sm font-mono font-bold text-rose-400 mb-4 flex items-center gap-2">
               <AlertTriangle className="w-4 h-4" /> ANOMALIAS DETECTADAS
             </h3>
             <ScrollArea className="h-[300px] pr-4">
               <div className="space-y-3">
                 {clients.flatMap(c => c.diagnostics || []).length === 0 && (
                   <div className="text-[10px] text-muted-foreground font-mono text-center py-8">
                     Nenhuma anomalia crítica detectada na PON.
                   </div>
                 )}
                 {clients.map(c => (
                   (c.diagnostics || []).map((d, di) => (
                     <div key={`${c.id}-${di}`} className="flex gap-3 items-start group">
                       <div className={cn(
                         "w-1 h-10 rounded-full mt-1 shrink-0",
                         d.type === "error" ? "bg-rose-500" : "bg-amber-500"
                       )} />
                       <div>
                         <div className="flex items-center gap-2">
                           <span className="text-[10px] font-bold uppercase text-white/90">{d.message}</span>
                           <span className="text-[8px] font-mono text-muted-foreground bg-white/5 px-1 rounded">ONU {c.onuNumber}</span>
                         </div>
                         <p className="text-[10px] text-muted-foreground mt-0.5 line-clamp-2">{d.description}</p>
                       </div>
                     </div>
                   ))
                 ))}
               </div>
             </ScrollArea>
           </Card>
 
           <div className="p-4 rounded-xl border border-blue-500/10 bg-blue-500/5 flex items-start gap-3">
             <Cpu className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
             <div>
               <h4 className="text-[11px] font-bold text-blue-300 uppercase tracking-tight">Inteligência NOC</h4>
               <p className="text-[10px] text-blue-400/80 mt-1 leading-relaxed">
                 O sistema detectou que a PON opera com {summary.avgTemp.toFixed(1)}°C médios, {summary.offlineCount > 0 ? `com ${summary.offlineCount} dispositivos offline.` : "sem falhas críticas de energia."}
               </p>
             </div>
           </div>
         </div>
       </div>
     </div>
   );
 }
 
  function MetricCard({ label, value, icon, subtext, color, status }: { label: string; value: string; icon: React.ReactNode; subtext: string; color: string; status?: string }) {
    const colorClasses: Record<string, string> = {
       cyan: "text-cyan-100 border-cyan-500/30",
       blue: "text-blue-100 border-blue-500/30",
       indigo: "text-indigo-100 border-indigo-500/30",
       amber: "text-amber-100 border-amber-500/30",
       green: "text-emerald-100 border-emerald-500/30",
       rose: "text-rose-100 border-rose-500/30",
     };
 
    const badgeColors: Record<string, string> = {
      cyan: "bg-cyan-500/20 text-cyan-400 border-cyan-500/50",
      blue: "bg-blue-500/20 text-blue-400 border-blue-500/50",
      amber: "bg-amber-500/20 text-amber-400 border-amber-500/50",
      green: "bg-emerald-500/20 text-emerald-400 border-emerald-500/50",
      rose: "bg-rose-500/20 text-rose-400 border-rose-500/50",
    };

    return (
      <Card className={cn("p-3 md:p-4 relative overflow-hidden group hover:scale-[1.02] transition-transform duration-300", colorClasses[color])}>
        <div className="absolute inset-0 bg-gradient-to-tr from-blue-900/10 via-transparent to-white/5 opacity-50" />
        <div className="flex justify-between items-start mb-2 md:mb-3 relative z-10">
          <div className="p-1.5 md:p-2 rounded-xl bg-blue-950/40 border border-white/5 shadow-inner [&>svg]:w-3.5 [&>svg]:h-3.5 md:[&>svg]:w-4 md:[&>svg]:h-4">
            {icon}
          </div>
          {status ? (
            <Badge variant="outline" className={cn("text-[7px] px-1 h-3.5 border font-mono uppercase", badgeColors[color])}>
              {status}
            </Badge>
          ) : (
            <span className="text-[8px] font-mono uppercase opacity-50">Live</span>
          )}
       </div>
        <div className="relative z-10">
          <div className="text-base md:text-lg font-mono font-bold tracking-tighter">{value}</div>
          <div className="text-[9px] md:text-[10px] font-medium opacity-90">{label}</div>
          <div className="hidden xs:block text-[8px] opacity-50 font-mono mt-1">{subtext}</div>
        </div>
        <div className="absolute -right-4 -bottom-4 w-12 h-12 md:w-16 md:h-16 opacity-10 rotate-12">
          {icon}
        </div>
      </Card>
    );
  }
 
 function TierStat({ label, count, total, color }: { label: string; count: number; total: number; color: string }) {
   const progress = (count / total) * 100 || 0;
   
   const colorClasses: Record<string, string> = {
     cyan: "bg-cyan-500",
     green: "bg-emerald-500",
     blue: "bg-blue-500",
     amber: "bg-amber-500",
     rose: "bg-rose-500",
   };
 
   return (
     <div className="space-y-1.5">
       <div className="flex justify-between items-end text-[10px] font-mono">
         <span className="text-white/70 uppercase">{label}</span>
         <span className="text-white font-bold">{count}</span>
       </div>
       <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
         <div 
           className={cn("h-full transition-all duration-1000", colorClasses[color])} 
           style={{ width: `${progress}%` }}
         />
       </div>
     </div>
   );
 }