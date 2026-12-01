import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Database, CheckCircle2, AlertCircle, RefreshCw } from "lucide-react";
import {
  getStoredSupabaseConfig,
  saveStoredSupabaseConfig,
  isSupabaseConfigured,
  getSupabase,
} from "@/lib/supabase";
import { toast } from "sonner";

interface Props {
  onSaved?: () => void;
}

export function SupabaseConfigDialog({ onSaved }: Props) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [anonKey, setAnonKey] = useState("");
  const [testing, setTesting] = useState(false);
  const [configured, setConfigured] = useState(false);

  useEffect(() => {
    if (open) {
      const config = getStoredSupabaseConfig();
      setUrl(config.url);
      setAnonKey(config.anonKey);
      setConfigured(isSupabaseConfigured());
    }
  }, [open]);

  const handleSave = async () => {
    if (!url.trim() || !anonKey.trim()) {
      toast.error("Preencha a URL e a Anon Key do Supabase.");
      return;
    }

    if (!url.startsWith("https://")) {
      toast.error("A URL do Supabase deve começar com https://");
      return;
    }

    saveStoredSupabaseConfig(url, anonKey);
    setConfigured(true);
    toast.success("Credenciais do Supabase salvas!");
    onSaved?.();
    setOpen(false);
  };

  const handleTestConnection = async () => {
    if (!url.trim() || !anonKey.trim()) {
      toast.error("Informe a URL e a Anon Key antes de testar.");
      return;
    }

    setTesting(true);
    try {
      saveStoredSupabaseConfig(url, anonKey);
      const supabase = getSupabase();
      if (!supabase) throw new Error("Não foi possível criar cliente Supabase");

      const { data, error } = await supabase.from("hierarchy").select("id").limit(1);

      if (error) {
        toast.error(
          `Falha ao conectar: ${error.message}. Certifique-se de ter rodado o script SQL supabase_schema.sql`,
        );
      } else {
        toast.success("Conexão com o Supabase estabelecida com sucesso!");
        setConfigured(true);
      }
    } catch (err) {
      toast.error(`Erro: ${err instanceof Error ? err.message : "Não foi possível conectar"}`);
    } finally {
      setTesting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 text-xs font-mono border-white/20 bg-background/50 hover:bg-primary/20 hover:text-white"
        >
          <Database className="h-3.5 w-3.5 text-emerald-400" />
          <span className="hidden sm:inline">Banco em Nuvem</span>
          {isSupabaseConfigured() ? (
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          ) : (
            <span className="h-2 w-2 rounded-full bg-amber-500" />
          )}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Database className="h-4 w-4 text-primary" />
            Configurar Banco de Dados Supabase (Grátis)
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          <p className="text-muted-foreground leading-relaxed">
            Conecte o seu projeto gratuito do <strong>Supabase</strong> para que as OLTs, PONs e
            telemetrias atualizadas pelo Call Center apareçam em <strong>tempo real</strong> no
            celular dos técnicos em campo.
          </p>

          <div className="space-y-2">
            <Label htmlFor="supabase-url" className="text-xs">
              Project URL
            </Label>
            <Input
              id="supabase-url"
              placeholder="https://xyzcompany.supabase.co"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="text-xs font-mono"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="supabase-key" className="text-xs">
              Anon / Public Key
            </Label>
            <Input
              id="supabase-key"
              type="password"
              placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
              value={anonKey}
              onChange={(e) => setAnonKey(e.target.value)}
              className="text-xs font-mono"
            />
          </div>

          <div className="rounded-md bg-muted/40 p-3 border border-border/50 text-[11px] space-y-1.5 text-muted-foreground">
            <p className="font-semibold text-foreground">Como obter gratuitamente em 2 minutos:</p>
            <ol className="list-decimal pl-4 space-y-0.5">
              <li>
                Crie uma conta gratuita em{" "}
                <a
                  href="https://supabase.com"
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary underline"
                >
                  supabase.com
                </a>
              </li>
              <li>Crie um novo projeto gratuito</li>
              <li>
                Vá em <strong>SQL Editor</strong> e cole o conteúdo do arquivo{" "}
                <code className="text-foreground font-mono">supabase_schema.sql</code>
              </li>
              <li>
                Vá em <strong>Project Settings ➔ API</strong> e copie a URL e a anon key
              </li>
            </ol>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleTestConnection}
            disabled={testing}
            className="text-xs gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${testing ? "animate-spin" : ""}`} />
            Testar Conexão
          </Button>
          <Button type="button" size="sm" onClick={handleSave} className="text-xs">
            Salvar e Conectar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
