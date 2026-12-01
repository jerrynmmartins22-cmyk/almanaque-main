import { useState } from "react";
import { Plus, MapPin, Server, Cpu, Power, ChevronRight, ChevronDown, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { City, Pop, Olt, Board, Port } from "@/types/olt";

interface Props {
  cities: City[];
  onUpdate: (cities: City[]) => void;
  onSelectPort: (port: Port, context: { city: City; pop: Pop; olt: Olt; board: Board }) => void;
  activePortId?: string;
}

export function HierarchyManager({ cities, onUpdate, onSelectPort, activePortId }: Props) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [newNames, setNewNames] = useState<Record<string, string>>({});

  const toggle = (id: string) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  const addCity = () => {
    const name = newNames["root"] || "";
    if (!name.trim()) return;
    const newCity: City = { id: Math.random().toString(36).slice(2), name, pops: [] };
    onUpdate([...cities, newCity]);
    setNewNames({ ...newNames, root: "" });
  };

  const addPop = (cityId: string) => {
    const name = newNames[cityId] || "";
    if (!name.trim()) return;
    onUpdate(
      cities.map((c) =>
        c.id === cityId
          ? { ...c, pops: [...c.pops, { id: Math.random().toString(36).slice(2), name, olts: [] }] }
          : c,
      ),
    );
    setNewNames({ ...newNames, [cityId]: "" });
  };

  const addOlt = (cityId: string, popId: string) => {
    const name = newNames[popId] || "";
    if (!name.trim()) return;
    onUpdate(
      cities.map((c) =>
        c.id === cityId
          ? {
              ...c,
              pops: c.pops.map((p) =>
                p.id === popId
                  ? {
                      ...p,
                      olts: [
                        ...p.olts,
                        { id: Math.random().toString(36).slice(2), name, boards: [] },
                      ],
                    }
                  : p,
              ),
            }
          : c,
      ),
    );
    setNewNames({ ...newNames, [popId]: "" });
  };

  const addBoard = (cityId: string, popId: string, oltId: string) => {
    const slot = parseInt(newNames[oltId]) || 0;
    onUpdate(
      cities.map((c) =>
        c.id === cityId
          ? {
              ...c,
              pops: c.pops.map((p) =>
                p.id === popId
                  ? {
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
                    }
                  : p,
              ),
            }
          : c,
      ),
    );
    setNewNames({ ...newNames, [oltId]: "" });
  };

  const addPort = (cityId: string, popId: string, oltId: string, boardId: string) => {
    const portNum = parseInt(newNames[boardId]) || 0;
    onUpdate(
      cities.map((c) =>
        c.id === cityId
          ? {
              ...c,
              pops: c.pops.map((p) =>
                p.id === popId
                  ? {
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
                                        {
                                          id: Math.random().toString(36).slice(2),
                                          portNumber: portNum,
                                        },
                                      ],
                                    }
                                  : b,
                              ),
                            }
                          : o,
                      ),
                    }
                  : p,
              ),
            }
          : c,
      ),
    );
    setNewNames({ ...newNames, [boardId]: "" });
  };

  const deleteItem = (type: "city" | "pop" | "olt" | "board" | "port", ids: string[]) => {
    if (!confirm("Remover este item e todos os seus filhos?")) return;
    let next = [...cities];
    if (type === "city") next = next.filter((c) => c.id !== ids[0]);
    else if (type === "pop")
      next = next.map((c) =>
        c.id === ids[0] ? { ...c, pops: c.pops.filter((p) => p.id !== ids[1]) } : c,
      );
    else if (type === "olt")
      next = next.map((c) =>
        c.id === ids[0]
          ? {
              ...c,
              pops: c.pops.map((p) =>
                p.id === ids[1] ? { ...p, olts: p.olts.filter((o) => o.id !== ids[2]) } : p,
              ),
            }
          : c,
      );
    else if (type === "board")
      next = next.map((c) =>
        c.id === ids[0]
          ? {
              ...c,
              pops: c.pops.map((p) =>
                p.id === ids[1]
                  ? {
                      ...p,
                      olts: p.olts.map((o) =>
                        o.id === ids[2]
                          ? { ...o, boards: o.boards.filter((b) => b.id !== ids[3]) }
                          : o,
                      ),
                    }
                  : p,
              ),
            }
          : c,
      );
    else if (type === "port")
      next = next.map((c) =>
        c.id === ids[0]
          ? {
              ...c,
              pops: c.pops.map((p) =>
                p.id === ids[1]
                  ? {
                      ...p,
                      olts: p.olts.map((o) =>
                        o.id === ids[2]
                          ? {
                              ...o,
                              boards: o.boards.map((b) =>
                                b.id === ids[3]
                                  ? { ...b, ports: b.ports.filter((pr) => pr.id !== ids[4]) }
                                  : b,
                              ),
                            }
                          : o,
                      ),
                    }
                  : p,
              ),
            }
          : c,
      );
    onUpdate(next);
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Input
          size={1}
          className="h-8 text-xs"
          placeholder="Nova Cidade..."
          value={newNames["root"] || ""}
          onChange={(e) => setNewNames({ ...newNames, root: e.target.value })}
          onKeyDown={(e) => e.key === "Enter" && addCity()}
        />
        <Button size="sm" className="h-8 px-2" onClick={addCity}>
          <Plus className="h-3.5 w-3.5" />
        </Button>
      </div>

      <div className="space-y-1">
        {cities.map((city) => (
          <div key={city.id} className="space-y-1">
            <div className="flex items-center group">
              <button
                onClick={() => toggle(city.id)}
                className="flex flex-1 items-center gap-2 rounded-md hover:bg-accent/50 px-2 py-1 text-xs font-medium"
              >
                {expanded[city.id] ? (
                  <ChevronDown className="h-3 w-3" />
                ) : (
                  <ChevronRight className="h-3 w-3" />
                )}
                <MapPin className="h-3 w-3 text-blue-400" /> {city.name}
              </button>
              <Trash2
                className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-destructive cursor-pointer mr-2"
                onClick={() => deleteItem("city", [city.id])}
              />
            </div>

            {expanded[city.id] && (
              <div className="ml-4 border-l border-border pl-2 space-y-1">
                <div className="flex gap-1 py-1">
                  <Input
                    className="h-7 text-[10px]"
                    placeholder="Novo POP..."
                    value={newNames[city.id] || ""}
                    onChange={(e) => setNewNames({ ...newNames, [city.id]: e.target.value })}
                    onKeyDown={(e) => e.key === "Enter" && addPop(city.id)}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-1"
                    onClick={() => addPop(city.id)}
                  >
                    <Plus className="h-3 w-3" />
                  </Button>
                </div>
                {city.pops.map((pop) => (
                  <div key={pop.id} className="space-y-1">
                    <div className="flex items-center group">
                      <button
                        onClick={() => toggle(pop.id)}
                        className="flex flex-1 items-center gap-2 rounded-md hover:bg-accent/50 px-2 py-1 text-[11px]"
                      >
                        {expanded[pop.id] ? (
                          <ChevronDown className="h-3 w-3" />
                        ) : (
                          <ChevronRight className="h-3 w-3" />
                        )}
                        <Server className="h-3 w-3 text-green-400" /> {pop.name}
                      </button>
                      <Trash2
                        className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-destructive cursor-pointer mr-2"
                        onClick={() => deleteItem("pop", [city.id, pop.id])}
                      />
                    </div>
                    {expanded[pop.id] && (
                      <div className="ml-4 border-l border-border pl-2 space-y-1">
                        <div className="flex gap-1 py-1">
                          <Input
                            className="h-7 text-[10px]"
                            placeholder="Nova OLT..."
                            value={newNames[pop.id] || ""}
                            onChange={(e) => setNewNames({ ...newNames, [pop.id]: e.target.value })}
                            onKeyDown={(e) => e.key === "Enter" && addOlt(city.id, pop.id)}
                          />
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-1"
                            onClick={() => addOlt(city.id, pop.id)}
                          >
                            <Plus className="h-3 w-3" />
                          </Button>
                        </div>
                        {pop.olts.map((olt) => (
                          <div key={olt.id} className="space-y-1">
                            <div className="flex items-center group">
                              <button
                                onClick={() => toggle(olt.id)}
                                className="flex flex-1 items-center gap-2 rounded-md hover:bg-accent/50 px-2 py-1 text-[11px]"
                              >
                                {expanded[olt.id] ? (
                                  <ChevronDown className="h-3 w-3" />
                                ) : (
                                  <ChevronRight className="h-3 w-3" />
                                )}
                                <Cpu className="h-3 w-3 text-purple-400" /> {olt.name}
                              </button>
                              <Trash2
                                className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-destructive cursor-pointer mr-2"
                                onClick={() => deleteItem("olt", [city.id, pop.id, olt.id])}
                              />
                            </div>
                            {expanded[olt.id] && (
                              <div className="ml-4 border-l border-border pl-2 space-y-1">
                                <div className="flex gap-1 py-1">
                                  <Input
                                    type="number"
                                    className="h-7 text-[10px]"
                                    placeholder="Slot..."
                                    value={newNames[olt.id] || ""}
                                    onChange={(e) =>
                                      setNewNames({ ...newNames, [olt.id]: e.target.value })
                                    }
                                    onKeyDown={(e) =>
                                      e.key === "Enter" && addBoard(city.id, pop.id, olt.id)
                                    }
                                  />
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 px-1"
                                    onClick={() => addBoard(city.id, pop.id, olt.id)}
                                  >
                                    <Plus className="h-3 w-3" />
                                  </Button>
                                </div>
                                {olt.boards.map((board) => (
                                  <div key={board.id} className="space-y-1">
                                    <div className="flex items-center group">
                                      <button
                                        onClick={() => toggle(board.id)}
                                        className="flex flex-1 items-center gap-2 rounded-md hover:bg-accent/50 px-2 py-1 text-[11px]"
                                      >
                                        {expanded[board.id] ? (
                                          <ChevronDown className="h-3 w-3" />
                                        ) : (
                                          <ChevronRight className="h-3 w-3" />
                                        )}
                                        <div className="text-[10px] font-bold bg-muted px-1 rounded">
                                          SLOT {board.slot}
                                        </div>
                                      </button>
                                      <Trash2
                                        className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-destructive cursor-pointer mr-2"
                                        onClick={() =>
                                          deleteItem("board", [city.id, pop.id, olt.id, board.id])
                                        }
                                      />
                                    </div>
                                    {expanded[board.id] && (
                                      <div className="ml-4 border-l border-border pl-2 space-y-1">
                                        <div className="flex gap-1 py-1">
                                          <Input
                                            type="number"
                                            className="h-7 text-[10px]"
                                            placeholder="PON..."
                                            value={newNames[board.id] || ""}
                                            onChange={(e) =>
                                              setNewNames({
                                                ...newNames,
                                                [board.id]: e.target.value,
                                              })
                                            }
                                            onKeyDown={(e) =>
                                              e.key === "Enter" &&
                                              addPort(city.id, pop.id, olt.id, board.id)
                                            }
                                          />
                                          <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 px-1"
                                            onClick={() =>
                                              addPort(city.id, pop.id, olt.id, board.id)
                                            }
                                          >
                                            <Plus className="h-3 w-3" />
                                          </Button>
                                        </div>
                                        {board.ports.map((port) => (
                                          <button
                                            key={port.id}
                                            onClick={() =>
                                              onSelectPort(port, { city, pop, olt, board })
                                            }
                                            className={cn(
                                              "flex w-full items-center gap-2 rounded-md px-2 py-1 text-[10px] group",
                                              activePortId === port.id
                                                ? "bg-primary/20 text-primary border border-primary/30"
                                                : "hover:bg-accent/50",
                                            )}
                                          >
                                            <Power className="h-2.5 w-2.5" /> PON {port.portNumber}
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
