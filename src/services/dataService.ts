import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import type { Analysis, City } from "@/types/olt";
import { loadAnalyses, saveAnalyses, loadHierarchy, saveHierarchy } from "@/utils/storage";

export interface DataServiceState {
  isConfigured: boolean;
  isOnline: boolean;
  lastSyncAt: Date | null;
}

export async function fetchHierarchyFromDb(): Promise<City[]> {
  const supabase = getSupabase();
  if (!supabase) {
    return loadHierarchy();
  }

  try {
    const { data, error } = await supabase
      .from("hierarchy")
      .select("data")
      .eq("id", "current")
      .single();

    if (error) {
      console.warn("Erro ao buscar hierarquia no Supabase, usando local:", error.message);
      return loadHierarchy();
    }

    if (data && Array.isArray(data.data)) {
      saveHierarchy(data.data as City[]);
      return data.data as City[];
    }
    return loadHierarchy();
  } catch (err) {
    console.error("Falha ao comunicar com Supabase:", err);
    return loadHierarchy();
  }
}

export async function saveHierarchyToDb(cities: City[]): Promise<boolean> {
  // Always save local cache first
  saveHierarchy(cities);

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
    return loadAnalyses();
  }

  try {
    const { data, error } = await supabase
      .from("analyses")
      .select("*")
      .order("updated_at", { ascending: false });

    if (error) {
      console.warn("Erro ao buscar análises no Supabase, usando local:", error.message);
      return loadAnalyses();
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
      saveAnalyses(mapped);
      return mapped;
    }
    return loadAnalyses();
  } catch (err) {
    console.error("Falha ao buscar análises no Supabase:", err);
    return loadAnalyses();
  }
}

export async function saveAnalysisToDb(analysis: Analysis): Promise<boolean> {
  // Update local
  const current = loadAnalyses();
  const exists = current.some((a) => a.id === analysis.id);
  const updatedList = exists
    ? current.map((a) => (a.id === analysis.id ? analysis : a))
    : [analysis, ...current];
  saveAnalyses(updatedList);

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
  saveAnalyses(analyses);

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
  const current = loadAnalyses();
  saveAnalyses(current.filter((a) => a.id !== id));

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
