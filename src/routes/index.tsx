import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  Power,
  Search,
  RefreshCw,
  MapPin,
  ExternalLink,
  Copy,
  AlertTriangle,
  CheckCircle2,
  Navigation,
  Radio,
  ShieldAlert,
  Layers,
  Split,
  TrendingDown,
  Server,
  Zap,
  Info,
  Share2,
  Send,
  Filter,
  Wifi,
  WifiOff,
  FilterX,
  Wrench,
  AlertOctagon,
  Ruler,
  Globe,
  Clock,
  Activity,
  Building2,
  Home,
  Sun,
  SunMedium,
  Mic,
  Compass,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Toaster, toast } from "sonner";
import { useNocData } from "@/hooks/useNocData";
import { analyzeCascade, type CascadeReport } from "@/utils/cascade-analyzer";
import {
  getCanonicalStreetKey,
  formatStreetForDisplay,
  clusterItemsByStreet,
  groupClientsByAddressPoint,
  type AddressPoint
} from "@/utils/street-normalizer";
import {
  diagnoseStreetFaults,
  diagnoseClientFault,
  type StreetDiagnostic,
  type ClientDiagnostic
} from "@/utils/fault-diagnostics";
import {
  analyzePreventiveDegradation,
  getClientTrend,
  type PreventiveReport,
  type ClientTrend
} from "@/utils/preventive-analyzer";
import { GlobalSearchDialog } from "@/components/noc/GlobalSearchDialog";
import { UnifilarTopology } from "@/components/noc/UnifilarTopology";
import { OpticalPowerGauge } from "@/components/noc/OpticalPowerGauge";
const FtthMapContainer = lazy(() =>
  import("@/components/gis/FtthMapContainer").then((m) => ({
    default: m.FtthMapContainer,
  })),
);
import type { City, Analysis, ClientData } from "@/types/olt";

export const Route = createFileRoute("/")({ component: TecnicoView });

type ViewMode = "STREETS" | "CASCADE" | "TOPOLOGY" | "MAP" | "PREVENTIVE" | "CRITICAL";
export type FiberFilter = "ALL" | "LOS" | "CRITICAL" | "WARNING" | "HEALTHY" | "STEP_DROP" | "PREVENTIVE";

export function TecnicoView() {
  const {
    cities,
    analyses,
    setAnalyses,
    loading,
    syncing,
    lastSync,
    isOnline,
    syncNow,
  } = useNocData({ enableNetworkToasts: true });
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);

  // Seleção de infraestrutura
  const [selectedCityId, setSelectedCityId] = useState<string>("");
  const [selectedOltId, setSelectedOltId] = useState<string>("");
  const [selectedPortId, setSelectedPortId] = useState<string>("");

  // Modo de visualização e filtros para o técnico de estrutura
  const [viewMode, setViewMode] = useState<ViewMode>("STREETS");
  const [fiberFilter, setFiberFilter] = useState<FiberFilter>("ALL");
  const [search, setSearch] = useState("");
  const [streetNumberRanges, setStreetNumberRanges] = useState<Record<string, string>>({});

  // Modo Sol (Alto Contraste para Uso sob Luz Solar Externa)
  const [sunMode, setSunMode] = useState<boolean>(() => {
    return typeof window !== "undefined" && localStorage.getItem("almanaque_sun_mode") === "true";
  });

  const toggleSunMode = () => {
    setSunMode((prev) => {
      const next = !prev;
      localStorage.setItem("almanaque_sun_mode", String(next));
      return next;
    });
  };

  // Atalho de teclado Ctrl+K para Busca Global
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setGlobalSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleSelectGlobalResult = (cityId: string, oltId: string, portId: string, street?: string) => {
    if (cityId) setSelectedCityId(cityId);
    if (oltId) setSelectedOltId(oltId);
    if (portId) setSelectedPortId(portId);
    if (street) {
      setSearch(street);
      setViewMode("STREETS");
      toast.success(`Navegando para: ${street}`);
    }
  };

  useEffect(() => {
    if (!selectedCityId && cities.length > 0) {
      setSelectedCityId(cities[0].id);
    }
  }, [cities, selectedCityId]);

  // Cidade selecionada
  const currentCity = useMemo(() => {
    return (cities || []).find((c) => c.id === selectedCityId) || cities?.[0];
  }, [cities, selectedCityId]);

  // Lista de OLTs disponíveis
  const availableOlts = useMemo(() => {
    const list: { id: string; name: string }[] = [];
    const addedNames = new Set<string>();

    if (currentCity && currentCity.pops) {
      currentCity.pops.forEach((pop) => {
        (pop?.olts || []).forEach((o) => {
          if (!o?.name) return;
          const lower = o.name.toLowerCase();
          if (!addedNames.has(lower)) {
            addedNames.add(lower);
            list.push({ id: o.id, name: o.name });
          }
        });
      });
    }

    (analyses || []).forEach((a) => {
      if (a?.oltName) {
        const lower = a.oltName.toLowerCase();
        if (!addedNames.has(lower)) {
          addedNames.add(lower);
          list.push({ id: `olt-${a.oltName}`, name: a.oltName });
        }
      }
    });

    return list;
  }, [currentCity, analyses]);

  // OLT ativa
  const currentOlt = useMemo(() => {
    if (!selectedOltId) return availableOlts[0];
    return availableOlts.find((o) => o.id === selectedOltId) || availableOlts[0];
  }, [availableOlts, selectedOltId]);

  // Lista de portas/PONs da OLT
  const availablePorts = useMemo(() => {
    const list: { id: string; portNumber: number; slot: number; analysis?: Analysis }[] = [];
    const addedKeys = new Set<string>();

    if (currentOlt) {
      const hierarchyOlt = (cities || [])
        .flatMap((c) => c?.pops || [])
        .flatMap((p) => p?.olts || [])
        .find((o) => o?.name?.toLowerCase() === currentOlt.name?.toLowerCase() || o?.id === currentOlt.id);

      if (hierarchyOlt && hierarchyOlt.boards) {
        hierarchyOlt.boards.forEach((board) => {
          (board?.ports || []).forEach((port) => {
            if (!port) return;
            const found = (analyses || []).find((a) => a.portId === port.id);
            const key = `s${board.slot}-p${port.portNumber}`;
            addedKeys.add(key);
            list.push({
              id: port.id,
              portNumber: port.portNumber,
              slot: board.slot,
              analysis: found,
            });
          });
        });
      }
    }

    (analyses || []).forEach((a) => {
      if (!a) return;
      const matchesOlt = !currentOlt || !a.oltName || a.oltName.toLowerCase() === currentOlt.name?.toLowerCase();
      if (matchesOlt) {
        const key = `s${a.slot}-p${a.pon}`;
        if (!addedKeys.has(key)) {
          addedKeys.add(key);
          list.push({
            id: a.portId || a.id,
            portNumber: a.pon,
            slot: a.slot,
            analysis: a,
          });
        }
      }
    });

    return list.sort((a, b) => (a.portNumber || 0) - (b.portNumber || 0));
  }, [currentOlt, cities, analyses]);

  // Análise ativa selecionada
  const activeAnalysis = useMemo(() => {
    if (selectedPortId) {
      const found = (analyses || []).find((a) => a?.portId === selectedPortId || a?.id === selectedPortId);
      if (found) return found;
    }
    const withClients = availablePorts.find((p) => p.analysis && (p.analysis.clients?.length || 0) > 0);
    return withClients?.analysis || availablePorts[0]?.analysis || analyses?.[0] || null;
  }, [selectedPortId, availablePorts, analyses]);

  useEffect(() => {
    if (!selectedPortId && activeAnalysis) {
      setSelectedPortId(activeAnalysis.portId || activeAnalysis.id);
    }
  }, [activeAnalysis, selectedPortId]);

  // Estatísticas de Atenuação da PON
  const stats = useMemo(() => {
    if (!activeAnalysis) return { total: 0, good: 0, warning: 0, critical: 0, offline: 0, avgRx: 0 };
    const clients = activeAnalysis.clients || [];
    const total = clients.length;
    let sumRx = 0;
    let countRx = 0;
    let good = 0;
    let warning = 0;
    let critical = 0;
    let offline = 0;

    clients.forEach((c) => {
      const rx = c.onuRxPower || c.oltReceivePower || 0;
      if (rx === 0 || c.status !== "ON LINE") {
        offline++;
      } else {
        sumRx += rx;
        countRx++;
        if (rx >= -23) good++;
        else if (rx >= -26.9) warning++;
        else critical++;
      }
    });

    const avgRx = countRx > 0 ? sumRx / countRx : 0;
    return { total, good, warning, critical, offline, avgRx };
  }, [activeAnalysis]);

  // =========================================================================
  // 1. AGRUPAMENTO POR RUA E TRECHO DE POSTE (Identificação de atenuação local)
  // =========================================================================
  const streetGroups = useMemo(() => {
    if (!activeAnalysis) return [];
    const clients = activeAnalysis.clients || [];

    // Clusterização inteligente e tolerante a variações cadastrais
    // Ex: "Rua Vereador Sebastiao Lisboa", "Rua Vereador Sebastiao Lisboa de Andrade", "Rua Vereador Sebastiao Lisboa de Andrad"
    const clusters = clusterItemsByStreet(clients, (c) => c.street);

    const groups = clusters.map((cluster) => {
      const list = [...cluster.items];

      // Ordenar por número predial crescente (acompanha o traçado da rua)
      list.sort((a, b) => {
        const numA = parseInt(a.number) || 0;
        const numB = parseInt(b.number) || 0;
        return numA - numB;
      });

      // Cálculo de sinais da rua
      const validRx = list
        .map((c) => c.onuRxPower || c.oltReceivePower || 0)
        .filter((rx) => rx !== 0);
      const avgRx = validRx.length > 0 ? validRx.reduce((a, b) => a + b, 0) / validRx.length : 0;
      const criticalCount = list.filter((c) => {
        const rx = c.onuRxPower || c.oltReceivePower || 0;
        return rx !== 0 && rx < -26.9;
      }).length;
      const warningCount = list.filter((c) => {
        const rx = c.onuRxPower || c.oltReceivePower || 0;
        return rx !== 0 && rx >= -26.9 && rx < -23;
      }).length;
      const goodCount = list.filter((c) => {
        const rx = c.onuRxPower || c.oltReceivePower || 0;
        return rx !== 0 && rx >= -23;
      }).length;
      const offlineCount = list.filter((c) => c.status !== "ON LINE" || (c.onuRxPower === 0 && c.oltReceivePower === 0)).length;

      // Agrupamento por pontos de endereço físicos (Casas vs Prédios/Condomínios)
      const addressPoints = groupClientsByAddressPoint(list);
      const buildingCount = addressPoints.filter((p) => p.isBuilding).length;

      // Detectar salto brusco de atenuação entre pontos prediais vizinhos da mesma rua (> 3.5 dB)
      let stepDropNotice: string | null = null;
      for (let i = 0; i < addressPoints.length - 1; i++) {
        const p1 = addressPoints[i];
        const p2 = addressPoints[i + 1];
        const rx1 = p1.avgRx;
        const rx2 = p2.avgRx;

        if (rx1 !== 0 && rx2 !== 0 && Math.abs(rx1 - rx2) >= 3.5) {
          const drop = Math.abs(rx1 - rx2).toFixed(1);
          stepDropNotice = `Salto de ${drop} dB entre o nº ${p1.displayNumber} (${rx1.toFixed(1)} dBm) e o nº ${p2.displayNumber} (${rx2.toFixed(1)} dBm). Suspeita de dobra ou caixa atenuada neste trecho!`;
          break;
        }
      }

      const neighborhood = list[0]?.neighborhood || "";

      // Diagnósticos inteligentes de causa raiz de defeito óptico
      const diagnostics = diagnoseStreetFaults(list);

      // Metragem e vão óptico da rua calculados pela OLT
      const distances = list.map((c) => c.distance).filter((d): d is number => typeof d === "number" && d > 0);
      const minDistance = distances.length > 0 ? Math.min(...distances) : null;
      const maxDistance = distances.length > 0 ? Math.max(...distances) : null;
      const distanceSpan = minDistance != null && maxDistance != null ? (maxDistance - minDistance) : null;

      return {
        street: cluster.displayStreet,
        canonicalKey: cluster.canonicalKey,
        rawVariants: cluster.rawVariants,
        isUnifiedCluster: cluster.rawVariants.length > 1,
        neighborhood,
        clients: list,
        addressPoints,
        buildingCount,
        avgRx,
        criticalCount,
        warningCount,
        goodCount,
        offlineCount,
        stepDropNotice,
        diagnostics,
        minDistance,
        maxDistance,
        distanceSpan,
      };
    });

    // Ordenar ruas com mais problemas no topo
    return groups.sort((a, b) => {
      if (b.criticalCount !== a.criticalCount) return b.criticalCount - a.criticalCount;
      if (b.stepDropNotice && !a.stepDropNotice) return 1;
      if (!b.stepDropNotice && a.stepDropNotice) return -1;
      return a.street.localeCompare(b.street);
    });
  }, [activeAnalysis]);

  // =========================================================================
  // 2. AGRUPAMENTO POR CASCATA DE CTOs (cascade-analyzer)
  // =========================================================================
  const cascadeReport: CascadeReport | null = useMemo(() => {
    if (!activeAnalysis) return null;
    return analyzeCascade(activeAnalysis.clients || []);
  }, [activeAnalysis]);

  // =========================================================================
  // 3. LISTA DE CLIENTES CRÍTICOS / ATENUADOS (< -27 dBm ou LOS)
  // =========================================================================
  const criticalClients = useMemo(() => {
    if (!activeAnalysis) return [];
    return (activeAnalysis.clients || [])
      .filter((c) => {
        const rx = c.onuRxPower || c.oltReceivePower || 0;
        const isOffline = rx === 0 || c.status !== "ON LINE";
        const isCritical = rx !== 0 && rx < -26.9;
        const isWarning = rx !== 0 && rx >= -26.9 && rx < -23;
        const isHealthy = rx >= -23;

        if (fiberFilter === "LOS") return isOffline;
        if (fiberFilter === "CRITICAL") return isCritical;
        if (fiberFilter === "WARNING") return isWarning;
        if (fiberFilter === "HEALTHY") return isHealthy;
        if (fiberFilter === "PREVENTIVE") return getClientTrend(c).isDegrading;
        return isCritical || isOffline;
      })
      .sort((a, b) => {
        const rxA = a.onuRxPower || a.oltReceivePower || 0;
        const rxB = b.onuRxPower || b.oltReceivePower || 0;
        // Prioriza quem tem luz muito fraca primeiro
        if (rxA !== 0 && rxB !== 0) return rxA - rxB;
        if (rxA !== 0) return -1;
        return 1;
      });
  }, [activeAnalysis, fiberFilter]);

  // =========================================================================
  // 4. ANÁLISE PREVENTIVA DE DEGRADAÇÃO TEMPORAL
  // =========================================================================
  const preventiveReport: PreventiveReport = useMemo(() => {
    if (!activeAnalysis) return { degradedClients: [], improvedClients: [], stableCount: 0, totalWithHistory: 0 };
    return analyzePreventiveDegradation(activeAnalysis.clients || []);
  }, [activeAnalysis]);

  // =========================================================================
  // 4. LISTA FILTRADA PELA BUSCA RÁPIDA
  // =========================================================================
  const filteredClients = useMemo(() => {
    if (!activeAnalysis) return [];
    const list = activeAnalysis.clients || [];
    if (!search.trim()) return list;

    const q = search.toLowerCase();
    return list.filter((c) => {
      return (
        c.street?.toLowerCase().includes(q) ||
        c.neighborhood?.toLowerCase().includes(q) ||
        c.reference?.toLowerCase().includes(q) ||
        c.number?.toLowerCase().includes(q) ||
        c.ppoe?.toLowerCase().includes(q)
      );
    });
  }, [activeAnalysis, search]);

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copiado!`);
  };

  const openMaps = (c: ClientData) => {
    const query = `${c.street || ""}, ${c.number || ""}, ${c.neighborhood || ""}, ${currentCity?.name || ""}`;
    window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`, "_blank");
  };

  const openStreetMaps = (street: string, neighborhood?: string) => {
    const query = `${street}, ${neighborhood || ""}, ${currentCity?.name || ""}`;
    window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`, "_blank");
  };

  const shareStreetAlert = (group: typeof streetGroups[0]) => {
    const cityName = currentCity?.name || "Rede";
    const oltName = currentOlt?.name || activeAnalysis?.oltName || "OLT";
    const ponNum = activeAnalysis?.pon || "?";

    let text = `🚨 *ALERTA DE ATENUAÇÃO DE FIBRA (ESTRUTURA)*\n`;
    text += `🏢 *Local:* ${cityName} | ${oltName} (PON ${ponNum})\n`;
    text += `📍 *Rua:* ${group.street} ${group.neighborhood ? `(${group.neighborhood})` : ""}\n`;
    text += `📊 *Média da Rua:* ${group.avgRx !== 0 ? group.avgRx.toFixed(1) + " dBm" : "Sem dados"}\n`;
    text += `⚠️ *Pontos Atenuados (< -27 dBm):* ${group.criticalCount} de ${group.clients.length} casas\n`;

    if (group.stepDropNotice) {
      text += `\n🔍 *DEGRAU DETECTADO:* ${group.stepDropNotice}\n`;
    }

    const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${group.street}, ${group.neighborhood || ""}, ${cityName}`)}`;
    text += `\n🗺️ *Rota Maps:* ${mapsUrl}`;

    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, "_blank");
  };

  const shareDegradedClientAlert = (c: ClientData, trend: ClientTrend, recommendation: string) => {
    const cityName = currentCity?.name || "Rede";
    const oltName = currentOlt?.name || activeAnalysis?.oltName || "OLT";
    const ponNum = activeAnalysis?.pon || "?";

    let text = `⚠️ *ALERTA DE DEGRADAÇÃO ÓPTICA LENTA — PREVENTIVA*\n`;
    text += `🏢 *Rede:* ${cityName} | ${oltName} · PON ${ponNum}\n`;
    text += `📍 *Endereço:* ${c.street}, Nº ${c.number || "S/N"} ${c.neighborhood ? `- ${c.neighborhood}` : ""}\n`;
    if (c.reference) text += `📌 *Referência:* ${c.reference}\n`;
    text += `📉 *Perda Temporal:* ${trend.deltaDb > 0 ? `+${trend.deltaDb.toFixed(1)}` : trend.deltaDb.toFixed(1)} dB (${trend.initialRx.toFixed(1)} ➔ ${trend.currentRx.toFixed(1)} dBm)\n`;
    text += `🏷️ *ONU:* #${c.onuNumber || "?"} | *PPPoE:* ${c.ppoe || "—"}\n`;
    text += `💡 *Recomendação:* ${recommendation}\n`;

    const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${c.street || ""}, ${c.number || ""}, ${c.neighborhood || ""}, ${cityName}`)}`;
    text += `\n🗺️ *Google Maps:* ${mapsUrl}`;

    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, "_blank");
  };

  const shareCriticalClientAlert = (c: ClientData) => {
    const cityName = currentCity?.name || "Rede";
    const oltName = currentOlt?.name || activeAnalysis?.oltName || "OLT";
    const ponNum = activeAnalysis?.pon || "?";
    const rx = c.onuRxPower || c.oltReceivePower || 0;

    let text = `🚨 *PONTO COM ATENUAÇÃO CRÍTICA*\n`;
    text += `🏢 *Rede:* ${cityName} | ${oltName} · PON ${ponNum}\n`;
    text += `📍 *Endereço:* ${c.street}, Nº ${c.number || "S/N"} ${c.neighborhood ? `- ${c.neighborhood}` : ""}\n`;
    if (c.reference) text += `📌 *Referência:* ${c.reference}\n`;
    text += `📉 *Sinal Óptico:* ${rx !== 0 ? rx.toFixed(2) + " dBm" : "SEM LUZ / ROMPIMENTO"}\n`;
    text += `🏷️ *ONU:* #${c.onuNumber || "?"} | *PPPoE:* ${c.ppoe || "—"}\n`;

    const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${c.street || ""}, ${c.number || ""}, ${c.neighborhood || ""}, ${cityName}`)}`;
    text += `\n🗺️ *Google Maps:* ${mapsUrl}`;

    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, "_blank");
  };

  return (
    <div className={`min-h-screen flex flex-col antialiased transition-colors ${sunMode ? "sun-mode bg-slate-100 text-slate-950" : "bg-slate-950 text-slate-100"}`}>
      <Toaster richColors position="top-center" theme={sunMode ? "light" : "dark"} />

      {/* HEADER DE CAMPO - FOCADO EM ESTRUTURA */}
      {/* HEADER FIXO - ERGONÔMICO PARA CAMPO */}
      <header className={`sticky top-0 z-40 backdrop-blur-md border-b px-3 sm:px-4 py-2.5 shadow-md ${sunMode ? "bg-white/95 border-slate-300" : "bg-slate-900/95 border-slate-800"}`}>
        <div className="flex items-center justify-between gap-3 max-w-7xl mx-auto w-full">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`h-10 w-10 rounded-xl flex items-center justify-center font-bold shrink-0 border shadow-sm ${
              sunMode ? "bg-emerald-100 text-emerald-800 border-emerald-300" : "bg-emerald-500/20 text-emerald-400 border-emerald-500/30"
            }`}>
              <TrendingDown className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className={`text-sm sm:text-base font-extrabold tracking-tight truncate ${sunMode ? "text-slate-950" : "text-white"}`}>
                  Almanaque FTTH
                </h1>
                <Badge variant="outline" className={`text-[10px] px-1.5 py-0 font-mono font-bold ${
                  sunMode ? "border-slate-400 bg-slate-200 text-slate-900" : "border-emerald-500/40 text-emerald-300 bg-emerald-950/40"
                }`}>
                  CAMPO
                </Badge>
                {isOnline ? (
                  <Badge variant="outline" className={`text-[10px] px-2 py-0 font-mono flex items-center gap-1.5 ${
                    sunMode ? "border-emerald-600 text-emerald-800 bg-emerald-100" : "border-emerald-500/40 text-emerald-300 bg-emerald-950/40"
                  }`}>
                    <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                    ONLINE
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[10px] px-2 py-0 border-amber-500 text-amber-900 font-mono flex items-center gap-1.5 bg-amber-100 font-bold">
                    <WifiOff className="h-3 w-3 text-amber-600" />
                    OFFLINE
                  </Badge>
                )}
              </div>
              <p className={`text-xs font-mono mt-0.5 truncate ${sunMode ? "text-slate-700 font-semibold" : "text-slate-300"}`}>
                {syncing ? (
                  <span className="text-emerald-500 animate-pulse font-medium">Sincronizando dados...</span>
                ) : !isOnline ? (
                  <span className="text-amber-600 font-bold">Cache Local ({lastSync.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })})</span>
                ) : (
                  <span>Sincronizado: {lastSync.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* TOGGLE MODO SOL (Alto Contraste para Luz Solar Extrema) */}
            <Button
              variant="outline"
              size="sm"
              onClick={toggleSunMode}
              className={`h-11 px-3 text-xs sm:text-sm rounded-xl font-bold gap-1.5 transition-all shadow-sm active:scale-95 ${
                sunMode
                  ? "bg-amber-400 text-slate-950 border-amber-500 shadow-md font-extrabold"
                  : "bg-slate-900 text-slate-200 border-slate-700 hover:text-white hover:bg-slate-800"
              }`}
              title="Alternar Modo Sol (Contraste Máximo para Trabalho sob Luz Solar)"
            >
              {sunMode ? <Sun className="h-4 w-4 fill-amber-500 text-slate-950" /> : <SunMedium className="h-4 w-4 text-amber-400" />}
              <span className="hidden xs:inline">{sunMode ? "Modo Sol" : "Sol"}</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              className={`h-11 px-3.5 text-xs sm:text-sm gap-1.5 shadow-sm rounded-xl font-bold active:scale-95 transition-all ${
                sunMode
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700"
                  : "text-emerald-300 hover:text-white border-emerald-500/40 bg-emerald-950/30 hover:bg-emerald-600"
              }`}
              onClick={() => setGlobalSearchOpen(true)}
              title="Buscar rua, cliente, ONU ou PPPoE"
            >
              <Search className="h-4 w-4" />
              <span>Buscar</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              className={`h-11 px-3 text-xs sm:text-sm rounded-xl gap-1.5 active:scale-95 transition-all font-semibold ${
                sunMode
                  ? "bg-slate-200 hover:bg-slate-300 text-slate-900 border-slate-400"
                  : "text-slate-200 hover:text-white hover:bg-slate-800 border-slate-700 bg-slate-900"
              }`}
              onClick={() => syncNow(true)}
              disabled={syncing}
              title="Atualizar dados do Supabase"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin text-emerald-400" : ""}`} />
            </Button>
          </div>
        </div>
      </header>

      {/* AVISO DE MODO OFFLINE NO POSTE */}
      {!isOnline && (
        <div className="bg-amber-500/20 border-b border-amber-500/40 px-3 py-2 text-xs text-amber-200 text-center font-semibold flex items-center justify-center gap-2 shadow-sm">
          <WifiOff className="h-4 w-4 text-amber-400 shrink-0" />
          <span><strong>Modo Offline Ativo:</strong> Visualizando topologia e rotas em cache no aparelho. Diagnóstico 100% funcional sem sinal celular.</span>
        </div>
      )}

      {/* CONTEÚDO PRINCIPAL - RESPONSIVO E ERGONÔMICO */}
      <main className="flex-1 px-3 sm:px-4 py-3 sm:py-4 max-w-7xl mx-auto w-full space-y-4 pb-24 md:pb-16">
        {/* SELETOR DE CIDADE E OLT */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-900/90 p-3 rounded-2xl border border-slate-800 shadow-sm">
          <div>
            <label className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5 block flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-emerald-400" /> Cidade
            </label>
            <select
              value={selectedCityId}
              onChange={(e) => {
                setSelectedCityId(e.target.value);
                const city = (cities || []).find((c) => c.id === e.target.value);
                const firstOlt = city?.pops?.[0]?.olts?.[0];
                if (firstOlt) setSelectedOltId(firstOlt.id);
              }}
              className="w-full h-11 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-semibold"
            >
              {cities.length === 0 ? (
                <option value="">Nenhuma cidade</option>
              ) : (
                cities.map((city) => (
                  <option key={city.id} value={city.id}>
                    {city.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5 block flex items-center gap-1.5">
              <Server className="h-3.5 w-3.5 text-emerald-400" /> OLT
            </label>
            <select
              value={selectedOltId || currentOlt?.id || ""}
              onChange={(e) => setSelectedOltId(e.target.value)}
              className="w-full h-11 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-semibold"
            >
              {availableOlts.length === 0 ? (
                <option value="">Nenhuma OLT</option>
              ) : (
                availableOlts.map((olt) => (
                  <option key={olt.id} value={olt.id}>
                    {olt.name}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        {/* CARROSSEL DE SELEÇÃO DA PON */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-300 font-medium px-0.5">
            <span className="flex items-center gap-1.5 font-bold text-white">
              <Power className="h-3.5 w-3.5 text-emerald-400" /> Porta PON Ativa:
            </span>
            <span className="font-mono text-slate-400">{availablePorts.length} portas encontradas</span>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1.5 scrollbar-hide -mx-1 px-1 touch-pan-x">
            {availablePorts.length === 0 ? (
              <div className="text-xs text-slate-400 py-4 px-3 bg-slate-900/60 rounded-xl w-full text-center border border-dashed border-slate-800">
                Nenhuma porta PON encontrada para esta OLT.
              </div>
            ) : (
              availablePorts.map((item) => {
                const isSelected = (selectedPortId === item.id) || (!selectedPortId && activeAnalysis?.portId === item.id);
                const count = item.analysis?.clients?.length || 0;
                const criticalCount = (item.analysis?.clients || []).filter((c) => {
                  const rx = c.onuRxPower || c.oltReceivePower || 0;
                  return rx !== 0 && rx < -26.9;
                }).length;

                return (
                  <button
                    key={item.id}
                    onClick={() => setSelectedPortId(item.id)}
                    className={`flex-shrink-0 px-4 py-2.5 rounded-xl text-left border-2 transition-all active:scale-95 min-w-[105px] shadow-sm ${
                      isSelected
                        ? "bg-emerald-500 text-slate-950 border-emerald-300 font-bold shadow-md shadow-emerald-500/20 scale-[1.02]"
                        : criticalCount > 0
                        ? "bg-slate-900 border-rose-500/50 text-slate-100 hover:border-rose-400"
                        : "bg-slate-900/90 border-slate-800 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <div className="text-xs sm:text-sm flex items-center justify-between gap-1.5 font-extrabold">
                      <span className="flex items-center gap-1">
                        PON {item.portNumber}
                      </span>
                      {criticalCount > 0 && !isSelected && (
                        <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" title={`${criticalCount} ONUs com atenuação crítica`} />
                      )}
                    </div>
                    <div className={`text-xs font-mono mt-0.5 ${isSelected ? "text-slate-900 font-bold" : "text-slate-400"}`}>
                      Slot {item.slot} · {count} ONUs
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* PAINEL DE TELEMETRIA DA PON SELECIONADA (OPTICAL HUD) */}
        {activeAnalysis ? (
          <>
            <div className="bg-slate-900/95 border border-slate-800 rounded-2xl p-3.5 space-y-3 shadow-md">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-sm sm:text-base font-extrabold text-white">
                      {activeAnalysis.name}
                    </h2>
                    <span className="text-xs px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 font-mono font-bold border border-slate-700">
                      S{activeAnalysis.slot} / P{activeAnalysis.pon}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-1 flex items-center gap-2">
                    <span>Sinal Médio da Porta:</span>
                    <strong className="text-emerald-400 font-mono font-bold text-sm">
                      {stats.avgRx !== 0 ? `${stats.avgRx.toFixed(1)} dBm` : "Sem dados"}
                    </strong>
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-[11px] text-slate-400 font-mono uppercase font-semibold block">Vias Físicas</span>
                  <span className="text-sm font-extrabold text-slate-100">{streetGroups.length} Ruas</span>
                </div>
              </div>

              {/* MEDIDOR HUD DE 4 BLOCOS ÓPTICOS */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5">
                <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col justify-between">
                  <span className="text-xs font-bold text-emerald-300 uppercase tracking-wide">Sinal Normal</span>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="text-lg sm:text-xl font-mono font-extrabold text-emerald-400">{stats.good}</span>
                    <span className="text-[11px] text-emerald-300/80 font-mono font-semibold">&gt; -23 dBm</span>
                  </div>
                </div>

                <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col justify-between">
                  <span className="text-xs font-bold text-amber-300 uppercase tracking-wide">Atenuadas</span>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="text-lg sm:text-xl font-mono font-extrabold text-amber-400">{stats.warning}</span>
                    <span className="text-[11px] text-amber-300/80 font-mono font-semibold">-23 a -27</span>
                  </div>
                </div>

                <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 flex flex-col justify-between">
                  <span className="text-xs font-bold text-rose-300 uppercase tracking-wide">Críticas</span>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="text-lg sm:text-xl font-mono font-extrabold text-rose-400 animate-pulse">{stats.critical}</span>
                    <span className="text-[11px] text-rose-300/80 font-mono font-semibold">&lt; -27 dBm</span>
                  </div>
                </div>

                <div className="px-3 py-2 rounded-xl bg-slate-800/60 border border-slate-700/80 flex flex-col justify-between">
                  <span className="text-xs font-bold text-slate-300 uppercase tracking-wide">Sem Luz</span>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="text-lg sm:text-xl font-mono font-extrabold text-slate-300">{stats.offline}</span>
                    <span className="text-[11px] text-slate-400 font-mono font-semibold">LOS / OFF</span>
                  </div>
                </div>
              </div>
            </div>

            {/* CONTROLES DE VISÃO DA REDE E DIAGNÓSTICO TÁTICO */}
            <div className="space-y-2.5">
              {/* 1. VISÃO ESTRUTURAL (SEGMENTED CONTROL ERGONÔMICO 44px) */}
              <div className="bg-slate-900/95 p-1.5 rounded-2xl border border-slate-800">
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider px-2 pb-1 flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-sky-400" /> Visão Estrutural da Rede
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-hide touch-pan-x">
                  <button
                    onClick={() => setViewMode("STREETS")}
                    className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shrink-0 transition-all active:scale-95 ${
                      viewMode === "STREETS"
                        ? "bg-emerald-500 text-slate-950 font-extrabold shadow-md shadow-emerald-500/20"
                        : "text-slate-300 hover:text-white hover:bg-slate-800/60"
                    }`}
                  >
                    <MapPin className="h-4 w-4" />
                    Por Ruas & Numeração ({streetGroups.length})
                  </button>

                  <button
                    onClick={() => setViewMode("CASCADE")}
                    className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shrink-0 transition-all active:scale-95 ${
                      viewMode === "CASCADE"
                        ? "bg-emerald-500 text-slate-950 font-extrabold shadow-md shadow-emerald-500/20"
                        : "text-slate-300 hover:text-white hover:bg-slate-800/60"
                    }`}
                  >
                    <Split className="h-4 w-4" />
                    Cascata CTO
                  </button>

                  <button
                    onClick={() => setViewMode("TOPOLOGY")}
                    className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shrink-0 transition-all active:scale-95 ${
                      viewMode === "TOPOLOGY"
                        ? "bg-sky-500 text-slate-950 font-extrabold shadow-md shadow-sky-500/20"
                        : "text-sky-300 hover:text-white hover:bg-slate-800/60"
                    }`}
                  >
                    <Layers className="h-4 w-4" />
                    Diagrama Unifilar
                  </button>

                  <button
                    onClick={() => setViewMode("MAP")}
                    className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shrink-0 transition-all active:scale-95 ${
                      viewMode === "MAP"
                        ? "bg-emerald-500 text-slate-950 font-extrabold shadow-md shadow-emerald-500/20"
                        : "text-slate-300 hover:text-white hover:bg-slate-800/60"
                    }`}
                  >
                    <Compass className="h-4 w-4" />
                    Mapa Operacional FTTH
                  </button>

                  <div className="w-[1px] bg-slate-800 mx-1 shrink-0 my-1" />

                  <button
                    onClick={() => setViewMode("PREVENTIVE")}
                    className={`min-h-[44px] px-3.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shrink-0 transition-all active:scale-95 ${
                      viewMode === "PREVENTIVE"
                        ? "bg-amber-400 text-slate-950 font-extrabold shadow-md shadow-amber-400/20"
                        : "text-amber-300 hover:text-white hover:bg-slate-800/60"
                    }`}
                  >
                    <TrendingDown className="h-4 w-4" />
                    Preventivo ({preventiveReport.degradedClients.length})
                  </button>

                  <button
                    onClick={() => setViewMode("CRITICAL")}
                    className={`min-h-[44px] px-3.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shrink-0 transition-all active:scale-95 ${
                      viewMode === "CRITICAL"
                        ? "bg-rose-500 text-white font-extrabold shadow-md shadow-rose-500/20"
                        : "text-rose-300 hover:text-white hover:bg-slate-800/60"
                    }`}
                  >
                    <ShieldAlert className="h-4 w-4" />
                    Críticos ({stats.critical + stats.offline})
                  </button>
                </div>
              </div>
            </div>

            {/* CHIPS DE TRIAGEM RÁPIDA NO POSTE (TOQUE DE 38px) */}
            <div className="space-y-2 bg-slate-900/80 p-2.5 rounded-2xl border border-slate-800">
              <div className="flex items-center justify-between text-xs text-slate-300 px-1">
                <span className="flex items-center gap-1.5 font-bold text-white">
                  <Filter className="h-3.5 w-3.5 text-emerald-400" /> Triagem Rápida no Poste:
                </span>
                {fiberFilter !== "ALL" && (
                  <button
                    onClick={() => setFiberFilter("ALL")}
                    className="text-rose-400 hover:text-rose-300 flex items-center gap-1 text-xs uppercase font-extrabold tracking-wider p-1 active:scale-95"
                  >
                    <FilterX className="h-3 w-3" /> Limpar Filtro
                  </button>
                )}
              </div>

              <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide -mx-1 px-1 touch-pan-x text-xs">
                <button
                  onClick={() => setFiberFilter("ALL")}
                  className={`min-h-[38px] px-3.5 rounded-xl font-bold shrink-0 transition-all border active:scale-95 ${
                    fiberFilter === "ALL"
                      ? "bg-slate-100 text-slate-950 border-white shadow-sm"
                      : "bg-slate-950 border-slate-800 text-slate-300 hover:text-white"
                  }`}
                >
                  Todos ({stats.total})
                </button>
                <button
                  onClick={() => setFiberFilter("LOS")}
                  className={`min-h-[38px] px-3.5 rounded-xl font-bold shrink-0 transition-all border flex items-center gap-2 active:scale-95 ${
                    fiberFilter === "LOS"
                      ? "bg-slate-700 text-white border-slate-500 shadow-sm"
                      : "bg-slate-950 border-slate-800 text-slate-300 hover:text-white"
                  }`}
                >
                  <span className="h-2 w-2 rounded-full bg-slate-400" />
                  Sem Luz/LOS ({stats.offline})
                </button>
                <button
                  onClick={() => setFiberFilter("CRITICAL")}
                  className={`min-h-[38px] px-3.5 rounded-xl font-bold shrink-0 transition-all border flex items-center gap-2 active:scale-95 ${
                    fiberFilter === "CRITICAL"
                      ? "bg-rose-500 text-white border-rose-400 shadow-sm"
                      : "bg-rose-950/40 border-rose-900/60 text-rose-300 hover:text-white"
                  }`}
                >
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse" />
                  Atenuação Severa ({stats.critical})
                </button>
                <button
                  onClick={() => setFiberFilter("WARNING")}
                  className={`min-h-[38px] px-3.5 rounded-xl font-bold shrink-0 transition-all border flex items-center gap-2 active:scale-95 ${
                    fiberFilter === "WARNING"
                      ? "bg-amber-500 text-slate-950 border-amber-400 shadow-sm"
                      : "bg-amber-950/40 border-amber-900/60 text-amber-300 hover:text-white"
                  }`}
                >
                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                  Degradação Leve ({stats.warning})
                </button>
                <button
                  onClick={() => setFiberFilter("HEALTHY")}
                  className={`min-h-[38px] px-3.5 rounded-xl font-bold shrink-0 transition-all border flex items-center gap-2 active:scale-95 ${
                    fiberFilter === "HEALTHY"
                      ? "bg-emerald-500 text-slate-950 border-emerald-400 shadow-sm"
                      : "bg-emerald-950/40 border-emerald-900/60 text-emerald-300 hover:text-white"
                  }`}
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  Sinal OK ({stats.good})
                </button>
                <button
                  onClick={() => setFiberFilter("STEP_DROP")}
                  className={`min-h-[38px] px-3.5 rounded-xl font-bold shrink-0 transition-all border flex items-center gap-2 active:scale-95 ${
                    fiberFilter === "STEP_DROP"
                      ? "bg-amber-400 text-slate-950 border-amber-300 shadow-sm"
                      : "bg-slate-950 border-slate-800 text-slate-300 hover:text-white"
                  }`}
                >
                  <Zap className="h-3.5 w-3.5 text-amber-400" />
                  Degraus ({streetGroups.filter((g) => !!g.stepDropNotice).length})
                </button>
                <button
                  onClick={() => setFiberFilter("PREVENTIVE")}
                  className={`min-h-[38px] px-3.5 rounded-xl font-bold shrink-0 transition-all border flex items-center gap-2 active:scale-95 ${
                    fiberFilter === "PREVENTIVE"
                      ? "bg-amber-400 text-slate-950 border-amber-300 shadow-sm"
                      : "bg-slate-950 border-slate-800 text-amber-300 hover:text-white"
                  }`}
                >
                  <TrendingDown className="h-3.5 w-3.5 text-amber-400" />
                  Degradação Lenta ({preventiveReport.degradedClients.length})
                </button>
              </div>
            </div>

            {/* CAMPO DE BUSCA RÁPIDA DE ENDEREÇO / RUA */}
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por Rua, Bairro, Número do Imóvel ou Referência..."
                className="pl-11 pr-11 h-12 bg-slate-900/95 border-slate-700 text-xs sm:text-sm rounded-2xl text-white placeholder:text-slate-400 focus-visible:ring-emerald-500 shadow-sm font-medium"
              />
              {search && (
                <button
                  onClick={() => setSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-300 hover:text-white p-2 rounded-xl active:scale-95"
                  title="Limpar busca"
                >
                  ✕
                </button>
              )}
            </div>

            {/* ========================================================= */}
            {/* 1. MODO: POR RUAS E TRECHOS DE POSTE                     */}
            {/* ========================================================= */}
            {viewMode === "STREETS" && (
              <div className="space-y-4 pt-1">
                {streetGroups
                  .filter((g) => {
                    if (fiberFilter === "LOS" && g.offlineCount === 0) return false;
                    if (fiberFilter === "CRITICAL" && g.criticalCount === 0) return false;
                    if (fiberFilter === "WARNING" && g.warningCount === 0) return false;
                    if (fiberFilter === "HEALTHY" && g.goodCount === 0) return false;
                    if (fiberFilter === "STEP_DROP" && !g.stepDropNotice) return false;
                    if (fiberFilter === "PREVENTIVE" && !g.clients.some((c) => getClientTrend(c).isDegrading)) return false;

                    if (!search.trim()) return true;
                    const q = search.toLowerCase();
                    return (
                      g.street.toLowerCase().includes(q) ||
                      g.neighborhood.toLowerCase().includes(q) ||
                      g.rawVariants.some((v) => v.toLowerCase().includes(q))
                    );
                  })
                  .map((group, idx) => (
                    <div
                      key={idx}
                      className="bg-slate-900/70 border border-slate-800 rounded-xl overflow-hidden shadow-sm"
                    >
                      {/* CABEÇALHO DA RUA */}
                      <div className="p-3.5 bg-slate-800/60 border-b border-slate-800 flex items-start justify-between gap-3 flex-wrap sm:flex-nowrap">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <MapPin className="h-5 w-5 text-emerald-400 shrink-0" />
                            <h3 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                              {group.street}
                            </h3>
                            {group.isUnifiedCluster && (
                              <Badge
                                variant="outline"
                                className="text-xs px-2 py-0.5 border-sky-500/50 text-sky-300 bg-sky-950/50 font-mono font-semibold"
                                title={`Variações cadastrais unificadas nesta via física:\n• ${group.rawVariants.join("\n• ")}`}
                              >
                                {group.rawVariants.length} variações unificadas
                              </Badge>
                            )}
                            {group.buildingCount > 0 && (
                              <Badge
                                variant="outline"
                                className="text-xs px-2 py-0.5 border-indigo-500/50 text-indigo-300 bg-indigo-950/50 font-mono font-semibold flex items-center gap-1"
                              >
                                <Building2 className="h-3 w-3 text-indigo-400" />
                                {group.buildingCount === 1 ? "1 Prédio / Condomínio" : `${group.buildingCount} Prédios`}
                              </Badge>
                            )}
                          </div>
                          {group.neighborhood && (
                            <p className="text-xs text-slate-300 uppercase font-mono mt-1 pl-7 flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-slate-200">{group.neighborhood} · {group.clients.length} casas na PON</span>
                              {group.minDistance != null && group.maxDistance != null && (
                                <span className="text-sky-400 font-mono flex items-center gap-1 font-semibold">
                                  <Ruler className="h-3.5 w-3.5" />
                                  {group.minDistance}m ~ {group.maxDistance}m da OLT {group.distanceSpan ? `(vão de ${group.distanceSpan}m)` : ""}
                                </span>
                              )}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end pt-1 sm:pt-0">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => shareStreetAlert(group)}
                            className="h-10 px-3 text-xs sm:text-sm border-emerald-500/50 text-emerald-300 hover:text-white gap-1.5 bg-emerald-950/40 hover:bg-emerald-600 rounded-xl font-bold active:scale-95 transition-all shadow-sm"
                            title="Enviar alerta no WhatsApp da equipe"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                            WhatsApp
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openStreetMaps(group.street, group.neighborhood)}
                            className="h-10 px-3 text-xs sm:text-sm border-slate-700 text-slate-200 hover:text-white gap-1.5 bg-slate-900 rounded-xl font-bold active:scale-95 transition-all shadow-sm"
                          >
                            <Navigation className="h-3.5 w-3.5" />
                            Maps
                          </Button>
                        </div>
                      </div>

                      {/* DIAGNÓSTICOS INTELIGENTES DE CAUSA RAIZ */}
                      {group.diagnostics.length > 0 && (
                        <div className="divide-y divide-slate-800/60 border-b border-slate-800">
                          {group.diagnostics.map((diag, dIdx) => (
                            <div
                              key={dIdx}
                              className={`p-2.5 text-xs flex items-start gap-2.5 ${diag.severity === "critical"
                                  ? "bg-rose-950/30 text-rose-200"
                                  : diag.severity === "warning"
                                    ? "bg-amber-950/30 text-amber-200"
                                    : diag.severity === "ok"
                                      ? "bg-emerald-950/20 text-emerald-300"
                                      : "bg-sky-950/20 text-sky-200"
                                }`}
                            >
                              <div className="shrink-0 mt-0.5">
                                {diag.severity === "critical" ? (
                                  <AlertOctagon className="h-4 w-4 text-rose-400" />
                                ) : diag.severity === "warning" ? (
                                  <Zap className="h-4 w-4 text-amber-400" />
                                ) : diag.severity === "ok" ? (
                                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                                ) : (
                                  <Info className="h-4 w-4 text-sky-400" />
                                )}
                              </div>
                              <div className="space-y-1 min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-bold text-white text-[11px] flex items-center gap-1">
                                    {diag.title}
                                  </span>
                                  <Badge
                                    variant="outline"
                                    className={`text-[9px] px-1.5 py-0 uppercase font-mono ${diag.severity === "critical"
                                        ? "border-rose-500/50 text-rose-300 bg-rose-950/40"
                                        : diag.severity === "warning"
                                          ? "border-amber-500/50 text-amber-300 bg-amber-950/40"
                                          : "border-emerald-500/50 text-emerald-300 bg-emerald-950/40"
                                      }`}
                                  >
                                    {diag.summary}
                                  </Badge>
                                </div>
                                <p className="text-[11px] leading-tight text-slate-300">
                                  {diag.details}
                                </p>
                                <div className="pt-0.5 flex items-center gap-1.5 text-[10px] text-amber-300 font-mono">
                                  <Wrench className="h-3 w-3 shrink-0 text-amber-400" />
                                  <span><strong>Ação Recomendada:</strong> {diag.action}</span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* FILTRO DE FAIXA DE NÚMEROS DA RUA (Para ruas longas) */}
                      {group.clients.length > 6 && (
                        <div className="flex items-center gap-1 px-3 py-1.5 bg-slate-950/60 border-b border-slate-800/80 overflow-x-auto scrollbar-hide text-[10px]">
                          <span className="text-slate-500 flex items-center gap-1 font-mono shrink-0">
                            <Filter className="h-2.5 w-2.5" /> Trecho:
                          </span>
                          {["ALL", "1-100", "101-200", "201-500", "501+"].map((range) => {
                            const current = streetNumberRanges[group.street] || "ALL";
                            return (
                              <button
                                key={range}
                                onClick={() => setStreetNumberRanges((prev) => ({ ...prev, [group.street]: range }))}
                                className={`px-2 py-0.5 rounded font-mono shrink-0 transition-colors ${current === range
                                    ? "bg-emerald-500 text-slate-950 font-bold"
                                    : "bg-slate-900 border border-slate-800 text-slate-400 hover:text-white"
                                  }`}
                              >
                                {range === "ALL" ? "Todos" : range}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* ALERTA DE DEGRAU DE ATENUAÇÃO NO TRECHO */}
                      {group.stepDropNotice && (
                        <div className="p-2.5 bg-rose-500/10 border-b border-rose-500/20 text-rose-300 text-[11px] flex items-start gap-2">
                          <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                          <p className="leading-tight font-medium">
                            {group.stepDropNotice}
                          </p>
                        </div>
                      )}

                      {/* LISTA DE PONTOS DE ENDEREÇO DA RUA (CASAS E EDIFÍCIOS) */}
                      <div className="p-2.5 space-y-2.5">
                        {group.addressPoints.map((point) => {
                          const filteredClients = point.clients.filter((c) => {
                            const rx = c.onuRxPower || c.oltReceivePower || 0;
                            const isCritical = rx !== 0 && rx < -26.9;
                            const isWarning = rx !== 0 && rx >= -26.9 && rx < -23;
                            const isHealthy = rx >= -23;
                            const isOffline = rx === 0 || c.status !== "ON LINE";

                            if (fiberFilter === "LOS" && !isOffline) return false;
                            if (fiberFilter === "CRITICAL" && !isCritical) return false;
                            if (fiberFilter === "WARNING" && !isWarning) return false;
                            if (fiberFilter === "HEALTHY" && !isHealthy) return false;
                            if (fiberFilter === "PREVENTIVE" && !getClientTrend(c).isDegrading) return false;

                            const range = streetNumberRanges[group.street] || "ALL";
                            if (range === "ALL") return true;
                            const num = parseInt(c.number) || 0;
                            if (range === "1-100") return num >= 1 && num <= 100;
                            if (range === "101-200") return num >= 101 && num <= 200;
                            if (range === "201-500") return num >= 201 && num <= 500;
                            if (range === "501+") return num >= 501;
                            return true;
                          });

                          if (filteredClients.length === 0) return null;

                          // 1. CASO EDIFÍCIO / CONDOMÍNIO (múltiplos assinantes no mesmo número predial)
                          if (point.isBuilding) {
                            return (
                              <div
                                key={point.pointId}
                                className="rounded-2xl border-2 border-indigo-500/40 bg-slate-900/95 overflow-hidden shadow-md space-y-0"
                              >
                                {/* CABEÇALHO DO EDIFÍCIO / CONDOMÍNIO */}
                                <div className="p-3 bg-indigo-950/60 border-b border-indigo-500/30 flex items-start justify-between gap-2.5">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <div className="h-7 w-7 rounded-lg bg-indigo-500/30 text-indigo-300 flex items-center justify-center shrink-0 border border-indigo-500/40">
                                        <Building2 className="h-4 w-4" />
                                      </div>
                                      <span className="font-extrabold text-white text-sm sm:text-base">
                                        Edifício / Condomínio · Nº {point.displayNumber}
                                      </span>
                                      <Badge
                                        variant="outline"
                                        className="text-[10px] px-2 py-0.5 border-indigo-500/50 text-indigo-300 bg-indigo-950/80 font-mono font-bold"
                                      >
                                        {point.clients.length} Assinantes
                                      </Badge>
                                      {point.buildingStatus === "HEALTHY" && (
                                        <Badge variant="outline" className="text-[10px] px-2 py-0.5 border-emerald-500/60 text-emerald-300 bg-emerald-950/60 font-bold">
                                          Prumada OK ({point.avgRx.toFixed(1)} dBm)
                                        </Badge>
                                      )}
                                      {point.buildingStatus === "PARTIAL_DEFECT" && (
                                        <Badge variant="outline" className="text-[10px] px-2 py-0.5 border-amber-500/70 text-amber-200 bg-amber-950/70 font-extrabold">
                                          ⚠️ Falha Interna em Apto
                                        </Badge>
                                      )}
                                      {(point.buildingStatus === "BUILDING_FAILURE" || point.buildingStatus === "ALL_OFFLINE") && (
                                        <Badge variant="outline" className="text-[10px] px-2 py-0.5 border-rose-500/70 text-rose-200 bg-rose-950/70 font-extrabold animate-pulse">
                                          🚨 Falha na Entrada Geral
                                        </Badge>
                                      )}
                                    </div>

                                    {point.buildingDiagnostic && point.buildingStatus !== "HEALTHY" && (
                                      <p className="text-xs text-amber-200/90 mt-1.5 pl-9 leading-relaxed font-medium">
                                        <strong>Diagnóstico:</strong> {point.buildingDiagnostic.description}{" "}
                                        <span className="text-slate-300 block sm:inline mt-0.5 font-normal">({point.buildingDiagnostic.action})</span>
                                      </p>
                                    )}
                                  </div>

                                  <Button
                                    variant="outline"
                                    size="icon"
                                    onClick={() => openStreetMaps(group.street, `${group.neighborhood} Nº ${point.displayNumber}`)}
                                    className="h-10 w-10 rounded-xl text-indigo-300 hover:text-white hover:bg-indigo-900/60 border-indigo-500/40 bg-indigo-950/40 shrink-0 shadow-sm active:scale-90 transition-transform"
                                    title="Abrir condomínio no Maps"
                                  >
                                    <ExternalLink className="h-4 w-4" />
                                  </Button>
                                </div>

                                {/* LISTA DE APARTAMENTOS DO EDIFÍCIO */}
                                <div className="p-2.5 space-y-2 bg-slate-950/40">
                                  {filteredClients.map((client) => {
                                    const rx = client.onuRxPower || client.oltReceivePower || 0;
                                    const isCritical = rx !== 0 && rx < -26.9;
                                    const isWarning = rx !== 0 && rx >= -26.9 && rx < -23;
                                    const isOffline = rx === 0 || client.status !== "ON LINE";
                                    const clientDiag = diagnoseClientFault(client, group.clients);
                                    const clientTrend = getClientTrend(client);

                                    return (
                                      <div
                                        key={client.id}
                                        className={`p-3 rounded-xl border border-l-[6px] text-xs flex items-center justify-between gap-3 shadow-sm transition-all ${
                                          isCritical
                                            ? "border-l-rose-500 bg-rose-950/25 border-rose-500/50 text-rose-100"
                                            : isWarning
                                            ? "border-l-amber-500 bg-amber-950/20 border-amber-500/40 text-amber-100"
                                            : isOffline
                                            ? "border-l-slate-600 bg-slate-950/70 border-slate-800 text-slate-400"
                                            : "border-l-emerald-500 bg-slate-900/90 border-slate-800 text-slate-100"
                                        }`}
                                      >
                                        <div className="min-w-0 flex-1">
                                          <div className="flex items-center gap-2 font-bold flex-wrap">
                                            <span className="text-white text-xs sm:text-sm font-extrabold tracking-tight">
                                              {client.reference ? client.reference : `Unidade / ONU #${client.onuNumber}`}
                                            </span>
                                            {client.distance != null && client.distance > 0 && (
                                              <span className="text-xs font-mono text-sky-400 font-semibold px-1.5 py-0.5 rounded-md bg-sky-950/60 border border-sky-800/60 flex items-center gap-1">
                                                <Ruler className="h-3 w-3" /> {client.distance >= 1000 ? `${(client.distance / 1000).toFixed(2)} km` : `${client.distance} m`}
                                              </span>
                                            )}
                                            {point.buildingStatus === "PARTIAL_DEFECT" && isCritical && (
                                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-amber-500/60 text-amber-300 bg-amber-950/60 font-bold">
                                                Cabo interno do apto
                                              </Badge>
                                            )}
                                            {clientDiag.type === "LASER_ANOMALY" && (
                                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-rose-500/60 text-rose-300 bg-rose-950/60 font-bold">
                                                Laser ONU
                                              </Badge>
                                            )}
                                            {clientTrend.isDegrading && (
                                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-amber-500/60 text-amber-300 bg-amber-950/60 flex items-center gap-1 font-mono font-bold">
                                                <TrendingDown className="h-3 w-3 text-amber-400" />
                                                {clientTrend.deltaDb} dB
                                              </Badge>
                                            )}
                                          </div>
                                          <div className="text-xs text-slate-300 font-mono mt-1 flex items-center gap-2 flex-wrap">
                                            <span className="text-slate-200 font-medium truncate max-w-[150px] sm:max-w-none">Ref: {client.clientName}</span>
                                            <span className="text-slate-400">• ONU #{client.onuNumber || "?"}</span>
                                            <button
                                              onClick={() => copyToClipboard(client.ppoe, "Login PPPoE")}
                                              className="text-slate-300 hover:text-emerald-400 flex items-center gap-1 underline underline-offset-2 transition-colors cursor-pointer"
                                              title="Clique para copiar PPPoE"
                                            >
                                              <span>{client.ppoe || "Sem login"}</span>
                                              <Copy className="h-2.5 w-2.5 text-slate-400" />
                                            </button>
                                          </div>
                                        </div>

                                        <div className="flex items-center gap-2.5 shrink-0">
                                          <OpticalPowerGauge
                                            rxPower={rx}
                                            status={client.status}
                                            showGaugeBar={true}
                                            size="md"
                                            direction="ONU_RX"
                                            capturedAt={activeAnalysis.createdAt}
                                          />

                                          <Button
                                            variant="outline"
                                            size="icon"
                                            onClick={() => openMaps(client)}
                                            className="h-10 w-10 sm:h-9 sm:w-9 rounded-xl bg-slate-800/90 hover:bg-emerald-500 hover:text-slate-950 text-emerald-400 border border-slate-700/80 flex items-center justify-center active:scale-90 transition-all shadow-sm"
                                            title="Abrir localização no Maps"
                                          >
                                            <ExternalLink className="h-4 w-4" />
                                          </Button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          }

                          // 2. CASO CASA INDIVIDUAL (imóvel independente)
                          return filteredClients.map((client) => {
                            const rx = client.onuRxPower || client.oltReceivePower || 0;
                            const isCritical = rx !== 0 && rx < -26.9;
                            const isWarning = rx !== 0 && rx >= -26.9 && rx < -23;
                            const isOffline = rx === 0 || client.status !== "ON LINE";
                            const clientDiag = diagnoseClientFault(client, group.clients);
                            const clientTrend = getClientTrend(client);

                            return (
                              <div
                                key={client.id}
                                className={`p-3 rounded-2xl border border-l-[6px] text-xs flex items-center justify-between gap-3 shadow-sm transition-all ${
                                  isCritical
                                    ? "border-l-rose-500 bg-rose-950/25 border-rose-500/50 text-rose-100"
                                    : isWarning
                                    ? "border-l-amber-500 bg-amber-950/20 border-amber-500/40 text-amber-100"
                                    : isOffline
                                    ? "border-l-slate-600 bg-slate-950/70 border-slate-800 text-slate-400"
                                    : "border-l-emerald-500 bg-slate-900/90 border-slate-800/90 text-slate-100"
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2 font-bold flex-wrap">
                                    <div className="h-6 w-6 rounded-md bg-slate-800 text-slate-300 flex items-center justify-center shrink-0">
                                      <Home className="h-3.5 w-3.5 text-slate-300" />
                                    </div>
                                    <span className="text-white text-sm sm:text-base font-extrabold tracking-tight">
                                      Nº {client.number || "S/N"}
                                    </span>
                                    {client.reference && (
                                      <span className="text-xs text-slate-300 font-medium">
                                        ({client.reference})
                                      </span>
                                    )}
                                    {client.distance != null && client.distance > 0 && (
                                      <span className="text-xs font-mono text-sky-400 font-semibold px-1.5 py-0.5 rounded-md bg-sky-950/60 border border-sky-800/60 flex items-center gap-1">
                                        <Ruler className="h-3 w-3" /> {client.distance >= 1000 ? `${(client.distance / 1000).toFixed(2)} km` : `${client.distance} m`} OLT
                                      </span>
                                    )}
                                    {clientDiag.type === "ISOLATED_DROP" && (
                                      <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-amber-500/60 text-amber-300 bg-amber-950/60 font-bold">
                                        Drop / Conector
                                      </Badge>
                                    )}
                                    {clientDiag.type === "LASER_ANOMALY" && (
                                      <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-rose-500/60 text-rose-300 bg-rose-950/60 font-bold">
                                        Laser ONU Anômalo
                                      </Badge>
                                    )}
                                    {clientTrend.isDegrading && (
                                      <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-amber-500/60 text-amber-300 bg-amber-950/60 flex items-center gap-1 font-mono font-bold">
                                        <TrendingDown className="h-3 w-3 text-amber-400" />
                                        {clientTrend.deltaDb} dB
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="text-xs text-slate-300 font-mono mt-1 flex items-center gap-2 flex-wrap">
                                    <span className="text-slate-200 font-medium truncate max-w-[150px] sm:max-w-none">Ref: {client.clientName}</span>
                                    <span className="text-slate-400">• ONU #{client.onuNumber || "?"}</span>
                                    <button
                                      onClick={() => copyToClipboard(client.ppoe, "Login PPPoE")}
                                      className="text-slate-300 hover:text-emerald-400 flex items-center gap-1 underline underline-offset-2 transition-colors cursor-pointer"
                                      title="Clique para copiar PPPoE"
                                    >
                                      <span>{client.ppoe || "Sem login"}</span>
                                      <Copy className="h-2.5 w-2.5 text-slate-400" />
                                    </button>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2.5 shrink-0">
                                  <OpticalPowerGauge
                                    rxPower={rx}
                                    status={client.status}
                                    showGaugeBar={true}
                                    size="md"
                                    direction="ONU_RX"
                                    capturedAt={activeAnalysis.createdAt}
                                  />

                                  <Button
                                    variant="outline"
                                    size="icon"
                                    onClick={() => openMaps(client)}
                                    className="h-10 w-10 sm:h-9 sm:w-9 rounded-xl bg-slate-800/90 hover:bg-emerald-500 hover:text-slate-950 text-emerald-400 border border-slate-700/80 flex items-center justify-center active:scale-90 transition-all shadow-sm"
                                    title="Abrir casa no Google Maps"
                                  >
                                    <ExternalLink className="h-4 w-4" />
                                  </Button>
                                </div>
                              </div>
                            );
                          });
                        })}
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {/* ========================================================= */}
            {/* 2. MODO: POR CASCATA DE CTOs                             */}
            {/* ========================================================= */}
            {viewMode === "CASCADE" && (
              <div className="space-y-4 pt-1">
                {cascadeReport?.levels.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400 bg-slate-900/40 rounded-xl border border-slate-800">
                    Nenhum nível de cascata identificado nesta PON.
                  </div>
                ) : (
                  cascadeReport?.levels.map((lvl) => {
                    const defectNodes = lvl.nodes.filter((n) => n.classification === "POSSIBLE_DEFECT");

                    return (
                      <div
                        key={lvl.level}
                        className="bg-slate-900/70 border border-slate-800 rounded-xl overflow-hidden shadow-sm"
                      >
                        {/* CABEÇALHO DO NÍVEL DE CASCATA */}
                        <div className="p-3 bg-slate-800/60 border-b border-slate-800 flex items-center justify-between">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                                Nível {lvl.level} (Splitter 1x2)
                              </span>
                              <span className="text-xs text-slate-300 font-mono">
                                Mediana: <strong>{lvl.medianRx.toFixed(1)} dBm</strong>
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              {lvl.nodes.length} clientes conectados neste degrau
                            </p>
                          </div>

                          {defectNodes.length > 0 && (
                            <Badge className="bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[10px]">
                              {defectNodes.length} Atenuados
                            </Badge>
                          )}
                        </div>

                        {/* LISTA DE GRUPOS/CAIXAS DESTE NÍVEL */}
                        <div className="p-2.5 space-y-3">
                          {lvl.groups.map((group) => (
                            <div key={group.id} className="space-y-1.5">
                              <div className="text-[11px] font-semibold text-slate-300 flex items-center justify-between px-1">
                                <span className="flex items-center gap-1 text-slate-400">
                                  <MapPin className="h-3 w-3 text-emerald-400" />
                                  {group.name}
                                </span>
                                <span className="text-[10px] font-mono text-slate-400">
                                  {group.nodes.length} ONUs
                                </span>
                              </div>

                              <div className="space-y-1.5">
                                {group.nodes.map((node) => {
                                  const c = node.client;
                                  const isDefect = node.classification === "POSSIBLE_DEFECT";

                                  return (
                                    <div
                                      key={c.id}
                                      className={`p-2.5 rounded-lg border text-xs flex items-center justify-between gap-3 ${isDefect
                                          ? "bg-rose-950/30 border-rose-500/50 text-rose-200"
                                          : "bg-slate-950/60 border-slate-800 text-slate-200"
                                        }`}
                                    >
                                      <div className="min-w-0 flex-1">
                                        <div className="font-bold flex items-center gap-1.5">
                                          <span>Nº {c.number || "S/N"}</span>
                                          {c.reference && (
                                            <span className="text-[10px] text-slate-400 font-normal truncate">
                                              ({c.reference})
                                            </span>
                                          )}
                                        </div>
                                        <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                                          {node.reason}
                                        </p>
                                      </div>

                                      <div className="flex items-center gap-2 shrink-0">
                                        <div className="text-right">
                                          <div
                                            className={`font-mono font-bold ${isDefect ? "text-rose-400" : "text-emerald-400"
                                              }`}
                                          >
                                            {c.oltReceivePower.toFixed(2)} dBm
                                          </div>
                                          <div className="text-[9px] text-slate-400 font-mono">
                                            Δ {node.deltaFromMedian > 0 ? `+${node.deltaFromMedian.toFixed(1)}` : node.deltaFromMedian.toFixed(1)} dB
                                          </div>
                                        </div>

                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          onClick={() => openMaps(c)}
                                          className="h-8 w-8 text-slate-400 hover:text-white hover:bg-slate-800"
                                          title="Traçar rota no Maps"
                                        >
                                          <ExternalLink className="h-3.5 w-3.5" />
                                        </Button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* ========================================================= */}
            {/* 3. MODO: DIAGRAMA UNIFILAR / TOPOLOGIA GPON               */}
            {/* ========================================================= */}
            {viewMode === "TOPOLOGY" && (
              <UnifilarTopology
                clients={activeAnalysis.clients}
                oltName={currentOlt?.name || activeAnalysis.oltName}
                slot={activeAnalysis.slot}
                pon={activeAnalysis.pon}
                onSelectStreet={(street) => {
                  setSearch(street);
                  setViewMode("STREETS");
                }}
              />
            )}

            {/* ========================================================= */}
            {/* 3.1 MODO: MAPA OPERACIONAL FTTH                           */}
            {/* ========================================================= */}
            {viewMode === "MAP" && (
              <Suspense
                fallback={
                  <div className="flex items-center justify-center h-[420px] rounded-xl border border-white/10 bg-slate-900/60 text-xs text-slate-400">
                    Carregando mapa operacional FTTH...
                  </div>
                }
              >
                <FtthMapContainer
                  activeAnalysis={activeAnalysis}
                  currentCity={currentCity}
                  sunMode={sunMode}
                  onAnalysisUpdated={(updated) => {
                    setAnalyses((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
                  }}
                />
              </Suspense>
            )}

            {/* ========================================================= */}
            {/* 4. MODO: MANUTENÇÃO PREVENTIVA (DEGRADAÇÃO LENTA)         */}
            {/* ========================================================= */}
            {viewMode === "PREVENTIVE" && (
              <div className="space-y-4 pt-1">
                <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-300 flex items-start gap-2.5">
                  <Activity className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-amber-200">Motor de Análise Preventiva Temporal:</span>
                    <p className="text-slate-300 mt-0.5">
                      Monitore ONUs cuja potência óptica sofreu perdas graduais (&Delta; &ge; 1.5 dB) entre leituras de telemetria. Agir nestes pontos evita que o cliente caia em LOS por atenuação acumulada em conectores ou dobras de drop.
                    </p>
                  </div>
                </div>

                {preventiveReport.degradedClients.length === 0 ? (
                  <div className="p-8 text-center bg-slate-900/40 rounded-xl border border-slate-800 text-xs text-slate-400">
                    <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto mb-2" />
                    Nenhuma degradação óptica lenta detectada no histórico desta PON. A rede mantém níveis de sinal estáveis.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {preventiveReport.degradedClients.map(({ client, trend, recommendation }) => {
                      const clientAddress = [client.street, client.number ? `Nº ${client.number}` : "S/N"].filter(Boolean).join(", ");
                      const isFastDegrade = trend.severity === "critical" || trend.deltaDb <= -3.0;

                      return (
                        <div
                          key={client.id}
                          className="bg-slate-900 border border-l-[6px] border-l-amber-500 border-amber-500/40 rounded-2xl p-4 space-y-3 hover:border-amber-400/70 transition-all shadow-md"
                        >
                          {/* NÍVEL 1 & 2: ENDEREÇO E PERDA ÓPTICA */}
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <MapPin className="h-4 w-4 text-amber-400 shrink-0" />
                                <span className="font-bold text-sm sm:text-base text-white">
                                  {clientAddress || "Sem endereço cadastrado"}
                                </span>
                              </div>
                              <div className="text-xs text-slate-300 mt-1 flex flex-wrap items-center gap-2">
                                <span className="text-amber-200/90 font-medium">Ref: {client.clientName || client.reference || "Sem ref"}</span>
                                {client.onuNumber && <span className="text-slate-400">• ONU #{client.onuNumber}</span>}
                                {client.ppoe && (
                                  <button
                                    onClick={() => copyToClipboard(client.ppoe, "Login PPPoE")}
                                    className="text-slate-300 hover:text-emerald-400 flex items-center gap-1 underline underline-offset-2 transition-colors cursor-pointer"
                                    title="Clique para copiar PPPoE"
                                  >
                                    <Copy className="h-3 w-3 text-slate-400" />
                                    {client.ppoe}
                                  </button>
                                )}
                                {client.distance !== undefined && (
                                  <span className="text-cyan-400 font-mono font-medium">
                                    • {client.distance >= 1000 ? `${(client.distance / 1000).toFixed(2)} km` : `${client.distance} m`} da OLT
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-col items-end shrink-0 gap-1.5">
                              <Badge
                                variant="outline"
                                className={`text-xs font-extrabold px-2.5 py-1 rounded-lg border ${isFastDegrade
                                    ? "bg-rose-500/20 text-rose-300 border-rose-500/50"
                                    : "bg-amber-500/20 text-amber-300 border-amber-500/50"
                                  }`}
                              >
                                {trend.deltaDb > 0 ? `+${trend.deltaDb.toFixed(1)}` : trend.deltaDb.toFixed(1)} dB (Perda)
                              </Badge>
                              <span className="text-[11px] text-slate-400 font-mono">
                                {trend.initialRx.toFixed(1)} &rarr; {trend.currentRx.toFixed(1)} dBm
                              </span>
                            </div>
                          </div>

                          {/* NÍVEL 3: INSTRUMENTAÇÃO ÓPTICA COM MEDIDOR VISUAL */}
                          <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <OpticalPowerGauge
                              rxPower={trend.currentRx}
                              status={client.status}
                              showGaugeBar={true}
                              direction="ONU_RX"
                              capturedAt={activeAnalysis.createdAt}
                            />
                            <div className="flex items-center gap-1.5 text-xs text-slate-300">
                              <Clock className="h-4 w-4 text-amber-400 shrink-0" />
                              <span className="font-medium">{trend.trendText || recommendation}</span>
                            </div>
                          </div>

                          {/* AÇÕES DE CAMPO COM ALVOS DE TOQUE GRANDES (MIN 42PX) */}
                          <div className="grid grid-cols-2 gap-2 pt-1">
                            <Button
                              onClick={() => openMaps(client)}
                              className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm h-11 rounded-xl gap-2 shadow-sm active:scale-95 transition-transform"
                            >
                              <ExternalLink className="h-4 w-4" />
                              Rota Maps
                            </Button>
                            <Button
                              onClick={() => shareDegradedClientAlert(client, trend, recommendation)}
                              variant="outline"
                              className="w-full border-sky-500/50 text-sky-400 hover:text-sky-300 hover:bg-sky-950/30 font-bold text-xs sm:text-sm h-11 rounded-xl gap-2 active:scale-95 transition-transform"
                            >
                              <Share2 className="h-4 w-4" />
                              Alerta Equipe
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ========================================================= */}
            {/* 5. MODO: CRÍTICOS / CAÇA A ATENUAÇÃO                     */}
            {/* ========================================================= */}
            {viewMode === "CRITICAL" && (
              <div className="space-y-3 pt-1">
                <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300 flex items-start gap-2">
                  <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                  <p>
                    Listando apenas pontos com <strong>atenuação severa (&lt; -27 dBm)</strong> ou <strong>sem luz / rompimento (LOS)</strong>. Dirija-se aos endereços abaixo para verificar splitters, fusões ou dobras no drop.
                  </p>
                </div>

                {criticalClients.length === 0 ? (
                  <div className="p-8 text-center bg-slate-900/40 rounded-xl border border-slate-800 text-xs text-slate-400">
                    <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto mb-2" />
                    Parabéns! Nenhuma atenuação crítica identificada nesta PON.
                  </div>
                ) : (
                  criticalClients.map((client) => {
                    const rx = client.onuRxPower || client.oltReceivePower || 0;

                    return (
                      <div
                        key={client.id}
                        className="bg-slate-900 border border-l-[6px] border-l-rose-500 border-rose-500/50 rounded-2xl p-4 space-y-3.5 shadow-md hover:border-rose-400/80 transition-all"
                      >
                        {/* NÍVEL 1: ENDEREÇO CRÍTICO E STATUS DE SINAL */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-start gap-2">
                              <MapPin className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
                              <div>
                                <h3 className="text-base sm:text-lg font-extrabold text-white leading-tight">
                                  {client.street}, Nº {client.number || "S/N"}
                                </h3>
                                {client.reference && (
                                  <p className="text-xs sm:text-sm text-amber-300 font-semibold mt-1">
                                    Ref: {client.reference}
                                  </p>
                                )}
                                {client.neighborhood && (
                                  <p className="text-[11px] text-slate-400 uppercase font-mono mt-0.5">
                                    Bairro: {client.neighborhood}
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0">
                            <OpticalPowerGauge
                              rxPower={rx}
                              status={client.status}
                              showGaugeBar={true}
                              direction="ONU_RX"
                              capturedAt={activeAnalysis.createdAt}
                            />
                          </div>
                        </div>

                        {/* NÍVEL 2 & 3: DETALHES DE IDENTIFICAÇÃO NA CAIXA / DROP */}
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 font-mono bg-slate-950/80 p-2.5 rounded-xl border border-slate-800">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-white">ONU #{client.onuNumber || "?"}</span>
                            {client.ppoe && (
                              <button
                                onClick={() => copyToClipboard(client.ppoe, "Login PPPoE")}
                                className="text-slate-300 hover:text-emerald-400 flex items-center gap-1 underline underline-offset-2 transition-colors cursor-pointer"
                                title="Clique para copiar PPPoE"
                              >
                                <Copy className="h-3 w-3 text-slate-400" />
                                {client.ppoe}
                              </button>
                            )}
                            {client.distance !== undefined && (
                              <span className="text-cyan-400 font-medium">
                                • {client.distance >= 1000 ? `${(client.distance / 1000).toFixed(2)} km` : `${client.distance} m`} da OLT
                              </span>
                            )}
                          </div>
                          <div className="text-slate-400 text-[11px]">
                            MAC: {client.mac || "—"}
                          </div>
                        </div>

                        {/* AÇÕES DE CAMPO COM GRANDES BOTÕES DE TOQUE (44PX) */}
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <Button
                            onClick={() => openMaps(client)}
                            className="w-full bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs sm:text-sm h-11 rounded-xl gap-2 shadow-sm active:scale-95 transition-transform"
                          >
                            <Navigation className="h-4 w-4" />
                            Abrir Rota Maps
                          </Button>
                          <Button
                            onClick={() => shareCriticalClientAlert(client)}
                            variant="outline"
                            className="w-full border-emerald-500/50 text-emerald-400 hover:text-emerald-300 hover:bg-emerald-950/30 font-bold text-xs sm:text-sm h-11 rounded-xl gap-2 active:scale-95 transition-transform"
                          >
                            <Share2 className="h-4 w-4" />
                            WhatsApp Equipe
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </>
        ) : (
          <div className="text-center py-16 px-4 bg-slate-900/40 rounded-2xl border border-slate-800 space-y-3">
            <Radio className="h-10 w-10 text-slate-600 mx-auto animate-pulse" />
            <h3 className="text-sm font-semibold text-slate-300">
              Nenhuma análise de PON encontrada
            </h3>
            <p className="text-xs text-slate-500 max-w-xs mx-auto">
              Aguardando o NOC / Call Center disponibilizar os dados das portas desta OLT.
            </p>
            <div className="pt-2 flex justify-center">
              <Button
                variant="outline"
                size="sm"
                onClick={() => syncNow(true)}
                className="text-xs border-slate-700"
              >
                Atualizar dados
              </Button>
            </div>
          </div>
        )}
      </main>

      {/* BARRA DE NAVEGAÇÃO INFERIOR (MOBILE - OPERAÇÃO COM 1 MÃO) */}
      {activeAnalysis && (
        <nav
          aria-label="Navegação rápida de campo"
          className={`md:hidden fixed bottom-0 inset-x-0 z-40 border-t px-2 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] ${
            sunMode
              ? "bg-white border-slate-300 text-slate-900 shadow-[0_-4px_16px_rgba(15,23,42,0.1)]"
              : "bg-slate-950/95 border-slate-800 text-slate-200 shadow-[0_-4px_20px_rgba(0,0,0,0.65)]"
          }`}
        >
          <div className="grid grid-cols-5 gap-1 max-w-md mx-auto">
            {(
              [
                { id: "STREETS", label: "Ruas", icon: MapPin, activeClass: "text-emerald-400" },
                { id: "CASCADE", label: "Cascata", icon: Layers, activeClass: "text-emerald-400" },
                { id: "MAP", label: "Mapa", icon: Compass, activeClass: "text-emerald-400" },
                { id: "PREVENTIVE", label: "Preventivo", icon: Activity, activeClass: "text-amber-400" },
                { id: "CRITICAL", label: "Críticos", icon: AlertTriangle, activeClass: "text-rose-400" },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const isActive = viewMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setViewMode(item.id)}
                  className={`flex flex-col items-center justify-center min-h-[44px] rounded-xl text-[11px] font-semibold transition-colors active:scale-95 ${
                    isActive
                      ? sunMode
                        ? "bg-slate-900 text-white"
                        : `bg-slate-800/90 ${item.activeClass}`
                      : sunMode
                        ? "text-slate-600 hover:bg-slate-100"
                        : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Icon className="h-4 w-4 mb-0.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* MODAL DE BUSCA GLOBAL EM TODA A REDE */}
      <GlobalSearchDialog
        open={globalSearchOpen}
        onOpenChange={setGlobalSearchOpen}
        analyses={analyses}
        cities={cities}
        onSelectResult={handleSelectGlobalResult}
      />
    </div>
  );
}
