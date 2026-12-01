import { get, set } from "idb-keyval";
import type { ClientData, Analysis } from "@/types/olt";
import type {
  CachedCoordinate,
  GeocodingProgress,
  PonGisDiagnostic,
  PendingClientGis,
  PendingReasonCode,
} from "@/types/gis";
import { saveAnalysisToDb } from "./dataService";
import {
  generateSearchVariants,
  computeAddressMatchScore,
  parseAddress,
  getCanonicalStreetKey,
  detectBuildingGroups,
} from "./addressNormalizationService";

const CACHE_KEY = "almanaque_geocache_v2";
let memoryGeoCache: Record<string, CachedCoordinate> | null = null;
let geoCacheHydrated = false;
let geoCacheFlushTimer: ReturnType<typeof setTimeout> | null = null;

async function hydrateGeoCache(): Promise<Record<string, CachedCoordinate>> {
  if (geoCacheHydrated && memoryGeoCache) return memoryGeoCache;
  if (typeof window === "undefined") return {};

  try {
    const fromIdb = await get<Record<string, CachedCoordinate>>(CACHE_KEY);
    if (fromIdb && typeof fromIdb === "object") {
      memoryGeoCache = fromIdb;
      geoCacheHydrated = true;
      return memoryGeoCache;
    }

    const legacyRaw = localStorage.getItem(CACHE_KEY);
    const legacy = legacyRaw ? (JSON.parse(legacyRaw) as Record<string, CachedCoordinate>) : {};
    memoryGeoCache = legacy;
    geoCacheHydrated = true;
    if (legacyRaw) {
      await set(CACHE_KEY, legacy);
      localStorage.removeItem(CACHE_KEY);
    }
    return memoryGeoCache;
  } catch (err) {
    console.warn("Erro ao hidratar cache de geocodificação:", err);
    memoryGeoCache = memoryGeoCache || {};
    geoCacheHydrated = true;
    return memoryGeoCache;
  }
}

function scheduleGeoCacheFlush() {
  if (typeof window === "undefined") return;
  if (geoCacheFlushTimer) clearTimeout(geoCacheFlushTimer);
  geoCacheFlushTimer = setTimeout(() => {
    if (memoryGeoCache) {
      void set(CACHE_KEY, memoryGeoCache).catch((err) => {
        console.warn("Erro ao persistir geocache no IndexedDB:", err);
      });
    }
  }, 500);
}

/**
 * Normaliza strings para chave de busca consistente no cache
 */
export function normalizeGeoKey(
  city?: string,
  neighborhood?: string,
  street?: string,
  number?: string,
): string {
  const norm = (str?: string) =>
    (str || "")
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]/g, "");

  const canonicalStreet = getCanonicalStreetKey(street || "");
  return `${norm(city)}|${norm(neighborhood)}|${norm(canonicalStreet || street)}|${norm(number)}`;
}

/**
 * Lê o cache de geolocalização (em memória, sincronizado com IndexedDB)
 */
export function getGeoCache(): Record<string, CachedCoordinate> {
  if (memoryGeoCache) return memoryGeoCache;
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    memoryGeoCache = raw ? JSON.parse(raw) : {};
    void hydrateGeoCache();
    return memoryGeoCache!;
  } catch (err) {
    console.warn("Erro ao ler cache de geocodificação:", err);
    return {};
  }
}

/**
 * Salva uma coordenada no cache persistente (IndexedDB com debounce)
 */
export function saveToGeoCache(key: string, coord: CachedCoordinate): void {
  if (typeof window === "undefined") return;
  const cache = getGeoCache();
  cache[key] = coord;
  memoryGeoCache = cache;
  scheduleGeoCacheFlush();
}

/**
 * Geocodifica um endereço único respeitando variantes inteligentes de busca,
 * validação rigorosa de confiança e dispersão anti-sobreposição
 */
export async function geocodeAddress(
  street: string,
  number?: string,
  neighborhood?: string,
  city?: string,
): Promise<CachedCoordinate | null> {
  if (!street || street.trim().length < 3) return null;

  const primaryKey = normalizeGeoKey(city, neighborhood, street, number);
  const cache = await hydrateGeoCache();

  // 1. Verifica cache local
  if (cache[primaryKey]) {
    return cache[primaryKey];
  }

  const parsed = parseAddress(street, number, neighborhood, city);
  const cleanNum = parsed.number || (number || "").trim().replace(/[^0-9]/g, "");
  const cleanNeigh = parsed.neighborhood || (neighborhood || "").trim();
  const cleanCity = parsed.city || (city || "").trim();

  // Gera variantes ordenadas por especificidade:
  // 1. Canônica completa ("Rua Vereador Sebastião Lisboa, 13, ...")
  // 2. Abreviada oficial ("R. Ver. Sebastião Lisboa, 13, ...")
  // 3. Sem títulos ("Rua Sebastião Lisboa, 13, ...")
  // 4. Logradouro amplo ("Rua Vereador Sebastião Lisboa, ...")
  const variants = generateSearchVariants(street, cleanNum, cleanNeigh, cleanCity);

  const googleKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

  // 2. Tentativa com Google Geocoding API (se houver chave configurada)
  if (googleKey) {
    for (const query of variants.slice(0, 2)) {
      try {
        const resp = await fetch(
          `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(query)}&key=${googleKey}`,
        );
        const data = await resp.json();
        if (data.status === "OK" && data.results && data.results.length > 0) {
          const firstResult = data.results[0];
          const matchCheck = computeAddressMatchScore(
            street,
            firstResult.formatted_address,
            cleanNeigh,
            firstResult.formatted_address,
          );

          if (matchCheck.isMatch) {
            const loc = firstResult.geometry.location;
            const isStreetOnly =
              !cleanNum || firstResult.geometry.location_type === "GEOMETRIC_CENTER";
            const numVal = parseInt(cleanNum, 10) || 1;
            const jitter = isStreetOnly ? ((numVal % 20) - 10) * 0.00008 : 0;

            const result: CachedCoordinate = {
              lat: loc.lat + jitter,
              lng: loc.lng + jitter,
              precision: isStreetOnly ? "approximate" : "exact",
              source: "google",
              updatedAt: new Date().toISOString(),
            };
            saveToGeoCache(primaryKey, result);
            return result;
          }
        }
      } catch (err) {
        console.warn("Falha na chamada da Google Geocoding API:", err);
      }
    }
  }

  // 3. Busca Inteligente Nominatim (OpenStreetMap) com variantes em cascata
  for (let vIdx = 0; vIdx < variants.length; vIdx++) {
    const variantQuery = variants[vIdx];
    const isBroadStreetVariant = vIdx === variants.length - 1;

    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(variantQuery)}&limit=3`,
        {
          headers: {
            "Accept-Language": "pt-BR,pt;q=0.9",
          },
        },
      );
      const items = await resp.json();

      if (items && Array.isArray(items) && items.length > 0) {
        // Encontra o melhor candidato que atinja pontuação mínima de confiança (>= 70)
        for (const item of items) {
          const displayName = item.display_name || "";
          const matchCheck = computeAddressMatchScore(street, displayName, cleanNeigh, displayName);

          // Se a similaridade for aceita (score >= 70 e não rejeitado por bairro divergente)
          if (matchCheck.isMatch) {
            const isExact = !isBroadStreetVariant && cleanNum.length > 0;
            const numVal = parseInt(cleanNum, 10) || 1;
            // Se for localização de rua ampla, aplica jitter proporcional ao número predial
            const jitter = !isExact ? ((numVal % 24) - 12) * 0.00008 : 0;

            const result: CachedCoordinate = {
              lat: parseFloat(item.lat) + jitter,
              lng: parseFloat(item.lon) + jitter,
              precision: isExact ? "exact" : "approximate",
              source: isExact ? "nominatim-exact" : "nominatim-street-interpolated",
              updatedAt: new Date().toISOString(),
            };

            saveToGeoCache(primaryKey, result);
            return result;
          }
        }
      }

      // Pequeno atraso entre variantes consecutivas para não sobrecarregar API pública
      if (vIdx < variants.length - 1) {
        await new Promise((res) => setTimeout(res, 500));
      }
    } catch (err) {
      console.warn(`Erro ao consultar Nominatim na variante "${variantQuery}":`, err);
    }
  }

  return null;
}

/**
 * Diagnostica os clientes de uma PON, identificando cobertura geográfica e motivos detalhados de pendência
 */
export function diagnosePonClients(analysis: Analysis, cityName?: string): PonGisDiagnostic {
  const clients = analysis.clients;
  const totalClients = clients.length;
  const effectiveCity = cityName || analysis.name.split("-")[0]?.trim() || "";

  let geolocatedCount = 0;
  let exactMatchesCount = 0;
  let approximateMatchesCount = 0;
  let manualGpsCount = 0;

  const pendingClients: PendingClientGis[] = [];
  const reasonBreakdown = {
    missingAddress: 0,
    notFoundInMap: 0,
    lowConfidence: 0,
    pendingGeocode: 0,
    invalidCoordinates: 0,
  };

  // Mapeia prédios/condomínios (endereços com múltiplos clientes no mesmo número)
  const buildingGroups = detectBuildingGroups(clients);
  const buildingMap = new Map<string, number>();
  buildingGroups.forEach((bg) => {
    buildingMap.set(`${bg.streetNormalized}:::${bg.number}`, bg.clientCount);
  });

  clients.forEach((c) => {
    const hasLat = typeof c.latitude === "number" && !isNaN(c.latitude);
    const hasLng = typeof c.longitude === "number" && !isNaN(c.longitude);

    if (hasLat && hasLng) {
      geolocatedCount++;
      if (c.geoPrecision === "exact") {
        exactMatchesCount++;
      } else if (c.geoPrecision === "manual") {
        manualGpsCount++;
      } else {
        approximateMatchesCount++;
      }
    } else {
      // Cliente Pendente - Diagnostica o motivo do descarte
      const cleanStreet = (c.street || "").trim();
      const cleanNum = (c.number || "").trim().replace(/[^0-9]/g, "");
      const cleanNeigh = (c.neighborhood || "").trim();

      let reasonCode: PendingReasonCode = "PENDING_GEOCODE";
      let reasonDescription = "Aguardando geocodificação inicial pelo motor GIS.";

      if (!cleanStreet || cleanStreet.length < 3) {
        reasonCode = "MISSING_ADDRESS";
        reasonDescription =
          "Logradouro não informado ou incompleto no cadastro comercial (Topsapp).";
        reasonBreakdown.missingAddress++;
      } else if (
        (c.latitude !== undefined && isNaN(c.latitude)) ||
        (c.longitude !== undefined && isNaN(c.longitude))
      ) {
        reasonCode = "INVALID_COORDINATES";
        reasonDescription = "Coordenadas corrompidas ou formato não numérico.";
        reasonBreakdown.invalidCoordinates++;
      } else {
        // Checa se já houve tentativa anterior registrada no cache
        const key = normalizeGeoKey(effectiveCity, cleanNeigh, cleanStreet, cleanNum);
        const cache = getGeoCache();
        if (cache[key] === null) {
          reasonCode = "NOT_FOUND_IN_MAP";
          reasonDescription =
            "Logradouro ou numeração não localizados nas bases cartográficas (OSM/Google).";
          reasonBreakdown.notFoundInMap++;
        } else {
          reasonCode = "PENDING_GEOCODE";
          reasonDescription =
            "Pendente de geocodificação ou aguardando correspondência cartográfica.";
          reasonBreakdown.pendingGeocode++;
        }
      }

      const parsed = parseAddress(cleanStreet, cleanNum, cleanNeigh, effectiveCity);
      const streetNorm = getCanonicalStreetKey(cleanStreet);
      const bKey = `${streetNorm}:::${cleanNum}`;
      const buildingCount = cleanNum ? buildingMap.get(bKey) : undefined;

      const suggestedVariants = generateSearchVariants(
        cleanStreet,
        cleanNum,
        cleanNeigh,
        effectiveCity,
      );

      pendingClients.push({
        clientId: c.id,
        client: c,
        originalAddress: [
          c.street,
          c.number ? `Nº ${c.number}` : "",
          c.neighborhood ? `(${c.neighborhood})` : "",
        ]
          .filter(Boolean)
          .join(" "),
        normalizedStreet: parsed.normalizedStreet,
        number: cleanNum || undefined,
        neighborhood: cleanNeigh || undefined,
        reasonCode,
        reasonDescription,
        suggestedVariants,
        isLikelyBuilding: buildingCount !== undefined && buildingCount > 1,
        buildingGroupCount: buildingCount,
      });
    }
  });

  const pendingCount = totalClients - geolocatedCount;
  const coveragePercent = totalClients > 0 ? Math.round((geolocatedCount / totalClients) * 100) : 0;

  return {
    totalClients,
    geolocatedCount,
    pendingCount,
    coveragePercent,
    exactMatchesCount,
    approximateMatchesCount,
    manualGpsCount,
    pendingClients,
    buildingGroups,
    reasonBreakdown,
  };
}

/**
 * Geocodifica um único cliente sob demanda e persiste no banco
 */
export async function geocodeSingleClient(
  analysis: Analysis,
  clientId: string,
  cityName?: string,
): Promise<{ updatedAnalysis: Analysis; success: boolean; message: string }> {
  const clientIndex = analysis.clients.findIndex((c) => c.id === clientId);
  if (clientIndex === -1) {
    return {
      updatedAnalysis: analysis,
      success: false,
      message: "Cliente não encontrado na análise.",
    };
  }

  const client = analysis.clients[clientIndex];
  const city = cityName || analysis.name.split("-")[0]?.trim() || "";

  if (!client.street || client.street.trim().length < 3) {
    return {
      updatedAnalysis: analysis,
      success: false,
      message: "Endereço em branco ou inválido no cadastro comercial.",
    };
  }

  try {
    const coord = await geocodeAddress(client.street, client.number, client.neighborhood, city);
    if (!coord) {
      return {
        updatedAnalysis: analysis,
        success: false,
        message: "Não foi possível localizar o endereço nas bases cartográficas.",
      };
    }

    const updatedClients = [...analysis.clients];
    updatedClients[clientIndex] = {
      ...client,
      latitude: coord.lat,
      longitude: coord.lng,
      geoPrecision: coord.precision,
      geoUpdatedAt: coord.updatedAt,
    };

    const updatedAnalysis: Analysis = {
      ...analysis,
      clients: updatedClients,
    };

    await saveAnalysisToDb(updatedAnalysis);

    return {
      updatedAnalysis,
      success: true,
      message: `Cliente geolocalizado com sucesso (${coord.precision === "exact" ? "precisão exata" : "aproximado na via"})!`,
    };
  } catch (err) {
    return {
      updatedAnalysis: analysis,
      success: false,
      message: `Erro na geocodificação: ${err instanceof Error ? err.message : "Falha desconhecida"}`,
    };
  }
}

/**
 * Processador em lote (Batch Geocoder) para geolocalizar clientes pendentes de uma análise
 */
export async function batchGeocodeAnalysis(
  analysis: Analysis,
  cityName?: string,
  onProgress?: (progress: GeocodingProgress) => void,
): Promise<Analysis> {
  const clients = [...analysis.clients];
  const pendingIndices: number[] = [];

  // Identifica clientes sem coordenadas válidas
  clients.forEach((c, idx) => {
    if (
      typeof c.latitude !== "number" ||
      typeof c.longitude !== "number" ||
      isNaN(c.latitude) ||
      isNaN(c.longitude)
    ) {
      pendingIndices.push(idx);
    }
  });

  const total = pendingIndices.length;
  if (total === 0) {
    if (onProgress) {
      onProgress({ isRunning: false, total: 0, current: 0, success: 0, failed: 0 });
    }
    return analysis;
  }

  let success = 0;
  let failed = 0;

  for (let i = 0; i < pendingIndices.length; i++) {
    const idx = pendingIndices[i];
    const client = clients[idx];
    const city = cityName || analysis.name.split("-")[0]?.trim() || "";

    if (onProgress) {
      onProgress({
        isRunning: true,
        total,
        current: i + 1,
        success,
        failed,
        lastAddress: `${client.street}, ${client.number || "S/N"}`,
      });
    }

    try {
      const coord = await geocodeAddress(client.street, client.number, client.neighborhood, city);
      if (coord) {
        clients[idx] = {
          ...client,
          latitude: coord.lat,
          longitude: coord.lng,
          geoPrecision: coord.precision,
          geoUpdatedAt: coord.updatedAt,
        };
        success++;
      } else {
        failed++;
      }
    } catch {
      failed++;
    }

    // Rate limiting para respeitar a política de uso do Nominatim
    await new Promise((res) => setTimeout(res, 1100));
  }

  const updatedAnalysis: Analysis = {
    ...analysis,
    clients,
  };

  // Salva no banco e localmente. Sem sessão autenticada, `saveAnalysisToDb`
  // recusa a escrita e devolve false — a alteração fica apenas no aparelho.
  await saveAnalysisToDb(updatedAnalysis);

  if (onProgress) {
    onProgress({
      isRunning: false,
      total,
      current: total,
      success,
      failed,
    });
  }

  return updatedAnalysis;
}

/**
 * Salva a coordenada exata obtida do GPS do técnico para um cliente específico
 */
export async function setClientManualGps(
  analysis: Analysis,
  clientId: string,
  lat: number,
  lng: number,
  cityName?: string,
): Promise<Analysis> {
  const updatedClients = analysis.clients.map((c) => {
    if (c.id === clientId) {
      const key = normalizeGeoKey(cityName, c.neighborhood, c.street, c.number);
      const cached: CachedCoordinate = {
        lat,
        lng,
        precision: "manual",
        source: "technician-gps",
        updatedAt: new Date().toISOString(),
      };
      saveToGeoCache(key, cached);

      return {
        ...c,
        latitude: lat,
        longitude: lng,
        geoPrecision: "manual" as const,
        geoUpdatedAt: cached.updatedAt,
      };
    }
    return c;
  });

  const updatedAnalysis: Analysis = {
    ...analysis,
    clients: updatedClients,
  };

  await saveAnalysisToDb(updatedAnalysis);
  return updatedAnalysis;
}
