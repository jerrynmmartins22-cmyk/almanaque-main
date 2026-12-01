import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Upload, ClipboardPaste, Activity, Terminal, Sparkles } from "lucide-react";
import {
  readFileSmart,
  parseTopsappFile,
  parseUnm2000Data,
  parseTelemetryData,
} from "@/utils/parsers";
import { parseOltCliOutput } from "@/utils/olt-cli-parser";
import type { TopsappRecord, Unm2000Record, TelemetryRecord } from "@/types/olt";
import { toast } from "sonner";

interface Props {
  onTopsapp: (recs: TopsappRecord[]) => void;
  onUnm: (recs: Unm2000Record[]) => void;
  onTelemetry: (recs: TelemetryRecord[]) => void;
}

export function DataUploader({ onTopsapp, onUnm, onTelemetry }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [unmText, setUnmText] = useState("");
  const [telText, setTelText] = useState("");
  const [cliText, setCliText] = useState("");

  const handleFile = async (f: File | null) => {
    if (!f) return;
    const text = await readFileSmart(f);
    const recs = parseTopsappFile(text);
    if (!recs.length) {
      toast.error("Nenhum registro TOPSAPP encontrado.");
      return;
    }
    onTopsapp(recs);
    toast.success(`TOPSAPP: ${recs.length} registros importados.`);
  };

  const handleUnm = () => {
    const recs = parseUnm2000Data(unmText);
    if (!recs.length) {
      toast.error("Nenhum registro UNM2000 reconhecido.");
      return;
    }
    onUnm(recs);
    setUnmText("");
    toast.success(`UNM2000: ${recs.length} ONUs processadas.`);
  };

  const handleTel = () => {
    const recs = parseTelemetryData(telText);
    if (!recs.length) {
      toast.error("Nenhum registro de telemetria reconhecido.");
      return;
    }
    onTelemetry(recs);
    setTelText("");
    toast.success(`Telemetria: ${recs.length} ONUs atualizadas.`);
  };

  const handleCli = () => {
    const { vendor, records } = parseOltCliOutput(cliText);
    if (!records.length) {
      toast.error("Nenhuma leitura óptica ou ONU reconhecida no texto do terminal.");
      return;
    }
    onTelemetry(records);
    setCliText("");
    toast.success(`CLI ${vendor.toUpperCase()}: ${records.length} ONUs importadas do terminal!`);
  };

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {/* 1. TOPSAPP */}
      <Card className="p-4 space-y-3 bg-card border-border">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Upload className="h-4 w-4 text-emerald-400" /> TOPSAPP
        </div>
        <p className="text-xs text-muted-foreground">Relatório de nível de sinal (.TXT)</p>
        <input
          ref={fileRef}
          type="file"
          accept=".txt,.TXT,text/plain"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
        />
        <Button onClick={() => fileRef.current?.click()} className="w-full" variant="secondary">
          Selecionar arquivo
        </Button>
      </Card>

      {/* 2. UNM2000 */}
      <Card className="p-4 space-y-3 bg-card border-border">
        <div className="flex items-center gap-2 text-sm font-medium">
          <ClipboardPaste className="h-4 w-4 text-sky-400" /> UNM2000
        </div>
        <Textarea
          value={unmText}
          onChange={(e) => setUnmText(e.target.value)}
          placeholder="Cole a tabela de ONUs do UNM2000 aqui..."
          className="min-h-[90px] font-mono text-xs"
        />
        <Button
          onClick={handleUnm}
          className="w-full"
          variant="secondary"
          disabled={!unmText.trim()}
        >
          Processar UNM2000
        </Button>
      </Card>

      {/* 3. TELEMETRIA PADRÃO */}
      <Card className="p-4 space-y-3 bg-card border-border">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Activity className="h-4 w-4 text-amber-400" /> Telemetria (Tabela)
        </div>
        <Textarea
          value={telText}
          onChange={(e) => setTelText(e.target.value)}
          placeholder="Cole a telemetria (9 colunas) aqui..."
          className="min-h-[90px] font-mono text-xs"
        />
        <Button
          onClick={handleTel}
          className="w-full"
          variant="secondary"
          disabled={!telText.trim()}
        >
          Atualizar telemetria
        </Button>
      </Card>

      {/* 4. TERMINAL CLI DIRETO DE OLTS (NOVO) */}
      <Card className="p-4 space-y-3 bg-slate-900 border-emerald-500/40 shadow-sm relative overflow-hidden">
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Terminal className="h-4 w-4 text-emerald-400" /> Colar CLI de OLT
          </div>
          <Badge
            variant="outline"
            className="text-[9px] px-1 py-0 border-emerald-500/40 text-emerald-400 font-mono"
          >
            HUAWEI / FIBERHOME / ZTE
          </Badge>
        </div>
        <Textarea
          value={cliText}
          onChange={(e) => setCliText(e.target.value)}
          placeholder="Cole direto do Putty/SSH: display ont optical-info, show pon power..."
          className="min-h-[90px] font-mono text-xs bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500"
        />
        <Button
          onClick={handleCli}
          className="w-full bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold"
          disabled={!cliText.trim()}
        >
          Importar do Terminal CLI
        </Button>
      </Card>
    </div>
  );
}
