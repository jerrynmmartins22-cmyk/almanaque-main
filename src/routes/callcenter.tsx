import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import {
  Plus,
  Trash2,
  Database,
  Network,
  Activity,
  BarChart3,
  ListFilter,
  MapPin,
  ShieldCheck,
  ArrowLeft,
  Settings2,
  Copy,
  UserX,
  Smartphone,
  CloudUpload,
  Lock,
  Unlock,
  Download,
  Upload,
  FolderUp,
  KeyRound,
  ShieldAlert,
  CheckCircle2,
  TrendingUp,
  Sparkles,
  X,
  Search,
  ChevronDown,
  ChevronUp,
  MoreVertical,
  Clock,
  BellRing,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Toaster, toast } from "sonner";
import { cn } from "@/lib/utils";
import { HierarchyManager } from "@/components/noc/HierarchyManager";
import { CityDashboard, type Drill } from "@/components/noc/CityDashboard";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DataUploader } from "@/components/noc/DataUploader";
import {
  FiltersBar,
  type StatusFilter,
  type SignalFilter,
  type SortKey,
} from "@/components/noc/FiltersBar";
import { ClientTable } from "@/components/noc/ClientTable";
import type { MigrationTarget } from "@/components/noc/ClientTable";
import { CascadePanel } from "@/components/noc/CascadePanel";
import { PonHealthDashboard } from "@/components/noc/PonHealthDashboard";
import { SupabaseConfigDialog } from "@/components/noc/SupabaseConfigDialog";
import { GlobalSearchDialog } from "@/components/noc/GlobalSearchDialog";
import { StructureStreetsRanking } from "@/components/noc/StructureStreetsRanking";
import { WorkGroupPanel } from "@/components/noc/WorkGroupPanel";
import { UpdateRequestQueue } from "@/components/noc/UpdateRequestQueue";
import type {
  Analysis,
  TopsappRecord,
  Unm2000Record,
  TelemetryRecord,
  ClientData,
  City,
  Pop,
  Olt,
  Board,
  Port,
  UpdateRequest,
} from "@/types/olt";
import {
  saveHierarchyToDb,
  saveAnalysisToDb,
  saveAllAnalysesToDb,
  saveAllHierarchyToDb,
  deleteAnalysisFromDb,
  completeUpdateRequestInDb,
  getHierarchyVersion,
  type WriteResult,
} from "@/services/dataService";
import { useNocData } from "@/hooks/useNocData";
import { getSupabaseConfigProblem, isSupabaseConfigured } from "@/lib/supabase";
import type { Session } from "@supabase/supabase-js";
import { getSession, onSessionChange, signInWithPassword, signOut } from "@/lib/auth";
import {
  isNocPinConfigured,
  isNocSessionAuthenticated,
  remainingPinAttempts,
  saveNocPin,
  setNocSessionAuthenticated,
  verifyNocPin,
} from "@/utils/pinAuth";
import { mergeData, classifySignal } from "@/utils/data-merger";
import { analyzePonHealth } from "@/utils/pon-analyzer";

type CallcenterSearch = {
  city?: string;
  olt?: string;
  port?: string;
};

export const Route = createFileRoute("/callcenter")({
  // A hierarquia Cidade → OLT → PON e a PON aberta vivem na URL.
  // Assim o botão "Voltar" do navegador/celular percorre os mesmos níveis da tela.
  validateSearch: (search: Record<string, unknown>): CallcenterSearch => ({
    city: typeof search.city === "string" && search.city ? search.city : undefined,
    olt: typeof search.olt === "string" && search.olt ? search.olt : undefined,
    port: typeof search.port === "string" && search.port ? search.port : undefined,
  }),
  component: CallCenterView,
});

const uid = () => Math.random().toString(36).slice(2, 10);

function CallCenterView() {
  // Sessão real do Supabase Auth: sem ela o painel não lê dados pessoais nem grava.
  const [session, setSession] = useState<Session | null>(null);

  const { cities, analyses, setCities, setAnalyses, syncNow, updateRequests } = useNocData({
    authScope: Boolean(session),
  });
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const cloudProblem = getSupabaseConfigProblem();
  const [forceSyncing, setForceSyncing] = useState(false);

  // Segurança com PIN de Acesso ao NOC (PBKDF2 com salt; bloqueio de conveniência)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() =>
    isNocSessionAuthenticated(),
  );
  const [needsPinSetup, setNeedsPinSetup] = useState<boolean>(() => !isNocPinConfigured());
  const [pinAttemptsLeft, setPinAttemptsLeft] = useState<number>(() => remainingPinAttempts());

  const [sessionReady, setSessionReady] = useState(false);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [showChangePin, setShowChangePin] = useState(false);
  const [newPin, setNewPin] = useState("");
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [showUploader, setShowUploader] = useState(false);
  const [activeTab, setActiveTab] = useState("health");
  const backupInputRef = useRef<HTMLInputElement>(null);

  // Relatório comparativo "Antes vs Depois" da manutenção
  const [maintenanceReport, setMaintenanceReport] = useState<{
    analysisName: string;
    recoveredCount: number;
    improvedCount: number;
    avgGainDb: number;
  } | null>(null);

  // Per-analysis raw caches (in-memory; merged result lives on the analysis)
  const [topsRaw, setTopsRaw] = useState<Record<string, TopsappRecord[]>>({});
  const [unmRaw, setUnmRaw] = useState<Record<string, Unm2000Record[]>>({});
  const [telRaw, setTelRaw] = useState<Record<string, TelemetryRecord[]>>({});

  // Filters
  const [query, setQuery] = useState("");
  const [street, setStreet] = useState("");
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [signal, setSignal] = useState<SignalFilter>("ALL");
  const [sort, setSort] = useState<SortKey>("onu");

  // Gate do painel: PIN libera o aparelho; a sessão do Supabase libera os dados.
  // Os dados pessoais só são carregados quando a sessão existe.
  const canReadPersonalData = Boolean(session);

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const result = await verifyNocPin(pinInput);

    if (result === "ok") {
      setNocSessionAuthenticated(true);
      setIsAuthenticated(true);
      setPinError("");
      toast.success("Aparelho liberado. Entre com sua conta do NOC.");
      return;
    }

    setPinAttemptsLeft(remainingPinAttempts());
    setPinInput("");

    if (result === "locked") {
      setPinError("Muitas tentativas. Atualize a página e tente novamente.");
      toast.error("Acesso bloqueado temporariamente por excesso de tentativas.");
    } else if (result === "unconfigured") {
      setNeedsPinSetup(true);
      setPinError("Nenhum PIN configurado neste aparelho. Crie um para continuar.");
    } else {
      setPinError(`PIN incorreto. ${remainingPinAttempts()} tentativa(s) restante(s).`);
      toast.error("PIN de segurança incorreto!");
    }
  };

  const handleLogout = async () => {
    await signOut();
    setSession(null);
    setNocSessionAuthenticated(false);
    setIsAuthenticated(false);
    setPinInput("");
    setAuthPassword("");
    toast.info("Painel do NOC bloqueado.");
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError("");
    try {
      await signInWithPassword(authEmail, authPassword);
      setAuthPassword("");
      toast.success("Acesso autorizado ao NOC!");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Falha ao entrar.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveNocPin(newPin);
      setNeedsPinSetup(false);
      setPinAttemptsLeft(remainingPinAttempts());
      setPinError("");
      toast.success("Novo PIN gravado com sucesso!");
      setShowChangePin(false);
      setNewPin("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar PIN.");
    }
  };

  // Observa a sessão do Supabase Auth. O PIN apenas libera o aparelho; os dados
  // pessoais e toda a escrita dependem desta sessão.
  useEffect(() => {
    let active = true;
    void getSession().then((current) => {
      if (!active) return;
      setSession(current);
      setSessionReady(true);
      if (current) setIsAuthenticated(true);
    });
    const unsubscribe = onSessionChange((next) => {
      if (!active) return;
      setSession(next);
      if (next) setIsAuthenticated(true);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleExportBackup = () => {
    const backupData = {
      version: "1.0",
      system: "Almanaque NOC FTTH",
      exportedAt: new Date().toISOString(),
      cities,
      analyses,
    };
    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateStr = new Date().toISOString().split("T")[0];
    a.href = url;
    a.download = `backup_almanaque_${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success("Arquivo de backup exportado com sucesso!");
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const content = evt.target?.result as string;
        const parsed = JSON.parse(content);
        if (!parsed.cities && !parsed.analyses) {
          toast.error("Arquivo de backup inválido.");
          return;
        }

        const newCities = parsed.cities || [];
        const newAnalyses = parsed.analyses || [];

        setCities(newCities);
        setAnalyses(newAnalyses);

        // Restauração de backup: substituição explícita do estado remoto. Usa
        // `replace_all_*` (sem checagem de versão) porque a versão local da
        // hierarquia pode estar desatualizada e o `apply_hierarchy_update`
        // recusaria a gravação por conflito — mesmo que o estado local seja o
        // autoritativo nesse momento.
        const okH = await saveAllHierarchyToDb(newCities);
        const okA = await saveAllAnalysesToDb(newAnalyses);
        if (!okH || !okA) {
          toast.warning(
            "Backup carregado localmente, mas não foi possível sincronizar a nuvem. Verifique sua conexão.",
          );
        }

        toast.success(
          `Backup restaurado! ${newCities.length} cidades e ${newAnalyses.length} análises carregadas.`,
        );
      } catch (err) {
        console.error("Erro ao importar backup:", err);
        toast.error("Falha ao ler o arquivo JSON de backup.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  // Atalho Ctrl+K / Cmd+K para Busca Global Cross-PON
  useEffect(() => {
    if (!isAuthenticated) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setGlobalSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isAuthenticated]);

  const handleForceSyncAll = async () => {
    setForceSyncing(true);
    toast.info("Enviando todos os dados locais para a nuvem Supabase...");
    try {
      // "Enviar tudo" é uma operação explicitamente destrutiva: o operador pede
      // que o estado local prevaleça na nuvem. Usa replace_all sem checagem de
      // versão para evitar false positives de conflito.
      const okH = await saveAllHierarchyToDb(cities);
      const okA = await saveAllAnalysesToDb(analyses);
      if (okH && okA) {
        toast.success(
          "Todos os dados foram salvos no Supabase! O técnico já pode visualizar no celular.",
        );
      } else if (!okH && !okA) {
        toast.error("Falha ao salvar hierarquia e análises no Supabase. Verifique o console.");
      } else if (!okH) {
        toast.error("Falha ao salvar hierarquia de cidades no Supabase.");
      } else {
        toast.error("Falha ao salvar análises das PONs no Supabase.");
      }
    } catch (err) {
      toast.error("Erro na sincronização.");
    } finally {
      setForceSyncing(false);
    }
  };

  const active = useMemo(() => {
    if (!search.port) return null;
    return analyses.find((a) => a.portId === search.port || a.id === search.port) ?? null;
  }, [analyses, search.port]);

  const drill = useMemo<Drill>(() => {
    if (search.city && search.olt) return { level: "pons", cityId: search.city, oltId: search.olt };
    if (search.city) return { level: "olts", cityId: search.city };
    return { level: "cities" };
  }, [search.city, search.olt]);

  const handleDrillChange = useCallback(
    (next: Drill) => {
      if (next.level === "cities") {
        void navigate({ to: "/callcenter", search: {} });
      } else if (next.level === "olts") {
        void navigate({ to: "/callcenter", search: { city: next.cityId } });
      } else {
        void navigate({ to: "/callcenter", search: { city: next.cityId, olt: next.oltId } });
      }
    },
    [navigate],
  );

  const goToCities = useCallback(() => {
    void navigate({ to: "/callcenter", search: {} });
  }, [navigate]);

  const openAnalysis = useCallback(
    (analysis: Analysis) => {
      void navigate({
        to: "/callcenter",
        search: {
          city: analysis.cityId,
          olt: analysis.oltId,
          port: analysis.portId ?? analysis.id,
        },
      });
    },
    [navigate],
  );

  // --- Fila de atualizações (pedidos do técnico de estrutura) ----------------
  // Concluir/cancelar exige sessão: a policy de UPDATE da tabela update_requests
  // só aceita `authenticated`. O técnico é avisado em tempo real pela assinatura
  // de realtime em useNocData e compara o antes × depois.
  const handleCompleteUpdateRequest = useCallback(
    async (request: UpdateRequest) => {
      if (!session) {
        toast.error("Entre com sua conta do NOC para concluir pedidos.");
        return;
      }
      const ok = await completeUpdateRequestInDb(
        request.id,
        "done",
        session.user.email ?? "callcenter",
      );
      if (ok) {
        toast.success(`Pedido de ${request.ponLabel} marcado como atualizado.`);
        // O técnico é notificado pela assinatura de realtime; aqui atualizamos
        // a própria fila do callcenter.
        void syncNow(false);
      } else {
        toast.error("Não foi possível concluir o pedido. Verifique a conexão e tente de novo.");
      }
    },
    [session, syncNow],
  );

  const handleCancelUpdateRequest = useCallback(
    async (request: UpdateRequest) => {
      if (!session) {
        toast.error("Entre com sua conta do NOC para cancelar pedidos.");
        return;
      }
      const ok = await completeUpdateRequestInDb(
        request.id,
        "cancelled",
        session.user.email ?? "callcenter",
      );
      if (ok) {
        toast.info(`Pedido de ${request.ponLabel} cancelado.`);
        void syncNow(false);
      } else {
        toast.error("Não foi possível cancelar o pedido. Tente de novo.");
      }
    },
    [session, syncNow],
  );

  const updateActive = (updater: (a: Analysis) => Analysis) => {
    if (!active) return;
    const activeId = active.id;
    const updated = updater(active);
    setAnalyses((prev) => prev.map((a) => (a.id === activeId ? updated : a)));
    void persistAnalysis(updated);
  };

  /**
   * Persiste uma análise fora do updater do React.
   *
   * Antes, `saveAnalysisToDb` era chamado DENTRO de `setAnalyses`: um efeito
   * colateral em um updater, que o React pode executar duas vezes em StrictMode.
   * Além disso o resultado era ignorado — falha de sync e conflito de versão
   * passavam em silêncio.
   */
  const persistAnalysis = async (analysis: Analysis): Promise<WriteResult> => {
    const result = await saveAnalysisToDb(analysis);
    if (result.status === "ok") {
      setAnalyses((prev) =>
        prev.map((a) => (a.id === analysis.id ? { ...a, version: result.version } : a)),
      );
      return result;
    }
    if (result.status === "conflict") {
      // Atualiza a versão local com a do servidor para que a próxima tentativa
      // use o expectedVersion correto, evitando conflitos repetidos.
      setAnalyses((prev) =>
        prev.map((a) =>
          a.id === analysis.id
            ? { ...a, version: result.serverVersion ?? result.version }
            : a,
        ),
      );
      toast.warning(
        "Outra sessão alterou esta PON. Recarregue para ver a versão mais recente antes de gravar.",
        { duration: 8000 },
      );
      return result;
    }
    toast.error(`Falha ao sincronizar a PON: ${result.message}`);
    return result;
  };

  const handleEditClient = (client: ClientData, updated: Partial<ClientData>) => {
    updateActive((a) => ({
      ...a,
      clients: a.clients.map((c) =>
        c.id === client.id
          ? {
              ...c,
              ...updated,
              manuallyEditedFields: Array.from(
                new Set([...(c.manuallyEditedFields || []), ...Object.keys(updated)]),
              ),
            }
          : c,
      ),
    }));
    toast.success("Cliente atualizado com sucesso");
  };

  const handleMigrate = (clientIds: string[], target: MigrationTarget) => {
    if (!active) return;
    const moving = active.clients.filter((c) => clientIds.includes(c.id));
    if (!moving.length) return;

    const updatedSource: Analysis = {
      ...active,
      clients: active.clients.filter((c) => !clientIds.includes(c.id)),
    };

    const existingTarget = analyses.find((a) => a.portId === target.port.id);
    const stamped = moving.map((c) => ({
      ...c,
      oltInfo: { name: target.olt.name, slot: target.board.slot, pon: target.port.portNumber },
      manuallyEditedFields: Array.from(new Set([...(c.manuallyEditedFields || []), "oltInfo"])),
    }));

    let updatedTarget: Analysis;
    if (existingTarget) {
      updatedTarget = { ...existingTarget, clients: [...existingTarget.clients, ...stamped] };
    } else {
      updatedTarget = {
        id: uid(),
        name: `${target.city.name} - ${target.pop.name} - PON ${target.port.portNumber}`,
        oltName: target.olt.name,
        slot: target.board.slot,
        pon: target.port.portNumber,
        createdAt: new Date().toISOString(),
        clients: stamped,
        cityId: target.city.id,
        popId: target.pop.id,
        oltId: target.olt.id,
        boardId: target.board.id,
        portId: target.port.id,
      };
    }

    setAnalyses((prev) => {
      const next = prev.map((a) => {
        if (a.id === updatedSource.id) return updatedSource;
        if (existingTarget && a.id === updatedTarget.id) return updatedTarget;
        return a;
      });
      return existingTarget ? next : [updatedTarget, ...next];
    });

    // Persiste origem e destino. `persistAnalysis` já trata ok, conflito e erro.
    // O target só é persistido após a fonte confirmada, evitando sobrescrita
    // silenciosa quando o alvo já existe com versão diferente no servidor.
    void persistAnalysis(updatedSource).then(async (srcResult) => {
      if (srcResult.status !== "ok") return;
      await persistAnalysis(updatedTarget);
    });

    toast.success(
      `${moving.length} ONU${moving.length > 1 ? "s migradas" : " migrada"} para ${target.olt.name} · Slot ${target.board.slot} · PON ${target.port.portNumber}`,
    );
  };

  const handleUpdateCities = async (nextCities: City[]) => {
    setCities(nextCities);
    const result = await saveHierarchyToDb(nextCities);
    if (result.status === "ok") {
      toast.success("Hierarquia salva na nuvem com sucesso!");
    } else if (result.status === "conflict") {
      toast.warning("A hierarquia mudou em outra sessão. Recarregue antes de gravar.");
    } else {
      toast.error(`Falha ao salvar a hierarquia: ${result.message}`);
    }
  };

  const recompute = (
    id: string,
    partial: { tops?: TopsappRecord[]; unm?: Unm2000Record[]; tel?: TelemetryRecord[] },
  ) => {
    const a = analyses.find((x) => x.id === id);
    if (!a) return;
    const hasTops = partial.tops !== undefined || (topsRaw[id]?.length ?? 0) > 0;
    const hasUnm = partial.unm !== undefined || (unmRaw[id]?.length ?? 0) > 0;
    const tops = partial.tops ?? topsRaw[id] ?? [];
    const unm = partial.unm ?? unmRaw[id] ?? [];
    const tel = partial.tel ?? telRaw[id] ?? a.clients.flatMap((c) => c.telemetryHistory.slice(-1));

    // Uma atualização isolada de telemetria não pode reconstruir a PON com fontes vazias.
    // Nesse caso, preservamos TOPSAPP/UNM2000 e aplicamos apenas os novos valores ópticos.
    if (partial.tel && !hasTops && !hasUnm && a.clients.length > 0) {
      const telemetryByOnu = new Map(tel.map((record) => [record.onuNumber, record]));
      const clients = a.clients.map((client) => {
        const record = telemetryByOnu.get(client.onuNumber);
        if (!record) return client;
        return {
          ...client,
          oltReceivePower: record.oltReceivePower,
          temperature: record.temperature,
          voltage: record.voltage,
          biasCurrent: record.biasCurrent,
          onuTxPower: record.onuTxPower,
          onuRxPower: record.onuRxPower,
          distance: record.distance ?? client.distance,
          telemetryHistory: [...client.telemetryHistory.slice(-20), record],
        };
      });
      const analyzed = analyzePonHealth(clients).clients;
      const updatedAnalysis = {
        ...a,
        clients: analyzed,
        telemetryUploadedAt: new Date().toISOString(),
      };
      setAnalyses((prev) => prev.map((x) => (x.id === id ? updatedAnalysis : x)));
      void persistAnalysis(updatedAnalysis);
      return;
    }
    const merged = mergeData({
      topsapp: tops,
      unm,
      telemetry: tel,
      targetSlot: a.slot,
      targetPon: a.pon,
      existing: a.clients,
      oltInfo: { name: a.oltName, slot: a.slot, pon: a.pon },
    });
    const { clients } = analyzePonHealth(merged);

    // Comparativo Antes vs Depois da Manutenção
    if (a.clients && a.clients.length > 0 && partial.tel) {
      let recovered = 0;
      let improved = 0;
      let totalGain = 0;
      let countWithGain = 0;

      const oldMap = new Map<string, number>();
      a.clients.forEach((c) => {
        const oldRx = c.onuRxPower || c.oltReceivePower || 0;
        if (oldRx !== 0) oldMap.set(c.id, oldRx);
      });

      clients.forEach((newC) => {
        const oldRx = oldMap.get(newC.id);
        const newRx = newC.onuRxPower || newC.oltReceivePower || 0;
        if (oldRx && newRx !== 0) {
          const gain = newRx - oldRx;
          if (gain >= 0.5) {
            improved++;
            totalGain += gain;
            countWithGain++;
          }
          if (oldRx < -26.9 && newRx >= -26.5) {
            recovered++;
          }
        }
      });

      if (improved > 0 || recovered > 0) {
        const avgGain = countWithGain > 0 ? (totalGain / countWithGain).toFixed(1) : "0";
        setMaintenanceReport({
          analysisName: a.name,
          recoveredCount: recovered,
          improvedCount: improved,
          avgGainDb: parseFloat(avgGain),
        });
        toast.success(
          `🎉 Manutenção Detectada: ${recovered} cliente(s) normalizados com ganho de +${avgGain} dBm.`,
        );
      }
    }

    const updatedAnalysis: Analysis = {
      ...a,
      clients,
      topsappUploadedAt: partial.tops ? new Date().toISOString() : a.topsappUploadedAt,
      unmUploadedAt: partial.unm ? new Date().toISOString() : a.unmUploadedAt,
      telemetryUploadedAt: partial.tel ? new Date().toISOString() : a.telemetryUploadedAt,
    };

    setAnalyses((prev) => prev.map((x) => (x.id === id ? updatedAnalysis : x)));
    void persistAnalysis(updatedAnalysis).then((result) => {
      // Só anuncia sucesso quando o servidor de fato aceitou a gravação.
      if (result.status === "ok") {
        toast.success("Dados salvos no Supabase e sincronizados com os técnicos!");
      }
    });
  };

  const handleSelectPort = (
    port: Port,
    context: { city: City; pop: Pop; olt: Olt; board: Board },
  ) => {
    // Check if analysis already exists for this port
    const existing = analyses.find((a) => a.portId === port.id);

    // Create new analysis for this port
    if (!existing) {
      const a: Analysis = {
        id: uid(),
        name: `${context.city.name} - ${context.pop.name} - PON ${port.portNumber}`,
        oltName: context.olt.name,
        slot: context.board.slot,
        pon: port.portNumber,
        createdAt: new Date().toISOString(),
        clients: [],
        cityId: context.city.id,
        popId: context.pop.id,
        oltId: context.olt.id,
        boardId: context.board.id,
        portId: port.id,
      };
      setAnalyses((prev) => [a, ...prev]);
      void persistAnalysis(a);
    }

    void navigate({
      to: "/callcenter",
      search: { city: context.city.id, olt: context.olt.id, port: port.id },
    });
  };

  const remove = (id: string) => {
    setAnalyses((prev) => prev.filter((a) => a.id !== id));
    deleteAnalysisFromDb(id);
    if (active?.id === id) goToCities();
  };

  const ppoeDuplicates = useMemo<ClientData[]>(() => {
    if (!active) return [];
    const ppoeGroups = new Map<string, ClientData[]>();
    active.clients.forEach((c) => {
      if (!c.ppoe) return;
      const list = ppoeGroups.get(c.ppoe) || [];
      list.push(c);
      ppoeGroups.set(c.ppoe, list);
    });

    const duplicates: ClientData[] = [];
    ppoeGroups.forEach((group) => {
      if (group.length > 1) {
        duplicates.push(...group.filter((c) => c.status !== "ON LINE"));
      }
    });
    return duplicates;
  }, [active]);

  const filtered = useMemo<ClientData[]>(() => {
    if (!active) return [];
    let list = active.clients;

    const duplicateIds = new Set(ppoeDuplicates.map((d) => d.id));
    list = list.filter((c) => !duplicateIds.has(c.id));

    if (query.trim()) {
      const q = query.toLowerCase();
      list = list.filter(
        (c) =>
          (c.clientName || "").toLowerCase().includes(q) ||
          (c.ppoe || "").toLowerCase().includes(q) ||
          (c.serial || "").toLowerCase().includes(q) ||
          (c.mac || "").toLowerCase().includes(q) ||
          (c.serviceCode || "").toLowerCase().includes(q) ||
          (c.cto || "").toLowerCase().includes(q) ||
          (c.reference || "").toLowerCase().includes(q) ||
          (c.onuNumber ? String(c.onuNumber) : "").includes(q),
      );
    }
    if (street.trim()) {
      const s = street.toLowerCase();
      list = list.filter(
        (c) => c.street.toLowerCase().includes(s) || c.neighborhood.toLowerCase().includes(s),
      );
    }
    if (status !== "ALL") list = list.filter((c) => c.status === status);
    if (signal !== "ALL")
      list = list.filter((c) => classifySignal(c.onuRxPower || c.oltReceivePower || 0) === signal);

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sort) {
        case "signal-best":
          return (b.oltReceivePower || -999) - (a.oltReceivePower || -999);
        case "signal-worst":
          return (a.oltReceivePower || 0) - (b.oltReceivePower || 0);
        case "bias":
          return b.biasCurrent - a.biasCurrent;
        case "temp":
          return b.temperature - a.temperature;
        case "status":
          return a.status.localeCompare(b.status);
        case "name":
          return a.clientName.localeCompare(b.clientName);
        case "address":
          return a.street.localeCompare(b.street);
        default:
          return (a.onuNumber || 9999) - (b.onuNumber || 9999);
      }
    });
    const dupeIds = new Set(ppoeDuplicates.map((d) => d.id));
    return sorted.filter((c) => !!c.clientName && !dupeIds.has(c.id));
  }, [active, query, street, status, signal, sort, ppoeDuplicates]);

  const unidentifiedClients = useMemo<ClientData[]>(() => {
    if (!active) return [];
    const dupeIds = new Set(ppoeDuplicates.map((d) => d.id));
    return active.clients.filter((c) => !c.clientName && !dupeIds.has(c.id));
  }, [active, ppoeDuplicates]);

  const statusPriority: Record<string, number> = {
    "ON LINE": 1,
    "LINK LOSS": 2,
    DYINGGASP: 3,
    "OFF LINE": 4,
    UNKNOWN: 5,
  };

  const sortedFiltered = useMemo(() => {
    return [...filtered].sort((a, b) => {
      const priorityA = statusPriority[a.status] || 99;
      const priorityB = statusPriority[b.status] || 99;
      if (priorityA !== priorityB) return priorityA - priorityB;
      return (a.onuNumber || 9999) - (b.onuNumber || 9999);
    });
  }, [filtered]);

  const sortedUnidentified = useMemo(() => {
    return [...unidentifiedClients].sort((a, b) => {
      const priorityA = statusPriority[a.status] || 99;
      const priorityB = statusPriority[b.status] || 99;
      if (priorityA !== priorityB) return priorityA - priorityB;
      return (a.onuNumber || 9999) - (b.onuNumber || 9999);
    });
  }, [unidentifiedClients]);

  const sortedDuplicates = useMemo(() => {
    return [...ppoeDuplicates].sort((a, b) => {
      const priorityA = statusPriority[a.status] || 99;
      const priorityB = statusPriority[b.status] || 99;
      if (priorityA !== priorityB) return priorityA - priorityB;
      return (a.onuNumber || 9999) - (b.onuNumber || 9999);
    });
  }, [ppoeDuplicates]);

  const stats = useMemo(() => {
    if (!active) return null;
    const total = active.clients.length;
    const online = active.clients.filter((c) => c.status === "ON LINE").length;
    const offline = active.clients.filter(
      (c) => c.status === "LINK LOSS" || c.status === "OFF LINE" || c.status === "DYINGGASP",
    ).length;
    const critical = active.clients.filter((c) => {
      const rx = c.onuRxPower || c.oltReceivePower || 0;
      return rx !== 0 && rx < -27;
    }).length;
    const biasAnomaly = active.clients.filter((c) => (c.biasCurrent || 0) > 16).length;
    const biasCritical = active.clients.filter((c) => (c.biasCurrent || 0) > 23).length;
    const { summary } = analyzePonHealth(active.clients);
    const topsCount =
      topsRaw[active.id]?.length || active.clients.filter((c) => !!c.clientName).length;
    return { total, online, offline, critical, biasAnomaly, biasCritical, summary, topsCount };
  }, [active]);

  if (needsPinSetup) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <Toaster richColors position="top-center" theme="dark" />
        <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5 text-center">
          <div className="h-14 w-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto shadow-lg shadow-amber-500/10">
            <KeyRound className="h-7 w-7" />
          </div>

          <div>
            <h2 className="text-base font-bold text-white tracking-wide">Criar PIN de Acesso</h2>
            <p className="text-xs text-slate-400 mt-1">
              Nenhum PIN está configurado neste aparelho. Defina um (mínimo 4 caracteres) para
              desbloquear o painel do NOC.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleChangePin(e);
            }}
            className="space-y-3"
          >
            <div>
              <Input
                type="password"
                maxLength={8}
                autoFocus
                placeholder="Novo PIN (mín. 4 caracteres)"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                className="text-center tracking-widest text-lg font-mono h-12 bg-slate-950 border-slate-700 text-white placeholder:text-slate-600 rounded-xl focus-visible:ring-amber-500"
              />
              {pinError && (
                <p className="text-[11px] text-rose-400 font-medium mt-1.5">{pinError}</p>
              )}
            </div>

            <Button
              type="submit"
              disabled={newPin.trim().length < 4}
              className="w-full h-11 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs rounded-xl shadow-md shadow-amber-600/20"
            >
              Gravar PIN e Desbloquear
            </Button>
          </form>

          <div className="pt-2 border-t border-slate-800/80">
            <Link
              to="/"
              className="text-xs text-slate-400 hover:text-white transition-colors inline-flex items-center gap-1.5"
            >
              <Smartphone className="h-3.5 w-3.5 text-emerald-400" />
              Voltar para Visão do Técnico (Sem senha)
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!sessionReady) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <p className="text-xs text-slate-400">Verificando sessão…</p>
      </div>
    );
  }

  // Não há sessão: autentica de verdade. O PIN sozinho não libera mais o painel.
  if (!session || !isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <Toaster richColors position="top-center" theme="dark" />
        <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5">
          <div className="text-center">
            <div className="h-14 w-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/10">
              <Lock className="h-7 w-7" />
            </div>
            <h2 className="mt-3 text-base font-bold text-white tracking-wide">
              Acesso Restrito ao NOC
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Entre com sua conta para ver os dados dos assinantes e editar a infraestrutura.
            </p>
          </div>

          {!isAuthenticated ? (
            <form onSubmit={handleLogin} className="space-y-3">
              <div>
                <Input
                  type="password"
                  maxLength={8}
                  autoFocus
                  placeholder="PIN do aparelho"
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value);
                    setPinError("");
                  }}
                  className="text-center tracking-widest text-lg font-mono h-12 bg-slate-950 border-slate-700 text-white placeholder:text-slate-600 rounded-xl focus-visible:ring-emerald-500"
                />
                {pinError && (
                  <p className="text-[11px] text-rose-400 font-medium mt-1.5">{pinError}</p>
                )}
                <p className="text-[10px] text-slate-500 mt-1.5">
                  Etapa 1 de 2 — libera este aparelho.
                </p>
              </div>

              <Button
                type="submit"
                className="w-full h-11 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-md shadow-emerald-600/20"
              >
                Liberar Aparelho
              </Button>
            </form>
          ) : (
            <form onSubmit={handleSignIn} className="space-y-3">
              <div>
                <Input
                  type="email"
                  autoComplete="username"
                  autoFocus
                  placeholder="E-mail"
                  value={authEmail}
                  onChange={(e) => {
                    setAuthEmail(e.target.value);
                    setAuthError("");
                  }}
                  className="h-11 bg-slate-950 border-slate-700 text-white placeholder:text-slate-600 rounded-xl focus-visible:ring-emerald-500"
                />
              </div>
              <div>
                <Input
                  type="password"
                  autoComplete="current-password"
                  placeholder="Senha"
                  value={authPassword}
                  onChange={(e) => {
                    setAuthPassword(e.target.value);
                    setAuthError("");
                  }}
                  className="h-11 bg-slate-950 border-slate-700 text-white placeholder:text-slate-600 rounded-xl focus-visible:ring-emerald-500"
                />
                {authError && (
                  <p className="text-[11px] text-rose-400 font-medium mt-1.5">{authError}</p>
                )}
                <p className="text-[10px] text-slate-500 mt-1.5">Etapa 2 de 2 — dados e edição.</p>
              </div>

              <Button
                type="submit"
                disabled={authBusy || !authEmail.trim() || !authPassword}
                className="w-full h-11 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-md shadow-emerald-600/20"
              >
                {authBusy ? "Entrando…" : "Entrar"}
              </Button>
            </form>
          )}

          <div className="pt-2 border-t border-slate-800/80">
            <Link
              to="/"
              className="text-xs text-slate-400 hover:text-white transition-colors inline-flex items-center gap-1.5"
            >
              <Smartphone className="h-3.5 w-3.5 text-emerald-400" />
              Voltar para Visão do Técnico (Sem senha)
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen text-foreground">
      <Toaster richColors closeButton position="top-right" theme="dark" />
      <input
        type="file"
        ref={backupInputRef}
        accept=".json"
        onChange={handleImportBackup}
        className="hidden"
      />

      <header className="border-b border-white/10 bg-background/75 backdrop-blur-md sticky top-0 z-50">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-2 px-3 sm:px-6 py-2.5 sm:py-3">
          <div className="flex items-center gap-2.5 md:gap-4 min-w-0">
            <Link to="/callcenter" className="flex items-center gap-2 md:gap-3 min-w-0">
              <div className="flex h-8 w-8 md:h-9 md:w-9 items-center justify-center rounded-lg bg-primary/20 ring-1 ring-primary/40 shrink-0">
                <Network className="h-3.5 w-3.5 md:h-4 md:w-4 text-primary" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xs md:text-sm font-bold tracking-wider text-white truncate">
                  ESTRUTURA · NOC PON
                </h1>
                <p className="text-[10px] text-blue-300/80 font-mono uppercase tracking-widest hidden sm:block">
                  Análise de Sinal Alto, BIAS & Ruas Críticas
                </p>
              </div>
            </Link>
          </div>

          {/* BARRA PRINCIPAL LIMPA: Busca + Ação Primária + Status + Dropdown Dados/Config */}
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setGlobalSearchOpen(true)}
              className="h-9 px-3 gap-2 text-xs font-medium border-white/[0.1] bg-card text-slate-200 hover:bg-slate-800 hover:text-white"
              title="Buscar cliente, PPPoE, Serial, MAC ou rua em todas as PONs (Ctrl+K)"
            >
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <span className="hidden sm:inline">Buscar na rede...</span>
              <kbd className="hidden md:inline-block px-1.5 py-0.5 text-[10px] font-mono bg-surface-sunken border border-white/[0.1] rounded text-slate-400">
                Ctrl+K
              </kbd>
            </Button>

            <Button
              size="sm"
              onClick={handleForceSyncAll}
              disabled={forceSyncing}
              className="h-9 px-3.5 gap-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500/40 shadow-sm"
              title="Salva e sincroniza todos os dados deste computador para o Supabase"
            >
              <CloudUpload className={`h-3.5 w-3.5 ${forceSyncing ? "animate-bounce" : ""}`} />
              <span className="hidden sm:inline">
                {forceSyncing ? "Enviando..." : "Enviar Tudo para Nuvem"}
              </span>
            </Button>

            {/* Indicador de Status de Conexão */}
            <div
              className={`h-9 px-3 rounded-lg border flex items-center gap-2 text-xs font-medium ${
                isSupabaseConfigured()
                  ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-300"
                  : "bg-amber-500/10 border-amber-500/25 text-amber-300"
              }`}
              title={
                isSupabaseConfigured()
                  ? "Conectado ao Supabase (sincronização em tempo real)"
                  : "Modo local (sem credenciais do Supabase)"
              }
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isSupabaseConfigured() ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
              <span className="hidden md:inline">
                {isSupabaseConfigured() ? "Nuvem Online" : "Modo Local"}
              </span>
            </div>

            {/* Dropdown agrupando ações secundárias: Dados / Config */}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 px-3 gap-1.5 text-xs font-medium border-white/[0.1] bg-card text-slate-200 hover:bg-slate-800 hover:text-white"
                >
                  <Settings2 className="h-3.5 w-3.5 text-slate-400" />
                  <span className="hidden sm:inline">Dados / Config</span>
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                className="w-64 bg-card border border-white/[0.1] p-2 text-slate-200 text-xs space-y-1 shadow-xl"
                align="end"
              >
                <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Dados &amp; Backup
                </div>
                <button
                  onClick={handleExportBackup}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md hover:bg-white/[0.06] text-left transition-colors"
                >
                  <Download className="h-3.5 w-3.5 text-sky-400" />
                  <span>Exportar Backup JSON</span>
                </button>
                <button
                  onClick={() => backupInputRef.current?.click()}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md hover:bg-white/[0.06] text-left transition-colors"
                >
                  <FolderUp className="h-3.5 w-3.5 text-amber-400" />
                  <span>Restaurar Backup</span>
                </button>

                <div className="my-1 border-t border-white/[0.08]" />
                <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Operação &amp; Segurança
                </div>

                <Link
                  to="/"
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md hover:bg-white/[0.06] text-left transition-colors"
                >
                  <Smartphone className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Ver como Técnico</span>
                </Link>

                <div className="px-1 py-1">
                  <SupabaseConfigDialog onSaved={() => void syncNow(true)} />
                </div>

                <button
                  onClick={() => setShowChangePin((prev) => !prev)}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md hover:bg-white/[0.06] text-left transition-colors"
                >
                  <KeyRound className="h-3.5 w-3.5 text-slate-400" />
                  <span>Alterar PIN do NOC</span>
                </button>

                {showChangePin && (
                  <form
                    onSubmit={handleChangePin}
                    className="p-2 rounded-md bg-surface-sunken border border-white/[0.08] space-y-2"
                  >
                    <Input
                      type="password"
                      maxLength={8}
                      placeholder="Novo PIN (mín. 4 dígitos)"
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value)}
                      className="h-8 text-xs bg-card border-white/[0.1] font-mono"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      className="w-full h-7 text-xs bg-emerald-600 hover:bg-emerald-500"
                    >
                      Salvar Novo PIN
                    </Button>
                  </form>
                )}

                <div className="my-1 border-t border-white/[0.08]" />
                <button
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md hover:bg-rose-500/15 text-rose-300 text-left transition-colors"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>Bloquear Painel do NOC</span>
                </button>
              </PopoverContent>
            </Popover>
          </div>
        </div>
      </header>

      {/* BANNER DE MANUTENÇÃO DETECTADA (ANTES VS DEPOIS) */}
      {maintenanceReport && (
        <div className="bg-emerald-950/60 border-b border-emerald-500/40 px-6 py-2.5 flex items-center justify-between text-xs text-emerald-200 shadow-inner">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-400 shrink-0 animate-pulse" />
            <span>
              <strong>Sucesso na Manutenção ({maintenanceReport.analysisName}):</strong>{" "}
              {maintenanceReport.recoveredCount} cliente(s) normalizados · Ganho médio de{" "}
              <strong>+{maintenanceReport.avgGainDb} dBm</strong> na PON!
            </span>
          </div>
          <button
            onClick={() => setMaintenanceReport(null)}
            className="text-emerald-400 hover:text-white p-1 rounded-md"
            title="Fechar aviso"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <main className="mx-auto max-w-[1400px] px-4 md:px-6 py-4 md:py-6">
        {!active ? (
          <div className="space-y-6">
            <CityDashboard
              cities={cities}
              analyses={analyses}
              onSelectPort={handleSelectPort}
              onUpdateCities={handleUpdateCities}
              drill={drill}
              onDrillChange={handleDrillChange}
            />
            <UpdateRequestQueue
              requests={updateRequests}
              analyses={analyses}
              onOpenAnalysis={openAnalysis}
              onComplete={(r) => void handleCompleteUpdateRequest(r)}
              onCancel={(r) => void handleCancelUpdateRequest(r)}
              onRefresh={() => void syncNow(false)}
              syncing={forceSyncing}
            />
            <section className="rounded-2xl border border-cyan-500/20 bg-cyan-950/10 p-4 sm:p-6">
              <WorkGroupPanel analyses={analyses} />
            </section>
          </div>
        ) : (
          (() => {
            const offlineRate = stats && stats.total > 0 ? (stats.offline / stats.total) * 100 : 0;
            const isMassiveOutage =
              !!stats && stats.total >= 4 && (offlineRate >= 25 || stats.offline >= 10);
            const isOpticalDegraded =
              !!stats &&
              stats.total > 0 &&
              !isMassiveOutage &&
              (stats.critical / stats.total >= 0.25 ||
                stats.critical >= 8 ||
                stats.biasCritical >= 3);
            const ponVerdictText =
              !stats || stats.total === 0
                ? undefined
                : isMassiveOutage
                  ? `Falha Massiva na PON (${stats.offline}/${stats.total} OFF) — Priorizar tronco/ramal`
                  : isOpticalDegraded
                    ? `Atenuação / BIAS Elevado na PON (${stats.critical} sinal alto, ${stats.biasAnomaly} BIAS >16mA)`
                    : `PON Estável (${stats.online}/${stats.total} ON) — Verificar apenas pontos isolados com sinal alto/BIAS`;

            const formatShortTime = (iso?: string) => {
              if (!iso) return "Pendente";
              try {
                return new Date(iso).toLocaleString("pt-BR", {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                });
              } catch {
                return "—";
              }
            };

            const uploaderVisible = showUploader || active.clients.length === 0;

            return (
              <div className="space-y-4 sm:space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={goToCities}
                    className="h-8 gap-1 text-xs px-2 self-start"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> <span>Voltar às Cidades</span>
                  </Button>
                  <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-1 sm:pb-0">
                    <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                      Recentes:
                    </span>
                    {analyses.slice(0, 4).map((a) => (
                      <Button
                        key={a.id}
                        variant={a.id === active.id ? "default" : "outline"}
                        size="sm"
                        className="h-7 text-[10px] shrink-0 max-w-[190px] truncate"
                        onClick={() => openAnalysis(a)}
                      >
                        {a.name}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <div>
                    <h2 className="text-lg sm:text-xl font-semibold tracking-tight">
                      {active.name}
                    </h2>
                    <div className="font-mono text-xs text-muted-foreground">
                      OLT {active.oltName} · Slot {active.slot} · PON {active.pon}
                    </div>
                  </div>
                  {stats && (
                    <div className="flex gap-3 sm:gap-4 font-mono text-xs">
                      <div className="hidden md:flex flex-col items-end border-r border-white/10 pr-4 mr-2">
                        <span className="text-base tabular-nums text-blue-400 font-bold">
                          {stats.topsCount} / {stats.total}
                        </span>
                        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          TOPSAPP / UNM2000
                        </span>
                      </div>
                      <Stat label="Total" value={stats.total} />
                      <Stat label="ON" value={stats.online} tone="online" />
                      <Stat label="OFF" value={stats.offline} tone="critical" />
                      <Stat label="Sinal Alto" value={stats.critical} tone="warning" />
                      <Stat
                        label="BIAS >16mA"
                        value={stats.biasAnomaly}
                        tone={
                          stats.biasCritical > 0
                            ? "critical"
                            : stats.biasAnomaly > 0
                              ? "warning"
                              : undefined
                        }
                      />
                    </div>
                  )}
                </div>

                {/* SOLICITAÇÃO DE ATUALIZAÇÃO PENDENTE PARA ESTA PON */}
                {(() => {
                  const activeKey = active.portId || active.id;
                  const pendingReq = updateRequests.find(
                    (r) => r.analysisId === activeKey && r.status === "pending",
                  );
                  if (!pendingReq) return null;
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[color:var(--status-warning)]/40 bg-[color:var(--status-warning)]/[0.07] px-4 py-3">
                      <div className="flex items-center gap-2.5 text-xs">
                        <BellRing
                          className="h-4 w-4 shrink-0 text-[color:var(--status-warning)]"
                          aria-hidden="true"
                        />
                        <div>
                          <span className="font-semibold text-foreground">
                            Atualização solicitada
                          </span>
                          <span className="ml-1 text-muted-foreground">
                            pela equipe de estrutura em {formatShortTime(pendingReq.requestedAt)}.
                            Avise o técnico quando a telemetria estiver disponível.
                          </span>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        onClick={() => handleCompleteUpdateRequest(pendingReq)}
                        className="gap-1.5 text-xs font-semibold"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Marcar como atualizado
                      </Button>
                    </div>
                  );
                })()}

                {/* BARRA DE FRESCOR DOS DADOS & UPLOADER RETRÁTIL */}
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden">
                  <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-400">
                      <span className="flex items-center gap-1.5 text-slate-300 font-sans font-semibold">
                        <Clock className="h-3.5 w-3.5 text-sky-400" />
                        Base de Dados:
                      </span>
                      <span>
                        TOPSAPP:{" "}
                        <strong
                          className={active.topsappUploadedAt ? "text-slate-200" : "text-amber-400"}
                        >
                          {formatShortTime(active.topsappUploadedAt)}
                        </strong>
                      </span>
                      <span>
                        UNM2000:{" "}
                        <strong
                          className={active.unmUploadedAt ? "text-slate-200" : "text-amber-400"}
                        >
                          {formatShortTime(active.unmUploadedAt)}
                        </strong>
                      </span>
                      <span>
                        Telemetria:{" "}
                        <strong
                          className={
                            active.telemetryUploadedAt ? "text-slate-200" : "text-amber-400"
                          }
                        >
                          {formatShortTime(active.telemetryUploadedAt)}
                        </strong>
                      </span>
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowUploader((v) => !v)}
                      className="h-7 px-2.5 text-[11px] gap-1 border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-slate-200"
                    >
                      <Upload className="h-3 w-3 text-sky-400" />
                      <span>{uploaderVisible ? "Ocultar Upload" : "Atualizar Arquivos"}</span>
                      {uploaderVisible ? (
                        <ChevronUp className="h-3 w-3" />
                      ) : (
                        <ChevronDown className="h-3 w-3" />
                      )}
                    </Button>
                  </div>

                  {uploaderVisible && (
                    <div className="p-3 pt-1 border-t border-slate-800/80">
                      <DataUploader
                        onTopsapp={(recs) => {
                          setTopsRaw((p) => ({ ...p, [active.id]: recs }));
                          recompute(active.id, { tops: recs });
                        }}
                        onUnm={(recs) => {
                          setUnmRaw((p) => ({ ...p, [active.id]: recs }));
                          recompute(active.id, { unm: recs });
                        }}
                        onTelemetry={(recs) => {
                          setTelRaw((p) => ({ ...p, [active.id]: recs }));
                          recompute(active.id, { tel: recs });
                        }}
                      />
                    </div>
                  )}
                </div>

                {/* BANNER: DIAGNÓSTICO DA PON PARA A EQUIPE DE ESTRUTURA */}
                {stats &&
                  stats.total > 0 &&
                  (() => {
                    if (isMassiveOutage) {
                      return (
                        <div
                          role="alert"
                          className="flex items-start gap-3 rounded-lg border border-[color:var(--status-critical)]/45 bg-[color:var(--status-critical)]/[0.07] p-4 text-foreground"
                        >
                          <div className="shrink-0 rounded-md border border-[color:var(--status-critical)]/40 p-2 text-[color:var(--status-critical)]">
                            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                          </div>
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold tracking-tight text-foreground sm:text-base">
                                Diagnóstico da PON (Estrutura): Falha Coletiva / Rompimento
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white font-mono text-xs font-bold">
                                {stats.offline} de {stats.total} OFF ({offlineRate.toFixed(0)}%)
                              </span>
                            </div>
                            <p className="text-sm leading-relaxed text-muted-foreground">
                              Alto volume de pontos sem sinal simultaneamente nesta porta PON.
                              <strong> Ação da Estrutura:</strong> Priorizar inspeção de cabo
                              tronco, splitter de 1º nível ou fusão de derivação nas ruas listadas
                              abaixo.
                            </p>
                          </div>
                        </div>
                      );
                    }

                    if (isOpticalDegraded) {
                      return (
                        <div
                          role="alert"
                          className="flex items-start gap-3 rounded-lg border border-[color:var(--status-warning)]/45 bg-[color:var(--status-warning)]/[0.07] p-4 text-foreground"
                        >
                          <div className="shrink-0 rounded-md border border-[color:var(--status-warning)]/40 p-2 text-[color:var(--status-warning)]">
                            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                          </div>
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold tracking-tight text-foreground sm:text-base">
                                Diagnóstico da PON (Estrutura): Sinal Alto / BIAS Fora do Padrão
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 font-mono text-xs font-bold">
                                {stats.critical} Sinal Alto (&lt;-27 dBm) · {stats.biasAnomaly} BIAS
                                &gt;16mA
                              </span>
                            </div>
                            <p className="text-sm leading-relaxed text-muted-foreground">
                              Concentração de atenuação elevada ou corrente de BIAS anormal na PON.
                              Verifique o ranking de ruas abaixo para atuar diretamente nas
                              caixas/trechos afetados (conector sujo, dobra ou fusão atenuada).
                            </p>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div className="flex items-start gap-3 rounded-lg border border-[color:var(--status-online)]/40 bg-[color:var(--status-online)]/[0.06] p-4 text-foreground">
                        <div className="shrink-0 rounded-md border border-[color:var(--status-online)]/40 p-2 text-[color:var(--status-online)]">
                          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold tracking-tight text-foreground">
                              Diagnóstico da PON (Estrutura): Rede Tronco Saudável
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono text-xs font-bold border border-emerald-500/30">
                              {stats.online} de {stats.total} ON (
                              {((stats.online / stats.total) * 100).toFixed(0)}%)
                            </span>
                          </div>
                          <p className="text-sm leading-relaxed text-muted-foreground">
                            O tronco e a distribuição desta PON operam dentro do padrão. Caso
                            existam pontos isolados com sinal alto ou BIAS fora do padrão, eles
                            aparecem ordenados por rua abaixo.
                          </p>
                        </div>
                      </div>
                    );
                  })()}

                <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                  <TabsList className="bg-card/50 flex w-full overflow-x-auto justify-start h-auto p-1 scrollbar-hide">
                    <TabsTrigger value="health" className="flex-shrink-0">
                      <ShieldCheck className="mr-1.5 h-3.5 w-3.5 text-cyan-400" />
                      <span className="hidden sm:inline">Ruas & Saúde PON</span>
                      <span className="sm:hidden">Ruas/PON</span>
                    </TabsTrigger>
                    <TabsTrigger value="clients" className="flex-shrink-0">
                      <ListFilter className="mr-1.5 h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Pontos da PON</span>
                      <span className="sm:hidden">Pontos</span>
                    </TabsTrigger>
                    <TabsTrigger value="cascade" className="flex-shrink-0">
                      <BarChart3 className="mr-1.5 h-3.5 w-3.5" />
                      Cascata
                    </TabsTrigger>
                    <TabsTrigger value="raw" className="flex-shrink-0">
                      <Activity className="mr-1.5 h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Resumo</span>
                      <span className="sm:hidden">Histórico</span>
                    </TabsTrigger>
                    <TabsTrigger value="unidentified" className="flex-shrink-0">
                      <UserX className="mr-1.5 h-3.5 w-3.5 text-rose-400" />
                      <span className="hidden sm:inline">Sem Cadastro</span>
                      <span className="sm:hidden">S/ Cadastro</span>
                      {unidentifiedClients.length > 0 && (
                        <span className="ml-1.5 rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-400">
                          {unidentifiedClients.length}
                        </span>
                      )}
                    </TabsTrigger>
                    <TabsTrigger value="duplicates" className="flex-shrink-0">
                      <Copy className="mr-1.5 h-3.5 w-3.5 text-orange-400" />
                      <span className="hidden sm:inline">PPPoE Duplicado</span>
                      <span className="sm:hidden">Duplicados</span>
                      {ppoeDuplicates.length > 0 && (
                        <span className="ml-1.5 rounded-full bg-orange-500/20 px-1.5 py-0.5 text-[10px] text-orange-400">
                          {ppoeDuplicates.length}
                        </span>
                      )}
                    </TabsTrigger>
                    <TabsTrigger value="workgroups" className="flex-shrink-0">
                      <FolderUp className="mr-1.5 h-3.5 w-3.5 text-cyan-400" />
                      <span className="hidden sm:inline">Grupos de trabalho</span>
                      <span className="sm:hidden">Grupos</span>
                    </TabsTrigger>
                  </TabsList>
                  <TabsContent value="health" className="space-y-4">
                    {stats && (
                      <StructureStreetsRanking
                        clients={active.clients}
                        ponAvgRx={stats.summary.avgOnuRx || stats.summary.avgOltRx}
                        onSelectStreet={(st) => {
                          setStreet(st);
                          setActiveTab("clients");
                        }}
                      />
                    )}
                    {stats && (
                      <PonHealthDashboard clients={active.clients} summary={stats.summary} />
                    )}
                  </TabsContent>
                  <TabsContent value="clients" className="space-y-3">
                    <FiltersBar
                      query={query}
                      setQuery={setQuery}
                      street={street}
                      setStreet={setStreet}
                      status={status}
                      setStatus={setStatus}
                      signal={signal}
                      setSignal={setSignal}
                      sort={sort}
                      setSort={setSort}
                    />
                    <ClientTable
                      clients={sortedFiltered}
                      totalCount={active.clients.length}
                      onEditClient={handleEditClient}
                      cities={cities}
                      currentPortId={active.portId}
                      onMigrate={handleMigrate}
                      ponVerdict={ponVerdictText}
                    />
                  </TabsContent>
                  <TabsContent value="cascade">
                    <CascadePanel clients={active.clients} />
                  </TabsContent>
                  <TabsContent value="raw">
                    <div className="grid gap-2 font-mono text-xs text-muted-foreground">
                      <div>
                        Último upload TOPSAPP:{" "}
                        <span className="text-foreground">{active.topsappUploadedAt ?? "—"}</span>
                      </div>
                      <div>
                        Último UNM2000:{" "}
                        <span className="text-foreground">{active.unmUploadedAt ?? "—"}</span>
                      </div>
                      <div>
                        Última telemetria:{" "}
                        <span className="text-foreground">{active.telemetryUploadedAt ?? "—"}</span>
                      </div>
                    </div>
                  </TabsContent>
                  <TabsContent value="unidentified" className="space-y-4">
                    <div className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-4">
                      <h3 className="text-sm font-semibold text-rose-400 mb-1">
                        Análise de Não Identificados
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Esta aba exibe ONUs encontradas no UNM2000 que{" "}
                        <span className="text-rose-400 font-bold italic">NÃO POSSUEM</span>{" "}
                        correspondente no TOPSAPP (PPPoE não encontrado).
                      </p>
                    </div>
                    {unidentifiedClients.length > 0 ? (
                      <ClientTable
                        clients={sortedUnidentified}
                        onEditClient={handleEditClient}
                        cities={cities}
                        currentPortId={active.portId}
                        onMigrate={handleMigrate}
                        ponVerdict={ponVerdictText}
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center py-12 text-center">
                        <div className="h-12 w-12 rounded-full bg-muted/20 flex items-center justify-center mb-3">
                          <ShieldCheck className="h-6 w-6 text-emerald-400/50" />
                        </div>
                        <p className="text-sm text-muted-foreground">
                          Todas as ONUs estão identificadas com o TOPSAPP.
                        </p>
                      </div>
                    )}
                  </TabsContent>
                  <TabsContent value="duplicates" className="space-y-4">
                    <div className="rounded-lg border border-orange-500/20 bg-orange-500/5 p-4">
                      <h3 className="text-sm font-semibold text-orange-400 mb-1">
                        Análise de PPPoE Duplicado
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Esta categoria exibe contas PPPoE que possuem mais de um registro no
                        UNM2000. Conexões{" "}
                        <span className="text-emerald-400 font-bold italic">OFF LINE</span> com
                        PPPoE em uso por outra ONU{" "}
                        <span className="text-emerald-400 font-bold italic">ON LINE</span> são
                        movidas para cá.
                      </p>
                    </div>
                    {ppoeDuplicates.length > 0 ? (
                      <ClientTable
                        clients={sortedDuplicates}
                        onEditClient={handleEditClient}
                        cities={cities}
                        currentPortId={active.portId}
                        onMigrate={handleMigrate}
                        ponVerdict={ponVerdictText}
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center py-12 text-center">
                        <div className="h-12 w-12 rounded-full bg-muted/20 flex items-center justify-center mb-3">
                          <ShieldCheck className="h-6 w-6 text-emerald-400/50" />
                        </div>
                        <p className="text-sm text-muted-foreground">
                          Nenhum PPPoE duplicado detectado nesta PON.
                        </p>
                      </div>
                    )}
                  </TabsContent>
                  <TabsContent value="workgroups" className="space-y-4">
                    <WorkGroupPanel analyses={analyses} />
                  </TabsContent>
                </Tabs>
              </div>
            );
          })()
        )}
      </main>

      <GlobalSearchDialog
        open={globalSearchOpen}
        onOpenChange={setGlobalSearchOpen}
        analyses={analyses}
        cities={cities}
        onSelectResult={(_cityId, _oltId, portId, matchedStreet) => {
          const found = analyses.find((a) => a.portId === portId || a.id === portId);
          if (found) {
            openAnalysis(found);
            if (matchedStreet) setStreet(matchedStreet);
          } else {
            toast.info("Nenhuma análise carregada para esta porta PON ainda.");
          }
        }}
      />
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "online" | "warning" | "critical";
}) {
  const cls =
    tone === "online"
      ? "text-[color:var(--status-online)]"
      : tone === "warning"
        ? "text-[color:var(--status-warning)]"
        : tone === "critical"
          ? "text-[color:var(--status-critical)]"
          : "text-foreground";
  return (
    <div className="flex flex-col items-end leading-tight">
      <span className={cn("text-base tabular-nums", cls)}>{value}</span>
      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</span>
    </div>
  );
}
