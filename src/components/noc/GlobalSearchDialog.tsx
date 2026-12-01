import { useState, useMemo, useEffect } from "react";
import {
  Search,
  MapPin,
  Server,
  Power,
  ExternalLink,
  ShieldAlert,
  CheckCircle2,
  User,
  Wifi,
  Radio,
  X,
  Layers,
  ArrowRight,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { City, Analysis, ClientData } from "@/types/olt";
import { OpticalPowerGauge } from "./OpticalPowerGauge";
import {
  formatStreetForDisplay,
  areStreetsEquivalent,
  isMoreCompleteStreet,
  tokenizeStreet,
} from "@/utils/street-normalizer";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  analyses: Analysis[];
  cities: City[];
  onSelectResult: (cityId: string, oltId: string, portId: string, street?: string) => void;
}

interface SearchResultItem {
  id: string;
  clientName: string;
  street: string;
  number: string;
  neighborhood: string;
  ppoe: string;
  mac: string;
  serial: string;
  rx: number;
  status: string;
  cityName: string;
  cityId: string;
  oltName: string;
  oltId: string;
  slot: number;
  pon: number;
  portId: string;
}

interface StreetResultItem {
  street: string;
  neighborhood: string;
  cityName: string;
  cityId: string;
  oltName: string;
  oltId: string;
  slot: number;
  pon: number;
  portId: string;
  clientCount: number;
  criticalCount: number;
  avgRx: number;
}

export function GlobalSearchDialog({
  open,
  onOpenChange,
  analyses,
  cities,
  onSelectResult,
}: Props) {
  const [query, setQuery] = useState("");

  // Limpa o termo quando fecha o modal
  useEffect(() => {
    if (!open) {
      setQuery("");
    }
  }, [open]);

  // Indexação e busca cruzada em todas as cidades, OLTs e PONs
  const { clientsResults, streetsResults } = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || q.length < 2) {
      return { clientsResults: [], streetsResults: [] };
    }

    const clientMatches: SearchResultItem[] = [];
    const streetMap = new Map<string, StreetResultItem>();

    (analyses || []).forEach((analysis) => {
      const cityName = (cities || []).find((c) => c.id === analysis.cityId)?.name || "Rede";
      const cityId = analysis.cityId || cities?.[0]?.id || "";
      const oltName = analysis.oltName || "OLT";
      const oltId = analysis.oltId || `olt-${oltName}`;
      const portId = analysis.portId || analysis.id;
      const slot = analysis.slot || 1;
      const pon = analysis.pon || 1;

      (analysis.clients || []).forEach((client) => {
        const cStreet = formatStreetForDisplay(client.street || "");
        const cNeighborhood = client.neighborhood || "";
        const cName = client.clientName || "";
        const cPpoe = client.ppoe || "";
        const cMac = client.mac || "";
        const cSerial = client.serial || "";
        const cNum = client.number || "";
        const rx = client.onuRxPower || client.oltReceivePower || 0;

        const matchesClient =
          cName.toLowerCase().includes(q) ||
          cPpoe.toLowerCase().includes(q) ||
          cMac.toLowerCase().includes(q) ||
          cSerial.toLowerCase().includes(q) ||
          cNum.includes(q);

        const matchesStreet =
          cStreet.toLowerCase().includes(q) || cNeighborhood.toLowerCase().includes(q);

        // Agrupamento por rua para resultados de vias (tolerante a variações cadastrais)
        if (matchesStreet && cStreet) {
          const ponPrefix = `${cityId}-${oltName}-${slot}-${pon}`;
          let matchedKey: string | null = null;

          for (const [key, existing] of streetMap.entries()) {
            if (key.startsWith(ponPrefix) && areStreetsEquivalent(cStreet, existing.street)) {
              matchedKey = key;
              break;
            }
          }

          const isCritical = (rx !== 0 && rx < -26.9) || client.status !== "ON LINE";

          if (matchedKey) {
            const existing = streetMap.get(matchedKey)!;
            existing.clientCount++;
            if (isCritical) existing.criticalCount++;
            if (rx !== 0) {
              existing.avgRx =
                (existing.avgRx * (existing.clientCount - 1) + rx) / existing.clientCount;
            }
            const tC = tokenizeStreet(cStreet);
            const tE = tokenizeStreet(existing.street);
            if (isMoreCompleteStreet(cStreet, tC.tokens, existing.street, tE.tokens)) {
              existing.street = cStreet;
            }
          } else {
            const streetKey = `${ponPrefix}-${cStreet.toUpperCase()}`;
            streetMap.set(streetKey, {
              street: cStreet,
              neighborhood: cNeighborhood,
              cityName,
              cityId,
              oltName,
              oltId,
              slot,
              pon,
              portId,
              clientCount: 1,
              criticalCount: isCritical ? 1 : 0,
              avgRx: rx,
            });
          }
        }

        // Resultados específicos por cliente/ONU
        if (matchesClient || (matchesStreet && clientMatches.length < 20)) {
          if (clientMatches.length < 50) {
            clientMatches.push({
              id: client.id,
              clientName: cName,
              street: cStreet,
              number: cNum,
              neighborhood: cNeighborhood,
              ppoe: cPpoe,
              mac: cMac,
              serial: cSerial,
              rx,
              status: client.status,
              cityName,
              cityId,
              oltName,
              oltId,
              slot,
              pon,
              portId,
            });
          }
        }
      });
    });

    return {
      clientsResults: clientMatches.slice(0, 30),
      streetsResults: Array.from(streetMap.values()).slice(0, 15),
    };
  }, [query, analyses, cities]);

  const handleSelect = (cityId: string, oltId: string, portId: string, street?: string) => {
    onSelectResult(cityId, oltId, portId, street);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[85vh] p-0 flex flex-col bg-slate-950 border-slate-800 text-slate-100 overflow-hidden shadow-2xl">
        <DialogHeader className="p-3 border-b border-slate-800 bg-slate-900/90">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold">
              <Search className="h-4 w-4" />
            </div>
            <div>
              <DialogTitle className="text-sm font-bold text-white flex items-center gap-2">
                Busca Global na Rede FTTH
                <Badge
                  variant="outline"
                  className="text-[9px] px-1.5 py-0 border-emerald-500/40 text-emerald-400 font-mono"
                >
                  TODA A REDE
                </Badge>
              </DialogTitle>
              <p className="text-[10px] text-slate-400">
                Pesquise por Rua, Bairro, PPPoE, MAC, Serial ou Nome em todas as OLTs e PONs.
              </p>
            </div>
          </div>

          <div className="relative mt-2.5">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Digite o nome da Rua, Login PPPoE, MAC ou Cliente..."
              autoFocus
              className="pl-9 h-11 bg-slate-950 border-slate-700 text-xs text-white placeholder:text-slate-500 focus-visible:ring-emerald-500 rounded-xl"
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-white p-1"
              >
                ✕
              </button>
            )}
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-3 space-y-4 max-h-[60vh] divide-y divide-slate-800/60">
          {!query.trim() || query.length < 2 ? (
            <div className="py-12 text-center text-xs text-slate-500 space-y-1.5">
              <Radio className="h-8 w-8 mx-auto text-slate-600 mb-1" />
              <p className="font-semibold text-slate-400">
                Digite pelo menos 2 caracteres para pesquisar
              </p>
              <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
                Localize instantaneamente em qual OLT e porta PON está conectado qualquer cliente ou
                rua da cidade.
              </p>
            </div>
          ) : streetsResults.length === 0 && clientsResults.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Nenhum resultado encontrado para &quot;<strong className="text-white">{query}</strong>
              &quot;.
            </div>
          ) : (
            <>
              {/* RESULTADOS DE RUAS ENCONTRADAS */}
              {streetsResults.length > 0 && (
                <div className="space-y-2 pt-1">
                  <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider font-mono flex items-center gap-1">
                    <MapPin className="h-3 w-3" /> Ruas e Vias Encontradas ({streetsResults.length})
                  </span>
                  <div className="grid gap-1.5">
                    {streetsResults.map((item, idx) => (
                      <button
                        key={idx}
                        onClick={() =>
                          handleSelect(item.cityId, item.oltId, item.portId, item.street)
                        }
                        className="w-full text-left p-2.5 rounded-xl bg-slate-900/70 hover:bg-slate-850 border border-slate-800 hover:border-emerald-500/50 transition-all flex items-center justify-between gap-2 group"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-white group-hover:text-emerald-300 transition-colors truncate">
                              {item.street}
                            </span>
                            {item.criticalCount > 0 && (
                              <Badge
                                variant="outline"
                                className="text-[9px] px-1 py-0 border-rose-500/40 text-rose-400 bg-rose-950/20"
                              >
                                {item.criticalCount} atenuados
                              </Badge>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex items-center gap-2 flex-wrap">
                            <span>{item.cityName}</span>
                            <span>•</span>
                            <span className="text-slate-300 font-semibold">{item.oltName}</span>
                            <span>•</span>
                            <span className="text-emerald-400">
                              S{item.slot}/P{item.pon}
                            </span>
                            <span>•</span>
                            <span>{item.clientCount} casas</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 text-slate-400 group-hover:text-emerald-400 shrink-0 text-xs font-semibold">
                          <span className="text-[11px] hidden sm:inline">Abrir</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* RESULTADOS DE CLIENTES E ONUs */}
              {clientsResults.length > 0 && (
                <div className="space-y-2 pt-3">
                  <span className="text-[10px] font-bold text-sky-400 uppercase tracking-wider font-mono flex items-center gap-1">
                    <User className="h-3 w-3" /> Clientes e ONUs ({clientsResults.length})
                  </span>
                  <div className="grid gap-1.5">
                    {clientsResults.map((item) => {
                      const isCritical = item.rx !== 0 && item.rx < -26.9;
                      const isOffline = item.rx === 0 || item.status !== "ON LINE";

                      return (
                        <button
                          key={item.id}
                          onClick={() =>
                            handleSelect(item.cityId, item.oltId, item.portId, item.street)
                          }
                          className="w-full text-left p-2.5 rounded-xl bg-slate-900/60 hover:bg-slate-850 border border-slate-800 hover:border-sky-500/50 transition-all flex items-center justify-between gap-3 group"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-white group-hover:text-sky-300 transition-colors truncate">
                                {item.clientName || item.ppoe || "Cliente Sem Cadastro"}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-300 truncate mt-0.5">
                              {item.street}, Nº {item.number || "S/N"}{" "}
                              {item.neighborhood ? `(${item.neighborhood})` : ""}
                            </p>
                            <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex items-center gap-2 flex-wrap">
                              <span>
                                {item.oltName} (PON {item.pon})
                              </span>
                              {item.ppoe && <span>• {item.ppoe}</span>}
                              {item.mac && <span>• {item.mac}</span>}
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <OpticalPowerGauge
                              rxPower={item.rx}
                              status={item.status}
                              size="sm"
                              showGaugeBar={true}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
