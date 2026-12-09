import { useEffect, useState, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  fetchHierarchyFromDb,
  fetchAnalysesFromDb,
  fetchWorkGroupsFromDb,
  fetchUpdateRequestsFromDb,
  subscribeToRealtimeUpdates,
} from "@/services/dataService";
import type { Analysis, City, UpdateRequest } from "@/types/olt";

export const NOC_QUERY_KEYS = {
  hierarchy: ["noc", "hierarchy"] as const,
  analyses: ["noc", "analyses"] as const,
  workGroups: ["noc", "workGroups"] as const,
  updateRequests: ["noc", "updateRequests"] as const,
};

interface UseNocDataOptions {
  enableNetworkToasts?: boolean;
  /**
   * Indica se há sessão autenticada.
   *
   * O resultado muda de forma e de conteúdo entre os dois modos: anônimo traz
   * apenas diagnóstico/localização (sem nome ou PPPoE). Por isso a chave de
   * cache inclui o escopo — sem isso, o técnico sem login e o Call Center no
   * mesmo aparelho compartilhariam a mesma entrada, e um modo serviria os dados
   * do outro.
   */
  authScope?: boolean;
}

export function useNocData(options: UseNocDataOptions = {}) {
  const { enableNetworkToasts = false, authScope = false } = options;
  const queryClient = useQueryClient();
  const scope = authScope ? "auth" : "public";

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [lastSync, setLastSync] = useState<Date>(() => new Date());

  const hierarchyQuery = useQuery({
    queryKey: [...NOC_QUERY_KEYS.hierarchy, scope],
    queryFn: fetchHierarchyFromDb,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  const analysesQuery = useQuery({
    queryKey: [...NOC_QUERY_KEYS.analyses, scope],
    queryFn: () => fetchAnalysesFromDb(authScope ? "auth" : "public"),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    enabled: true,
  });

  const workGroupsQuery = useQuery({
    queryKey: [...NOC_QUERY_KEYS.workGroups, scope],
    queryFn: fetchWorkGroupsFromDb,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  // Fila de pedidos de atualização: a mesma para técnico e callcenter.
  // staleTime curto: o card do callcenter precisa refletir pedidos novos rápido.
  const updateRequestsQuery = useQuery({
    queryKey: NOC_QUERY_KEYS.updateRequests,
    queryFn: fetchUpdateRequestsFromDb,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
  });

  const syncNow = useCallback(
    async (showToast = false) => {
      try {
        await Promise.all([
          queryClient.refetchQueries({ queryKey: [...NOC_QUERY_KEYS.hierarchy, scope] }),
          queryClient.refetchQueries({ queryKey: [...NOC_QUERY_KEYS.analyses, scope] }),
          queryClient.refetchQueries({ queryKey: [...NOC_QUERY_KEYS.workGroups, scope] }),
          queryClient.refetchQueries({ queryKey: NOC_QUERY_KEYS.updateRequests }),
        ]);
        setLastSync(new Date());
        if (showToast) {
          toast.success("Dados sincronizados com o banco de dados!");
        }
      } catch (err) {
        console.error(err);
        if (showToast) {
          toast.error("Falha ao sincronizar dados com o banco.");
        }
      }
    },
    [queryClient, scope],
  );

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (enableNetworkToasts) {
        toast.success("Conexão restabelecida! Sincronizando com a nuvem...");
      }
      void syncNow(false);
    };

    const handleOffline = () => {
      setIsOnline(false);
      if (enableNetworkToasts) {
        toast.info("Modo Offline ativado: Usando dados salvos em cache no aparelho.");
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    const unsubscribe = subscribeToRealtimeUpdates(
      () => {
        void queryClient.invalidateQueries({ queryKey: [...NOC_QUERY_KEYS.analyses, scope] });
        setLastSync(new Date());
      },
      () => {
        void queryClient.invalidateQueries({ queryKey: [...NOC_QUERY_KEYS.hierarchy, scope] });
        setLastSync(new Date());
      },
      () => {
        void queryClient.invalidateQueries({ queryKey: NOC_QUERY_KEYS.updateRequests });
      },
    );

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      unsubscribe();
    };
  }, [enableNetworkToasts, queryClient, syncNow, scope]);

  const setCities = useCallback(
    (updater: City[] | ((prev: City[]) => City[])) => {
      queryClient.setQueryData<City[]>([...NOC_QUERY_KEYS.hierarchy, scope], (prev = []) =>
        typeof updater === "function" ? updater(prev) : updater,
      );
    },
    [queryClient, scope],
  );

  const setAnalyses = useCallback(
    (updater: Analysis[] | ((prev: Analysis[]) => Analysis[])) => {
      queryClient.setQueryData<Analysis[]>([...NOC_QUERY_KEYS.analyses, scope], (prev = []) =>
        typeof updater === "function" ? updater(prev) : updater,
      );
    },
    [queryClient, scope],
  );

  return {
    cities: hierarchyQuery.data ?? [],
    analyses: analysesQuery.data ?? [],
    workGroups: workGroupsQuery.data ?? [],
    updateRequests: updateRequestsQuery.data ?? [],
    setCities,
    setAnalyses,
    loading: hierarchyQuery.isLoading || analysesQuery.isLoading,
    syncing: hierarchyQuery.isFetching || analysesQuery.isFetching,
    lastSync,
    isOnline,
    syncNow,
  };
}
