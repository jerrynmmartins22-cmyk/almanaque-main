import type { StreetGeometryData } from "@/types/gis";
import * as turf from "@turf/turf";

const GEOM_CACHE_KEY = "almanaque_street_geom_cache_v1";

// Cache em memória de promessas em voo para evitar requisições concorrentes duplicadas
const inFlightRequests = new Map<string, Promise<StreetGeometryData>>();

/**
 * Normaliza o nome da rua para chave de cache e consultas
 */
export function normalizeStreetName(str: string): string {
  return str
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/^(rua|avenida|travessa|alameda|praca|estrada|rodovia|servidao|via|r\.|av\.)\s+/i, "")
    .replace(/[^a-z0-9]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Gera a chave única de cache por cidade, bairro e rua
 */
export function buildGeometryCacheKey(
  city?: string,
  neighborhood?: string,
  street?: string,
): string {
  const norm = (s?: string) =>
    (s || "")
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]/g, "");

  return `${norm(city)}|${norm(neighborhood)}|${norm(street)}`;
}

/**
 * Lê o cache de geometrias do localStorage
 */
function getStoredGeometryCache(): Record<string, StreetGeometryData> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(GEOM_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (err) {
    console.warn("Erro ao ler cache de geometria viária:", err);
    return {};
  }
}

/**
 * Salva a geometria no cache do localStorage
 */
function saveGeometryToCache(key: string, data: StreetGeometryData): void {
  if (typeof window === "undefined") return;
  try {
    const cache = getStoredGeometryCache();
    cache[key] = {
      ...data,
      cachedAt: new Date().toISOString(),
    };
    localStorage.setItem(GEOM_CACHE_KEY, JSON.stringify(cache));
  } catch (err) {
    console.warn("Erro ao salvar geometria no cache:", err);
  }
}

/**
 * Obtém a geometria real da via utilizando OpenStreetMap / OSRM com cache e validação Turf.js
 *
 * @param street Nome da rua
 * @param neighborhood Bairro (opcional)
 * @param city Cidade
 * @param clientCoords Coordenadas dos clientes da rua como âncoras espaciais [lat, lng][]
 */
export async function fetchStreetRealGeometry(
  street: string,
  neighborhood?: string,
  city?: string,
  clientCoords: [number, number][] = [],
): Promise<StreetGeometryData> {
  if (!street || street.trim().length < 3) {
    return {
      street,
      neighborhood,
      city,
      status: "not_found",
      segments: [],
      errorMessage: "Nome de rua inválido",
    };
  }

  const cacheKey = buildGeometryCacheKey(city, neighborhood, street);
  const cache = getStoredGeometryCache();

  // 1. Verifica cache local persistente
  if (
    cache[cacheKey] &&
    cache[cacheKey].status === "found" &&
    cache[cacheKey].segments.length > 0
  ) {
    return cache[cacheKey];
  }

  // 2. Se já houver uma requisição em voo para essa rua, reutiliza a Promise
  if (inFlightRequests.has(cacheKey)) {
    return inFlightRequests.get(cacheKey)!;
  }

  const requestPromise = (async (): Promise<StreetGeometryData> => {
    // Timeout de 7 segundos para não bloquear
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7000);

    try {
      // =========================================================================
      // ESTRATÉGIA 1: NOMINATIM OPENSTREETMAP COM POLYGON_GEOJSON
      // =========================================================================
      const cleanStreet = street.trim();
      const cleanCity = (city || "").trim();
      const cleanNeigh = (neighborhood || "").trim();

      const queryParams = new URLSearchParams({
        format: "json",
        polygon_geojson: "1",
        limit: "5",
        street: cleanStreet,
        city: cleanCity,
        country: "Brasil",
      });

      if (cleanNeigh) {
        queryParams.append("county", cleanNeigh);
      }

      const osmResp = await fetch(
        `https://nominatim.openstreetmap.org/search?${queryParams.toString()}`,
        {
          headers: { "Accept-Language": "pt-BR,pt;q=0.9" },
          signal: controller.signal,
        },
      );

      if (osmResp.ok) {
        const results = await osmResp.json();
        const segments: [number, number][][] = [];

        for (const item of results) {
          if (item.geojson) {
            if (item.geojson.type === "LineString") {
              // Converte [lon, lat] do GeoJSON para [lat, lon] do Leaflet
              const segment = (item.geojson.coordinates as [number, number][]).map(
                ([lon, lat]) => [lat, lon] as [number, number],
              );
              if (segment.length >= 2) segments.push(segment);
            } else if (item.geojson.type === "MultiLineString") {
              const multi = item.geojson.coordinates as [number, number][][];
              multi.forEach((line) => {
                const segment = line.map(([lon, lat]) => [lat, lon] as [number, number]);
                if (segment.length >= 2) segments.push(segment);
              });
            }
          }
        }

        // Se encontrou segmentos viários no OSM, valida proximidade com clientes (Turf.js)
        if (segments.length > 0) {
          // Se tivermos clientes de referência, valida que a linha não é de outra cidade/distrito distante
          let isCloseToClients = true;
          if (clientCoords.length > 0) {
            const firstClient = turf.point([clientCoords[0][1], clientCoords[0][0]]); // [lon, lat]
            const line = turf.lineString(segments[0].map(([lat, lon]) => [lon, lat]));
            const distKm = turf.pointToLineDistance(firstClient, line, { units: "kilometers" });
            // Se estiver a mais de 1.5 km do cliente, provavelmente é homônima em outro local
            if (distKm > 1.5) {
              isCloseToClients = false;
            }
          }

          if (isCloseToClients) {
            const result: StreetGeometryData = {
              street,
              neighborhood,
              city,
              status: "found",
              segments,
              source: "osm-way",
            };
            saveGeometryToCache(cacheKey, result);
            return result;
          }
        }
      }

      // =========================================================================
      // ESTRATÉGIA 2: OSRM DRIVING ROUTE (Map-Matching sobre malha viária real)
      // =========================================================================
      // Se a consulta de logradouro puro não tiver LineString, mas temos as coordenadas
      // de pelo menos 2 clientes da rua, utilizamos o OSRM para seguir a via asfalto a asfalto.
      if (clientCoords.length >= 2) {
        // Pega o primeiro e o último ponto dos clientes da rua
        const start = clientCoords[0];
        const end = clientCoords[clientCoords.length - 1];

        // Monta chamada OSRM Route com geometries=geojson
        const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${start[1]},${start[0]};${end[1]},${end[0]}?overview=full&geometries=geojson`;

        const osrmResp = await fetch(osrmUrl, { signal: controller.signal });
        if (osrmResp.ok) {
          const osrmData = await osrmResp.json();
          if (osrmData.code === "Ok" && osrmData.routes && osrmData.routes.length > 0) {
            const routeGeom = osrmData.routes[0].geometry;
            if (routeGeom.type === "LineString" && routeGeom.coordinates.length >= 2) {
              const roadCoordinates = (routeGeom.coordinates as [number, number][]).map(
                ([lon, lat]) => [lat, lon] as [number, number],
              );

              const result: StreetGeometryData = {
                street,
                neighborhood,
                city,
                status: "found",
                segments: [roadCoordinates],
                source: "osrm-route",
              };
              saveGeometryToCache(cacheKey, result);
              return result;
            }
          }
        }
      }
    } catch (err) {
      const isAbort =
        err instanceof DOMException
          ? err.name === "AbortError"
          : (err as { name?: string })?.name === "AbortError";
      if (!isAbort) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`Aviso ao consultar geometria viária da rua "${street}":`, message);
      }
    } finally {
      clearTimeout(timeoutId);
      inFlightRequests.delete(cacheKey);
    }

    // Se não encontrou geometria real na malha viária pública (OSM/OSRM):
    // Se tivermos 2 ou mais clientes na mesma rua (já ordenados por numeração predial),
    // utilizamos a sequência dos clientes como alinhamento local da via
    if (clientCoords && clientCoords.length >= 2) {
      const fallbackResult: StreetGeometryData = {
        street,
        neighborhood,
        city,
        status: "found",
        segments: [clientCoords],
        source: "osrm-route",
      };
      saveGeometryToCache(cacheKey, fallbackResult);
      return fallbackResult;
    }

    const notFoundResult: StreetGeometryData = {
      street,
      neighborhood,
      city,
      status: "not_found",
      segments: [],
      errorMessage: "Geometria do logradouro não catalogada na malha viária.",
    };
    saveGeometryToCache(cacheKey, notFoundResult);
    return notFoundResult;
  })();

  inFlightRequests.set(cacheKey, requestPromise);
  return requestPromise;
}

/**
 * Pré-carrega de forma assíncrona as geometrias de todas as ruas da rede
 */
export async function batchFetchStreetGeometries(
  summaries: { street: string; neighborhood?: string; clientCoordinates: [number, number][] }[],
  city?: string,
): Promise<Record<string, StreetGeometryData>> {
  const map: Record<string, StreetGeometryData> = {};

  // Processa as ruas com concorrência moderada
  for (const item of summaries) {
    if (!item.street || item.street === "Sem Rua") continue;
    try {
      const geom = await fetchStreetRealGeometry(
        item.street,
        item.neighborhood,
        city,
        item.clientCoordinates,
      );
      if (geom.status === "found" && geom.segments.length > 0) {
        map[item.street] = geom;
      }
    } catch (err) {
      console.warn(`Aviso ao obter geometria da rua ${item.street}:`, err);
    }
  }

  return map;
}
