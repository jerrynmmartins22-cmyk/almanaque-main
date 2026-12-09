import type { ClientData } from "@/types/olt";
import { ClientCard } from "./ClientCard";
import {
  LayoutGrid,
  List,
  ArrowRightLeft,
  X,
  ChevronRight,
  MapPin,
  Server,
  Cpu,
  Power,
  Printer,
  Copy,
  Check,
} from "lucide-react";
import { PrintReport } from "./PrintReport";
import { useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { StatusBadge, SignalChip, TierBadge } from "./StatusBadge";
import { cn } from "@/lib/utils";
import { Link2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { City, Pop, Olt, Board, Port } from "@/types/olt";

export interface MigrationTarget {
  city: City;
  pop: Pop;
  olt: Olt;
  board: Board;
  port: Port;
}

export function ClientTable({
  clients,
  totalCount,
  onEditClient,
  cities,
  currentPortId,
  onMigrate,
  ponVerdict,
}: {
  clients: ClientData[];
  totalCount?: number;
  onEditClient?: (client: ClientData, updated: Partial<ClientData>) => void;
  cities?: City[];
  currentPortId?: string;
  onMigrate?: (clientIds: string[], target: MigrationTarget) => void;
  ponVerdict?: string;
}) {
  const [view, setView] = useState<"grid" | "table">(() =>
    typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches ? "table" : "grid",
  );
  const [tablePreset, setTablePreset] = useState<"support" | "engineering">("engineering");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [migrateOpen, setMigrateOpen] = useState(false);

  const [copied, setCopied] = useState(false);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());
  const selectAll = () => setSelectedIds(new Set(clients.map((c) => c.id)));

  const handleMigrate = (target: MigrationTarget) => {
    if (!onMigrate || selectedIds.size === 0) return;
    onMigrate(Array.from(selectedIds), target);
    setMigrateOpen(false);
    clearSelection();
  };

  const handleCopy = useCallback(() => {
    const oltInfo = clients[0]?.oltInfo;

    // Group by street (logic from PrintReport)
    const groupedByStreet = clients.reduce(
      (acc, client) => {
        const street = client.street || "SEM RUA";
        if (!acc[street]) acc[street] = [];
        acc[street].push(client);
        return acc;
      },
      {} as Record<string, ClientData[]>,
    );

    const sectionDivider = "━━━━━━━━━━━━━━━━━";
    const itemDivider = "━━━━━━━━";
    const isOnline = (c: ClientData) => c.status === "ON LINE";
    const onlineCount = clients.filter(isOnline).length;
    const offlineCount = clients.length - onlineCount;
    const parseNum = (n: string | number | undefined) => {
      if (n === undefined || n === null || n === "") return Number.POSITIVE_INFINITY;
      const m = String(n).match(/\d+/);
      return m ? parseInt(m[0], 10) : Number.POSITIVE_INFINITY;
    };

    let text = "";
    text += `${sectionDivider}\n`;
    text += `📍 OLT: ${oltInfo?.name || "—"}\n`;
    text += `🔌 SLOT/PON: ${oltInfo?.slot ?? "—"} / ${oltInfo?.pon ?? "—"}\n`;
    text += `📅 DATA: ${new Date().toLocaleDateString("pt-BR")}\n\n`;
    text += `✅ TOTAL ON-LINE: ${onlineCount} ONUs\n`;
    text += `❌ TOTAL OFFLINE: ${offlineCount} ONUs\n`;
    text += `${sectionDivider}\n\n`;

    Object.keys(groupedByStreet)
      .sort()
      .forEach((street) => {
        const group = groupedByStreet[street].sort(
          (a, b) => parseNum(a.number) - parseNum(b.number),
        );
        const grpOnline = group.filter(isOnline).length;
        const grpOffline = group.length - grpOnline;

        text += `${sectionDivider}\n`;
        text += `🏘️ ${street.toUpperCase()} (${group.length})\n`;
        text += `✅ ON-LINE: ${grpOnline} ONU${grpOnline === 1 ? "" : "s"}\n`;
        text += `❌ OFFLINE: ${grpOffline} ONU${grpOffline === 1 ? "" : "s"}\n\n`;

        group.forEach((c) => {
          const statusEmoji = isOnline(c) ? "✅" : "❌";
          text += `${statusEmoji} ONU ${c.onuNumber || "?"} | ${c.clientName || "—"}\n`;
          text += `🏠 Nº: ${c.number || "—"}\n`;
          const parts = [c.neighborhood || "", c.reference || ""].filter(Boolean);
          if (parts.length) text += `📍 ${parts.join(" - ")}\n`;
          text += `🆔 ${c.ppoe || "—"}\n`;
          const rxOnu = c.onuRxPower ? c.onuRxPower.toFixed(2) : "—";
          const rxOlt = c.oltReceivePower ? c.oltReceivePower.toFixed(2) : "—";
          let line = `📡 RX ONU: ${rxOnu} | RX OLT: ${rxOlt}`;
          if (c.onuRxPower && c.oltReceivePower) {
            const diffVal = Math.abs(c.onuRxPower - c.oltReceivePower);
            line += ` | DIF: ${diffVal.toFixed(2)}${diffVal > 10 ? " ⚠️" : ""}`;
          }
          text += `${line}\n`;
          text += `${itemDivider}\n\n`;
        });
      });

    navigator.clipboard.writeText(text.trim()).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [clients]);

  const handlePrint = () => {
    const printArea = document.getElementById("print-area");
    if (printArea) {
      printArea.classList.add("print-visible");
      window.print();
      printArea.classList.remove("print-visible");
    }
  };

  if (!clients.length) {
    return (
      <div className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Nenhum cliente para exibir. Faça upload do TOPSAPP e cole UNM2000/Telemetria.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div id="print-area">
        <PrintReport clients={clients} oltInfo={clients[0]?.oltInfo} />
      </div>

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 px-3.5 py-2.5 rounded-xl bg-card border border-white/[0.08] print:hidden [&_button]:min-h-11 sm:[&_button]:min-h-8">
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <span className="text-xs font-medium text-slate-400 tabular-nums">
            Exibindo <strong className="text-slate-100 font-semibold">{clients.length}</strong> de{" "}
            <strong className="text-slate-200 font-semibold">{totalCount ?? clients.length}</strong>{" "}
            ONUs
          </span>
          {selectedIds.size > 0 && (
            <>
              <span className="text-slate-600">·</span>
              <span className="text-xs font-mono text-sky-400">
                {selectedIds.size} selecionado{selectedIds.size > 1 ? "s" : ""}
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="h-11 sm:h-7 px-2 text-xs text-slate-300"
                onClick={selectAll}
              >
                Todos ({clients.length})
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-11 sm:h-7 px-2 text-xs text-slate-400"
                onClick={clearSelection}
              >
                <X className="h-3 w-3 mr-1" /> Limpar
              </Button>
              {onMigrate && cities && (
                <Popover open={migrateOpen} onOpenChange={setMigrateOpen}>
                  <PopoverTrigger asChild>
                    <Button size="sm" className="h-11 md:h-7 px-2.5 text-xs gap-1.5">
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                      Migrar
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    className="w-80 p-0 max-h-[400px] overflow-y-auto bg-card border-white/[0.1]"
                  >
                    <div className="p-3 border-b border-white/[0.08]">
                      <div className="text-xs font-bold text-slate-100">Selecionar PON destino</div>
                      <div className="text-xs text-slate-400">
                        {selectedIds.size} ONU{selectedIds.size > 1 ? "s" : ""} serão movidas
                      </div>
                    </div>
                    <PortPicker
                      cities={cities}
                      currentPortId={currentPortId}
                      onPick={handleMigrate}
                    />
                  </PopoverContent>
                </Popover>
              )}
            </>
          )}
        </div>
        <div className="flex gap-2 items-center w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0 scrollbar-hide">
          <Button
            variant="outline"
            size="sm"
            className="h-11 md:h-8 px-3 gap-1.5 whitespace-nowrap text-xs border-white/[0.1] bg-surface-sunken text-slate-200 hover:bg-white/[0.06] hover:text-white"
            onClick={handleCopy}
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-slate-400" />
            )}
            {copied ? "Copiado!" : "Copiar WhatsApp"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-11 md:h-8 px-3 gap-1.5 whitespace-nowrap text-xs border-white/[0.1] bg-surface-sunken text-slate-200 hover:bg-white/[0.06] hover:text-white"
            onClick={handlePrint}
          >
            <Printer className="h-3.5 w-3.5 text-slate-400" />
            Imprimir Relatório
          </Button>

          {view === "table" && (
            <div className="flex items-center rounded-lg border border-white/[0.08] p-0.5 bg-surface-sunken text-xs font-medium">
              <button
                type="button"
                onClick={() => setTablePreset("support")}
                className={cn(
                  "px-2.5 py-1 rounded-md transition-colors text-xs font-medium",
                  tablePreset === "support"
                    ? "bg-white/[0.12] text-white"
                    : "text-slate-400 hover:text-slate-200",
                )}
              >
                Atendimento
              </button>
              <button
                type="button"
                onClick={() => setTablePreset("engineering")}
                className={cn(
                  "px-2.5 py-1 rounded-md transition-colors text-xs font-medium",
                  tablePreset === "engineering"
                    ? "bg-white/[0.12] text-white"
                    : "text-slate-400 hover:text-slate-200",
                )}
              >
                Engenharia
              </button>
            </div>
          )}

          <div className="flex items-center rounded-lg border border-white/[0.08] p-0.5 bg-surface-sunken">
            <button
              type="button"
              onClick={() => setView("grid")}
              className={cn(
                "h-11 md:h-7 px-2.5 rounded-md inline-flex items-center gap-1.5 text-xs font-medium transition-colors",
                view === "grid"
                  ? "bg-white/[0.12] text-white"
                  : "text-slate-400 hover:text-slate-200",
              )}
              title="Visualização em Cards"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setView("table")}
              className={cn(
                "h-11 md:h-7 px-2.5 rounded-md inline-flex items-center gap-1.5 text-xs font-medium transition-colors",
                view === "table"
                  ? "bg-white/[0.12] text-white"
                  : "text-slate-400 hover:text-slate-200",
              )}
              title="Visualização em Tabela"
            >
              <List className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Tabela</span>
            </button>
          </div>
        </div>
      </div>

      {view === "grid" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4">
          {clients.map((c) => (
            <ClientCard
              key={c.id}
              client={c}
              isSelected={selectedIds.has(c.id)}
              onToggleSelect={() => toggleSelect(c.id)}
              onEdit={onEditClient}
              ponVerdict={ponVerdict}
            />
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-card">
          <table className="w-full text-xs">
            <thead className="bg-surface-sunken text-xs uppercase tracking-wider text-slate-400 border-b border-white/[0.08]">
              <tr>
                <th className="px-3 py-2.5 w-8">
                  <Checkbox
                    checked={selectedIds.size > 0 && selectedIds.size === clients.length}
                    onCheckedChange={(v) => (v ? selectAll() : clearSelection())}
                  />
                </th>
                <th className="px-3 py-2.5 text-left font-semibold">ONU</th>
                <th className="px-3 py-2.5 text-left font-semibold">Status</th>
                <th className="px-3 py-2.5 text-left font-semibold">Cliente</th>
                <th className="px-3 py-2.5 text-left font-semibold">PPPoE</th>
                <th className="px-3 py-2.5 text-left font-semibold">Endereço</th>
                <th className="px-3 py-2.5 text-right font-semibold">RX</th>
                {tablePreset === "engineering" && (
                  <>
                    <th className="px-3 py-2.5 text-right font-semibold">TX</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Bias</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Temp</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Serial</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {clients.map((c) => {
                const isCrit = c.status !== "ON LINE" || (c.onuRxPower !== 0 && c.onuRxPower < -27);
                return (
                  <tr
                    key={c.id}
                    className={cn(
                      "hover:bg-white/[0.03] transition-colors",
                      isCrit && "bg-rose-500/[0.04]",
                      selectedIds.has(c.id) && "bg-sky-500/10",
                    )}
                  >
                    <td className="px-3 py-2">
                      <Checkbox
                        checked={selectedIds.has(c.id)}
                        onCheckedChange={() => toggleSelect(c.id)}
                      />
                    </td>
                    <td className="px-3 py-2 font-mono tabular-nums text-slate-100">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold">#{c.onuNumber || "—"}</span>
                        <TierBadge tier={c.tier} />
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-3 py-2 max-w-[240px]">
                      <div className="font-semibold text-slate-100 truncate">
                        {c.clientName || (
                          <span className="text-slate-500 italic">sem cadastro</span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-slate-300">
                      <span className="inline-flex items-center gap-1">
                        {c.ppoe || "—"}
                        {c.ppoeMatch?.wasAdjusted && (
                          <Link2
                            className="h-3 w-3 text-amber-400"
                            aria-label="PPPoE ajustado por matching"
                          />
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-2 max-w-[240px] text-slate-300">
                      <div className="truncate">
                        {[c.street, c.number].filter(Boolean).join(", ") || "—"}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      <SignalChip rx={c.onuRxPower || c.oltReceivePower} />
                    </td>
                    {tablePreset === "engineering" && (
                      <>
                        <td className="px-3 py-2 text-right font-mono text-xs tabular-nums text-slate-300">
                          {c.onuTxPower ? c.onuTxPower.toFixed(2) : "—"}
                        </td>
                        <td
                          className={cn(
                            "px-3 py-2 text-right font-mono text-xs tabular-nums",
                            c.biasCurrent > 22
                              ? "text-rose-400 font-semibold"
                              : c.biasCurrent > 16
                                ? "text-amber-300"
                                : "text-slate-300",
                          )}
                        >
                          {c.biasCurrent ? c.biasCurrent.toFixed(1) : "—"}
                        </td>
                        <td
                          className={cn(
                            "px-3 py-2 text-right font-mono text-xs tabular-nums",
                            c.temperature > 55
                              ? "text-rose-400 font-semibold"
                              : c.temperature > 50
                                ? "text-amber-300 font-semibold"
                                : "text-slate-300",
                          )}
                        >
                          {c.temperature ? `${c.temperature.toFixed(1)}°` : "—"}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs text-slate-400">
                          {c.serial || "—"}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function PortPicker({
  cities,
  currentPortId,
  onPick,
}: {
  cities: City[];
  currentPortId?: string;
  onPick: (target: MigrationTarget) => void;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const toggle = (id: string) => setExpanded((p) => ({ ...p, [id]: !p[id] }));

  if (!cities.length) {
    return (
      <div className="p-4 text-xs text-muted-foreground">
        Nenhuma cidade cadastrada na hierarquia.
      </div>
    );
  }

  return (
    <div className="p-2 space-y-0.5">
      {cities.map((city) => (
        <div key={city.id}>
          <button
            onClick={() => toggle(city.id)}
            className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-xs hover:bg-accent/50"
          >
            <ChevronRight
              className={cn("h-3 w-3 transition-transform", expanded[city.id] && "rotate-90")}
            />
            <MapPin className="h-3 w-3 text-blue-400" /> {city.name}
          </button>
          {expanded[city.id] &&
            city.pops.map((pop) => (
              <div key={pop.id} className="ml-4">
                <button
                  onClick={() => toggle(pop.id)}
                  className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-[11px] hover:bg-accent/50"
                >
                  <ChevronRight
                    className={cn("h-3 w-3 transition-transform", expanded[pop.id] && "rotate-90")}
                  />
                  <Server className="h-3 w-3 text-green-400" /> {pop.name}
                </button>
                {expanded[pop.id] &&
                  pop.olts.map((olt) => (
                    <div key={olt.id} className="ml-4">
                      <button
                        onClick={() => toggle(olt.id)}
                        className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-[11px] hover:bg-accent/50"
                      >
                        <ChevronRight
                          className={cn(
                            "h-3 w-3 transition-transform",
                            expanded[olt.id] && "rotate-90",
                          )}
                        />
                        <Cpu className="h-3 w-3 text-purple-400" /> {olt.name}
                      </button>
                      {expanded[olt.id] &&
                        olt.boards.map((board) => (
                          <div key={board.id} className="ml-4">
                            <button
                              onClick={() => toggle(board.id)}
                              className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-[11px] hover:bg-accent/50"
                            >
                              <ChevronRight
                                className={cn(
                                  "h-3 w-3 transition-transform",
                                  expanded[board.id] && "rotate-90",
                                )}
                              />
                              <span className="text-[10px] font-bold bg-muted px-1 rounded">
                                SLOT {board.slot}
                              </span>
                            </button>
                            {expanded[board.id] &&
                              board.ports.map((port) => {
                                const isCurrent = port.id === currentPortId;
                                return (
                                  <button
                                    key={port.id}
                                    disabled={isCurrent}
                                    onClick={() => onPick({ city, pop, olt, board, port })}
                                    className={cn(
                                      "flex w-full items-center gap-1.5 rounded px-2 py-1 ml-4 text-[10px]",
                                      isCurrent
                                        ? "bg-muted/50 text-muted-foreground cursor-not-allowed"
                                        : "hover:bg-primary/20 text-primary",
                                    )}
                                  >
                                    <Power className="h-2.5 w-2.5" /> PON {port.portNumber}
                                    {isCurrent && (
                                      <span className="ml-auto text-[9px]">(atual)</span>
                                    )}
                                  </button>
                                );
                              })}
                          </div>
                        ))}
                    </div>
                  ))}
              </div>
            ))}
        </div>
      ))}
    </div>
  );
}
