export type OnuStatus = "ON LINE" | "DYINGGASP" | "LINK LOSS" | "OFF LINE" | "UNKNOWN";

export interface TopsappRecord {
  date: string;
  serviceCode: string;
  clientName: string;
  ppoe: string;
  street: string;
  number: string;
  neighborhood: string;
  reference: string;
  rxMedia: number;
  txMedia: number;
  rxPower: number;
  txPower: number;
  slot?: number;
  pon?: number;
}

export interface Unm2000Record {
  status: OnuStatus;
  ppoe: string;
  model: string;
  slot: number;
  pon: number;
  onuNumber: number;
  mac: string;
  serial: string;
  distance?: number;
}

export interface TelemetryRecord {
  onuNumber: number;
  onuState: number;
  oltReceivePower: number;
  opticalModuleType: number;
  temperature: number;
  voltage: number;
  biasCurrent: number;
  onuTxPower: number;
  onuRxPower: number;
  distance?: number;
  capturedAt?: string;
}

export interface PpoeMatch {
  topsappPpoe: string;
  unmPpoe: string;
  similarity: number;
  autoLinked: boolean;
  wasAdjusted: boolean;
}

export type Tier = "S" | "A" | "B" | "C" | "D";

export interface Diagnostic {
  type: "info" | "warning" | "error";
  message: string;
  description: string;
}

export interface ClientData {
  id: string;
  // TOPSAPP
  clientName: string;
  street: string;
  number: string;
  neighborhood: string;
  reference: string;
  serviceCode: string;
  signalHistory: string;
  // UNM2000
  ppoe: string;
  status: OnuStatus;
  onuNumber: number;
  mac: string;
  onuModel: string;
  serial: string;
  // Telemetria
  oltReceivePower: number;
  temperature: number;
  voltage: number;
  biasCurrent: number;
  onuTxPower: number;
  onuRxPower: number;
  distance?: number; // Distância óptica em metros calculada pela OLT
  // Meta
  ppoeMatch?: PpoeMatch;
  score: number;
  tier?: Tier;
  diagnostics?: Diagnostic[];
  telemetryHistory: TelemetryRecord[];
  manuallyEditedFields?: string[];
  oltInfo?: { name: string; slot: number; pon: number };
  // Geolocalização & GIS
  latitude?: number;
  longitude?: number;
  geoPrecision?: "exact" | "street" | "approximate" | "manual";
  geoUpdatedAt?: string;
  cto?: string;
  ctoPort?: number;
}

export interface City {
  id: string;
  name: string;
  pops: Pop[];
}

export interface Pop {
  id: string;
  name: string;
  olts: Olt[];
}

export interface Olt {
  id: string;
  name: string;
  boards: Board[];
}

export interface Board {
  id: string;
  slot: number;
  ports: Port[];
}

export interface Port {
  id: string;
  portNumber: number;
  analysisId?: string; // Links to the analysis data
}

export interface Analysis {
  id: string;
  name: string;
  oltName: string;
  slot: number;
  pon: number;
  createdAt: string;
  clients: ClientData[];
  topsappUploadedAt?: string;
  unmUploadedAt?: string;
  telemetryUploadedAt?: string;
  // Location info for navigation
  cityId?: string;
  popId?: string;
  oltId?: string;
  boardId?: string;
  portId?: string;
  /**
   * Versão do registro no servidor (concorrência otimista).
   * Ausente até o primeiro save; atualizada pela RPC de escrita.
   */
  version?: number;
}

// --- Solicitações de atualização de telemetria ------------------------------

/** Pedido do técnico de estrutura para o callcenter atualizar uma PON */
export type UpdateRequestStatus = "pending" | "done" | "cancelled";

export interface UpdateRequest {
  id: string;
  analysisId: string;
  /** Rótulo exibido: "Cidade · OLT · PON N" */
  ponLabel: string;
  cityName?: string;
  oltName?: string;
  pon?: number;
  slot?: number;
  /** Rua em foco quando o pedido nasce da visão de ruas (opcional) */
  streetFocus?: string;
  note?: string;
  status: UpdateRequestStatus;
  requestedBy: string;
  requestedAt: string;
  completedAt?: string;
  completedBy?: string;
}

// --- Grupos de Trabalho -----------------------------------------------------

/** Referencia a uma PON especifica dentro de um grupo de trabalho */
export interface WorkGroupPonRef {
  analysisId: string;
  oltName: string;
  slot: number;
  pon: number;
  /** Identificador de porta na hierarquia (opcional) */
  portId?: string;
}

/** Modo de visualizacao do grupo: "combined" = tudo junto, "separate" = card por PON */
export type WorkGroupViewMode = "combined" | "separate";

/** Grupo de trabalho colaborativo entre Call Center e Tecnico */
export interface WorkGroup {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  /** PONs selecionadas para este grupo */
  ponRefs: WorkGroupPonRef[];
  createdBy?: "callcenter" | "tecnico";
  status: "active" | "archived";
  /** Ultimo modo de visualizacao selecionado pelo usuario */
  viewMode?: WorkGroupViewMode;
}
