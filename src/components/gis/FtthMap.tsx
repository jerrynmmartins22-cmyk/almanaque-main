import { useEffect, useRef, useState, useMemo } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type {
  GeoClient,
  MapTileLayerType,
  StreetGisSummary,
  StreetGeometryData,
} from "@/types/gis";
import {
  Crosshair,
  Layers,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
  Loader2,
  AlertCircle,
  Activity,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface FtthMapProps {
  geoClients: GeoClient[];
  selectedClient: GeoClient | null;
  onSelectClient: (client: GeoClient | null) => void;
  selectedStreetSummary: StreetGisSummary | null;
  streetGeometry: StreetGeometryData | null;
  isLoadingGeometry?: boolean;
  onSelectStreet: (streetName: string) => void;
  streetSummaries?: StreetGisSummary[];
  allStreetGeometries?: Record<string, StreetGeometryData>;
  showSignalLines?: boolean;
  onToggleSignalLines?: (show: boolean) => void;
  sunMode?: boolean;
}

export function FtthMap({
  geoClients,
  selectedClient,
  onSelectClient,
  selectedStreetSummary,
  streetGeometry,
  isLoadingGeometry = false,
  onSelectStreet,
  streetSummaries = [],
  allStreetGeometries = {},
  showSignalLines = true,
  onToggleSignalLines,
  sunMode = false,
}: FtthMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const streetLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const technicianMarkerRef = useRef<L.Marker | null>(null);

  // Inicia em Satélite Híbrido (igual à foto de referência do usuário)
  const [activeLayer, setActiveLayer] = useState<MapTileLayerType>("google-hybrid");
  const [showLayerMenu, setShowLayerMenu] = useState(false);
  const [isLocatingTechnician, setIsLocatingTechnician] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Provedores de Camadas de Mapa
  const tileUrls: Record<
    MapTileLayerType,
    { url: string; attribution: string; subdomains?: string[] }
  > = {
    "google-hybrid": {
      url: "https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}",
      attribution: "&copy; Google Maps Satélite",
    },
    "google-streets": {
      url: "https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}",
      attribution: "&copy; Google Maps",
    },
    osm: {
      url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution: "&copy; OpenStreetMap contributors",
      subdomains: ["a", "b", "c"],
    },
    "carto-dark": {
      url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
      attribution: "&copy; CartoDB Dark Matter",
      subdomains: ["a", "b", "c", "d"],
    },
    "carto-light": {
      url: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
      attribution: "&copy; CartoDB Positron",
      subdomains: ["a", "b", "c", "d"],
    },
  };

  // 1. Inicializa o Mapa Leaflet
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const initialLat = geoClients.length > 0 ? geoClients[0].latitude : -23.5505;
      const initialLng = geoClients.length > 0 ? geoClients[0].longitude : -46.6333;

      const map = L.map(mapContainerRef.current, {
        center: [initialLat, initialLng],
        zoom: 16,
        zoomControl: false,
        attributionControl: false,
      });

      const provider = tileUrls[activeLayer];
      const layer = L.tileLayer(provider.url, {
        maxZoom: 20,
        subdomains: provider.subdomains || [],
      }).addTo(map);

      tileLayerRef.current = layer;

      // Grupo para traçado viário colorido (Red, Yellow, Green)
      const streetGroup = L.layerGroup().addTo(map);
      streetLayerGroupRef.current = streetGroup;

      // Grupo para marcadores dos clientes
      const markersLayer = L.layerGroup().addTo(map);
      markersLayerRef.current = markersLayer;

      mapInstanceRef.current = map;
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // 2. Alterna a camada de Tiles
  useEffect(() => {
    if (!mapInstanceRef.current || !tileLayerRef.current) return;

    mapInstanceRef.current.removeLayer(tileLayerRef.current);
    const provider = tileUrls[activeLayer];
    const newLayer = L.tileLayer(provider.url, {
      maxZoom: 20,
      subdomains: provider.subdomains || [],
    }).addTo(mapInstanceRef.current);

    tileLayerRef.current = newLayer;
  }, [activeLayer]);

  // 3. Renderiza o Traçado Semafórico das Ruas:
  // - VERMELHO: Sinal Ruim / LOSS / Falha (com badge "[⚠ FALHA]" flutuante)
  // - AMARELO: Sinal Perto do Limite (Atenção)
  // - VERDE: Sinal Bom / Normal
  useEffect(() => {
    if (!mapInstanceRef.current || !streetLayerGroupRef.current) return;

    streetLayerGroupRef.current.clearLayers();

    if (!showSignalLines) return;

    // Lista de ruas a desenhar
    const summariesToRender =
      streetSummaries.length > 0
        ? streetSummaries
        : selectedStreetSummary
          ? [selectedStreetSummary]
          : [];

    summariesToRender.forEach((summary) => {
      // 1. Obtém os segmentos da geometria da via
      let segments: [number, number][][] = [];

      if (
        streetGeometry &&
        streetGeometry.street === summary.street &&
        streetGeometry.status === "found"
      ) {
        segments = streetGeometry.segments;
      } else if (
        allStreetGeometries[summary.street] &&
        allStreetGeometries[summary.street].status === "found"
      ) {
        segments = allStreetGeometries[summary.street].segments;
      } else if (summary.geometry && summary.geometry.status === "found") {
        segments = summary.geometry.segments;
      } else if (summary.clientCoordinates && summary.clientCoordinates.length >= 2) {
        // Fallback: sequência conectando os clientes da rua ordenados por número predial
        segments = [summary.clientCoordinates];
      }

      if (segments.length === 0) return;

      const isSelected = selectedStreetSummary?.street === summary.street;

      // 2. Determinação de Cores e Estilo conforme a Saúde do Sinal
      // VERMELHO: Sinal Ruim / LOS / Falha
      // AMARELO: Sinal Perto do Limite (Atenção)
      // VERDE: Sinal Bom / Normal
      let casingColor = "#10b981"; // Verde (Bom)
      let coreColor = "#22c55e";
      let haloWeight = isSelected ? 12 : 8;
      let coreWeight = isSelected ? 6 : 4.5;
      let badgeType: "CRITICAL" | "WARNING" | "NONE" = "NONE";

      if (
        summary.healthStatus === "CRITICAL" ||
        summary.offlineCount > 0 ||
        summary.criticalCount > 0
      ) {
        casingColor = "#ef4444"; // Vermelho vibrante
        coreColor = "#dc2626";
        haloWeight = isSelected ? 14 : 9;
        coreWeight = isSelected ? 7 : 5;
        badgeType = "CRITICAL";
      } else if (summary.healthStatus === "WARNING" || summary.warningCount > 0) {
        casingColor = "#f59e0b"; // Amarelo / Âmbar
        coreColor = "#eab308";
        haloWeight = isSelected ? 12 : 8;
        coreWeight = isSelected ? 6 : 4.5;
        badgeType = "WARNING";
      }

      // Se a rua estiver selecionada, adiciona halo externo luminoso extra
      if (isSelected) {
        segments.forEach((segment) => {
          if (segment.length < 2) return;
          L.polyline(segment, {
            color: "#38bdf8", // Sky 400 luminoso de seleção
            weight: haloWeight + 5,
            opacity: 0.7,
            lineCap: "round",
            lineJoin: "round",
          }).addTo(streetLayerGroupRef.current!);
        });
      }

      // 3. Desenha a linha da rua (Casing + Core)
      segments.forEach((segment) => {
        if (segment.length < 2) return;

        // Casing externo (brilho / glow de contraste)
        L.polyline(segment, {
          color: casingColor,
          weight: haloWeight,
          opacity: 0.5,
          lineCap: "round",
          lineJoin: "round",
        }).addTo(streetLayerGroupRef.current!);

        // Linha central nítida
        const coreLine = L.polyline(segment, {
          color: coreColor,
          weight: coreWeight,
          opacity: 0.95,
          lineCap: "round",
          lineJoin: "round",
        }).addTo(streetLayerGroupRef.current!);

        // Tooltip semafórico profissional
        coreLine.bindTooltip(
          `<div class="p-1 text-xs space-y-1">` +
            `<div class="font-extrabold text-white text-sm">${summary.street}</div>` +
            `<div class="flex items-center gap-1 font-bold" style="color: ${coreColor}">` +
            `<span>● ${summary.statusBadgeLabel}</span>` +
            `</div>` +
            `<div class="text-slate-300">${summary.totalClients} pontos (${summary.onlineCount} ON, ${summary.offlineCount} OFF)</div>` +
            (summary.biasAnomalyCount > 0
              ? `<div class="text-amber-300 font-semibold">⚠ ${summary.biasAnomalyCount} ponto(s) com BIAS fora do padrão</div>`
              : "") +
            `<div class="text-slate-400">Sinal Médio: <strong>${summary.avgRx !== 0 ? summary.avgRx.toFixed(1) + " dBm" : "Sem leitura"}</strong></div>` +
            `</div>`,
          { sticky: true, opacity: 0.95 },
        );

        coreLine.on("click", () => {
          onSelectStreet(summary.street);
        });
      });

      // 4. Badge Semafórico na Rua (Ex: "⚠ FALHA", igual à imagem enviada pelo usuário)
      if (badgeType === "CRITICAL") {
        const flatPts = segments.flat();
        const midIdx = Math.floor(flatPts.length / 2);
        const midCoord = flatPts[midIdx] || summary.clientCoordinates[0];

        if (midCoord) {
          const badgeHtml = `
            <div class="cursor-pointer group flex items-center shadow-2xl active:scale-95 transition-transform" style="transform: translate(-50%, -50%);">
              <div class="px-2.5 py-1 rounded-full bg-red-600 text-white font-black text-xs border-2 border-white flex items-center gap-1.5 shadow-lg shadow-red-950/80 animate-pulse">
                <span>⚠ FALHA</span>
                ${summary.offlineCount > 0 ? `<span class="bg-red-900/90 text-[10px] px-1.5 py-0.2 rounded-full font-mono">${summary.offlineCount} OFF</span>` : ""}
              </div>
            </div>
          `;

          const badgeIcon = L.divIcon({
            className: "ftth-street-fault-badge",
            html: badgeHtml,
            iconSize: [0, 0],
          });

          const badgeMarker = L.marker(midCoord, { icon: badgeIcon }).addTo(
            streetLayerGroupRef.current!,
          );
          badgeMarker.on("click", () => {
            onSelectStreet(summary.street);
          });
        }
      } else if (badgeType === "WARNING" && summary.warningCount >= 2) {
        const flatPts = segments.flat();
        const midIdx = Math.floor(flatPts.length / 2);
        const midCoord = flatPts[midIdx] || summary.clientCoordinates[0];

        if (midCoord) {
          const badgeHtml = `
            <div class="cursor-pointer group flex items-center shadow-lg active:scale-95 transition-transform" style="transform: translate(-50%, -50%);">
              <div class="px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 font-black text-[11px] border-2 border-white flex items-center gap-1">
                <span>▲ SINAL PERTO</span>
                <span class="bg-amber-600/70 text-slate-950 text-[10px] px-1 rounded-full font-mono font-bold">${summary.warningCount}</span>
              </div>
            </div>
          `;

          const badgeIcon = L.divIcon({
            className: "ftth-street-warning-badge",
            html: badgeHtml,
            iconSize: [0, 0],
          });

          const badgeMarker = L.marker(midCoord, { icon: badgeIcon }).addTo(
            streetLayerGroupRef.current!,
          );
          badgeMarker.on("click", () => {
            onSelectStreet(summary.street);
          });
        }
      }
    });

    // 5. Enquadramento de zoom se houver rua selecionada
    if (selectedStreetSummary && selectedStreetSummary.clientCoordinates.length > 0) {
      const bounds = L.latLngBounds(selectedStreetSummary.clientCoordinates);
      mapInstanceRef.current.fitBounds(bounds, { padding: [55, 55], maxZoom: 18 });
    }
  }, [
    showSignalLines,
    streetSummaries,
    selectedStreetSummary,
    streetGeometry,
    allStreetGeometries,
  ]);

  // 4. Enquadramento global se não houver rua selecionada
  useEffect(() => {
    if (!mapInstanceRef.current || selectedStreetSummary || geoClients.length === 0) return;

    const allCoords = geoClients.map((gc) => [gc.latitude, gc.longitude] as [number, number]);
    if (allCoords.length > 0) {
      const bounds = L.latLngBounds(allCoords);
      mapInstanceRef.current.fitBounds(bounds, { padding: [40, 40], maxZoom: 17 });
    }
  }, [geoClients, selectedStreetSummary]);

  // 5. Renderiza marcadores com ícones semafóricos e destaque viário
  useEffect(() => {
    if (!mapInstanceRef.current || !markersLayerRef.current) return;

    markersLayerRef.current.clearLayers();

    geoClients.forEach((gc) => {
      const isSelected = selectedClient?.client.id === gc.client.id;
      const isPartOfSelectedStreet = selectedStreetSummary?.street === gc.client.street;
      const hasStreetSelected = !!selectedStreetSummary;

      // Cores semafóricas dos clientes
      let markerBg = "#10b981"; // Normal (Verde)
      let markerBorder = "#047857";
      let statusIcon = "✓";

      if (gc.isOffline) {
        markerBg = "#64748b"; // Offline / LOS (Cinza/Escuro)
        markerBorder = "#334155";
        statusIcon = "✕";
      } else if (gc.signalCategory === "CRITICAL" || gc.signalCategory === "OVERLOAD") {
        markerBg = "#ef4444"; // Crítico (Vermelho)
        markerBorder = "#b91c1c";
        statusIcon = "!";
      } else if (gc.signalCategory === "WARNING") {
        markerBg = "#f59e0b"; // Atenção (Âmbar)
        markerBorder = "#b45309";
        statusIcon = "▲";
      }

      // Estilo de foco na rua selecionada
      const opacityClass =
        hasStreetSelected && !isPartOfSelectedStreet ? "opacity-50 scale-90" : "opacity-100";
      const highlightRing = isPartOfSelectedStreet
        ? `box-shadow: 0 0 0 3px #38bdf8, 0 4px 12px rgba(0,0,0,0.5);`
        : `box-shadow: 0 3px 8px rgba(0,0,0,0.4);`;

      const html = `
        <div class="relative cursor-pointer transition-all duration-200 ${opacityClass} ${isSelected ? "scale-125 z-50" : "hover:scale-115"}">
          <div style="background-color: ${markerBg}; border: 2.5px solid ${isSelected ? "#ffffff" : markerBorder}; ${highlightRing}" 
               class="h-8 w-8 rounded-full flex items-center justify-center text-white font-extrabold text-xs">
            ${statusIcon}
          </div>
          ${
            isSelected
              ? `<div class="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-white rotate-45 border-r border-b border-slate-700"></div>`
              : ""
          }
        </div>
      `;

      const customIcon = L.divIcon({
        className: "custom-ftth-marker",
        html,
        iconSize: [32, 32],
        iconAnchor: [16, 32],
      });

      const marker = L.marker([gc.latitude, gc.longitude], { icon: customIcon });

      marker.on("click", () => {
        onSelectClient(gc);
        if (gc.client.street) {
          onSelectStreet(gc.client.street);
        }
      });

      marker.bindTooltip(
        `<strong>${gc.client.clientName || `ONU #${gc.client.onuNumber}`}</strong><br/>` +
          `${gc.client.street}, Nº ${gc.client.number || "S/N"}<br/>` +
          `Sinal: <strong>${gc.rxPower !== 0 ? gc.rxPower.toFixed(1) + " dBm" : "Sem luz"}</strong>`,
        { direction: "top", offset: [0, -28], opacity: 0.95 },
      );

      marker.addTo(markersLayerRef.current!);
    });
  }, [geoClients, selectedClient, selectedStreetSummary]);

  // 6. Geolocalização GPS do Técnico
  const handleLocateTechnician = () => {
    if (!navigator.geolocation) {
      toast.error("Geolocalização não disponível no dispositivo.");
      return;
    }

    setIsLocatingTechnician(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocatingTechnician(false);
        const { latitude, longitude, accuracy } = pos.coords;

        if (mapInstanceRef.current) {
          mapInstanceRef.current.setView([latitude, longitude], 17);

          if (technicianMarkerRef.current) {
            technicianMarkerRef.current.remove();
          }

          const techIcon = L.divIcon({
            className: "technician-gps-marker",
            html: `
              <div class="relative flex items-center justify-center">
                <span class="absolute h-10 w-10 rounded-full bg-sky-500/30 animate-ping"></span>
                <span class="h-6 w-6 rounded-full bg-sky-500 border-2 border-white shadow-xl flex items-center justify-center text-white text-[10px] font-bold">
                  ★
                </span>
              </div>
            `,
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          });

          const techMarker = L.marker([latitude, longitude], { icon: techIcon })
            .bindPopup(
              `<strong>Você está aqui</strong><br/>Precisão GPS: ~${Math.round(accuracy)}m`,
            )
            .addTo(mapInstanceRef.current);

          technicianMarkerRef.current = techMarker;
          toast.success("Mapa centralizado na sua localização atual!");
        }
      },
      (err) => {
        setIsLocatingTechnician(false);
        toast.error("Não foi possível obter a sua localização GPS.");
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div
      className={`relative w-full rounded-2xl overflow-hidden border border-slate-800 shadow-2xl transition-all ${
        isFullscreen
          ? "fixed inset-0 z-[2000] rounded-none border-none h-[100dvh]"
          : "h-[62dvh] min-h-[400px] md:h-[74vh]"
      }`}
    >
      {/* MAPA LEAFLET */}
      <div ref={mapContainerRef} className="w-full h-full z-0" />

      {/* FEEDBACK DE CARREGAMENTO OU INDISPONIBILIDADE DO TRAÇADO */}
      {selectedStreetSummary && (
        <div className="absolute left-3 top-16 z-[999] pointer-events-none max-w-[calc(100%-5rem)]">
          {isLoadingGeometry ? (
            <div className="px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-700 text-sky-400 text-xs font-semibold flex items-center gap-2 shadow-lg backdrop-blur-md">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Obtendo traçado viário real...
            </div>
          ) : streetGeometry?.status === "found" ? (
            <div className="px-3 py-1.5 rounded-xl bg-slate-900/90 border border-emerald-500/50 text-emerald-300 text-xs font-semibold flex items-center gap-2 shadow-lg backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              Traçado viário{" "}
              {streetGeometry.source === "osm-way" ? "OpenStreetMap" : "Roteamento OSRM"} ativo
            </div>
          ) : streetGeometry?.status === "not_found" ? (
            <div className="px-3 py-1.5 rounded-xl bg-slate-900/95 border border-amber-500/60 text-amber-300 text-xs font-semibold flex items-center gap-2 shadow-lg backdrop-blur-md">
              <AlertCircle className="h-3.5 w-3.5 text-amber-400" />
              Alinhamento viário pontual ativo
            </div>
          ) : null}
        </div>
      )}

      {/* CONTROLES FLUTUANTES ERGONÔMICOS (ALTURA 44PX PARA DEDO DO TÉCNICO) */}
      <div className="absolute right-3 top-3 flex flex-col gap-2 z-[999] pointer-events-auto">
        {/* BOTÃO ALTERNAR CAMADA (SATÉLITE / RUAS) */}
        <div className="relative">
          <Button
            size="icon"
            onClick={() => setShowLayerMenu(!showLayerMenu)}
            className="h-11 w-11 rounded-2xl bg-slate-900/95 border border-slate-700/80 text-white shadow-xl backdrop-blur-md hover:bg-slate-800 active:scale-95"
            title="Alternar camada do mapa"
          >
            <Layers className="h-5 w-5 text-sky-400" />
          </Button>

          {showLayerMenu && (
            <div className="absolute right-0 top-13 w-48 bg-slate-900/98 backdrop-blur-md border border-slate-700/80 rounded-2xl shadow-2xl p-2 space-y-1 text-xs text-white z-[1000] animate-in fade-in slide-in-from-top-2">
              <span className="text-[10px] uppercase font-bold text-slate-400 px-2 block">
                Camadas do Mapa
              </span>
              {[
                { id: "google-hybrid", label: "🛰️ Google Satélite" },
                { id: "google-streets", label: "🗺️ Google Ruas" },
                { id: "carto-dark", label: "🌙 Noturno / Escuro" },
                { id: "carto-light", label: "☀️ Modo Sol / Claro" },
                { id: "osm", label: "🌐 OpenStreetMap" },
              ].map((layer) => (
                <button
                  key={layer.id}
                  onClick={() => {
                    setActiveLayer(layer.id as MapTileLayerType);
                    setShowLayerMenu(false);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-xl font-bold flex items-center justify-between transition-colors ${
                    activeLayer === layer.id
                      ? "bg-emerald-500 text-slate-950"
                      : "text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  <span>{layer.label}</span>
                  {activeLayer === layer.id && <span>✓</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* BOTÃO ATIVAR/DESATIVAR LINHAS SEMAFÓRICAS DE SINAL */}
        <Button
          size="icon"
          onClick={() => {
            if (onToggleSignalLines) {
              onToggleSignalLines(!showSignalLines);
            }
          }}
          className={`h-11 w-11 rounded-2xl border text-white shadow-xl backdrop-blur-md active:scale-95 transition-all ${
            showSignalLines
              ? "bg-slate-900/95 border-emerald-500/60 text-emerald-400"
              : "bg-slate-900/80 border-slate-700/80 text-slate-500"
          }`}
          title={showSignalLines ? "Linhas de Sinal: ATIVAS" : "Linhas de Sinal: OCULTAS"}
        >
          <Activity className="h-5 w-5" />
        </Button>

        {/* BOTÃO LOCALIZAÇÃO DO TÉCNICO */}
        <Button
          size="icon"
          onClick={handleLocateTechnician}
          disabled={isLocatingTechnician}
          className="h-11 w-11 rounded-2xl bg-slate-900/95 border border-slate-700/80 text-white shadow-xl backdrop-blur-md hover:bg-slate-800 active:scale-95"
          title="Minha localização no mapa"
        >
          <Crosshair
            className={`h-5 w-5 text-emerald-400 ${isLocatingTechnician ? "animate-spin" : ""}`}
          />
        </Button>

        {/* ZOOM IN / OUT AGRUPADOS (ECONOMIZA ESPAÇO VERTICAL NO MOBILE) */}
        <div className="flex flex-col rounded-2xl overflow-hidden border border-slate-700/80 bg-slate-900/95 shadow-xl backdrop-blur-md divide-y divide-slate-800">
          <Button
            size="icon"
            variant="ghost"
            onClick={() => mapInstanceRef.current?.zoomIn()}
            className="h-10 w-11 rounded-none text-white hover:bg-slate-800 active:scale-95"
            title="Aproximar zoom"
          >
            <ZoomIn className="h-5 w-5 text-slate-200" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => mapInstanceRef.current?.zoomOut()}
            className="h-10 w-11 rounded-none text-white hover:bg-slate-800 active:scale-95"
            title="Afastar zoom"
          >
            <ZoomOut className="h-5 w-5 text-slate-200" />
          </Button>
        </div>

        {/* EXPANDIR / FULLSCREEN */}
        <Button
          size="icon"
          onClick={() => {
            setIsFullscreen(!isFullscreen);
            setTimeout(() => mapInstanceRef.current?.invalidateSize(), 300);
          }}
          className="h-11 w-11 rounded-2xl bg-slate-900/95 border border-slate-700/80 text-white shadow-xl backdrop-blur-md hover:bg-slate-800 active:scale-95"
          title={isFullscreen ? "Minimizar" : "Tela Cheia"}
        >
          {isFullscreen ? (
            <Minimize2 className="h-5 w-5 text-amber-400" />
          ) : (
            <Maximize2 className="h-5 w-5 text-slate-200" />
          )}
        </Button>
      </div>

      {/* LEGENDA RÁPIDA DE CORES E LINHAS SEMAFÓRICAS NO RODAPÉ DO MAPA */}
      <div
        className={`absolute left-2.5 right-2.5 sm:right-auto bottom-2.5 z-[999] bg-slate-900/95 backdrop-blur-md border border-slate-800 rounded-2xl px-2.5 sm:px-3.5 py-1.5 sm:py-2 shadow-xl flex-wrap items-center justify-center sm:justify-start gap-2 sm:gap-3 text-[10px] sm:text-[11px] font-sans pointer-events-auto ${
          selectedClient ? "hidden md:flex" : "flex"
        }`}
      >
        <div className="hidden sm:flex items-center gap-1.5 font-bold text-slate-300 pr-2 border-r border-slate-800">
          <Activity className="h-3.5 w-3.5 text-sky-400" />
          <span>Sinal nas Vias:</span>
        </div>
        <span className="flex items-center gap-1.5 text-emerald-400 font-bold">
          <span className="h-2 w-4 sm:w-5 rounded-full bg-emerald-500 shadow-sm shadow-emerald-500/50" />
          Sinal Bom
        </span>
        <span className="flex items-center gap-1.5 text-amber-400 font-bold">
          <span className="h-2 w-4 sm:w-5 rounded-full bg-amber-500 shadow-sm shadow-amber-500/50" />
          Sinal Perto
        </span>
        <span className="flex items-center gap-1.5 text-rose-400 font-bold">
          <span className="h-2 w-4 sm:w-5 rounded-full bg-rose-500 shadow-sm shadow-rose-500/50 animate-pulse" />
          Ruim / LOSS
        </span>
      </div>
    </div>
  );
}
