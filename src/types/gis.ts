import type { ClientData, OnuStatus } from "./olt";

export type SignalCategory =
  | "EXCELLENT"
  | "NORMAL"
  | "WARNING"
  | "CRITICAL"
  | "OVERLOAD"
  | "LOS"
  | "UNKNOWN";

export type MapTileLayerType =
  | "google-streets"
  | "google-hybrid"
  | "osm"
  | "carto-dark"
  | "carto-light";

export type StreetGeometryStatus = "idle" | "loading" | "found" | "not_found";

export interface GeoClient {
  client: ClientData;
  latitude: number;
  longitude: number;
  signalCategory: SignalCategory;
  rxPower: number;
  isOffline: boolean;
  isCritical: boolean;
  isWarning: boolean;
  isNormal: boolean;
  addressLabel: string;
}

export interface MapFilterState {
  searchQuery: string;
  selectedCity: string;
  selectedNeighborhood: string;
  selectedStreet: string;
  selectedCto: string;
  statusFilter: "ALL" | OnuStatus;
  signalFilter: "ALL" | SignalCategory;
  showOnlyGeolocated: boolean;
}

export interface StreetGeometryData {
  street: string;
  neighborhood?: string;
  city?: string;
  status: StreetGeometryStatus;
  // Lista de segmentos viários contínuos [lat, lng][].
  // Permite suportar vias curvas, bifurcações e trechos divididos sem linhas retas transversais.
  segments: [number, number][][];
  source?: "osm-way" | "osrm-route";
  errorMessage?: string;
  cachedAt?: string;
}

export type StreetHealthStatus = "CRITICAL" | "WARNING" | "GOOD" | "UNKNOWN";

export interface StreetGisSummary {
  street: string;
  neighborhood: string;
  totalClients: number;
  geolocatedClients: number;
  onlineCount: number;
  offlineCount: number;
  criticalCount: number;
  warningCount: number;
  biasAnomalyCount: number;
  avgRx: number;
  healthStatus: StreetHealthStatus;
  statusBadgeLabel: string;
  clientCoordinates: [number, number][]; // Coordenadas pontuais dos clientes para cálculo de bounds
  coordinates?: [number, number][]; // Legado
  geometry?: StreetGeometryData; // Geometria real da malha viária
}

export interface OutageCluster {
  id: string;
  label: string; // ex: "Rua Vereador Sebastião Lisboa"
  street: string;
  neighborhood?: string;
  offlineCount: number;
  totalInGroup: number;
  percentageOffline: number;
  sharedPon?: { olt: string; slot: number; pon: number };
  sharedCto?: string;
  clients: ClientData[];
  centerLat: number;
  centerLng: number;
}

export interface GeocodingProgress {
  isRunning: boolean;
  total: number;
  current: number;
  success: number;
  failed: number;
  lastAddress?: string;
}

export interface CachedCoordinate {
  lat: number;
  lng: number;
  precision: "exact" | "street" | "approximate" | "manual";
  source: string;
  updatedAt: string;
}

export type PendingReasonCode =
  | "MISSING_ADDRESS"
  | "NOT_FOUND_IN_MAP"
  | "LOW_CONFIDENCE"
  | "PENDING_GEOCODE"
  | "INVALID_COORDINATES";

export interface PendingClientGis {
  clientId: string;
  client: ClientData;
  originalAddress: string;
  normalizedStreet: string;
  number?: string;
  neighborhood?: string;
  reasonCode: PendingReasonCode;
  reasonDescription: string;
  confidenceScore?: number;
  suggestedVariants: string[];
  isLikelyBuilding?: boolean;
  buildingGroupCount?: number;
}

export interface BuildingGroupInfo {
  streetNormalized: string;
  number: string;
  clientCount: number;
  clients: ClientData[];
}

export interface PonGisDiagnostic {
  totalClients: number;
  geolocatedCount: number;
  pendingCount: number;
  coveragePercent: number;
  exactMatchesCount: number;
  approximateMatchesCount: number;
  manualGpsCount: number;
  pendingClients: PendingClientGis[];
  buildingGroups: BuildingGroupInfo[];
  reasonBreakdown: {
    missingAddress: number;
    notFoundInMap: number;
    lowConfidence: number;
    pendingGeocode: number;
    invalidCoordinates: number;
  };
}
