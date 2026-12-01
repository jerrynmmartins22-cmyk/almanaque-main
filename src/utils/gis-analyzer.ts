import type { ClientData } from "@/types/olt";
import type {
  GeoClient,
  SignalCategory,
  StreetGisSummary,
  OutageCluster,
  StreetHealthStatus,
} from "@/types/gis";
import { getOpticalClassification } from "@/components/noc/OpticalPowerGauge";
import { getCanonicalStreetKey } from "@/services/addressNormalizationService";

/**
 * Converte um ClientData em GeoClient se possuir latitude e longitude válidas
 */
export function toGeoClient(client: ClientData, cityName?: string): GeoClient | null {
  if (typeof client.latitude !== "number" || typeof client.longitude !== "number") {
    return null;
  }
  if (isNaN(client.latitude) || isNaN(client.longitude)) {
    return null;
  }

  const rx = client.onuRxPower || client.oltReceivePower || 0;
  const isOffline = rx === 0 || client.status !== "ON LINE";
  const optical = getOpticalClassification(rx, "ONU_RX");

  let signalCategory: SignalCategory = "NORMAL";
  if (optical.isOverload || optical.tier === "SATURATION") {
    signalCategory = "OVERLOAD";
  } else if (isOffline || optical.tier === "LOS") {
    signalCategory = "LOS";
  } else if (optical.tier === "CRITICAL") {
    signalCategory = "CRITICAL";
  } else if (optical.tier === "WARNING") {
    signalCategory = "WARNING";
  } else if (optical.tier === "EXCELLENT") {
    signalCategory = "EXCELLENT";
  } else {
    signalCategory = "NORMAL";
  }

  const isCritical = isOffline || signalCategory === "CRITICAL" || signalCategory === "OVERLOAD";
  const isWarning = !isCritical && signalCategory === "WARNING";
  const isNormal = !isCritical && !isWarning && !isOffline;

  const addressLabel = [
    client.street,
    client.number ? `Nº ${client.number}` : "",
    client.neighborhood ? `(${client.neighborhood})` : "",
    cityName || "",
  ]
    .filter(Boolean)
    .join(" ");

  return {
    client,
    latitude: client.latitude,
    longitude: client.longitude,
    signalCategory,
    rxPower: rx,
    isOffline,
    isCritical,
    isWarning,
    isNormal,
    addressLabel,
  };
}

/**
 * Identifica concentrações de clientes offline na mesma região/rua (Detecção de Falha Coletiva)
 */
export function detectOutageClusters(geoClients: GeoClient[]): OutageCluster[] {
  // Agrupa por rua normalizada usando chave canônica
  const streetMap = new Map<string, GeoClient[]>();

  geoClients.forEach((gc) => {
    const canonicalStreet = getCanonicalStreetKey(gc.client.street || "Sem Logradouro");
    if (!streetMap.has(canonicalStreet)) {
      streetMap.set(canonicalStreet, []);
    }
    streetMap.get(canonicalStreet)!.push(gc);
  });

  const clusters: OutageCluster[] = [];

  streetMap.forEach((list, streetKey) => {
    const offlineList = list.filter((g) => g.isOffline);
    const totalInGroup = list.length;
    const offlineCount = offlineList.length;

    // Critério: Pelo menos 3 clientes offline e representando >= 50% dos clientes daquela rua
    if (offlineCount >= 3 && (offlineCount / totalInGroup >= 0.4 || offlineCount >= 5)) {
      const first = offlineList[0].client;
      const avgLat = offlineList.reduce((acc, c) => acc + c.latitude, 0) / offlineCount;
      const avgLng = offlineList.reduce((acc, c) => acc + c.longitude, 0) / offlineCount;

      // Verifica se compartilham a mesma PON
      let sharedPon: { olt: string; slot: number; pon: number } | undefined = undefined;
      const pons = new Set(
        offlineList.map(
          (g) =>
            `${g.client.oltInfo?.name || ""}-${g.client.oltInfo?.slot || ""}-${g.client.oltInfo?.pon || ""}`,
        ),
      );
      if (pons.size === 1 && first.oltInfo) {
        sharedPon = {
          olt: first.oltInfo.name,
          slot: first.oltInfo.slot,
          pon: first.oltInfo.pon,
        };
      }

      // Verifica se compartilham CTO
      let sharedCto: string | undefined = undefined;
      const ctos = new Set(offlineList.map((g) => g.client.cto || "").filter(Boolean));
      if (ctos.size === 1) {
        sharedCto = Array.from(ctos)[0];
      }

      clusters.push({
        id: `outage-${streetKey}-${Date.now()}`,
        label: first.street || "Rua afetada",
        street: first.street || "",
        neighborhood: first.neighborhood,
        offlineCount,
        totalInGroup,
        percentageOffline: Math.round((offlineCount / totalInGroup) * 100),
        sharedPon,
        sharedCto,
        clients: offlineList.map((g) => g.client),
        centerLat: avgLat,
        centerLng: avgLng,
      });
    }
  });

  // Ordena por severidade (maior quantidade de offline primeiro)
  return clusters.sort((a, b) => b.offlineCount - a.offlineCount);
}

/**
 * Agrupa clientes por rua e gera estatísticas GIS
 */
export function buildStreetSummaries(geoClients: GeoClient[]): StreetGisSummary[] {
  const map = new Map<string, { displayName: string; clients: GeoClient[] }>();

  geoClients.forEach((gc) => {
    const rawStreet = (gc.client.street || "Sem Rua").trim();
    const key = getCanonicalStreetKey(rawStreet);
    if (!map.has(key)) {
      map.set(key, { displayName: rawStreet, clients: [] });
    }
    const entry = map.get(key)!;
    entry.clients.push(gc);
    // Prefere o nome mais descritivo/longo para exibição
    if (rawStreet.length > entry.displayName.length) {
      entry.displayName = rawStreet;
    }
  });

  const summaries: StreetGisSummary[] = [];

  map.forEach(({ displayName, clients }) => {
    const totalClients = clients.length;
    const onlineCount = clients.filter((c) => !c.isOffline).length;
    const offlineCount = clients.filter((c) => c.isOffline).length;
    const criticalCount = clients.filter((c) => c.isCritical && !c.isOffline).length;
    const warningCount = clients.filter((c) => c.isWarning).length;
    const biasCriticalCount = clients.filter((c) => (c.client.biasCurrent || 0) > 23).length;
    const biasAnomalyCount = clients.filter((c) => (c.client.biasCurrent || 0) > 16).length;

    const validRx = clients.map((c) => c.rxPower).filter((rx) => rx !== 0);
    const avgRx = validRx.length > 0 ? validRx.reduce((a, b) => a + b, 0) / validRx.length : 0;

    // Classificação Semafórica da Via:
    // VERMELHO: offline/LOS, sinal alto (crítico) ou BIAS crítico (>23 mA)
    // AMARELO: clientes com sinal perto do limite (warning) ou BIAS em atenção (>16 mA)
    // VERDE: todos online com sinal bom e BIAS normal
    let healthStatus: StreetHealthStatus = "GOOD";
    let statusBadgeLabel = "SINAL BOM";

    if (offlineCount > 0) {
      healthStatus = "CRITICAL";
      statusBadgeLabel =
        offlineCount === 1 ? "FALHA (1 OFFLINE)" : `FALHA (${offlineCount} OFFLINE)`;
    } else if (criticalCount > 0) {
      healthStatus = "CRITICAL";
      statusBadgeLabel = `SINAL ALTO (${criticalCount} CRÍTICOS)`;
    } else if (biasCriticalCount > 0) {
      healthStatus = "CRITICAL";
      statusBadgeLabel = `BIAS CRÍTICO (${biasCriticalCount} >23mA)`;
    } else if (warningCount > 0 || biasAnomalyCount > 0) {
      healthStatus = "WARNING";
      statusBadgeLabel =
        warningCount > 0 ? `ATENÇÃO (${warningCount} PERTO)` : `BIAS ATENÇÃO (${biasAnomalyCount})`;
    } else if (onlineCount > 0) {
      healthStatus = "GOOD";
      statusBadgeLabel = "SINAL BOM";
    } else {
      healthStatus = "UNKNOWN";
      statusBadgeLabel = "SEM DADOS";
    }

    // Coordenadas dos clientes da via (usadas para enquadramento e âncoras espaciais)
    const sortedClients = [...clients].sort((a, b) => {
      const numA = parseInt((a.client.number || "").replace(/[^0-9]/g, ""), 10) || 0;
      const numB = parseInt((b.client.number || "").replace(/[^0-9]/g, ""), 10) || 0;
      return numA - numB;
    });

    const clientCoordinates = sortedClients.map(
      (c) => [c.latitude, c.longitude] as [number, number],
    );

    summaries.push({
      street: displayName,
      neighborhood: clients[0].client.neighborhood || "",
      totalClients,
      geolocatedClients: totalClients,
      onlineCount,
      offlineCount,
      criticalCount,
      warningCount,
      biasAnomalyCount,
      avgRx,
      healthStatus,
      statusBadgeLabel,
      clientCoordinates,
      coordinates: clientCoordinates,
    });
  });

  return summaries.sort((a, b) => b.totalClients - a.totalClients);
}
