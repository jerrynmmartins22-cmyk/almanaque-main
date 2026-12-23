import { useMemo, useState } from "react";
import {
  BellRing,
  CheckCircle2,
  Clock,
  Inbox,
  MapPin,
  RefreshCw,
  X,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Analysis, UpdateRequest } from "@/types/olt";

interface UpdateRequestQueueProps {
  /** Fila completa (pending + concluídos recentes). */
  requests: UpdateRequest[];
  /** Análises carregadas, para resolver o registro alvo por analysisId. */
  analyses: Analysis[];
  /** Abre a PON na visão de detalhe do callcenter. */
  onOpenAnalysis: (analysis: Analysis) => void;
  /** Marca o pedido como concluído depois que a telemetria foi atualizada. */
  onComplete: (request: UpdateRequest) => void;
  /** Recusa/cancela o pedido (ex.: PON fora de escopo). */
  onCancel: (request: UpdateRequest) => void;
  /** Recarrega a fila do banco (pull manual). */
  onRefresh: () => void;
  syncing?: boolean;
}

function formatRelative(iso?: string): string {
  if (!iso) return "—";
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "—";
  const diffMs = Date.now() - then;
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return "agora";
  if (mins < 60) return `há ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.round(hours / 24);
  return `há ${days} d`;
}

function formatWhen(iso?: string): string {
  if (!iso) return "—";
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
}

/**
 * Fila de solicitações de atualização (técnico → callcenter).
 *
 * O técnico de estrutura, ao terminar uma manutenção, pede a atualização da
 * telemetria de uma PON. Cada pedido vira um card aqui. O operador do NOC abre
 * a PON, sobe o novo arquivo de telemetria e marca o pedido como concluído —
 * o técnico é avisado em tempo real e compara o antes × depois.
 *
 * Os cards pendentes aparecem sempre; os concluídos ficam recolhidos por padrão
 * para não poluir a fila de trabalho.
 */
export function UpdateRequestQueue({
  requests,
  analyses,
  onOpenAnalysis,
  onComplete,
  onCancel,
  onRefresh,
  syncing = false,
}: UpdateRequestQueueProps) {
  const [showDone, setShowDone] = useState(false);

  const { pending, done } = useMemo(() => {
    const pendingList = requests
      .filter((r) => r.status === "pending")
      .sort((a, b) => (a.requestedAt < b.requestedAt ? 1 : -1));
    const doneList = requests
      .filter((r) => r.status !== "pending")
      .sort((a, b) => (a.requestedAt < b.requestedAt ? 1 : -1))
      .slice(0, 12);
    return { pending: pendingList, done: doneList };
  }, [requests]);

  const resolveAnalysis = (request: UpdateRequest): Analysis | undefined =>
    analyses.find(
      (a) => a.id === request.analysisId || a.portId === request.analysisId,
    );

  return (
    <section className="rounded-2xl border border-primary/25 bg-card/60 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <BellRing className="h-4.5 w-4.5" aria-hidden="true" />
            {pending.length > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[color:var(--status-critical)] px-1 text-[10px] font-bold text-white">
                {pending.length}
              </span>
            )}
          </span>
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-foreground">
              Fila de atualizações
            </h2>
            <p className="text-xs text-muted-foreground">
              Pedidos da equipe de estrutura para atualizar a telemetria de uma PON.
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={onRefresh}
          disabled={syncing}
          className="h-9 gap-1.5 text-xs"
          aria-label="Recarregar a fila de pedidos"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", syncing && "animate-spin")} aria-hidden="true" />
          {syncing ? "Atualizando…" : "Atualizar fila"}
        </Button>
      </div>

      {pending.length === 0 ? (
        <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-dashed border-border bg-surface-sunken/50 p-4 text-xs text-muted-foreground">
          <Inbox className="h-4 w-4 shrink-0 opacity-60" aria-hidden="true" />
          <span>Nenhum pedido pendente. A fila está em dia.</span>
        </div>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {pending.map((request) => {
            const analysis = resolveAnalysis(request);
            return (
              <li
                key={request.id}
                className="rounded-xl border border-[color:var(--status-warning)]/35 bg-[color:var(--status-warning)]/[0.05] p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {request.ponLabel}
                      </span>
                      <Badge
                        variant="outline"
                        className="shrink-0 border-[color:var(--status-warning)]/50 text-[10px] text-[color:var(--status-warning)]"
                      >
                        Pendente
                      </Badge>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        Solicitado {formatRelative(request.requestedAt)} ·{" "}
                        {formatWhen(request.requestedAt)}
                      </span>
                      {request.streetFocus && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" aria-hidden="true" />
                          Rua foco: {request.streetFocus}
                        </span>
                      )}
                      <span className="text-muted-foreground/70">por {request.requestedBy}</span>
                    </div>
                    {request.note && (
                      <p className="mt-1.5 rounded-lg bg-surface-sunken/60 px-2.5 py-1.5 text-[11px] leading-relaxed text-foreground/80">
                        {request.note}
                      </p>
                    )}
                    {!analysis && (
                      <p className="mt-1.5 text-[11px] text-[color:var(--status-critical)]">
                        PON ainda não carregada neste aparelho — sincronize para abrir.
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => analysis && onOpenAnalysis(analysis)}
                      disabled={!analysis}
                      className="h-9 gap-1.5 text-xs"
                      aria-label={`Abrir ${request.ponLabel}`}
                    >
                      Abrir PON
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => onComplete(request)}
                      className="h-9 gap-1.5 text-xs font-semibold"
                      aria-label={`Marcar ${request.ponLabel} como atualizado`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Concluir
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onCancel(request)}
                      className="h-9 w-9 p-0 text-muted-foreground hover:text-[color:var(--status-critical)]"
                      aria-label={`Cancelar pedido ${request.ponLabel}`}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {done.length > 0 && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowDone((v) => !v)}
            className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
            aria-expanded={showDone}
          >
            {showDone ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {showDone ? "Ocultar" : "Ver"} concluídos recentes ({done.length})
          </button>
          {showDone && (
            <ul className="mt-2 space-y-1.5">
              {done.map((request) => (
                <li
                  key={request.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card/50 px-3 py-2 text-[11px]"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {request.status === "done" ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0 text-[color:var(--status-online)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <X
                        className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate text-foreground/80">{request.ponLabel}</span>
                  </span>
                  <span className="shrink-0 text-muted-foreground">
                    {request.status === "done" ? "Atualizado" : "Cancelado"}{" "}
                    {formatRelative(request.completedAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
