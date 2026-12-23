import { getSupabase } from "@/lib/supabase";
import { isAuthenticated } from "@/lib/auth";
import type { Analysis, City, ClientData, WorkGroup, UpdateRequest } from "@/types/olt";
import {
  loadAnalysesAsync,
  saveAnalysesAsync,
  loadPublicAnalysesAsync,
  savePublicAnalysesAsync,
  loadHierarchyAsync,
  saveHierarchyAsync,
  loadWorkGroupsAsync,
  saveWorkGroupsAsync,
  loadUpdateRequestsAsync,
  saveUpdateRequestsAsync,
} from "@/utils/storage";

/**
 * Camada de acesso ao banco.
 *
 * Dois modos, decididos pela presença de sessão:
 *
 *  - autenticado (Call Center): lê `analyses.clients` (JSONB completo) e grava.
 *  - anônimo (técnico em campo): lê `analysis_client_diagnostics`, que traz
 *    diagnóstico, localização, nome e PPPoE (migração 0006 — decisão do usuário
 *    para o técnico informar ao Call Center qual assinante vai atender).
 *    MAC, série, telemetria e o JSONB completo seguem restritos a sessão.
 *
 * O cache local também é separado por modo, para que a carga anônima não
 * sobrescreva o cache completo do Call Center no mesmo aparelho.
 */

// ---------------------------------------------------------------------------
// Grupos de trabalho
// ---------------------------------------------------------------------------
export async function fetchWorkGroupsFromDb(): Promise<WorkGroup[]> {
  const supabase = getSupabase();
  if (!supabase) return loadWorkGroupsAsync();
  try {
    const { data, error } = await supabase
      .from("work_groups")
      .select("*")
      .order("updated_at", { ascending: false });
    if (error) {
      console.warn("Erro ao buscar grupos, usando cache offline:", error.message);
      return loadWorkGroupsAsync();
    }
    const mapped = (data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description ?? undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      ponRefs: row.pon_refs ?? [],
      createdBy: row.created_by ?? "callcenter",
      status: row.status ?? "active",
      viewMode: row.view_mode ?? "separate",
    })) as WorkGroup[];
    await saveWorkGroupsAsync(mapped);
    return mapped;
  } catch {
    return loadWorkGroupsAsync();
  }
}

export async function saveWorkGroupsToDb(groups: WorkGroup[]): Promise<boolean> {
  await saveWorkGroupsAsync(groups);
  const supabase = getSupabase();
  if (!supabase || groups.length === 0) return true;
  if (!(await isAuthenticated())) {
    console.warn("Salvar grupos exige sessão autenticada; gravado apenas neste aparelho.");
    return false;
  }
  try {
    const { error } = await supabase.from("work_groups").upsert(
      groups.map((group) => ({
        id: group.id,
        name: group.name,
        description: group.description,
        pon_refs: group.ponRefs,
        created_by: group.createdBy,
        status: group.status,
        view_mode: group.viewMode,
        created_at: group.createdAt,
        updated_at: group.updatedAt,
      })),
    );
    return !error;
  } catch {
    return false;
  }
}

/**
 * Remove um grupo na nuvem. O chamador já removeu do estado e do cache local;
 * `false` significa que a linha remota permaneceu (sem sessão ou sem rede).
 */
export async function deleteWorkGroupFromDb(id: string): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return true;
  if (!(await isAuthenticated())) {
    console.warn("Excluir grupo exige sessão autenticada.");
    return false;
  }
  try {
    const { error } = await supabase.from("work_groups").delete().eq("id", id);
    if (error) {
      console.error("Erro ao excluir grupo no Supabase:", error.message);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
// ---------------------------------------------------------------------------
// Solicitações de atualização de telemetria (fila técnico → callcenter)
// ---------------------------------------------------------------------------
function mapUpdateRequestRow(row: Record<string, unknown>): UpdateRequest {
  return {
    id: row.id as string,
    analysisId: row.analysis_id as string,
    ponLabel: row.pon_label as string,
    cityName: (row.city_name as string) ?? undefined,
    oltName: (row.olt_name as string) ?? undefined,
    pon: (row.pon as number) ?? undefined,
    slot: (row.slot as number) ?? undefined,
    streetFocus: (row.street_focus as string) ?? undefined,
    note: (row.note as string) ?? undefined,
    status: (row.status as UpdateRequest["status"]) ?? "pending",
    requestedBy: (row.requested_by as string) ?? "tecnico",
    requestedAt: row.requested_at as string,
    completedAt: (row.completed_at as string) ?? undefined,
    completedBy: (row.completed_by as string) ?? undefined,
  };
}

export async function fetchUpdateRequestsFromDb(): Promise<UpdateRequest[]> {
  const supabase = getSupabase();
  if (!supabase) return loadUpdateRequestsAsync();
  try {
    const { data, error } = await supabase
      .from("update_requests")
      .select("*")
      .order("requested_at", { ascending: false })
      .limit(200);
    if (error) {
      console.warn("Erro ao buscar pedidos, usando cache offline:", error.message);
      return loadUpdateRequestsAsync();
    }
    const mapped = (data ?? []).map((row) => mapUpdateRequestRow(row as Record<string, unknown>));
    await saveUpdateRequestsAsync(mapped);
    return mapped;
  } catch {
    return loadUpdateRequestsAsync();
  }
}

/**
 * Cria um pedido na fila. O técnico roda anônimo — a policy de INSERT
 * permite `anon` de propósito (migration 0007). Sem conexão, o pedido fica
 * apenas neste aparelho e o chamador avisa o técnico.
 */
export async function createUpdateRequestInDb(
  request: UpdateRequest,
): Promise<"ok" | "offline" | "error"> {
  const supabase = getSupabase();
  if (!supabase) {
    await saveUpdateRequestsAsync([request, ...(await loadUpdateRequestsAsync())]);
    return "offline";
  }
  try {
    const { error } = await supabase.from("update_requests").insert({
      id: request.id,
      analysis_id: request.analysisId,
      pon_label: request.ponLabel,
      city_name: request.cityName ?? null,
      olt_name: request.oltName ?? null,
      pon: request.pon ?? null,
      slot: request.slot ?? null,
      street_focus: request.streetFocus ?? null,
      note: request.note ?? null,
      status: request.status,
      requested_by: request.requestedBy,
    });
    if (error) {
      console.error("Erro ao criar pedido de atualização:", error.message);
      await saveUpdateRequestsAsync([request, ...(await loadUpdateRequestsAsync())]);
      return "error";
    }
    return "ok";
  } catch {
    await saveUpdateRequestsAsync([request, ...(await loadUpdateRequestsAsync())]);
    return "error";
  }
}

/** Marca o pedido como concluído/cancelado (callcenter, autenticado). */
export async function completeUpdateRequestInDb(
  id: string,
  status: "done" | "cancelled",
  completedBy: string,
): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return false;
  try {
    const { error } = await supabase
      .from("update_requests")
      .update({ status, completed_at: new Date().toISOString(), completed_by: completedBy })
      .eq("id", id);
    return !error;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Hierarquia
// ---------------------------------------------------------------------------
export async function fetchHierarchyFromDb(): Promise<City[]> {
  const supabase = getSupabase();
  if (!supabase) return loadHierarchyAsync();

  try {
    const { data, error } = await supabase
      .from("hierarchy")
      .select("data, version")
      .eq("id", "current")
      .single();

    if (error) {
      console.warn("Erro ao buscar hierarquia no Supabase, usando cache offline:", error.message);
      return loadHierarchyAsync();
    }

    if (data && Array.isArray(data.data)) {
      // A versão remota é guardada para as próximas gravações otimistas.
      setHierarchyVersion(data.version ?? 1);
      await saveHierarchyAsync(data.data as City[]);
      return data.data as City[];
    }
    return loadHierarchyAsync();
  } catch (err) {
    console.error("Falha ao comunicar com Supabase:", err);
    return loadHierarchyAsync();
  }
}

/**
 * Versão da hierarquia conhecida no cliente.
 *
 * Vive fora do React porque a hierarquia é um documento único (`id='current'`) e
 * seu `data` não carrega versão no tipo `City[]`. Todo ponto que grava ou lê a
 * hierarquia passa por aqui.
 */
let hierarchyVersion = 0;

export function setHierarchyVersion(version: number): void {
  hierarchyVersion = version;
}

export function getHierarchyVersion(): number {
  return hierarchyVersion;
}

export type WriteResult =
  | { status: "ok"; version: number }
  | { status: "conflict"; version: number; serverVersion: number }
  | { status: "error"; message: string };

/**
 * Grava a hierarquia com concorrência otimista.
 *
 * A versão lida é enviada junto; o servidor só aplica se ainda for a atual. Se
 * outra sessão salvou nesse meio-tempo, devolve `conflict` com o estado remoto —
 * e a UI decide (recarregar ou reaplicar sobre a versão nova).
 */
export async function saveHierarchyToDb(
  cities: City[],
  options: { expectedVersion?: number; skipLocalCache?: boolean } = {},
): Promise<WriteResult> {
  const expectedVersion = options.expectedVersion ?? hierarchyVersion;
  if (!options.skipLocalCache) {
    await saveHierarchyAsync(cities);
  }

  const supabase = getSupabase();
  if (!supabase) return { status: "ok", version: options.expectedVersion ?? 1 };
  if (!(await isAuthenticated())) {
    return { status: "error", message: "Salvar hierarquia exige sessão autenticada." };
  }

  try {
    const { data, error } = await supabase.rpc("apply_hierarchy_update", {
      p_expected_version: expectedVersion,
      p_data: cities,
    });

    if (error) {
      console.error("Erro ao salvar hierarquia no Supabase:", error.message);
      return { status: "error", message: error.message };
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return { status: "error", message: "Resposta vazia do servidor." };

    if (row.conflict) {
      return {
        status: "conflict",
        version: expectedVersion,
        serverVersion: row.current_version,
      };
    }

    hierarchyVersion = row.current_version;
    return { status: "ok", version: row.current_version };
  } catch (err) {
    console.error("Exceção ao salvar hierarquia no Supabase:", err);
    return {
      status: "error",
      message: err instanceof Error ? err.message : "Falha desconhecida",
    };
  }
}

/**
 * Substitui a hierarquia inteira na nuvem, ignorando a checagem de versão.
 *
 * Usada apenas por operações explicitamente destrutivas do usuário (restauração
 * de backup e "Enviar tudo para a nuvem"): o operador afirma que o estado local
 * é o autoritativo. Um conflito de versão seria um false negative nesses casos,
 * porque o `apply_hierarchy_update` recusaria qualquer versão diferente da
 * atual — incluindo a versão já salva localmente antes da gravação.
 */
export async function saveAllHierarchyToDb(cities: City[]): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return true;
  if (!(await isAuthenticated())) {
    console.warn("Salvar hierarquia exige sessão autenticada.");
    return false;
  }
  if (cities.length === 0) return true;

  try {
    // A hierarquia é um documento único (`id='current'`); o `data` já é o array
    // de cidades. Envia o array diretamente (ou o objeto {data, version} para
    // compatibilidade com o SQL que aceita ambos os formatos).
    const payload = cities;
    const { data, error } = await supabase.rpc("replace_all_hierarchy", {
      p_payload: payload,
    });
    if (error) {
      console.error("Erro na substituição em lote de hierarquia no Supabase:", error.message);
      return false;
    }
    return typeof data === "number" && data > 0;
  } catch (err) {
    console.error("Exceção ao salvar hierarquia em lote:", err);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Análises — leitura
// ---------------------------------------------------------------------------
/**
 * Leitura de análises.
 *
 * O escopo é EXPLÍCITO, não deduzido da sessão: a rota do técnico declara
 * `"public"` e recebe só diagnóstico/localização, mesmo que o mesmo aparelho
 * tenha uma sessão do Call Center aberta. Sem isso, um usuário logado abrindo
 * `/tecnico` encheria o cache público com nome e PPPoE.
 */
export type DataScope = "public" | "auth";

export async function fetchAnalysesFromDb(scope: DataScope = "public"): Promise<Analysis[]> {
  const supabase = getSupabase();
  const cacheLoader = scope === "auth" ? loadAnalysesAsync : loadPublicAnalysesAsync;
  const cacheSaver = scope === "auth" ? saveAnalysesAsync : savePublicAnalysesAsync;

  if (!supabase) return cacheLoader();

  const authenticated = scope === "auth" ? await isAuthenticated() : false;

  try {
    if (!authenticated) {
      const publicAnalyses = await fetchPublicAnalyses(supabase);
      if (publicAnalyses) {
        await cacheSaver(publicAnalyses);
        return publicAnalyses;
      }
      return cacheLoader();
    }

    const { data, error } = await supabase.from("analyses").select("*").order("updated_at", {
      ascending: false,
    });

    if (error) {
      console.warn("Erro ao buscar análises no Supabase, usando cache offline:", error.message);
      return cacheLoader();
    }

    if (data) {
      const mapped: Analysis[] = data.map((row) => ({
        id: row.id,
        portId: row.port_id,
        name: row.name,
        oltName: row.olt_name,
        slot: row.slot,
        pon: row.pon,
        clients: (row.clients || []) as ClientData[],
        topsappUploadedAt: row.topsapp_uploaded_at,
        unmUploadedAt: row.unm_uploaded_at,
        telemetryUploadedAt: row.telemetry_uploaded_at,
        createdAt: row.created_at,
        // Necessário para a checagem de concorrência na próxima gravação.
        version: row.version ?? undefined,
      }));
      await cacheSaver(mapped);
      return mapped;
    }
    return cacheLoader();
  } catch (err) {
    console.error("Falha ao buscar análises:", err);
    return cacheLoader();
  }
}

/**
 * Leitura sem sessão: metadados da PON + a view de diagnóstico.
 *
 * `analyses.clients` está revogado para `anon` no nível de coluna, então nem
 * chega a ser baixado — o payload pessoal não passa pelo navegador.
 */
async function fetchPublicAnalyses(
  supabase: NonNullable<ReturnType<typeof getSupabase>>,
): Promise<Analysis[] | null> {
  const analysesRes = await supabase
    .from("analyses")
    .select(
      "id, port_id, name, olt_name, slot, pon, topsapp_uploaded_at, unm_uploaded_at, telemetry_uploaded_at, created_at",
    )
    .order("updated_at", { ascending: false });

  if (analysesRes.error) {
    console.warn("Modo anônimo indisponível, usando cache:", analysesRes.error.message);
    return null;
  }

  const diagnosticsRes = await supabase
    .from("analysis_client_diagnostics")
    .select(
      "analysis_id, client_id, client_name, ppoe, status, onu_rx_power, olt_receive_power, onu_number, distance, street, number, neighborhood, latitude, longitude, geo_precision",
    );

  if (diagnosticsRes.error) {
    console.warn(
      "Diagnóstico público indisponível (migração 0004 aplicada?):",
      diagnosticsRes.error.message,
    );
    return null;
  }

  const byAnalysis = new Map<string, ClientData[]>();
  for (const row of diagnosticsRes.data ?? []) {
    const list = byAnalysis.get(row.analysis_id) ?? [];
    list.push(toDiagnosticClient(row));
    byAnalysis.set(row.analysis_id, list);
  }

  return (analysesRes.data ?? []).map((row) => ({
    id: row.id,
    portId: row.port_id,
    name: row.name,
    oltName: row.olt_name,
    slot: row.slot,
    pon: row.pon,
    clients: byAnalysis.get(row.id) ?? [],
    topsappUploadedAt: row.topsapp_uploaded_at,
    unmUploadedAt: row.unm_uploaded_at,
    telemetryUploadedAt: row.telemetry_uploaded_at,
    createdAt: row.created_at,
  }));
}

/**
 * Converte uma linha da view pública em `ClientData`, preenchendo com vazio os
 * campos pessoais que não são expostos sem login.
 *
 * Esse preenchimento vazio é o ponto sensível do desenho: a UI do técnico não
 * pode depender de `clientName`/`ppoe` — ver a nota no plano.
 */
function toDiagnosticClient(row: {
  client_id: string;
  client_name: string | null;
  ppoe: string | null;
  status: string | null;
  onu_rx_power: number | null;
  olt_receive_power: number | null;
  onu_number: number | null;
  distance: number | null;
  street: string | null;
  number: string | null;
  neighborhood: string | null;
  latitude: number | null;
  longitude: number | null;
  geo_precision: string | null;
}): ClientData {
  return {
    id: row.client_id,
    // Identidade exposta no modo anonimo por decisao do usuario (migracao 0006):
    // o tecnico precisa informar ao Call Center qual assinante vai atender.
    clientName: row.client_name ?? "",
    street: row.street ?? "",
    number: row.number ?? "",
    neighborhood: row.neighborhood ?? "",
    reference: "",
    serviceCode: "",
    signalHistory: "",
    ppoe: row.ppoe ?? "",
    status: (row.status ?? "ON LINE") as ClientData["status"],
    onuNumber: row.onu_number ?? 0,
    mac: "",
    onuModel: "",
    serial: "",
    oltReceivePower: row.olt_receive_power ?? 0,
    temperature: 0,
    voltage: 0,
    biasCurrent: 0,
    onuTxPower: 0,
    onuRxPower: row.onu_rx_power ?? 0,
    distance: row.distance ?? undefined,
    score: 0,
    telemetryHistory: [],
    latitude: row.latitude ?? undefined,
    longitude: row.longitude ?? undefined,
    geoPrecision: (row.geo_precision ?? undefined) as ClientData["geoPrecision"],
  };
}

// ---------------------------------------------------------------------------
// Análises — escrita (só autenticado)
// ---------------------------------------------------------------------------
/**
 * Grava uma análise com concorrência otimista.
 *
 * Devolve `conflict` (sem gravar) quando a versão enviada não é mais a atual.
 * Nesse caso nada é sobrescrito: a UI pode recarregar a PON e reaplicar a
 * edição sobre o estado remoto.
 */
export async function saveAnalysisToDb(analysis: Analysis): Promise<WriteResult> {
  const supabase = getSupabase();

  // Sem Supabase configurado: só há estoque local, e a gravação é considerada
  // bem-sucedida dentro desse escopo.
  if (!supabase) {
    await cacheAnalysisLocally(analysis);
    return { status: "ok", version: analysis.version ?? 1 };
  }

  // Com Supabase configurado, a escrita exige sessão.
  if (!(await isAuthenticated())) {
    await cacheAnalysisLocally(analysis);
    return { status: "error", message: "Salvar análise exige sessão autenticada." };
  }

  try {
    const { data, error } = await supabase.rpc("apply_analysis_update", {
      p_id: analysis.id,
      p_expected_version: analysis.version ?? 0,
      p_payload: {
        clients: analysis.clients,
        name: analysis.name,
        oltName: analysis.oltName,
        slot: analysis.slot,
        pon: analysis.pon,
        portId: analysis.portId,
        topsappUploadedAt: analysis.topsappUploadedAt,
        unmUploadedAt: analysis.unmUploadedAt,
        telemetryUploadedAt: analysis.telemetryUploadedAt,
      },
    });

    if (error) {
      console.error("Erro ao salvar análise no Supabase:", error.message);
      return { status: "error", message: error.message };
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return { status: "error", message: "Resposta vazia do servidor." };

    if (row.conflict) {
      return {
        status: "conflict",
        version: analysis.version ?? 0,
        serverVersion: row.current_version,
      };
    }

    // Só agora o resultado é aceito de fato.
    await cacheAnalysisLocally({ ...analysis, version: row.current_version });
    return { status: "ok", version: row.current_version };
  } catch (err) {
    console.error("Exceção ao salvar análise:", err);
    return {
      status: "error",
      message: err instanceof Error ? err.message : "Falha desconhecida",
    };
  }
}

async function cacheAnalysisLocally(analysis: Analysis): Promise<void> {
  const current = await loadAnalysesAsync();
  const exists = current.some((a) => a.id === analysis.id);
  const updatedList = exists
    ? current.map((a) => (a.id === analysis.id ? analysis : a))
    : [analysis, ...current];
  await saveAnalysesAsync(updatedList);
}

/**
 * Substituição em lote — usada por "Enviar tudo para a nuvem" e restauração de
 * backup.
 *
 * É uma operação explicitamente destrutiva sobre o estado remoto: o operador
 * está pedindo que o estado local prevaleça. Não aplica checagem de versão por
 * linha (por isso usa `replace_all_analyses`), e a interface deve deixar isso
 * claro ao usuário.
 */
export async function saveAllAnalysesToDb(analyses: Analysis[]): Promise<boolean> {
  await saveAnalysesAsync(analyses);

  const supabase = getSupabase();
  if (!supabase) return true;
  if (!(await isAuthenticated())) {
    console.warn("Salvar análises exige sessão autenticada.");
    return false;
  }
  if (analyses.length === 0) return true;

  try {
    const payload = analyses.map((a) => ({
      id: a.id,
      portId: a.portId,
      name: a.name,
      oltName: a.oltName,
      slot: a.slot,
      pon: a.pon,
      clients: a.clients,
      topsappUploadedAt: a.topsappUploadedAt,
      unmUploadedAt: a.unmUploadedAt,
      telemetryUploadedAt: a.telemetryUploadedAt,
    }));

    const { error } = await supabase.rpc("replace_all_analyses", { p_payload: payload });
    if (error) {
      console.error("Erro na substituição em lote no Supabase:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Exceção ao sincronizar análises:", err);
    return false;
  }
}

export async function deleteAnalysisFromDb(id: string): Promise<boolean> {
  const current = await loadAnalysesAsync();
  await saveAnalysesAsync(current.filter((a) => a.id !== id));

  const supabase = getSupabase();
  if (!supabase) return true;
  if (!(await isAuthenticated())) {
    console.warn("Excluir análise exige sessão autenticada.");
    return false;
  }

  try {
    const { error } = await supabase.from("analyses").delete().eq("id", id);
    if (error) {
      console.error("Erro ao deletar análise no Supabase:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Exceção ao deletar análise:", err);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Realtime
// ---------------------------------------------------------------------------
export function subscribeToRealtimeUpdates(
  onAnalysesChange: () => void,
  onHierarchyChange: () => void,
  onUpdateRequestsChange?: () => void,
) {
  const supabase = getSupabase();
  if (!supabase) return () => {};

  let analysesTimer: ReturnType<typeof setTimeout> | null = null;
  let hierarchyTimer: ReturnType<typeof setTimeout> | null = null;
  let requestsTimer: ReturnType<typeof setTimeout> | null = null;

  const debouncedAnalysesChange = () => {
    if (analysesTimer) clearTimeout(analysesTimer);
    analysesTimer = setTimeout(() => {
      onAnalysesChange();
    }, 2000);
  };

  const debouncedHierarchyChange = () => {
    if (hierarchyTimer) clearTimeout(hierarchyTimer);
    hierarchyTimer = setTimeout(() => {
      onHierarchyChange();
    }, 2000);
  };

  const debouncedRequestsChange = () => {
    if (requestsTimer) clearTimeout(requestsTimer);
    requestsTimer = setTimeout(() => {
      onUpdateRequestsChange?.();
    }, 1500);
  };

  const channel = supabase
    .channel("schema-db-changes")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "analyses" },
      debouncedAnalysesChange,
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "analysis_clients" },
      debouncedAnalysesChange,
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "hierarchy" },
      debouncedHierarchyChange,
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "update_requests" },
      debouncedRequestsChange,
    )
    .subscribe();

  return () => {
    if (analysesTimer) clearTimeout(analysesTimer);
    if (hierarchyTimer) clearTimeout(hierarchyTimer);
    if (requestsTimer) clearTimeout(requestsTimer);
    supabase.removeChannel(channel);
  };
}
