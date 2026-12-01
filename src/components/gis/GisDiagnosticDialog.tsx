import React, { useState, useMemo } from "react";
import type { Analysis } from "@/types/olt";
import type { PonGisDiagnostic, PendingClientGis } from "@/types/gis";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  MapPin,
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  RefreshCw,
  ExternalLink,
  Building2,
  Search,
  Sparkles,
  Info,
  Compass,
} from "lucide-react";
import { toast } from "sonner";
import { geocodeSingleClient, setClientManualGps } from "@/services/geocodingService";
import { isAuthenticated } from "@/lib/auth";

interface GisDiagnosticDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  diagnostic: PonGisDiagnostic;
  analysis: Analysis;
  cityName?: string;
  onAnalysisUpdated?: (updated: Analysis) => void;
  onStartBatchGeocode?: () => void;
  isBatchRunning?: boolean;
}

export function GisDiagnosticDialog({
  open,
  onOpenChange,
  diagnostic,
  analysis,
  cityName,
  onAnalysisUpdated,
  onStartBatchGeocode,
  isBatchRunning,
}: GisDiagnosticDialogProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [reasonFilter, setReasonFilter] = useState<string>("ALL");
  const [loadingClientId, setLoadingClientId] = useState<string | null>(null);

  // Filtra clientes pendentes
  const filteredPending = useMemo(() => {
    return diagnostic.pendingClients.filter((item) => {
      // Filtro de motivo
      if (reasonFilter !== "ALL" && item.reasonCode !== reasonFilter) {
        return false;
      }

      // Filtro de texto de busca
      if (searchTerm.trim().length > 0) {
        const q = searchTerm.toLowerCase();
        const c = item.client;
        const matchesName = (c.clientName || "").toLowerCase().includes(q);
        const matchesPpoe = (c.ppoe || "").toLowerCase().includes(q);
        const matchesOnu = (c.onuNumber ? c.onuNumber.toString() : "").includes(q);
        const matchesStreet = (item.originalAddress || "").toLowerCase().includes(q);
        const matchesNorm = (item.normalizedStreet || "").toLowerCase().includes(q);
        return matchesName || matchesPpoe || matchesOnu || matchesStreet || matchesNorm;
      }

      return true;
    });
  }, [diagnostic.pendingClients, reasonFilter, searchTerm]);

  // Ação: Geocodificar cliente individual
  const handleGeocodeSingle = async (clientId: string) => {
    setLoadingClientId(clientId);
    try {
      const res = await geocodeSingleClient(analysis, clientId, cityName);
      if (res.success) {
        toast.success(res.message);
        if (onAnalysisUpdated) {
          onAnalysisUpdated(res.updatedAnalysis);
        }
      } else {
        toast.error(res.message);
      }
    } catch {
      toast.error("Erro inesperado ao consultar bases cartográficas.");
    } finally {
      setLoadingClientId(null);
    }
  };

  // Ação: Gravar Coordenada com GPS do Técnico
  const handleRecordTechnicianGps = (clientId: string, clientName?: string) => {
    if (!navigator.geolocation) {
      toast.error("Geolocalização não suportada neste navegador.");
      return;
    }

    toast.info("Capturando GPS de alta precisão do dispositivo...");

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const accuracy = Math.round(pos.coords.accuracy);

          const updated = await setClientManualGps(analysis, clientId, lat, lng, cityName);
          const signedIn = await isAuthenticated();
          if (signedIn) {
            toast.success(`GPS gravado para ${clientName || "cliente"}! (Precisão: ±${accuracy}m)`);
          } else {
            toast.warning(
              `GPS aplicado só neste aparelho (±${accuracy}m). Entre com sua conta para gravar no servidor.`,
            );
          }
          if (onAnalysisUpdated) {
            onAnalysisUpdated(updated);
          }
        } catch {
          toast.error("Falha ao salvar coordenada do GPS.");
        }
      },
      (err) => {
        let msg = "Não foi possível obter o GPS.";
        if (err.code === 1) msg = "Permissão de localização negada pelo técnico.";
        else if (err.code === 2) msg = "Sinal de GPS indisponível.";
        else if (err.code === 3) msg = "Tempo limite para captura de GPS excedido.";
        toast.error(msg);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  };

  // Ação: Abrir no Google Maps para verificação visual
  const handleOpenGoogleMaps = (item: PendingClientGis) => {
    const query = item.suggestedVariants[0] || `${item.normalizedStreet}, ${cityName || ""}`;
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
    window.open(url, "_blank");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] sm:max-w-4xl max-h-[92dvh] flex flex-col p-0 gap-0 bg-slate-950 border-slate-800 text-white shadow-2xl overflow-hidden">
        {/* CABEÇALHO */}
        <DialogHeader className="p-3.5 sm:p-5 border-b border-slate-800 bg-slate-900/80 shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-3 pr-6 sm:pr-8">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <div className="h-8 w-8 rounded-lg bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
                  <Compass className="h-4 w-4" />
                </div>
                <DialogTitle className="text-sm sm:text-lg font-bold text-white flex items-center gap-2 flex-wrap text-left">
                  <span>Diagnóstico GIS & Auditoria</span>
                  <Badge
                    variant="outline"
                    className="border-sky-500/30 text-sky-400 text-[10px] sm:text-xs"
                  >
                    PON: {analysis.name}
                  </Badge>
                </DialogTitle>
              </div>
              <DialogDescription className="text-[11px] sm:text-xs text-slate-400 text-left">
                Auditoria de compatibilidade entre cadastros comerciais (ERP/Topsapp) e bases
                cartográficas (OSM/Google).
              </DialogDescription>
            </div>

            {onStartBatchGeocode && diagnostic.pendingCount > 0 && (
              <Button
                onClick={onStartBatchGeocode}
                disabled={isBatchRunning}
                size="sm"
                className="h-9 sm:h-8 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shrink-0 flex items-center justify-center gap-1.5 w-full sm:w-auto"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isBatchRunning ? "animate-spin" : ""}`} />
                {isBatchRunning
                  ? "Localizando..."
                  : `Localizar ${diagnostic.pendingCount} Pendentes`}
              </Button>
            )}
          </div>
        </DialogHeader>

        {/* METRICAS DE COBERTURA & KPI CARDS */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 sm:p-4 bg-slate-900/40 border-b border-slate-800/80 text-xs">
          <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800">
            <div className="text-slate-400 flex items-center gap-1.5 font-medium mb-1">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              Localizados no Mapa
            </div>
            <div className="text-lg font-extrabold text-white">
              {diagnostic.geolocatedCount}{" "}
              <span className="text-xs text-slate-400 font-normal">
                / {diagnostic.totalClients}
              </span>
            </div>
            <div className="text-[11px] text-emerald-400 font-semibold mt-0.5">
              {diagnostic.coveragePercent}% de cobertura da PON
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800">
            <div className="text-slate-400 flex items-center gap-1.5 font-medium mb-1">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
              Clientes Pendentes
            </div>
            <div className="text-lg font-extrabold text-amber-300">{diagnostic.pendingCount}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Aguardam normalização ou GPS</div>
          </div>

          <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800">
            <div className="text-slate-400 flex items-center gap-1.5 font-medium mb-1">
              <MapPin className="h-3.5 w-3.5 text-sky-400" />
              Precisão Cadastral
            </div>
            <div className="text-sm font-bold text-white">
              {diagnostic.exactMatchesCount}{" "}
              <span className="text-xs font-normal text-slate-400">exatos</span>
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {diagnostic.approximateMatchesCount} aproximados na via
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800">
            <div className="text-slate-400 flex items-center gap-1.5 font-medium mb-1">
              <Building2 className="h-3.5 w-3.5 text-purple-400" />
              Prédios / Condomínios
            </div>
            <div className="text-lg font-extrabold text-purple-300">
              {diagnostic.buildingGroups.length}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Locais com números repetidos</div>
          </div>
        </div>

        {/* EXPLICAÇÃO TÉCNICA DO DIAGNÓSTICO */}
        {diagnostic.pendingCount > 0 && (
          <div className="mx-3 sm:mx-4 mt-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200/90 flex items-start gap-2.5">
            <Info className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-amber-300">
                Por que estes clientes não apareciam no mapa?
              </p>
              <p className="text-[11px] leading-relaxed text-amber-200/80">
                A divergência ocorre quando o ERP cadastra abreviações (ex: <i>"R."</i>,{" "}
                <i>"Ver."</i>, <i>"Dr."</i>), sufixos truncados ou números prediais ainda não
                indexados nas bases cartográficas públicas. O motor inteligente agora gera
                automaticamente até 4 variantes de busca, aplica similaridade fonética Jaro-Winkler
                e permite gravar a posição real via GPS do técnico em campo.
              </p>
            </div>
          </div>
        )}

        {/* CONTEÚDO DAS ABAS */}
        <div className="flex-1 min-h-0 flex flex-col p-3 sm:p-4">
          <Tabs defaultValue="pending" className="flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
              <TabsList className="bg-slate-900 border border-slate-800">
                <TabsTrigger value="pending" className="text-xs data-[state=active]:bg-slate-800">
                  Clientes Pendentes ({diagnostic.pendingCount})
                </TabsTrigger>
                <TabsTrigger value="buildings" className="text-xs data-[state=active]:bg-slate-800">
                  Prédios / Condomínios ({diagnostic.buildingGroups.length})
                </TabsTrigger>
              </TabsList>

              {/* FILTROS E BUSCA */}
              <div className="flex items-center gap-2 flex-1 sm:flex-initial min-w-[200px]">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
                  <Input
                    placeholder="Filtrar por nome, rua, login..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="h-8 pl-8 text-xs bg-slate-900 border-slate-800 text-white rounded-lg"
                  />
                </div>
                <select
                  value={reasonFilter}
                  onChange={(e) => setReasonFilter(e.target.value)}
                  className="h-8 px-2 text-xs bg-slate-900 border border-slate-800 text-slate-300 rounded-lg outline-none cursor-pointer"
                >
                  <option value="ALL">Todos os motivos</option>
                  <option value="PENDING_GEOCODE">Aguardando busca</option>
                  <option value="NOT_FOUND_IN_MAP">Não achado no mapa</option>
                  <option value="MISSING_ADDRESS">Endereço incompleto</option>
                  <option value="INVALID_COORDINATES">Coordenadas inválidas</option>
                </select>
              </div>
            </div>

            {/* ABA 1: CLIENTES PENDENTES */}
            <TabsContent value="pending" className="flex-1 min-h-0 m-0 flex flex-col">
              <div className="flex-1 min-h-0 overflow-y-auto pr-1 sm:pr-2">
                {filteredPending.length === 0 ? (
                  <div className="p-8 text-center text-slate-500 text-xs">
                    {diagnostic.pendingCount === 0 ? (
                      <div className="flex flex-col items-center gap-2">
                        <CheckCircle2 className="h-8 w-8 text-emerald-400" />
                        <span className="font-semibold text-slate-300">
                          100% da PON georreferenciada!
                        </span>
                        <span>Todos os clientes possuem coordenadas válidas no mapa.</span>
                      </div>
                    ) : (
                      "Nenhum cliente pendente corresponde aos filtros aplicados."
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredPending.map((item) => {
                      const c = item.client;
                      const isLoading = loadingClientId === item.clientId;

                      return (
                        <div
                          key={item.clientId}
                          className="p-3 rounded-xl bg-slate-900/80 border border-slate-800/90 hover:border-slate-700/80 transition-colors space-y-2"
                        >
                          {/* LINHA 1: CABEÇALHO DO CLIENTE */}
                          <div className="flex items-start justify-between gap-2 flex-wrap">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-xs sm:text-sm text-white truncate">
                                  {c.clientName || "Cliente Sem Nome"}
                                </span>
                                <Badge
                                  variant="outline"
                                  className="text-[10px] bg-slate-800 text-slate-300 border-slate-700"
                                >
                                  ONU #{c.onuNumber || "?"}
                                </Badge>
                                {c.ppoe && (
                                  <span className="text-[11px] font-mono text-slate-400">
                                    {c.ppoe}
                                  </span>
                                )}
                                {item.isLikelyBuilding && (
                                  <Badge className="text-[10px] bg-purple-500/20 text-purple-300 border border-purple-500/30 flex items-center gap-1">
                                    <Building2 className="h-3 w-3" />
                                    Prédio ({item.buildingGroupCount} assinantes no nº {item.number}
                                    )
                                  </Badge>
                                )}
                              </div>
                            </div>

                            {/* BADGE DE MOTIVO */}
                            <Badge
                              variant="outline"
                              className={`text-[10px] shrink-0 font-medium ${
                                item.reasonCode === "MISSING_ADDRESS"
                                  ? "border-red-500/30 text-red-400 bg-red-500/10"
                                  : item.reasonCode === "NOT_FOUND_IN_MAP"
                                    ? "border-amber-500/30 text-amber-400 bg-amber-500/10"
                                    : "border-sky-500/30 text-sky-400 bg-sky-500/10"
                              }`}
                            >
                              {item.reasonCode === "MISSING_ADDRESS" && "Endereço Incompleto"}
                              {item.reasonCode === "NOT_FOUND_IN_MAP" && "Não Localizado na Base"}
                              {item.reasonCode === "PENDING_GEOCODE" && "Aguardando Geocodificação"}
                              {item.reasonCode === "INVALID_COORDINATES" && "Coordenadas Inválidas"}
                            </Badge>
                          </div>

                          {/* LINHA 2: ENDEREÇOS (ORIGINAL VS NORMALIZADO) */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
                            <div className="p-2 rounded-lg bg-slate-950/60 border border-slate-800/80">
                              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                                Cadastro Original (ERP Topsapp)
                              </span>
                              <span className="text-slate-300 font-mono text-[11px] break-words">
                                {item.originalAddress || "Não informado"}
                              </span>
                            </div>

                            <div className="p-2 rounded-lg bg-slate-950/60 border border-slate-800/80">
                              <span className="text-[10px] font-bold text-sky-400/80 uppercase tracking-wider block flex items-center gap-1">
                                <Sparkles className="h-2.5 w-2.5" />
                                Logradouro Normalizado
                              </span>
                              <span className="text-sky-200 font-mono text-[11px] break-words">
                                {item.normalizedStreet}
                                {item.number ? `, Nº ${item.number}` : " (Sem nº)"}
                                {item.neighborhood ? ` - ${item.neighborhood}` : ""}
                              </span>
                            </div>
                          </div>

                          {/* LINHA 3: MOTIVO DETALHADO & BOTÕES DE AÇÃO */}
                          <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                            <span className="text-[11px] text-slate-400 italic">
                              {item.reasonDescription}
                            </span>

                            <div className="grid grid-cols-3 sm:flex items-center gap-1.5 w-full sm:w-auto sm:ml-auto pt-1 sm:pt-0">
                              <Button
                                onClick={() => handleOpenGoogleMaps(item)}
                                size="sm"
                                variant="outline"
                                className="h-9 sm:h-7 px-2 text-[11px] rounded-lg border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center gap-1"
                                title="Abrir busca no Google Maps"
                              >
                                <ExternalLink className="h-3 w-3 shrink-0" />
                                <span>Maps</span>
                              </Button>

                              <Button
                                onClick={() =>
                                  handleRecordTechnicianGps(item.clientId, c.clientName)
                                }
                                size="sm"
                                variant="outline"
                                className="h-9 sm:h-7 px-2 text-[11px] rounded-lg border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 flex items-center justify-center gap-1"
                                title="Gravar localização do imóvel usando o GPS do celular do técnico"
                              >
                                <Crosshair className="h-3 w-3 shrink-0" />
                                <span className="truncate">GPS</span>
                              </Button>

                              <Button
                                onClick={() => handleGeocodeSingle(item.clientId)}
                                disabled={isLoading}
                                size="sm"
                                className="h-9 sm:h-7 px-2.5 text-[11px] rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold flex items-center justify-center gap-1"
                              >
                                <RefreshCw
                                  className={`h-3 w-3 shrink-0 ${isLoading ? "animate-spin" : ""}`}
                                />
                                <span className="truncate">{isLoading ? "..." : "Buscar"}</span>
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </TabsContent>

            {/* ABA 2: DETECÇÃO DE PRÉDIOS E CONDOMÍNIOS */}
            <TabsContent value="buildings" className="flex-1 min-h-0 m-0 flex flex-col">
              <div className="flex-1 min-h-0 overflow-y-auto pr-1 sm:pr-2">
                {diagnostic.buildingGroups.length === 0 ? (
                  <div className="p-8 text-center text-slate-500 text-xs">
                    Nenhum endereço com numeração predial repetida detectado nesta PON.
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-400">
                      Quando o número da casa se repete múltiplas vezes no mesmo logradouro,
                      trata-se de um edifício residencial, comercial ou condomínio vertical. O mapa
                      FTTH aplica dispersão radial automática para evitar sobreposição de pinos.
                    </p>

                    {diagnostic.buildingGroups.map((bg, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-slate-900/90 border border-purple-500/20 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Building2 className="h-4 w-4 text-purple-400" />
                            <span className="font-bold text-xs sm:text-sm text-white">
                              {bg.streetNormalized}, Nº {bg.number}
                            </span>
                          </div>
                          <Badge className="text-xs bg-purple-500/20 text-purple-300 border border-purple-500/30">
                            {bg.clientCount} Assinantes no mesmo local
                          </Badge>
                        </div>

                        {/* LISTA DOS CLIENTES NO PRÉDIO */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                          {bg.clients.map((c) => (
                            <div
                              key={c.id}
                              className="p-1.5 rounded-lg bg-slate-950/70 border border-slate-800 text-[11px] flex items-center justify-between gap-2"
                            >
                              <span className="text-slate-200 font-medium truncate">
                                {c.clientName || "Cliente"}
                              </span>
                              <span className="text-slate-400 font-mono text-[10px]">
                                ONU #{c.onuNumber || "?"}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </DialogContent>
    </Dialog>
  );
}
