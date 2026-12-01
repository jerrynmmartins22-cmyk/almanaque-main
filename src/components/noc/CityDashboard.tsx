import React, { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import {
  MapPin,
  Server,
  Cpu,
  Power,
  ChevronRight,
  ChevronLeft,
  AlertTriangle,
  Activity,
  Settings2,
  Plus,
  Edit2,
  Trash2,
  Search,
  X as CloseIcon,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { ClientTable } from "./ClientTable";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { City, Pop, Olt, Board, Port, Analysis, ClientData } from "@/types/olt";
import { analyzePonHealth, cleanClientData } from "@/utils/pon-analyzer";

interface Props {
  cities: City[];
  analyses: Analysis[];
  onSelectPort: (port: Port, context: { city: City; pop: Pop; olt: Olt; board: Board }) => void;
  onUpdateCities?: (cities: City[]) => void;
  /** Nível atual da navegação. Quando informado, a URL passa a controlar o drill. */
  drill?: Drill;
  /** Chamado em cada mudança de nível para sincronizar a URL/histórico. */
  onDrillChange?: (drill: Drill) => void;
}

export type Drill =
  | { level: "cities" }
  | { level: "olts"; cityId: string }
  | { level: "pons"; cityId: string; oltId: string };

const statusPriority: Record<string, number> = {
  "ON LINE": 1,
  "LINK LOSS": 2,
  DYINGGASP: 3,
  "OFF LINE": 4,
  UNKNOWN: 5,
};

const normalizeSearchValue = (value?: string | number | null) =>
  String(value ?? "")
    .trim()
    .toLowerCase();

const getCityClientKey = (client: ClientData) => {
  const ppoe = normalizeSearchValue(client.ppoe);
  if (ppoe) return `ppoe:${ppoe}`;

  const serial = normalizeSearchValue(client.serial);
  if (serial) return `serial:${serial}`;

  const mac = normalizeSearchValue(client.mac);
  if (mac) return `mac:${mac}`;

  return `onu:${normalizeSearchValue(client.oltInfo?.name)}:${client.oltInfo?.slot ?? ""}:${client.oltInfo?.pon ?? ""}:${client.onuNumber}`;
};

const shouldReplaceCityClient = (current: ClientData, next: ClientData) => {
  const currentPriority = statusPriority[current.status] ?? 99;
  const nextPriority = statusPriority[next.status] ?? 99;
  if (nextPriority !== currentPriority) return nextPriority < currentPriority;
  if (!current.clientName && next.clientName) return true;
  return false;
};

export function CityDashboard({
  cities,
  analyses,
  onSelectPort,
  onUpdateCities,
  drill: drillProp,
  onDrillChange,
}: Props) {
  const [internalDrill, setInternalDrill] = useState<Drill>({ level: "cities" });
  const drill = drillProp ?? internalDrill;
  const setDrill = useCallback(
    (next: Drill) => {
      setInternalDrill(next);
      onDrillChange?.(next);
    },
    [onDrillChange],
  );
  const [newItemName, setNewItemName] = useState("");
  const [editingItem, setEditingItem] = useState<{
    type: "city" | "olt" | "board" | "port";
    id: string;
    name: string;
    cityId?: string;
    oltId?: string;
    boardId?: string;
  } | null>(null);
  const [deletingItem, setDeletingItem] = useState<{
    type: "city" | "olt" | "board" | "port";
    id: string;
    name: string;
    cityId?: string;
    oltId?: string;
    boardId?: string;
  } | null>(null);
  const [editValue, setEditValue] = useState("");
  const [citySearchQuery, setCitySearchQuery] = useState("");

  const getPortHealth = (portId: string) => {
    const a = analyses.find((x) => x.portId === portId);
    if (!a || a.clients.length === 0) return null;
    return analyzePonHealth(a.clients).summary;
  };

  const cityStats = useMemo(
    () =>
      cities.map((city) => {
        let totalPons = 0,
          configuredPons = 0,
          criticalPons = 0;
        let totalClients = 0,
          offlineClients = 0,
          excellentClients = 0;
        let oltsCount = 0;
        city.pops.forEach((pop) => {
          pop.olts.forEach((olt) => {
            oltsCount++;
            olt.boards.forEach((board) => {
              board.ports.forEach((port) => {
                totalPons++;
                const h = getPortHealth(port.id);
                if (h) {
                  configuredPons++;
                  totalClients += h.totalClients;
                  offlineClients += h.offlineCount;
                  excellentClients += h.excellentCount;
                  if (h.criticalCount > 0 || h.avgOnuRx < -27) criticalPons++;
                }
              });
            });
          });
        });
        return {
          city,
          oltsCount,
          totalPons,
          configuredPons,
          criticalPons,
          totalClients,
          offlineClients,
          excellentClients,
          health: totalClients > 0 ? Math.round((excellentClients / totalClients) * 100) : 100,
        };
      }),
    [cities, analyses],
  );

  const allCityClients = useMemo<ClientData[]>(() => {
    if (drill.level === "cities") return [];
    const cityId = drill.cityId;
    const filteredAnalyses = analyses.filter((a) => a.cityId === cityId);
    const clientMap = new Map<string, ClientData>();

    filteredAnalyses.forEach((a) => {
      a.clients.forEach((c) => {
        const client = {
          ...c,
          oltInfo: {
            name: a.oltName,
            slot: a.slot,
            pon: a.pon,
          },
        };
        const key = getCityClientKey(client);
        const existing = clientMap.get(key);
        if (!existing || shouldReplaceCityClient(existing, client)) {
          clientMap.set(key, client);
        }
      });
    });

    // Clean/Standardize data for city view
    const cleanedClients = cleanClientData(Array.from(clientMap.values()));
    return cleanedClients;
  }, [analyses, drill]);

  const filteredSearchClients = useMemo(() => {
    if (!citySearchQuery.trim()) return [];
    const q = citySearchQuery.toLowerCase();
    return allCityClients.filter(
      (c) =>
        c.ppoe?.toLowerCase().includes(q) ||
        c.serial?.toLowerCase().includes(q) ||
        c.street?.toLowerCase().includes(q) ||
        c.neighborhood?.toLowerCase().includes(q) ||
        c.clientName?.toLowerCase().includes(q),
    );
  }, [allCityClients, citySearchQuery]);

  // Mantém o drill sincronizado quando a URL aponta para uma cidade/OLT removida.
  // Enquanto a hierarquia ainda não carregou (cities vazio), não mexe na URL.
  useEffect(() => {
    if (drill.level === "cities" || cities.length === 0) return;
    const city = cities.find((c) => c.id === drill.cityId);
    if (!city) {
      setDrill({ level: "cities" });
      return;
    }
    if (drill.level === "pons") {
      const oltExists = city.pops.some((pop) => pop.olts.some((olt) => olt.id === drill.oltId));
      if (!oltExists) setDrill({ level: "olts", cityId: city.id });
    }
  }, [cities, drill, setDrill]);

  const handleAddCity = () => {
    if (!newItemName.trim() || !onUpdateCities) return;
    const newCity: City = { id: Math.random().toString(36).slice(2), name: newItemName, pops: [] };
    onUpdateCities([...cities, newCity]);
    setNewItemName("");
  };

  const handleAddOlt = (cityId: string) => {
    if (!newItemName.trim() || !onUpdateCities) return;
    onUpdateCities(
      cities.map((c) => {
        if (c.id === cityId) {
          let pop = c.pops[0];
          if (!pop) {
            pop = { id: Math.random().toString(36).slice(2), name: "Principal", olts: [] };
            return {
              ...c,
              pops: [
                {
                  ...pop,
                  olts: [
                    ...pop.olts,
                    { id: Math.random().toString(36).slice(2), name: newItemName, boards: [] },
                  ],
                },
              ],
            };
          }
          return {
            ...c,
            pops: c.pops.map((p, i) =>
              i === 0
                ? {
                    ...p,
                    olts: [
                      ...p.olts,
                      { id: Math.random().toString(36).slice(2), name: newItemName, boards: [] },
                    ],
                  }
                : p,
            ),
          };
        }
        return c;
      }),
    );
    setNewItemName("");
  };

  const handleAddBoard = (cityId: string, oltId: string) => {
    const slot = parseInt(newItemName);
    if (isNaN(slot) || !onUpdateCities) return;

    const city = cities.find((c) => c.id === cityId);
    const olt = city?.pops.flatMap((p) => p.olts).find((o) => o.id === oltId);
    if (olt?.boards.some((b) => b.slot === slot)) {
      toast.error(`A Placa (Slot) ${slot} já existe nesta OLT.`);
      return;
    }

    onUpdateCities(
      cities.map((c) =>
        c.id === cityId
          ? {
              ...c,
              pops: c.pops.map((p) => ({
                ...p,
                olts: p.olts.map((o) =>
                  o.id === oltId
                    ? {
                        ...o,
                        boards: [
                          ...o.boards,
                          { id: Math.random().toString(36).slice(2), slot, ports: [] },
                        ],
                      }
                    : o,
                ),
              })),
            }
          : c,
      ),
    );
    setNewItemName("");
  };

  const handleAddPort = (cityId: string, oltId: string, boardId: string) => {
    const portNum = parseInt(newItemName);
    if (isNaN(portNum) || !onUpdateCities) return;

    const city = cities.find((c) => c.id === cityId);
    const olt = city?.pops.flatMap((p) => p.olts).find((o) => o.id === oltId);
    const board = olt?.boards.find((b) => b.id === boardId);
    if (board?.ports.some((p) => p.portNumber === portNum)) {
      toast.error(`A Porta PON ${portNum} já existe nesta placa.`);
      return;
    }

    onUpdateCities(
      cities.map((c) =>
        c.id === cityId
          ? {
              ...c,
              pops: c.pops.map((p) => ({
                ...p,
                olts: p.olts.map((o) =>
                  o.id === oltId
                    ? {
                        ...o,
                        boards: o.boards.map((b) =>
                          b.id === boardId
                            ? {
                                ...b,
                                ports: [
                                  ...b.ports,
                                  { id: Math.random().toString(36).slice(2), portNumber: portNum },
                                ],
                              }
                            : b,
                        ),
                      }
                    : o,
                ),
              })),
            }
          : c,
      ),
    );
    setNewItemName("");
  };

  const handleDeleteCity = (cityId: string) => {
    if (!onUpdateCities) return;
    onUpdateCities(cities.filter((c) => c.id !== cityId));
    setDeletingItem(null);
    toast.success("Cidade excluída com sucesso");
  };

  const handleEditCity = () => {
    if (!onUpdateCities || !editingItem || !editValue.trim()) return;
    onUpdateCities(cities.map((c) => (c.id === editingItem.id ? { ...c, name: editValue } : c)));
    setEditingItem(null);
    toast.success("Cidade atualizada");
  };

  const handleDeleteOlt = (cityId: string, oltId: string) => {
    if (!onUpdateCities) return;
    onUpdateCities(
      cities.map((c) =>
        c.id === cityId
          ? {
              ...c,
              pops: c.pops.map((p) => ({
                ...p,
                olts: p.olts.filter((o) => o.id !== oltId),
              })),
            }
          : c,
      ),
    );
    setDeletingItem(null);
    toast.success("OLT excluída com sucesso");
  };

  const handleEditOlt = () => {
    if (!onUpdateCities || !editingItem || !editValue.trim()) return;
    onUpdateCities(
      cities.map((c) =>
        c.id === editingItem.cityId
          ? {
              ...c,
              pops: c.pops.map((p) => ({
                ...p,
                olts: p.olts.map((o) => (o.id === editingItem.id ? { ...o, name: editValue } : o)),
              })),
            }
          : c,
      ),
    );
    setEditingItem(null);
    toast.success("OLT atualizada");
  };

  const handleDeleteBoard = (cityId: string, oltId: string, boardId: string) => {
    if (!onUpdateCities) return;
    onUpdateCities(
      cities.map((c) =>
        c.id === cityId
          ? {
              ...c,
              pops: c.pops.map((p) => ({
                ...p,
                olts: p.olts.map((o) =>
                  o.id === oltId
                    ? {
                        ...o,
                        boards: o.boards.filter((b) => b.id !== boardId),
                      }
                    : o,
                ),
              })),
            }
          : c,
      ),
    );
    setDeletingItem(null);
    toast.success("Placa excluída com sucesso");
  };

  const handleEditBoard = () => {
    const slot = parseInt(editValue);
    if (!onUpdateCities || !editingItem || isNaN(slot)) return;
    onUpdateCities(
      cities.map((c) =>
        c.id === editingItem.cityId
          ? {
              ...c,
              pops: c.pops.map((p) => ({
                ...p,
                olts: p.olts.map((o) =>
                  o.id === editingItem.oltId
                    ? {
                        ...o,
                        boards: o.boards.map((b) => (b.id === editingItem.id ? { ...b, slot } : b)),
                      }
                    : o,
                ),
              })),
            }
          : c,
      ),
    );
    setEditingItem(null);
    toast.success("Placa atualizada");
  };

  const handleDeletePort = (cityId: string, oltId: string, boardId: string, portId: string) => {
    if (!onUpdateCities) return;
    onUpdateCities(
      cities.map((c) =>
        c.id === cityId
          ? {
              ...c,
              pops: c.pops.map((p) => ({
                ...p,
                olts: p.olts.map((o) =>
                  o.id === oltId
                    ? {
                        ...o,
                        boards: o.boards.map((b) =>
                          b.id === boardId
                            ? {
                                ...b,
                                ports: b.ports.filter((port) => port.id !== portId),
                              }
                            : b,
                        ),
                      }
                    : o,
                ),
              })),
            }
          : c,
      ),
    );
    setDeletingItem(null);
    toast.success("Porta PON excluída");
  };

  const handleEditPort = () => {
    const portNum = parseInt(editValue);
    if (!onUpdateCities || !editingItem || isNaN(portNum)) return;
    onUpdateCities(
      cities.map((c) =>
        c.id === editingItem.cityId
          ? {
              ...c,
              pops: c.pops.map((p) => ({
                ...p,
                olts: p.olts.map((o) =>
                  o.id === editingItem.oltId
                    ? {
                        ...o,
                        boards: o.boards.map((b) =>
                          b.id === editingItem.boardId
                            ? {
                                ...b,
                                ports: b.ports.map((p) =>
                                  p.id === editingItem.id ? { ...p, portNumber: portNum } : p,
                                ),
                              }
                            : b,
                        ),
                      }
                    : o,
                ),
              })),
            }
          : c,
      ),
    );
    setEditingItem(null);
    toast.success("Porta PON atualizada");
  };

  let content;
  if (drill.level === "cities") {
    content = (
      <div className="space-y-6 animate-in fade-in duration-500">
        <DashboardHeader
          cityCount={cities.length}
          totalPons={cityStats.reduce((a, s) => a + s.totalPons, 0)}
          criticalPons={cityStats.reduce((a, s) => a + s.criticalPons, 0)}
        />
        <div>
          <div className="flex items-center justify-between mb-4">
            <SectionTitle icon={<MapPin className="w-3.5 h-3.5" />} title="Cidades Cadastradas" />
            <div className="flex gap-2">
              <Input
                size={1}
                className="h-8 text-xs bg-[#03112a]/40 border-cyan-500/30 w-32 md:w-48"
                placeholder="Nova Cidade..."
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAddCity()}
              />
              <Button
                variant="outline"
                size="sm"
                onClick={handleAddCity}
                className="h-8 px-2 bg-transparent border-cyan-500/30 hover:bg-cyan-500/10 text-cyan-400"
              >
                <Plus className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
          {cities.length === 0 ? (
            <EmptyState message="Nenhuma cidade cadastrada. Use o botão acima para adicionar." />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {cityStats.map((stat) => (
                <Card
                  key={stat.city.id}
                  onClick={() => setDrill({ level: "olts", cityId: stat.city.id })}
                  className="p-5 cursor-pointer hover:border-cyan-500/50 transition-all group relative overflow-hidden"
                >
                  <div className="absolute inset-0 bg-gradient-to-br from-cyan-500/5 to-transparent opacity-50 group-hover:opacity-100 transition-opacity" />
                  <div className="relative z-10">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-2.5">
                        <div className="p-2 rounded-lg bg-cyan-950/40 border border-cyan-500/20">
                          <MapPin className="w-4 h-4 text-cyan-400" />
                        </div>
                        <div>
                          <div className="font-bold text-white">{stat.city.name}</div>
                          <div className="text-[9px] font-mono text-cyan-400/70 uppercase">
                            {stat.city.pops.length} POP{stat.city.pops.length !== 1 ? "s" : ""} ·{" "}
                            {stat.oltsCount} OLT{stat.oltsCount !== 1 ? "s" : ""}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-cyan-400"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingItem({
                              type: "city",
                              id: stat.city.id,
                              name: stat.city.name,
                            });
                            setEditValue(stat.city.name);
                          }}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-rose-400"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeletingItem({
                              type: "city",
                              id: stat.city.id,
                              name: stat.city.name,
                            });
                          }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                        <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-cyan-400 transition-colors" />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-3 mb-3">
                      <Metric label="PONs" value={stat.totalPons} />
                      <Metric label="Ativas" value={stat.configuredPons} accent="text-cyan-400" />
                      <Metric
                        label="Críticas"
                        value={stat.criticalPons}
                        accent={stat.criticalPons > 0 ? "text-rose-400" : ""}
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] font-mono uppercase text-muted-foreground">
                        Saúde
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          "font-mono text-[9px] py-0 h-4",
                          stat.health > 80
                            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                            : stat.health > 50
                              ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                              : "bg-rose-500/10 text-rose-400 border-rose-500/30",
                        )}
                      >
                        {stat.health}%
                      </Badge>
                    </div>
                    <Progress value={stat.health} className="h-1 bg-white/5 mt-2" />
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  } else if (drill.level === "olts") {
    const cityId = drill.cityId;
    const city = cities.find((c) => c.id === cityId);
    if (!city) return null;
    const allOlts = city.pops.flatMap((pop) => pop.olts.map((olt) => ({ pop, olt })));
    content = (
      <div className="space-y-6 animate-in fade-in duration-500">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <Breadcrumb
            onBack={() => {
              setCitySearchQuery("");
              setDrill({ level: "cities" });
            }}
            crumbs={[
              {
                label: "Cidades",
                onClick: () => {
                  setCitySearchQuery("");
                  setDrill({ level: "cities" });
                },
              },
              { label: city.name },
            ]}
          />
          <div className="relative w-full md:w-72">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-400/60" />
            <Input
              className="h-9 pl-9 pr-8 text-sm bg-[#03112a]/60 border-cyan-500/30 focus:border-cyan-500/60"
              placeholder="Buscar PPPoE, Serial, Rua..."
              value={citySearchQuery}
              onChange={(e) => setCitySearchQuery(e.target.value)}
            />
            {citySearchQuery && (
              <button
                onClick={() => setCitySearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-white"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {citySearchQuery.trim() ? (
          <div className="space-y-4">
            <SectionTitle
              icon={<Search className="w-3.5 h-3.5" />}
              title={`Resultados para "${citySearchQuery}" em ${city.name}`}
            />
            <ClientTable clients={filteredSearchClients} cities={cities} />
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between mb-4">
              <SectionTitle icon={<Cpu className="w-3.5 h-3.5" />} title={`OLTs em ${city.name}`} />
              <div className="flex gap-2">
                <Input
                  size={1}
                  className="h-8 text-xs bg-[#03112a]/40 border-cyan-500/30 w-32 md:w-48"
                  placeholder="Nome da OLT..."
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAddOlt(city.id)}
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleAddOlt(city.id)}
                  className="h-8 px-2 bg-transparent border-cyan-500/30 hover:bg-cyan-500/10 text-cyan-400"
                >
                  <Plus className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
            {allOlts.length === 0 ? (
              <EmptyState message="Nenhuma OLT cadastrada nesta cidade." />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4">
                {allOlts.map(({ pop, olt }) => {
                  const totalPorts = olt.boards.reduce((acc, b) => acc + b.ports.length, 0);
                  const activePorts = olt.boards.reduce(
                    (acc, b) => acc + b.ports.filter((p) => getPortHealth(p.id)).length,
                    0,
                  );
                  const criticals = olt.boards.reduce(
                    (acc, b) =>
                      acc +
                      b.ports.filter((p) => {
                        const h = getPortHealth(p.id);
                        return h && (h.criticalCount > 0 || h.avgOnuRx < -27);
                      }).length,
                    0,
                  );
                  return (
                    <Card
                      key={olt.id}
                      onClick={() => setDrill({ level: "pons", cityId: city.id, oltId: olt.id })}
                      className="p-5 cursor-pointer hover:border-indigo-500/50 transition-all group relative overflow-hidden"
                    >
                      <div className="absolute inset-0 bg-gradient-to-br from-indigo-500/5 to-transparent opacity-50 group-hover:opacity-100 transition-opacity" />
                      <div className="relative z-10">
                        <div className="flex items-start justify-between mb-3">
                          <div className="flex items-center gap-2.5">
                            <div className="p-2 rounded-lg bg-indigo-950/40 border border-indigo-500/20">
                              <Cpu className="w-4 h-4 text-indigo-400" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm md:text-base font-bold text-white truncate max-w-[140px] md:max-w-[180px]">
                                {olt.name}
                              </div>
                              <div className="text-[9px] font-mono text-indigo-400/70 uppercase flex items-center gap-1 truncate">
                                <Server className="w-2.5 h-2.5" /> {pop.name}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-indigo-400"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingItem({
                                  type: "olt",
                                  id: olt.id,
                                  name: olt.name,
                                  cityId: city.id,
                                });
                                setEditValue(olt.name);
                              }}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-rose-400"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeletingItem({
                                  type: "olt",
                                  id: olt.id,
                                  name: olt.name,
                                  cityId: city.id,
                                });
                              }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                            <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-indigo-400 transition-colors" />
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                          <Metric label="Placas" value={olt.boards.length} />
                          <Metric
                            label="PONs"
                            value={`${activePorts}/${totalPorts}`}
                            accent="text-cyan-400"
                          />
                          <Metric
                            label="Críticas"
                            value={criticals}
                            accent={criticals > 0 ? "text-rose-400" : ""}
                          />
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    );
  } else {
    const cityId = drill.cityId;
    const oltId = drill.oltId;
    const city = cities.find((c) => c.id === cityId);
    const popOlt = city?.pops
      .flatMap((pop) => pop.olts.map((olt) => ({ pop, olt })))
      .find((x) => x.olt.id === oltId);
    if (!city || !popOlt) return null;
    const { pop, olt } = popOlt;
    const sortedBoards = [...olt.boards].sort((a, b) => a.slot - b.slot);
    content = (
      <div className="space-y-6 animate-in fade-in duration-500">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <Breadcrumb
            onBack={() => {
              setCitySearchQuery("");
              setDrill({ level: "olts", cityId: city.id });
            }}
            crumbs={[
              {
                label: "Cidades",
                onClick: () => {
                  setCitySearchQuery("");
                  setDrill({ level: "cities" });
                },
              },
              {
                label: city.name,
                onClick: () => {
                  setCitySearchQuery("");
                  setDrill({ level: "olts", cityId: city.id });
                },
              },
              { label: olt.name },
            ]}
          />
          <div className="relative w-full md:w-72">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-400/60" />
            <Input
              className="h-9 pl-9 pr-8 text-sm bg-[#03112a]/60 border-cyan-500/30 focus:border-cyan-500/60"
              placeholder="Buscar PPPoE, Serial, Rua..."
              value={citySearchQuery}
              onChange={(e) => setCitySearchQuery(e.target.value)}
            />
            {citySearchQuery && (
              <button
                onClick={() => setCitySearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-white"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {citySearchQuery.trim() ? (
          <div className="space-y-4">
            <SectionTitle
              icon={<Search className="w-3.5 h-3.5" />}
              title={`Resultados para "${citySearchQuery}" em ${city.name}`}
            />
            <ClientTable clients={filteredSearchClients} cities={cities} />
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between mb-4">
              <SectionTitle
                icon={<Power className="w-3.5 h-3.5" />}
                title={`Placas e PONs · ${olt.name}`}
              />
              <div className="flex gap-2">
                <Input
                  type="number"
                  className="h-8 text-xs bg-[#03112a]/40 border-cyan-500/30 w-24"
                  placeholder="Slot..."
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAddBoard(city.id, olt.id)}
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleAddBoard(city.id, olt.id)}
                  className="h-8 px-2 bg-transparent border-cyan-500/30 hover:bg-cyan-500/10 text-cyan-400"
                >
                  <Plus className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
            {sortedBoards.length === 0 ? (
              <EmptyState message="Nenhuma placa cadastrada nesta OLT." />
            ) : (
              <div className="space-y-4">
                {sortedBoards.map((board) => {
                  const sortedPorts = [...board.ports].sort((a, b) => a.portNumber - b.portNumber);
                  return (
                    <Card key={board.id} className="p-5 relative overflow-hidden">
                      <div className="flex items-center gap-3 mb-4">
                        <div className="px-2.5 py-1 rounded-md bg-purple-500/10 border border-purple-500/20 text-[10px] font-mono font-bold text-purple-300">
                          SLOT {board.slot}
                        </div>
                        <div className="flex items-center gap-2 flex-1">
                          <div className="text-[10px] font-mono text-muted-foreground uppercase">
                            {board.ports.length} porta{board.ports.length !== 1 ? "s" : ""}
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-purple-400"
                            onClick={() => {
                              setEditingItem({
                                type: "board",
                                id: board.id,
                                name: board.slot.toString(),
                                cityId: city.id,
                                oltId: olt.id,
                              });
                              setEditValue(board.slot.toString());
                            }}
                          >
                            <Edit2 className="w-3 h-3" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-rose-400"
                            onClick={() => {
                              setDeletingItem({
                                type: "board",
                                id: board.id,
                                name: `Slot ${board.slot}`,
                                cityId: city.id,
                                oltId: olt.id,
                              });
                            }}
                          >
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </div>
                        <div className="flex gap-1.5 items-center">
                          <Input
                            type="number"
                            className="h-6 text-[10px] bg-white/5 border-white/10 w-16"
                            placeholder="Porta..."
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                handleAddPort(city.id, olt.id, board.id);
                              }
                            }}
                            onChange={(e) => setNewItemName(e.target.value)}
                          />
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 hover:bg-cyan-500/20 text-cyan-400"
                            onClick={() => handleAddPort(city.id, olt.id, board.id)}
                          >
                            <Plus className="w-3 h-3" />
                          </Button>
                        </div>
                      </div>
                      {board.ports.length === 0 ? (
                        <div className="text-[10px] text-muted-foreground font-mono py-4">
                          Nenhuma PON cadastrada.
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
                          {sortedPorts.map((port) => {
                            const h = getPortHealth(port.id);
                            const isCritical = h && (h.criticalCount > 0 || h.avgOnuRx < -27);
                            return (
                              <button
                                key={port.id}
                                onClick={() => onSelectPort(port, { city, pop, olt, board })}
                                className={cn(
                                  "p-3 rounded-lg border text-left transition-all hover:scale-[1.02] hover:shadow-lg group",
                                  !h
                                    ? "border-white/5 bg-white/[0.02] hover:border-cyan-500/30"
                                    : isCritical
                                      ? "border-rose-500/40 bg-rose-500/10 hover:border-rose-500/60 animate-pulse-subtle"
                                      : "border-cyan-500/30 bg-cyan-500/10 hover:border-cyan-500/50",
                                )}
                              >
                                <div className="flex items-center justify-between mb-1.5">
                                  <div className="flex items-center gap-1">
                                    <span
                                      className={cn(
                                        "text-xs font-mono font-bold",
                                        !h
                                          ? "text-muted-foreground"
                                          : isCritical
                                            ? "text-rose-400"
                                            : "text-cyan-400",
                                      )}
                                    >
                                      PON {port.portNumber}
                                    </span>
                                    <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-4 w-4 text-muted-foreground hover:text-white"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setEditingItem({
                                            type: "port",
                                            id: port.id,
                                            name: port.portNumber.toString(),
                                            cityId: city.id,
                                            oltId: olt.id,
                                            boardId: board.id,
                                          });
                                          setEditValue(port.portNumber.toString());
                                        }}
                                      >
                                        <Edit2 className="w-2.5 h-2.5" />
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-4 w-4 text-muted-foreground hover:text-rose-400"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setDeletingItem({
                                            type: "port",
                                            id: port.id,
                                            name: `PON ${port.portNumber}`,
                                            cityId: city.id,
                                            oltId: olt.id,
                                            boardId: board.id,
                                          });
                                        }}
                                      >
                                        <Trash2 className="w-2.5 h-2.5" />
                                      </Button>
                                    </div>
                                  </div>
                                  <Power
                                    className={cn(
                                      "w-3 h-3",
                                      !h
                                        ? "text-muted-foreground/40"
                                        : isCritical
                                          ? "text-rose-400"
                                          : "text-cyan-400",
                                    )}
                                  />
                                </div>
                                {h ? (
                                  <div className="space-y-0.5">
                                    <div className="text-[9px] font-mono text-white/80">
                                      {h.totalClients} ONUs
                                    </div>
                                    <div
                                      className={cn(
                                        "text-[8px] font-mono uppercase",
                                        isCritical ? "text-rose-400" : "text-emerald-400/80",
                                      )}
                                    >
                                      {isCritical
                                        ? `${h.criticalCount} crítica${h.criticalCount !== 1 ? "s" : ""}`
                                        : "Operacional"}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="text-[8px] font-mono text-muted-foreground/50 uppercase">
                                    Sem dados
                                  </div>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <>
      {content}
      <Dialog open={!!editingItem} onOpenChange={() => setEditingItem(null)}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>
              Editar{" "}
              {editingItem?.type === "city"
                ? "Cidade"
                : editingItem?.type === "olt"
                  ? "OLT"
                  : editingItem?.type === "board"
                    ? "Placa (Slot)"
                    : "Porta PON"}
            </DialogTitle>
          </DialogHeader>
          <div className="py-4">
            <Input
              type={
                editingItem?.type === "board" || editingItem?.type === "port" ? "number" : "text"
              }
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              className="col-span-3"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  if (editingItem?.type === "city") handleEditCity();
                  else if (editingItem?.type === "olt") handleEditOlt();
                  else if (editingItem?.type === "board") handleEditBoard();
                  else if (editingItem?.type === "port") handleEditPort();
                }
              }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingItem(null)}>
              Cancelar
            </Button>
            <Button
              onClick={() => {
                if (editingItem?.type === "city") handleEditCity();
                else if (editingItem?.type === "olt") handleEditOlt();
                else if (editingItem?.type === "board") handleEditBoard();
                else if (editingItem?.type === "port") handleEditPort();
              }}
            >
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deletingItem} onOpenChange={() => setDeletingItem(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar Exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir "{deletingItem?.name}"? Esta ação não pode ser
              desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 hover:bg-rose-700"
              onClick={() => {
                if (deletingItem?.type === "city") handleDeleteCity(deletingItem.id);
                else if (deletingItem?.type === "olt")
                  handleDeleteOlt(deletingItem.cityId!, deletingItem.id);
                else if (deletingItem?.type === "board")
                  handleDeleteBoard(deletingItem.cityId!, deletingItem.oltId!, deletingItem.id);
                else if (deletingItem?.type === "port")
                  handleDeletePort(
                    deletingItem.cityId!,
                    deletingItem.oltId!,
                    deletingItem.boardId!,
                    deletingItem.id,
                  );
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
function DashboardHeader({
  cityCount,
  totalPons,
  criticalPons,
}: {
  cityCount: number;
  totalPons: number;
  criticalPons: number;
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <Card className="p-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-cyan-500/10 border border-cyan-500/20">
            <MapPin className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <div className="text-[10px] text-muted-foreground uppercase font-mono">Cidades</div>
            <div className="text-xl font-bold font-mono">{cityCount}</div>
          </div>
        </div>
      </Card>
      <Card className="p-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-blue-500/10 border border-blue-500/20">
            <Power className="w-4 h-4 text-blue-400" />
          </div>
          <div>
            <div className="text-[10px] text-muted-foreground uppercase font-mono">
              Total de PONs
            </div>
            <div className="text-xl font-bold font-mono">{totalPons}</div>
          </div>
        </div>
      </Card>
      <Card className="p-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/20">
            <AlertTriangle className="w-4 h-4 text-rose-400" />
          </div>
          <div>
            <div className="text-[10px] text-muted-foreground uppercase font-mono">
              PONs Críticas
            </div>
            <div className="text-xl font-bold font-mono text-rose-400">{criticalPons}</div>
          </div>
        </div>
      </Card>
    </div>
  );
}

function Metric({
  label,
  value,
  accent,
}: {
  label: string;
  value: number | string;
  accent?: string;
}) {
  return (
    <div>
      <div className="text-[8px] font-mono text-muted-foreground uppercase">{label}</div>
      <div className={cn("text-base font-mono font-bold text-white", accent)}>{value}</div>
    </div>
  );
}

function SectionTitle({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-2 mb-3 text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-cyan-400/90">
      {icon} {title}
    </div>
  );
}

function Breadcrumb({
  onBack,
  crumbs,
}: {
  onBack: () => void;
  crumbs: { label: string; onClick?: () => void }[];
}) {
  return (
    <div className="flex items-center gap-2">
      <Button onClick={onBack} variant="ghost" size="sm" className="h-7 gap-1 text-xs">
        <ChevronLeft className="w-3.5 h-3.5" /> Voltar
      </Button>
      <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider">
        {crumbs.map((c, i) => (
          <React.Fragment key={i}>
            {i > 0 && <ChevronRight className="w-3 h-3 text-muted-foreground/50" />}
            {c.onClick ? (
              <button
                onClick={c.onClick}
                className="text-muted-foreground hover:text-cyan-400 transition-colors"
              >
                {c.label}
              </button>
            ) : (
              <span className="text-cyan-400">{c.label}</span>
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <Card className="p-8 text-center">
      <Activity className="w-8 h-8 text-muted-foreground/40 mx-auto mb-3" />
      <p className="text-xs text-muted-foreground">{message}</p>
    </Card>
  );
}
