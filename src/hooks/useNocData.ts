import { useEffect, useState, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  fetchHierarchyFromDb,
  fetchAnalysesFromDb,
  subscribeToRealtimeUpdates,
} from "@/services/dataService";
import type { Analysis, City } from "@/types/olt";

export const NOC_QUERY_KEYS = {
  hierarchy: ["noc", "hierarchy"] as const,
  analyses: ["noc", "analyses"] as const,
  workGroups: ["noc", "workGroups"] as const,
};

interface UseNocDataOptions {
  enableNetworkToasts?: boolean;
}

export function useNocData(options: UseNocDataOptions = {}) {
  const { enableNetworkToasts = false } = options;
  const queryClient = useQueryClient();

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [lastSync, setLastSync] = useState<Date>(() => new Date());

  const hierarchyQuery = useQuery({
    queryKey: NOC_QUERY_KEYS.hierarchy,
    queryFn: fetchHierarchyFromDb,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  const analysesQuery = useQuery({
    queryKey: NOC_QUERY_KEYS.analyses,
    queryFn: fetchAnalysesFromDb,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  const workGroupsQuery = useQuery({
    queryKey: NOC_QUERY_KEYS.workGroups,
    queryFn: async () => [],
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  const syncNow = useCallback(
    async (showToast = false) => {
      try {
        await Promise.all([
          queryClient.refetchQueries({ queryKey: NOC_QUERY_KEYS.hierarchy }),
          queryClient.refetchQueries({ queryKey: NOC_QUERY_KEYS.analyses }),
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
    [queryClient],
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
        void queryClient.invalidateQueries({ queryKey: NOC_QUERY_KEYS.analyses });
        setLastSync(new Date());
      },
      () => {
        void queryClient.invalidateQueries({ queryKey: NOC_QUERY_KEYS.hierarchy });
        setLastSync(new Date());
      },
    );

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      unsubscribe();
    };
  }, [enableNetworkToasts, queryClient, syncNow]);

  const setCities = useCallback(
    (updater: City[] | ((prev: City[]) => City[])) => {
      queryClient.setQueryData<City[]>(NOC_QUERY_KEYS.hierarchy, (prev = []) =>
        typeof updater === "function" ? updater(prev) : updater,
      );
    },
    [queryClient],
  );

  const setAnalyses = useCallback(
    (updater: Analysis[] | ((prev: Analysis[]) => Analysis[])) => {
      queryClient.setQueryData<Analysis[]>(NOC_QUERY_KEYS.analyses, (prev = []) =>
        typeof updater === "function" ? updater(prev) : updater,
      );
    },
    [queryClient],
  );

  return {
    cities: hierarchyQuery.data ?? [],
    analyses: analysesQuery.data ?? [],
    setCities,
    setAnalyses,
    loading: hierarchyQuery.isLoading || analysesQuery.isLoading,
    syncing: hierarchyQuery.isFetching || analysesQuery.isFetching,
    lastSync,
    isOnline,
    syncNow,
  };
}
