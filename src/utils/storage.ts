import { get, set } from "idb-keyval";
import type { Analysis, City, WorkGroup, UpdateRequest } from "@/types/olt";

const KEY_ANALYSES = "olt-analyses";
const KEY_ANALYSES_PUBLIC = "olt-analyses-public";
const KEY_CITIES = "olt-hierarchy-cities";

function readLocalStorage<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function loadAnalyses(): Analysis[] {
  return readLocalStorage<Analysis[]>(KEY_ANALYSES, []);
}

export function saveAnalyses(list: Analysis[]) {
  if (typeof window === "undefined") return;
  void set(KEY_ANALYSES, list).catch((err) => {
    console.warn("Falha ao gravar análises no IndexedDB:", err);
  });
}

export function loadHierarchy(): City[] {
  return readLocalStorage<City[]>(KEY_CITIES, []);
}

export function saveHierarchy(cities: City[]) {
  if (typeof window === "undefined") return;
  void set(KEY_CITIES, cities).catch((err) => {
    console.warn("Falha ao gravar hierarquia no IndexedDB:", err);
  });
}

/**
 * Carrega análises do IndexedDB, migrando automaticamente dados legados do localStorage.
 */
export async function loadAnalysesAsync(): Promise<Analysis[]> {
  if (typeof window === "undefined") return [];
  try {
    const fromIdb = await get<Analysis[]>(KEY_ANALYSES);
    if (Array.isArray(fromIdb)) {
      return fromIdb;
    }
    const legacy = loadAnalyses();
    if (legacy.length > 0) {
      await set(KEY_ANALYSES, legacy);
      localStorage.removeItem(KEY_ANALYSES);
    }
    return legacy;
  } catch (err) {
    console.warn("Erro ao ler análises do IndexedDB, usando fallback:", err);
    return loadAnalyses();
  }
}

export async function saveAnalysesAsync(list: Analysis[]): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    await set(KEY_ANALYSES, list);
  } catch (err) {
    console.warn("Erro ao salvar análises no IndexedDB:", err);
  }
}

/**
 * Cache do modo anônimo ("somente diagnóstico").
 *
 * Mantido em chave separada de propósito: no mesmo aparelho, o técnico sem login
 * e o Call Center autenticado precisam de caches distintos. Sem isso, a carga
 * anônima (sem dados pessoais) sobrescreveria os dados completos carregados pelo
 * Call Center, e vice-versa.
 */
export async function loadPublicAnalysesAsync(): Promise<Analysis[]> {
  if (typeof window === "undefined") return [];
  try {
    const fromIdb = await get<Analysis[]>(KEY_ANALYSES_PUBLIC);
    return Array.isArray(fromIdb) ? fromIdb : [];
  } catch (err) {
    console.warn("Erro ao ler o cache público de análises:", err);
    return [];
  }
}

export async function savePublicAnalysesAsync(list: Analysis[]): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    await set(KEY_ANALYSES_PUBLIC, list);
  } catch (err) {
    console.warn("Erro ao salvar o cache público de análises:", err);
  }
}

/**
 * Carrega hierarquia do IndexedDB, migrando automaticamente dados legados do localStorage.
 */
export async function loadHierarchyAsync(): Promise<City[]> {
  if (typeof window === "undefined") return [];
  try {
    const fromIdb = await get<City[]>(KEY_CITIES);
    if (Array.isArray(fromIdb)) {
      return fromIdb;
    }
    const legacy = loadHierarchy();
    if (legacy.length > 0) {
      await set(KEY_CITIES, legacy);
      localStorage.removeItem(KEY_CITIES);
    }
    return legacy;
  } catch (err) {
    console.warn("Erro ao ler hierarquia do IndexedDB, usando fallback:", err);
    return loadHierarchy();
  }
}

export async function saveHierarchyAsync(cities: City[]): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    await set(KEY_CITIES, cities);
  } catch (err) {
    console.warn("Erro ao salvar hierarquia no IndexedDB:", err);
  }
}

// ---- WorkGroups -------------------------------------------------------------
const KEY_WORK_GROUPS = "noc-work-groups";

export function loadWorkGroups(): WorkGroup[] {
  return readLocalStorage<WorkGroup[]>(KEY_WORK_GROUPS, []);
}

export function saveWorkGroups(list: WorkGroup[]): void {
  if (typeof window === "undefined") return;
  void set(KEY_WORK_GROUPS, list).catch((err) => {
    console.warn("Falha ao gravar grupos de trabalho no IndexedDB:", err);
  });
  try {
    localStorage.setItem(KEY_WORK_GROUPS, JSON.stringify(list));
  } catch {
    // quota exceeded - silently ignore
  }
}

export async function loadWorkGroupsAsync(): Promise<WorkGroup[]> {
  if (typeof window === "undefined") return [];
  try {
    const fromIdb = await get<WorkGroup[]>(KEY_WORK_GROUPS);
    if (Array.isArray(fromIdb)) return fromIdb;
    return loadWorkGroups();
  } catch {
    return loadWorkGroups();
  }
}

export async function saveWorkGroupsAsync(list: WorkGroup[]): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    await set(KEY_WORK_GROUPS, list);
  } catch (err) {
    console.warn("Erro ao salvar grupos de trabalho no IndexedDB:", err);
  }
}

// ---- UpdateRequests ---------------------------------------------------------
const KEY_UPDATE_REQUESTS = "noc-update-requests";

export function loadUpdateRequests(): UpdateRequest[] {
  return readLocalStorage<UpdateRequest[]>(KEY_UPDATE_REQUESTS, []);
}

export function saveUpdateRequests(list: UpdateRequest[]): void {
  if (typeof window === "undefined") return;
  void set(KEY_UPDATE_REQUESTS, list).catch((err) => {
    console.warn("Falha ao gravar pedidos de atualização no IndexedDB:", err);
  });
  try {
    localStorage.setItem(KEY_UPDATE_REQUESTS, JSON.stringify(list));
  } catch {
    // quota exceeded
  }
}

export async function loadUpdateRequestsAsync(): Promise<UpdateRequest[]> {
  if (typeof window === "undefined") return [];
  try {
    const fromIdb = await get<UpdateRequest[]>(KEY_UPDATE_REQUESTS);
    if (Array.isArray(fromIdb)) return fromIdb;
    return loadUpdateRequests();
  } catch {
    return loadUpdateRequests();
  }
}

export async function saveUpdateRequestsAsync(list: UpdateRequest[]): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    await set(KEY_UPDATE_REQUESTS, list);
  } catch (err) {
    console.warn("Erro ao salvar pedidos de atualização no IndexedDB:", err);
  }
}

