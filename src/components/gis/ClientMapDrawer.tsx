import { useState } from "react";
import type { GeoClient } from "@/types/gis";
import type { Analysis } from "@/types/olt";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/noc/StatusBadge";
import { OpticalPowerGauge } from "@/components/noc/OpticalPowerGauge";
import { setClientManualGps } from "@/services/geocodingService";
import { isAuthenticated } from "@/lib/auth";
import { toast } from "sonner";
import {
  X,
  ExternalLink,
  Copy,
  MapPin,
  Server,
  Crosshair,
  Share2,
  Calendar,
  Check,
  Zap,
  Thermometer,
  Activity,
  Ruler,
  Clock,
  Home,
  CheckCircle2,
} from "lucide-react";

interface ClientMapDrawerProps {
  geoClient: GeoClient | null;
  activeAnalysis: Analysis | null;
  cityName?: string;
  onClose: () => void;
  onAnalysisUpdated?: (updated: Analysis) => void;
}

export function ClientMapDrawer({
  geoClient,
  activeAnalysis,
  cityName,
  onClose,
  onAnalysisUpdated,
}: ClientMapDrawerProps) {
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [isUpdatingGps, setIsUpdatingGps] = useState(false);

  if (!geoClient) return null;

  const { client, latitude, longitude, rxPower } = geoClient;

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(label);
    toast.success(`${label} copiado!`);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const openGoogleMapsRoute = () => {
    // Abre a rota do Google Maps com coordenadas exatas
    const url = `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
    window.open(url, "_blank");
  };

  const handleUpdateWithCurrentGps = () => {
    if (!navigator.geolocation) {
      toast.error("Geolocalização não é suportada por este dispositivo.");
      return;
    }

    if (!activeAnalysis) {
      toast.error("Nenhuma análise ativa para salvar.");
      return;
    }

    setIsUpdatingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude: curLat, longitude: curLng } = pos.coords;
          const updated = await setClientManualGps(
            activeAnalysis,
            client.id,
            curLat,
            curLng,
            cityName,
          );
          const signedIn = await isAuthenticated();
          if (onAnalysisUpdated) {
            onAnalysisUpdated(updated);
          }
          if (signedIn) {
            toast.success("Localização GPS do técnico gravada com sucesso para este cliente!");
          } else {
            toast.warning(
              "Coordenada aplicada só neste aparelho. Entre com sua conta para gravar no servidor.",
            );
          }
        } catch (err) {
          toast.error("Erro ao salvar coordenada GPS.");
        } finally {
          setIsUpdatingGps(false);
        }
      },
      (err) => {
        setIsUpdatingGps(false);
        toast.error("Permissão de GPS negada ou sinal indisponível.");
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const fullAddress = [
    client.street,
    client.number ? `Nº ${client.number}` : "S/N",
    client.neighborhood ? `Bairro ${client.neighborhood}` : "",
    cityName || "",
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="absolute inset-x-0 bottom-0 md:inset-x-auto md:right-4 md:bottom-4 md:top-4 md:w-96 z-[1000] max-h-[82dvh] md:max-h-none flex flex-col bg-slate-900/98 backdrop-blur-md border border-slate-700/80 rounded-t-3xl md:rounded-2xl shadow-2xl overflow-hidden transition-all animate-in slide-in-from-bottom md:slide-in-from-right duration-300">
      {/* INDICADOR VISUAL DE GAVETA NO MOBILE */}
      <div className="w-10 h-1 rounded-full bg-slate-700 mx-auto mt-2 mb-0.5 md:hidden shrink-0" />

      {/* CABEÇALHO COM BOTÃO FECHAR */}
      <div className="px-3.5 py-2.5 sm:p-3.5 border-b border-slate-800 flex items-center justify-between bg-slate-950/80 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
            <Home className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="font-extrabold text-sm sm:text-base text-white truncate">
              {client.clientName || client.reference || `ONU #${client.onuNumber}`}
            </h3>
            <p className="text-[11px] font-mono text-slate-400 truncate">
              {client.street}, Nº {client.number || "S/N"}
            </p>
          </div>
        </div>

        <Button
          variant="ghost"
          size="icon"
          onClick={onClose}
          className="h-10 w-10 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 shrink-0"
          title="Fechar detalhes"
        >
          <X className="h-5 w-5" />
        </Button>
      </div>

      {/* CORPO ROLÁVEL COM DETALHES COMPLETOS */}
      <div className="p-4 overflow-y-auto space-y-4 text-xs scrollbar-hide">
        {/* STATUS OPERACIONAL E SINAL ÓPTICO */}
        <div className="p-3 bg-slate-950 rounded-2xl border border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Estado da Conexão
            </span>
            <StatusBadge status={client.status} />
          </div>

          <div className="pt-1">
            <OpticalPowerGauge
              rxPower={rxPower}
              status={client.status}
              showGaugeBar={true}
              size="lg"
              direction="ONU_RX"
              capturedAt={activeAnalysis?.createdAt}
            />
          </div>
        </div>

        {/* 1. IDENTIFICAÇÃO E ENDEREÇO */}
        <div className="p-3 bg-slate-950/70 rounded-2xl border border-slate-800 space-y-2">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-sky-400" /> Identificação & Endereço
            </span>
            <button
              onClick={() => copyToClipboard(fullAddress, "Endereço")}
              className="text-slate-400 hover:text-emerald-400 flex items-center gap-1 font-mono text-[10px] uppercase font-bold"
            >
              {copiedField === "Endereço" ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              Copiar
            </button>
          </div>

          <div className="space-y-1">
            <div className="font-extrabold text-sm text-white">
              {client.street}, Nº {client.number || "S/N"}
            </div>
            {client.neighborhood && (
              <div className="text-slate-300 font-medium">Bairro: {client.neighborhood}</div>
            )}
            {client.reference && (
              <div className="text-amber-300 font-semibold">Ref: {client.reference}</div>
            )}
            {cityName && <div className="text-slate-400">Cidade: {cityName}</div>}
            {client.serviceCode && (
              <div className="text-slate-400 font-mono">
                Código de Serviço: #{client.serviceCode}
              </div>
            )}
          </div>
        </div>

        {/* 2. INFRAESTRUTURA FTTH & TOPOLOGIA */}
        <div className="p-3 bg-slate-950/70 rounded-2xl border border-slate-800 space-y-2.5">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
            <Server className="h-3.5 w-3.5 text-indigo-400" /> Infraestrutura & Enlace
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs font-mono">
            <div className="p-2 rounded-xl bg-slate-900 border border-slate-800/80">
              <span className="text-[10px] text-slate-400 block uppercase">OLT / PON</span>
              <span className="font-bold text-white">
                {client.oltInfo
                  ? `${client.oltInfo.name} · S${client.oltInfo.slot}/P${client.oltInfo.pon}`
                  : activeAnalysis
                    ? `${activeAnalysis.oltName} · S${activeAnalysis.slot}/P${activeAnalysis.pon}`
                    : "—"}
              </span>
            </div>

            <div className="p-2 rounded-xl bg-slate-900 border border-slate-800/80">
              <span className="text-[10px] text-slate-400 block uppercase">ONU ID</span>
              <span className="font-bold text-emerald-400">#{client.onuNumber || "?"}</span>
            </div>

            <div className="p-2 rounded-xl bg-slate-900 border border-slate-800/80">
              <span className="text-[10px] text-slate-400 block uppercase">CTO / Porta</span>
              <span className="font-bold text-white">
                {client.cto
                  ? `${client.cto} ${client.ctoPort ? `· P${client.ctoPort}` : ""}`
                  : "CTO no Poste"}
              </span>
            </div>

            <div className="p-2 rounded-xl bg-slate-900 border border-slate-800/80">
              <span className="text-[10px] text-slate-400 block uppercase">Distância OLT</span>
              <span className="font-bold text-sky-400 flex items-center gap-1">
                <Ruler className="h-3 w-3" />
                {client.distance != null && client.distance > 0
                  ? client.distance >= 1000
                    ? `${(client.distance / 1000).toFixed(2)} km`
                    : `${client.distance} m`
                  : "—"}
              </span>
            </div>
          </div>

          {client.ppoe && (
            <div className="p-2 rounded-xl bg-slate-900 border border-slate-800/80 flex items-center justify-between">
              <div className="min-w-0">
                <span className="text-[10px] text-slate-400 block uppercase font-mono">
                  Login PPPoE
                </span>
                <span className="font-mono font-bold text-slate-100 truncate block">
                  {client.ppoe}
                </span>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => copyToClipboard(client.ppoe, "Login PPPoE")}
                className="h-8 text-xs gap-1 border-slate-700 bg-slate-800 text-slate-200"
              >
                {copiedField === "Login PPPoE" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                Copiar
              </Button>
            </div>
          )}

          {(client.serial || client.mac) && (
            <div className="text-[11px] text-slate-400 font-mono space-y-0.5 pt-1">
              {client.serial && (
                <div>
                  Serial: <span className="text-slate-300 font-semibold">{client.serial}</span>
                </div>
              )}
              {client.mac && (
                <div>
                  MAC: <span className="text-slate-300">{client.mac}</span>
                </div>
              )}
              {client.onuModel && (
                <div>
                  Modelo: <span className="text-slate-300">{client.onuModel}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 3. TELEMETRIA AVANÇADA */}
        <div className="p-3 bg-slate-950/70 rounded-2xl border border-slate-800 space-y-2">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-amber-400" /> Telemetria de Enlace
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs font-mono">
            <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[10px] text-slate-400 block">RX OLT (Upstream)</span>
              <span className="font-bold text-slate-100">
                {client.oltReceivePower ? `${client.oltReceivePower.toFixed(2)} dBm` : "—"}
              </span>
            </div>

            <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[10px] text-slate-400 block">TX ONU</span>
              <span className="font-bold text-slate-100">
                {client.onuTxPower ? `${client.onuTxPower.toFixed(2)} dBm` : "—"}
              </span>
            </div>

            <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[10px] text-slate-400 block flex items-center gap-1">
                <Thermometer className="h-3 w-3 text-orange-400" /> Temperatura
              </span>
              <span
                className={`font-bold ${client.temperature > 55 ? "text-rose-400" : "text-slate-100"}`}
              >
                {client.temperature ? `${client.temperature.toFixed(1)} °C` : "—"}
              </span>
            </div>

            <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[10px] text-slate-400 block flex items-center gap-1">
                <Zap className="h-3 w-3 text-amber-400" /> Corrente BIAS
              </span>
              <span
                className={`font-bold ${client.biasCurrent > 40 ? "text-rose-400" : "text-slate-100"}`}
              >
                {client.biasCurrent ? `${client.biasCurrent.toFixed(1)} mA` : "—"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* BARRA DE AÇÕES TÁTEIS INFERIORES (ALTURA 44PX + SAFE AREA MOBILE) */}
      <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-slate-950 border-t border-slate-800 grid grid-cols-2 gap-2 shrink-0">
        <Button
          onClick={openGoogleMapsRoute}
          className="h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md active:scale-95 transition-transform"
        >
          <ExternalLink className="h-4 w-4" />
          Rota Google Maps
        </Button>

        <Button
          variant="outline"
          onClick={handleUpdateWithCurrentGps}
          disabled={isUpdatingGps}
          className="h-11 rounded-xl border-slate-700 bg-slate-900 hover:bg-slate-800 text-sky-400 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 active:scale-95 transition-transform"
          title="Grava a coordenada atual do seu celular para este cliente"
        >
          <Crosshair className={`h-4 w-4 ${isUpdatingGps ? "animate-spin" : ""}`} />
          {isUpdatingGps ? "Gravando GPS..." : "GPS do Técnico"}
        </Button>
      </div>
    </div>
  );
}
