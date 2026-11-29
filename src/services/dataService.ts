import { getSupabase } from "@/lib/supabase";
import type { Analysis, City, WorkGroup } from "@/types/olt";
import {
  loadAnalysesAsync,
  saveAnalysesAsync,
  loadHierarchyAsync,
  saveHierarchyAsync,
  loadWorkGroupsAsync,
  saveWorkGroupsAsync,
} from "@/utils/storage";

export async function fetchWorkGroupsFromDb(): Promise<WorkGroup[]> {
  const supabase = getSupabase();
  if (!supabase) return loadWorkGroupsAsync();
  try {
    const { data, error } = await supabase.from("work_groups").select("*").order("updated_at", { ascending: false });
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
  try {
    const { error } = await supabase.from("work_groups").upsert(groups.map((group) => ({
      id: group.id,
      name: group.name,
      description: group.description,
      pon_refs: group.ponRefs,
      created_by: group.createdBy,
      status: group.status,
      view_mode: group.viewMode,
      created_at: group.createdAt,
      updated_at: group.updatedAt,
    })));
    return !error;
  } catch {
    return false;
  }
}

export async function fetchHierarchyFromDb(): Promise<City[]> {
  const supabase = getSupabase();
  if (!supabase) {
    return loadHierarchyAsync();
  }

  try {
    const { data, error } = await supabase
      .from("hierarchy")
      .select("data")
      .eq("id", "current")
      .single();

    if (error) {
      console.warn("Erro ao buscar hierarquia no Supabase, usando cache offline:", error.message);
      return loadHierarchyAsync();
    }

    if (data && Array.isArray(data.data)) {
      await saveHierarchyAsync(data.data as City[]);
      return data.data as City[];
    }
    return loadHierarchyAsync();
  } catch (err) {
    console.error("Falha ao comunicar com Supabase:", err);
    return loadHierarchyAsync();
  }
}

export async function saveHierarchyToDb(cities: City[]): Promise<boolean> {
  // Always save local IndexedDB cache first
  await saveHierarchyAsync(cities);

  const supabase = getSupabase();
  if (!supabase) return true;

  try {
    const { error } = await supabase.from("hierarchy").upsert({
      id: "current",
      data: cities,
      updated_at: new Date().toISOString(),
    });

    if (error) {
      console.error("Erro ao salvar hierarquia no Supabase:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Exceção ao salvar hierarquia no Supabase:", err);
    return false;
  }
}

export async function fetchAnalysesFromDb(): Promise<Analysis[]> {
  const supabase = getSupabase();
  if (!supabase) {
    return loadAnalysesAsync();
  }

  try {
    const { data, error } = await supabase
      .from("analyses")
      .select("*")
      .order("updated_at", { ascending: false });

    if (error) {
      console.warn("Erro ao buscar análises no Supabase, usando cache offline:", error.message);
      return loadAnalysesAsync();
    }

    if (data) {
      const mapped: Analysis[] = data.map((row) => ({
        id: row.id,
        portId: row.port_id,
        name: row.name,
        oltName: row.olt_name,
        slot: row.slot,
        pon: row.pon,
        clients: row.clients || [],
        topsappUploadedAt: row.topsapp_uploaded_at,
        unmUploadedAt: row.unm_uploaded_at,
        telemetryUploadedAt: row.telemetry_uploaded_at,
        createdAt: row.created_at,
      }));
      await saveAnalysesAsync(mapped);
      return mapped;
    }
    return loadAnalysesAsync();
  } catch (err) {
    console.error("Falha ao buscar análises no Supabase:", err);
    return loadAnalysesAsync();
  }
}

export async function saveAnalysisToDb(analysis: Analysis): Promise<boolean> {
  // Update local IndexedDB cache
  const current = await loadAnalysesAsync();
  const exists = current.some((a) => a.id === analysis.id);
  const updatedList = exists
    ? current.map((a) => (a.id === analysis.id ? analysis : a))
    : [analysis, ...current];
  await saveAnalysesAsync(updatedList);

  const supabase = getSupabase();
  if (!supabase) return true;

  try {
    const { error } = await supabase.from("analyses").upsert({
      id: analysis.id,
      port_id: analysis.portId,
      name: analysis.name,
      olt_name: analysis.oltName,
      slot: analysis.slot,
      pon: analysis.pon,
      clients: analysis.clients,
      topsapp_uploaded_at: analysis.topsappUploadedAt,
      unm_uploaded_at: analysis.unmUploadedAt,
      telemetry_uploaded_at: analysis.telemetryUploadedAt,
      updated_at: new Date().toISOString(),
    });

    if (error) {
      console.error("Erro ao salvar análise no Supabase:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Exceção ao salvar análise:", err);
    return false;
  }
}

export async function saveAllAnalysesToDb(analyses: Analysis[]): Promise<boolean> {
  await saveAnalysesAsync(analyses);

  const supabase = getSupabase();
  if (!supabase) return true;

  if (analyses.length === 0) {
    return true;
  }

  try {
    const rows = analyses.map((a) => ({
      id: a.id,
      port_id: a.portId,
      name: a.name,
      olt_name: a.oltName,
      slot: a.slot,
      pon: a.pon,
      clients: a.clients,
      topsapp_uploaded_at: a.topsappUploadedAt,
      unm_uploaded_at: a.unmUploadedAt,
      telemetry_uploaded_at: a.telemetryUploadedAt,
      updated_at: new Date().toISOString(),
    }));

    const { error } = await supabase.from("analyses").upsert(rows);
    if (error) {
      console.error("Erro no upsert em lote no Supabase:", error.message);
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

export function subscribeToRealtimeUpdates(
  onAnalysesChange: () => void,
  onHierarchyChange: () => void
) {
  const supabase = getSupabase();
  if (!supabase) return () => {};

  let analysesTimer: ReturnType<typeof setTimeout> | null = null;
  let hierarchyTimer: ReturnType<typeof setTimeout> | null = null;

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

  const channel = supabase
    .channel("schema-db-changes")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "analyses" },
      debouncedAnalysesChange
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "hierarchy" },
      debouncedHierarchyChange
    )
    .subscribe();

  return () => {
    if (analysesTimer) clearTimeout(analysesTimer);
    if (hierarchyTimer) clearTimeout(hierarchyTimer);
    supabase.removeChannel(channel);
  };
}
