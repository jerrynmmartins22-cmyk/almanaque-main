import type { MapFilterState, SignalCategory } from "@/types/gis";
import type { OnuStatus } from "@/types/olt";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Filter, FilterX, Search, MapPin, X } from "lucide-react";

interface MapFiltersSheetProps {
  filter: MapFilterState;
  onChangeFilter: (updated: Partial<MapFilterState>) => void;
  onResetFilter: () => void;
  streetsList: string[];
  neighborhoodsList: string[];
  ctosList: string[];
  isOpen: boolean;
  onToggleOpen: () => void;
}

export function MapFiltersSheet({
  filter,
  onChangeFilter,
  onResetFilter,
  streetsList,
  neighborhoodsList,
  ctosList,
  isOpen,
  onToggleOpen,
}: MapFiltersSheetProps) {
  const hasActiveFilters =
    filter.searchQuery.trim().length > 0 ||
    filter.selectedNeighborhood !== "" ||
    filter.selectedStreet !== "" ||
    filter.selectedCto !== "" ||
    filter.statusFilter !== "ALL" ||
    filter.signalFilter !== "ALL";

  return (
    <div className="pointer-events-auto">
      {/* BOTÃO COMPACTO PARA ABRIR FILTROS NO MOBILE E DESKTOP */}
      <div className="flex items-center gap-2">
        <Button
          onClick={onToggleOpen}
          className={`h-10 px-3.5 rounded-xl font-bold text-xs flex items-center gap-2 shadow-lg backdrop-blur-md border transition-all active:scale-95 ${
            hasActiveFilters
              ? "bg-emerald-500 text-slate-950 border-emerald-400 font-extrabold"
              : "bg-slate-900/95 text-slate-200 border-slate-700/80 hover:bg-slate-800"
          }`}
        >
          <Filter className="h-4 w-4" />
          Filtros {hasActiveFilters && "(Ativos)"}
        </Button>

        {hasActiveFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onResetFilter}
            className="h-9 px-2 text-rose-400 hover:text-rose-300 hover:bg-rose-950/40 text-xs font-bold gap-1 rounded-xl"
            title="Limpar todos os filtros"
          >
            <FilterX className="h-3.5 w-3.5" />
            Limpar
          </Button>
        )}
      </div>

      {/* PAINEL EXPANSÍVEL DE FILTROS */}
      {isOpen && (
        <div className="absolute left-3 right-3 top-14 md:left-auto md:right-3 md:w-80 bg-slate-900/98 backdrop-blur-md border border-slate-700/80 rounded-2xl shadow-2xl p-3.5 space-y-3 z-[1001] animate-in fade-in slide-in-from-top-3 duration-200 text-xs">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="font-extrabold text-white text-xs uppercase tracking-wider flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-emerald-400" /> Filtragem de Clientes
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleOpen}
              className="h-7 w-7 rounded-lg text-slate-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>

          {/* BUSCA POR TEXTO (NOME / PPPOE / NÚMERO) */}
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Busca Rápida
            </label>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={filter.searchQuery}
                onChange={(e) => onChangeFilter({ searchQuery: e.target.value })}
                placeholder="Nome, PPPoE, Nº ou ONU..."
                className="h-9 pl-8 text-xs bg-slate-950 border-slate-800 rounded-xl text-white placeholder:text-slate-500"
              />
            </div>
          </div>

          {/* FILTRO POR RUA */}
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Rua
            </label>
            <select
              value={filter.selectedStreet}
              onChange={(e) => onChangeFilter({ selectedStreet: e.target.value })}
              className="w-full h-9 px-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-emerald-500"
            >
              <option value="">Todas as Ruas ({streetsList.length})</option>
              {streetsList.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {/* FILTRO POR BAIRRO */}
          {neighborhoodsList.length > 0 && (
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Bairro
              </label>
              <select
                value={filter.selectedNeighborhood}
                onChange={(e) => onChangeFilter({ selectedNeighborhood: e.target.value })}
                className="w-full h-9 px-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="">Todos os Bairros ({neighborhoodsList.length})</option>
                {neighborhoodsList.map((nh) => (
                  <option key={nh} value={nh}>
                    {nh}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* FILTRO POR CTO */}
          {ctosList.length > 0 && (
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                CTO
              </label>
              <select
                value={filter.selectedCto}
                onChange={(e) => onChangeFilter({ selectedCto: e.target.value })}
                className="w-full h-9 px-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="">Todas as CTOs ({ctosList.length})</option>
                {ctosList.map((cto) => (
                  <option key={cto} value={cto}>
                    {cto}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* FILTRO POR STATUS */}
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Status da Conexão
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { value: "ALL", label: "Todos" },
                { value: "ON LINE", label: "Online" },
                { value: "LINK LOSS", label: "LOS / Sem Luz" },
                { value: "DYINGGASP", label: "DyingGasp" },
              ].map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() =>
                    onChangeFilter({ statusFilter: item.value as MapFilterState["statusFilter"] })
                  }
                  className={`h-8 rounded-lg text-[11px] font-bold border transition-all ${
                    filter.statusFilter === item.value
                      ? "bg-emerald-500 text-slate-950 border-emerald-400"
                      : "bg-slate-950 border-slate-800 text-slate-300 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* FILTRO POR SINAL ÓPTICO */}
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Sinal Óptico
            </label>
            <div className="grid grid-cols-3 gap-1">
              {[
                { value: "ALL", label: "Todos" },
                { value: "NORMAL", label: "Normal" },
                { value: "WARNING", label: "Atenção" },
                { value: "CRITICAL", label: "Crítico" },
                { value: "OVERLOAD", label: "Saturação" },
                { value: "LOS", label: "Sem Sinal" },
              ].map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() =>
                    onChangeFilter({ signalFilter: item.value as MapFilterState["signalFilter"] })
                  }
                  className={`h-7 rounded-lg text-[10px] font-bold border transition-all ${
                    filter.signalFilter === item.value
                      ? "bg-sky-500 text-slate-950 border-sky-400"
                      : "bg-slate-950 border-slate-800 text-slate-300 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
