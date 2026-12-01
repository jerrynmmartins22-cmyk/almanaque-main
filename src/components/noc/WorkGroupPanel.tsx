import { useEffect, useMemo, useState } from "react";
import { BarChart3, Check, FolderKanban, Plus, Trash2, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { analyzePonHealth } from "@/utils/pon-analyzer";
import {
  deleteWorkGroupFromDb,
  fetchWorkGroupsFromDb,
  saveWorkGroupsToDb,
} from "@/services/dataService";
import type { Analysis, WorkGroup, WorkGroupPonRef, WorkGroupViewMode } from "@/types/olt";

interface Props {
  analyses: Analysis[];
  compact?: boolean;
}

const uid = () => Math.random().toString(36).slice(2, 10);

function averageSignal(clients: Analysis["clients"]) {
  const values = clients
    .filter((client) => client.status === "ON LINE")
    .map((client) => client.onuRxPower || client.oltReceivePower)
    .filter((value) => Number.isFinite(value) && value !== 0);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function tone(value: number) {
  if (value === 0) return "text-slate-400";
  if (value < -27) return "text-rose-400";
  if (value < -25) return "text-amber-400";
  return "text-emerald-400";
}

export function WorkGroupPanel({ analyses, compact = false }: Props) {
  const [groups, setGroups] = useState<WorkGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedAnalysisIds, setSelectedAnalysisIds] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<WorkGroupViewMode>("separate");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // Busca na nuvem; sem rede (ou sem migração aplicada) cai no cache local.
    void fetchWorkGroupsFromDb().then((stored) => {
      if (cancelled) return;
      setGroups(stored);
      if (stored[0]) {
        setSelectedGroupId(stored[0].id);
        setViewMode(stored[0].viewMode ?? "separate");
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeGroup = groups.find((group) => group.id === selectedGroupId) ?? null;
  const selectedAnalyses = useMemo(() => {
    const ids = new Set((activeGroup?.ponRefs ?? []).map((ref) => ref.analysisId));
    return analyses.filter((analysis) => ids.has(analysis.id));
  }, [activeGroup, analyses]);

  const persist = (next: WorkGroup[]) => {
    setGroups(next);
    void saveWorkGroupsToDb(next).then((ok) => {
      if (ok) return;
      toast.warning("Grupo salvo só neste aparelho. Entre com sua conta para gravar na nuvem.");
    });
  };

  const createGroup = () => {
    const name = groupName.trim();
    if (!name || selectedAnalysisIds.length === 0) return;
    const selected = analyses.filter((analysis) => selectedAnalysisIds.includes(analysis.id));
    const now = new Date().toISOString();
    const group: WorkGroup = {
      id: uid(),
      name,
      description: description.trim() || undefined,
      createdAt: now,
      updatedAt: now,
      createdBy: "callcenter",
      status: "active",
      viewMode,
      ponRefs: selected.map<WorkGroupPonRef>((analysis) => ({
        analysisId: analysis.id,
        oltName: analysis.oltName,
        slot: analysis.slot,
        pon: analysis.pon,
        portId: analysis.portId,
      })),
    };
    persist([group, ...groups]);
    setSelectedGroupId(group.id);
    setGroupName("");
    setDescription("");
    setSelectedAnalysisIds([]);
    setCreating(false);
  };

  const deleteGroup = (id: string) => {
    const next = groups.filter((group) => group.id !== id);
    persist(next);
    setSelectedGroupId(next[0]?.id ?? null);
    void deleteWorkGroupFromDb(id).then((ok) => {
      if (!ok) {
        toast.warning(
          "Grupo removido só deste aparelho. Entre com sua conta para remover da nuvem.",
        );
      }
    });
  };

  const updateMode = (mode: WorkGroupViewMode) => {
    setViewMode(mode);
    if (!activeGroup) return;
    const next = groups.map((group) =>
      group.id === activeGroup.id
        ? { ...group, viewMode: mode, updatedAt: new Date().toISOString() }
        : group,
    );
    persist(next);
  };

  const combinedClients = selectedAnalyses.flatMap((analysis) => analysis.clients);
  const combinedSummary = analyzePonHealth(combinedClients).summary;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <FolderKanban className="h-5 w-5 text-cyan-400" />
            <h2 className="text-lg font-bold">Grupos de trabalho</h2>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Selecione várias PONs, placas e OLTs para analisar juntas ou em cards separados.
          </p>
        </div>
        <Button size="sm" onClick={() => setCreating((value) => !value)} className="gap-2">
          {creating ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {creating ? "Cancelar" : "Novo grupo"}
        </Button>
      </div>

      {creating && (
        <Card className="border-cyan-500/30 bg-cyan-950/10">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Criar grupo de análise</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                value={groupName}
                onChange={(event) => setGroupName(event.target.value)}
                placeholder="Ex.: Levantamento técnicos das PONs"
              />
              <Input
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Descrição (opcional)"
              />
            </div>
            <div className="grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
              {analyses.map((analysis) => {
                const checked = selectedAnalysisIds.includes(analysis.id);
                return (
                  <button
                    key={analysis.id}
                    type="button"
                    onClick={() =>
                      setSelectedAnalysisIds((current) =>
                        checked
                          ? current.filter((id) => id !== analysis.id)
                          : [...current, analysis.id],
                      )
                    }
                    className={`rounded-lg border p-3 text-left text-xs transition-colors ${checked ? "border-cyan-400 bg-cyan-500/15" : "border-white/10 bg-white/[0.03] hover:border-white/25"}`}
                  >
                    <div className="flex items-start justify-between gap-2 font-semibold">
                      <span className="truncate">{analysis.name}</span>
                      {checked && <Check className="h-4 w-4 shrink-0 text-cyan-300" />}
                    </div>
                    <div className="mt-1 font-mono text-muted-foreground">
                      {analysis.oltName} · placa {analysis.slot} · PON {analysis.pon}
                    </div>
                  </button>
                );
              })}
            </div>
            <Button
              disabled={!groupName.trim() || selectedAnalysisIds.length === 0}
              onClick={createGroup}
            >
              Criar grupo com {selectedAnalysisIds.length} PON(s)
            </Button>
          </CardContent>
        </Card>
      )}

      {groups.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground">
            <Users className="h-8 w-8" />
            <p>Nenhum grupo criado.</p>
            <p className="text-xs">
              O Call Center pode criar um grupo e os técnicos poderão consultá-lo nesta mesma área.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {groups.map((group) => (
              <button
                key={group.id}
                type="button"
                onClick={() => {
                  setSelectedGroupId(group.id);
                  setViewMode(group.viewMode ?? "separate");
                }}
                className={`min-w-[190px] rounded-xl border p-3 text-left ${group.id === selectedGroupId ? "border-cyan-400 bg-cyan-500/10" : "border-white/10 bg-white/[0.03]"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-bold">{group.name}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {group.ponRefs.length} PONs
                  </span>
                </div>
                {group.description && (
                  <p className="mt-1 truncate text-xs text-muted-foreground">{group.description}</p>
                )}
              </button>
            ))}
          </div>

          {activeGroup && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <div>
                  <h3 className="font-bold">{activeGroup.name}</h3>
                  <p className="text-xs text-muted-foreground">
                    {selectedAnalyses.length} PON(s) · {combinedClients.length} clientes
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex rounded-lg border border-white/10 p-0.5">
                    <button
                      type="button"
                      onClick={() => updateMode("separate")}
                      className={`rounded-md px-2 py-1 text-xs ${viewMode === "separate" ? "bg-cyan-500 text-slate-950" : "text-muted-foreground"}`}
                    >
                      Cards por PON
                    </button>
                    <button
                      type="button"
                      onClick={() => updateMode("combined")}
                      className={`rounded-md px-2 py-1 text-xs ${viewMode === "combined" ? "bg-cyan-500 text-slate-950" : "text-muted-foreground"}`}
                    >
                      Tudo junto
                    </button>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => deleteGroup(activeGroup.id)}
                    title="Excluir grupo"
                  >
                    <Trash2 className="h-4 w-4 text-rose-400" />
                  </Button>
                </div>
              </div>

              {viewMode === "combined" ? (
                <SignalCard
                  label={`${activeGroup.name} · análise conjunta`}
                  clients={combinedClients}
                  summary={combinedSummary}
                />
              ) : (
                <div
                  className={`grid gap-3 ${compact ? "sm:grid-cols-2" : "md:grid-cols-2 xl:grid-cols-3"}`}
                >
                  {selectedAnalyses.map((analysis) => (
                    <SignalCard
                      key={analysis.id}
                      label={analysis.name}
                      clients={analysis.clients}
                      summary={analyzePonHealth(analysis.clients).summary}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SignalCard({
  label,
  clients,
  summary,
}: {
  label: string;
  clients: Analysis["clients"];
  summary: ReturnType<typeof analyzePonHealth>["summary"];
}) {
  const avg = summary.avgOnuRx || averageSignal(clients);
  return (
    <Card className="border-white/10">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          <BarChart3 className="h-4 w-4 text-cyan-400" />
          <span className="truncate">{label}</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className={`font-mono text-3xl font-bold ${tone(avg)}`}>
              {avg ? `${avg.toFixed(1)} dBm` : "—"}
            </div>
            <p className="text-xs text-muted-foreground">Média de sinal ONU (online)</p>
          </div>
          <div className="text-right text-xs text-muted-foreground">
            <div>
              <strong className="text-foreground">{summary.totalClients}</strong> clientes
            </div>
            <div>
              <strong className="text-emerald-400">
                {summary.totalClients - summary.offlineCount}
              </strong>{" "}
              online
            </div>
            <div>
              <strong className="text-rose-400">{summary.criticalCount}</strong> críticos
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
