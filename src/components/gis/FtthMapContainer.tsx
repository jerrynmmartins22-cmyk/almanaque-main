import { useState, useMemo, useEffect } from "react";
import type { Analysis, City, ClientData } from "@/types/olt";
import type {
  GeoClient,
  MapFilterState,
  GeocodingProgress,
  OutageCluster,
  StreetGisSummary,
  StreetGeometryData,
} from "@/types/gis";
import { toGeoClient, detectOutageClusters, buildStreetSummaries } from "@/utils/gis-analyzer";
import { batchGeocodeAnalysis, diagnosePonClients } from "@/services/geocodingService";
import { isAuthenticated } from "@/lib/auth";
import { applyBuildingMicroOffset } from "@/services/addressNormalizationService";
import {
  fetchStreetRealGeometry,
  batchFetchStreetGeometries,
} from "@/services/streetGeometryService";
import { FtthMap } from "./FtthMap";
import { ClientMapDrawer } from "./ClientMapDrawer";
import { MapSummaryBar } from "./MapSummaryBar";
import { MapFiltersSheet } from "./MapFiltersSheet";
import { GisDiagnosticDialog } from "./GisDiagnosticDialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import {
  MapPin,
  Compass,
  Sparkles,
  AlertOctagon,
  RefreshCw,
  Search,
  FilterX,
  Navigation,
} from "lucide-react";

interface FtthMapContainerProps {
  activeAnalysis: Analysis | null;
  currentCity?: City;
  sunMode?: boolean;
  onAnalysisUpdated?: (updated: Analysis) => void;
}

export function FtthMapContainer({
  activeAnalysis,
  currentCity,
  sunMode = false,
  onAnalysisUpdated,
}: FtthMapContainerProps) {
  const [selectedClient, setSelectedClient] = useState<GeoClient | null>(null);
  const [selectedStreet, setSelectedStreet] = useState<string>("");
  const [streetGeometry, setStreetGeometry] = useState<StreetGeometryData | null>(null);
  const [isLoadingGeometry, setIsLoadingGeometry] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [geocodingProgress, setGeocodingProgress] = useState<GeocodingProgress | null>(null);
  const [isDiagnosticOpen, setIsDiagnosticOpen] = useState(false);
  const [allStreetGeometries, setAllStreetGeometries] = useState<
    Record<string, StreetGeometryData>
  >({});
  const [showSignalLines, setShowSignalLines] = useState<boolean>(true);

  // Estado dos filtros
  const [filter, setFilter] = useState<MapFilterState>({
    searchQuery: "",
    selectedCity: currentCity?.name || "",
    selectedNeighborhood: "",
    selectedStreet: "",
    selectedCto: "",
    statusFilter: "ALL",
    signalFilter: "ALL",
    showOnlyGeolocated: false,
  });

  const clients = useMemo(() => activeAnalysis?.clients || [], [activeAnalysis]);

  // Diagnóstico e auditoria dos clientes da PON
  const ponDiagnostic = useMemo(() => {
    return activeAnalysis ? diagnosePonClients(activeAnalysis, currentCity?.name) : null;
  }, [activeAnalysis, currentCity]);

  // Converte todos os clientes com coordenadas e aplica micro-offset para prédios/condomínios
  const allGeoClients = useMemo(() => {
    const rawGeo = clients
      .map((c) => toGeoClient(c, currentCity?.name))
      .filter((gc): gc is GeoClient => gc !== null);
    return applyBuildingMicroOffset(rawGeo);
  }, [clients, currentCity]);

  // Lista de ruas e bairros únicos para os selects
  const streetsList = useMemo(() => {
    const set = new Set(clients.map((c) => (c.street || "").trim()).filter(Boolean));
    return Array.from(set).sort();
  }, [clients]);

  const neighborhoodsList = useMemo(() => {
    const set = new Set(clients.map((c) => (c.neighborhood || "").trim()).filter(Boolean));
    return Array.from(set).sort();
  }, [clients]);

  const ctosList = useMemo(() => {
    const set = new Set(clients.map((c) => (c.cto || "").trim()).filter(Boolean));
    return Array.from(set).sort();
  }, [clients]);

  // Clientes filtrados para exibição no mapa
  const filteredGeoClients = useMemo(() => {
    return allGeoClients.filter((gc) => {
      const c = gc.client;

      // Filtro de busca por texto
      if (filter.searchQuery.trim().length > 0) {
        const q = filter.searchQuery.toLowerCase();
        const matchesName = (c.clientName || "").toLowerCase().includes(q);
        const matchesPpoe = (c.ppoe || "").toLowerCase().includes(q);
        const matchesNumber = (c.number || "").toLowerCase().includes(q);
        const matchesOnu = (c.onuNumber ? c.onuNumber.toString() : "").includes(q);
        const matchesStreet = (c.street || "").toLowerCase().includes(q);
        if (!matchesName && !matchesPpoe && !matchesNumber && !matchesOnu && !matchesStreet) {
          return false;
        }
      }

      // Filtro de rua
      if (filter.selectedStreet && c.street !== filter.selectedStreet) {
        return false;
      }

      // Filtro de rua selecionada no mapa
      if (selectedStreet && c.street !== selectedStreet) {
        return false;
      }

      // Filtro de bairro
      if (filter.selectedNeighborhood && c.neighborhood !== filter.selectedNeighborhood) {
        return false;
      }

      // Filtro de CTO
      if (filter.selectedCto && c.cto !== filter.selectedCto) {
        return false;
      }

      // Filtro de Status
      if (filter.statusFilter !== "ALL" && c.status !== filter.statusFilter) {
        return false;
      }

      // Filtro de Sinal Óptico
      if (filter.signalFilter !== "ALL" && gc.signalCategory !== filter.signalFilter) {
        return false;
      }

      return true;
    });
  }, [allGeoClients, filter, selectedStreet]);

  // Resumo das ruas para destaque de trecho
  const streetSummaries = useMemo(() => {
    return buildStreetSummaries(allGeoClients);
  }, [allGeoClients]);

  const selectedStreetSummary = useMemo(() => {
    if (!selectedStreet) return null;
    return streetSummaries.find((s) => s.street === selectedStreet) || null;
  }, [selectedStreet, streetSummaries]);

  // Carrega a Geometria Real da Rua na Malha Viária (OpenStreetMap / OSRM)
  useEffect(() => {
    if (!selectedStreet) {
      setStreetGeometry(null);
      return;
    }

    const summary = streetSummaries.find((s) => s.street === selectedStreet);
    const clientCoords = summary ? summary.clientCoordinates : [];

    setIsLoadingGeometry(true);
    let isMounted = true;

    fetchStreetRealGeometry(selectedStreet, summary?.neighborhood, currentCity?.name, clientCoords)
      .then((geom) => {
        if (isMounted) {
          setStreetGeometry(geom);
          setIsLoadingGeometry(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setStreetGeometry({
            street: selectedStreet,
            status: "not_found",
            segments: [],
            errorMessage: "Falha ao consultar malha viária",
          });
          setIsLoadingGeometry(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [selectedStreet, streetSummaries, currentCity]);

  // Pré-carrega assincronamente as geometrias de todas as ruas da rede para o traçado semafórico
  useEffect(() => {
    if (streetSummaries.length === 0) return;

    let isMounted = true;
    batchFetchStreetGeometries(streetSummaries, currentCity?.name).then((geoms) => {
      if (isMounted && Object.keys(geoms).length > 0) {
        setAllStreetGeometries((prev) => ({ ...prev, ...geoms }));
      }
    });

    return () => {
      isMounted = false;
    };
  }, [streetSummaries, currentCity]);

  // Detecção de Concentração de Falhas Coletivas
  const outageClusters = useMemo(() => {
    return detectOutageClusters(allGeoClients);
  }, [allGeoClients]);

  // Contadores
  const totalGeolocated = allGeoClients.length;
  const pendingGeolocated = clients.length - totalGeolocated;
  const coveragePercent =
    clients.length > 0 ? Math.round((totalGeolocated / clients.length) * 100) : 0;

  const onlineCount = filteredGeoClients.filter((c) => !c.isOffline).length;
  const offlineCount = filteredGeoClients.filter((c) => c.isOffline).length;
  const criticalCount = filteredGeoClients.filter((c) => c.isCritical && !c.isOffline).length;
  const warningCount = filteredGeoClients.filter((c) => c.isWarning).length;

  // Dispara a geocodificação em lote
  const handleStartGeocoding = async () => {
    if (!activeAnalysis) return;
    toast.info("Iniciando geolocalização dos clientes pendentes...");

    try {
      const updated = await batchGeocodeAnalysis(activeAnalysis, currentCity?.name, (progress) =>
        setGeocodingProgress(progress),
      );

      const signedIn = await isAuthenticated();
      if (onAnalysisUpdated) {
        onAnalysisUpdated(updated);
      }
      if (signedIn) {
        toast.success("Geolocalização concluída e salva no banco!");
      } else {
        toast.warning(
          "Geolocalização concluída neste aparelho. Entre com sua conta para gravar no servidor.",
        );
      }
    } catch (err) {
      toast.error("Erro durante o processo de geocodificação.");
    } finally {
      setTimeout(() => setGeocodingProgress(null), 3000);
    }
  };

  const handleSelectOutageCluster = (cluster: OutageCluster) => {
    setSelectedStreet(cluster.street);
    const firstClient = filteredGeoClients.find((g) => g.client.street === cluster.street);
    if (firstClient) {
      setSelectedClient(firstClient);
    }
  };

  return (
    <div className="space-y-3">
      {/* 1. BARRA DE COBERTURA GEOGRÁFICA & DISPARO DE GEOCODIFICAÇÃO */}
      <div className="p-3 bg-slate-900/95 border border-slate-800 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-md">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-extrabold text-sm sm:text-base text-white">
                Mapa Operacional FTTH
              </span>
              <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-sky-300 font-mono text-xs font-bold">
                {totalGeolocated} de {clients.length} no mapa ({coveragePercent}%)
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Visualização de postes, logradouros, telemetria de sinal e clientes georreferenciados.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
          {ponDiagnostic && (
            <Button
              onClick={() => setIsDiagnosticOpen(true)}
              variant="outline"
              className="h-11 sm:h-10 px-3 sm:px-3.5 rounded-xl border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-slate-200 font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 shadow-sm transition-colors active:scale-95"
              title="Auditar motivos de clientes pendentes e compatibilidade de endereços"
            >
              <Compass className="h-4 w-4 text-sky-400 shrink-0" />
              <span className="truncate">Diagnóstico</span>
              {pendingGeolocated > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-mono text-[10px] sm:text-[11px] font-bold shrink-0">
                  {pendingGeolocated}
                </span>
              )}
            </Button>
          )}

          {pendingGeolocated > 0 && (
            <Button
              onClick={handleStartGeocoding}
              disabled={geocodingProgress?.isRunning}
              className={`h-11 sm:h-10 px-3 sm:px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 shadow-md active:scale-95 transition-transform ${
                !ponDiagnostic ? "col-span-2" : ""
              }`}
            >
              <RefreshCw
                className={`h-4 w-4 shrink-0 ${geocodingProgress?.isRunning ? "animate-spin" : ""}`}
              />
              <span className="truncate">
                {geocodingProgress?.isRunning
                  ? "Localizando..."
                  : `Localizar (${pendingGeolocated})`}
              </span>
            </Button>
          )}
        </div>
      </div>

      {/* BARRA DE PROGRESSO DE GEOCODIFICAÇÃO SE ATIVA */}
      {geocodingProgress && geocodingProgress.isRunning && (
        <div className="p-3 rounded-2xl bg-sky-950/40 border border-sky-500/40 space-y-2 text-xs text-sky-200 animate-in fade-in">
          <div className="flex justify-between items-center font-mono">
            <span>Geocodificando: {geocodingProgress.lastAddress}</span>
            <span className="font-bold">
              {geocodingProgress.current} / {geocodingProgress.total} (
              {Math.round((geocodingProgress.current / geocodingProgress.total) * 100)}%)
            </span>
          </div>
          <Progress
            value={(geocodingProgress.current / geocodingProgress.total) * 100}
            className="h-2"
          />
        </div>
      )}

      {/* 2. RESUMO OPERACIONAL & ALERTA DE FALHA COLETIVA (FORA DO CANVAS DO MAPA PARA NÃO OBSTRUIR O MOBILE) */}
      <MapSummaryBar
        totalCount={filteredGeoClients.length}
        onlineCount={onlineCount}
        offlineCount={offlineCount}
        criticalCount={criticalCount}
        warningCount={warningCount}
        selectedStreet={selectedStreet}
        streetGeometry={streetGeometry}
        outageClusters={outageClusters}
        onSelectOutageCluster={handleSelectOutageCluster}
        onClearStreet={() => {
          setSelectedStreet("");
          setStreetGeometry(null);
        }}
      />

      {/* 3. ÁREA DO MAPA COM FILTRO FLUTUANTE LIMPO */}
      <div className="relative">
        {/* BOTÃO DE FILTROS FLUTUANTE NO CANTO SUPERIOR ESQUERDO */}
        <div className="absolute left-3 top-3 z-[998] pointer-events-none">
          <MapFiltersSheet
            filter={filter}
            onChangeFilter={(upd) => setFilter((prev) => ({ ...prev, ...upd }))}
            onResetFilter={() =>
              setFilter({
                searchQuery: "",
                selectedCity: currentCity?.name || "",
                selectedNeighborhood: "",
                selectedStreet: "",
                selectedCto: "",
                statusFilter: "ALL",
                signalFilter: "ALL",
                showOnlyGeolocated: false,
              })
            }
            streetsList={streetsList}
            neighborhoodsList={neighborhoodsList}
            ctosList={ctosList}
            isOpen={isFilterOpen}
            onToggleOpen={() => setIsFilterOpen(!isFilterOpen)}
          />
        </div>

        {/* MAPA LEAFLET COM TRAÇADO SEMAFÓRICO */}
        <FtthMap
          geoClients={filteredGeoClients}
          selectedClient={selectedClient}
          onSelectClient={(gc) => setSelectedClient(gc)}
          selectedStreetSummary={selectedStreetSummary}
          streetGeometry={streetGeometry}
          isLoadingGeometry={isLoadingGeometry}
          onSelectStreet={(street) => setSelectedStreet(street)}
          streetSummaries={streetSummaries}
          allStreetGeometries={allStreetGeometries}
          showSignalLines={showSignalLines}
          onToggleSignalLines={setShowSignalLines}
          sunMode={sunMode}
        />

        {/* PAINEL INFERIOR/LATERAL COM DETALHES DO CLIENTE SELECIONADO */}
        <ClientMapDrawer
          geoClient={selectedClient}
          activeAnalysis={activeAnalysis}
          cityName={currentCity?.name}
          onClose={() => setSelectedClient(null)}
          onAnalysisUpdated={onAnalysisUpdated}
        />

        {/* DIÁLOGO MODAL DE DIAGNÓSTICO GIS & AUDITORIA DE ENDEREÇOS */}
        {activeAnalysis && ponDiagnostic && (
          <GisDiagnosticDialog
            open={isDiagnosticOpen}
            onOpenChange={setIsDiagnosticOpen}
            diagnostic={ponDiagnostic}
            analysis={activeAnalysis}
            cityName={currentCity?.name}
            onAnalysisUpdated={onAnalysisUpdated}
            onStartBatchGeocode={handleStartGeocoding}
            isBatchRunning={geocodingProgress?.isRunning}
          />
        )}
      </div>
    </div>
  );
}
