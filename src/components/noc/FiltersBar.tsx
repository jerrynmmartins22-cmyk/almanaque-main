import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Search } from "lucide-react";

export type StatusFilter =
  | "ALL"
  | "ON LINE"
  | "DYINGGASP"
  | "LINK LOSS"
  | "S"
  | "A"
  | "B"
  | "C"
  | "D";
export type SignalFilter = "ALL" | "good" | "warning" | "critical" | "offline";
export type SortKey =
  | "onu"
  | "signal-best"
  | "signal-worst"
  | "bias"
  | "temp"
  | "status"
  | "name"
  | "address";

interface Props {
  query: string;
  setQuery: (s: string) => void;
  street: string;
  setStreet: (s: string) => void;
  status: StatusFilter;
  setStatus: (s: StatusFilter) => void;
  signal: SignalFilter;
  setSignal: (s: SignalFilter) => void;
  sort: SortKey;
  setSort: (s: SortKey) => void;
}

export function FiltersBar(p: Props) {
  return (
    <div className="grid gap-2 grid-cols-2 md:grid-cols-12 p-3 rounded-xl bg-card border border-white/[0.08] [&_input]:h-11 md:[&_input]:h-9 [&_button]:min-h-11 md:[&_button]:min-h-9">
      <div className="relative col-span-2 md:col-span-4">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <Input
          value={p.query}
          onChange={(e) => p.setQuery(e.target.value)}
          placeholder="Cliente ou PPPoE..."
          className="h-9 pl-9 text-xs bg-surface-sunken border-white/[0.08] text-slate-100 placeholder:text-slate-500"
        />
      </div>
      <Input
        value={p.street}
        onChange={(e) => p.setStreet(e.target.value)}
        placeholder="Rua / bairro"
        className="col-span-2 md:col-span-3 h-11 md:h-9 text-xs bg-surface-sunken border-white/[0.08] text-slate-100 placeholder:text-slate-500"
      />
      <Select value={p.status} onValueChange={(v) => p.setStatus(v as StatusFilter)}>
        <SelectTrigger className="col-span-1 md:col-span-2 h-11 text-xs bg-surface-sunken border-white/[0.08] text-slate-200">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">Todos status</SelectItem>
          <SelectItem value="ON LINE">Online</SelectItem>
          <SelectItem value="S">Tier S (Premium)</SelectItem>
          <SelectItem value="A">Tier A (Excelente)</SelectItem>
          <SelectItem value="B">Tier B (Boa)</SelectItem>
          <SelectItem value="C">Tier C (Atenção)</SelectItem>
          <SelectItem value="D">Tier D (Crítica)</SelectItem>
          <SelectItem value="DYINGGASP">Dying Gasp</SelectItem>
          <SelectItem value="LINK LOSS">Link Loss</SelectItem>
        </SelectContent>
      </Select>
      <Select value={p.signal} onValueChange={(v) => p.setSignal(v as SignalFilter)}>
        <SelectTrigger className="col-span-1 md:col-span-1 h-11 text-xs bg-surface-sunken border-white/[0.08] text-slate-200">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">Sinal</SelectItem>
          <SelectItem value="good">Bom</SelectItem>
          <SelectItem value="warning">Atenção</SelectItem>
          <SelectItem value="critical">Crítico</SelectItem>
          <SelectItem value="offline">Offline</SelectItem>
        </SelectContent>
      </Select>
      <Select value={p.sort} onValueChange={(v) => p.setSort(v as SortKey)}>
        <SelectTrigger className="col-span-2 md:col-span-2 h-11 md:h-9 text-xs bg-surface-sunken border-white/[0.08] text-slate-200">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="onu">ONU #</SelectItem>
          <SelectItem value="signal-best">Sinal (melhor)</SelectItem>
          <SelectItem value="signal-worst">Sinal (pior)</SelectItem>
          <SelectItem value="bias">Bias atual</SelectItem>
          <SelectItem value="temp">Temperatura</SelectItem>
          <SelectItem value="status">Status</SelectItem>
          <SelectItem value="name">Cliente</SelectItem>
          <SelectItem value="address">Endereço</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
