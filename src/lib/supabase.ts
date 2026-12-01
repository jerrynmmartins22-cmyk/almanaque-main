import { createClient, SupabaseClient } from "@supabase/supabase-js";

const STORAGE_URL_KEY = "supabase_project_url";
const STORAGE_ANON_KEY = "supabase_anon_key";

const PUBLISHABLE_KEY_VARS = [
  "VITE_SUPABASE_ANON_KEY",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
  "VITE_SUPABASE_KEY",
] as const;

function isForbiddenSecretKey(key: string): boolean {
  const normalized = key.trim().toLowerCase();
  // sb_secret_ e o prefixo novo da chave secreta; cobre tambem truncamento parcial.
  return (
    normalized.startsWith("sb_secret_") ||
    normalized.includes("service_role") ||
    normalized.includes("secret")
  );
}

/** Chave publica do Supabase, aceitando o nome novo e o legado. */
function readPublishableKeyFromEnv(): string {
  for (const name of PUBLISHABLE_KEY_VARS) {
    const value = (import.meta.env[name] || "").trim();
    if (value) return value;
  }
  return "";
}

function isValidHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function getStoredSupabaseConfig(): { url: string; anonKey: string } {
  const rawEnvUrl = (import.meta.env.VITE_SUPABASE_URL || "").trim();
  const envUrl = isValidHttpsUrl(rawEnvUrl) ? rawEnvUrl : "";

  let envKey = readPublishableKeyFromEnv();
  // Chaves de serviço/backend são proibidas no navegador. Sem chave pública,
  // o app segue apenas com o cache local — nunca cai em modo "coneccao parcial".
  if (isForbiddenSecretKey(envKey)) {
    console.warn("Chave secreta de Supabase ignorada no client-side.");
    envKey = "";
  }

  if (typeof window === "undefined") {
    return { url: envUrl, anonKey: envKey };
  }

  const rawLocalUrl = (localStorage.getItem(STORAGE_URL_KEY) || "").trim();
  const localUrl = isValidHttpsUrl(rawLocalUrl) ? rawLocalUrl : "";

  let localKey = (localStorage.getItem(STORAGE_ANON_KEY) || "").trim();
  if (isForbiddenSecretKey(localKey)) {
    localStorage.removeItem(STORAGE_ANON_KEY);
    localKey = "";
  }

  return {
    url: localUrl || envUrl,
    anonKey: localKey || envKey,
  };
}

export function saveStoredSupabaseConfig(url: string, anonKey: string) {
  if (typeof window === "undefined") return;
  const trimmedUrl = url.trim();
  const trimmedKey = anonKey.trim();

  if (!isValidHttpsUrl(trimmedUrl)) {
    throw new Error("A URL do Supabase deve ser um endereço HTTPS válido.");
  }
  if (isForbiddenSecretKey(trimmedKey)) {
    throw new Error(
      "Chaves secretas (sb_secret_ / service_role) não podem ser salvas no navegador.",
    );
  }

  localStorage.setItem(STORAGE_URL_KEY, trimmedUrl);
  localStorage.setItem(STORAGE_ANON_KEY, trimmedKey);
  // Invalidate client instance
  clientInstance = null;
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getStoredSupabaseConfig();
  return Boolean(url && anonKey && isValidHttpsUrl(url));
}

export type SupabaseConfigProblem = "missing" | "invalid-url" | "secret-key";

/**
 * Explica por que a nuvem não está configurada, para a interface avisar o usuário
 * em vez de cair silenciosamente no modo local.
 */
export function getSupabaseConfigProblem(): SupabaseConfigProblem | null {
  const { url, anonKey } = getStoredSupabaseConfig();
  if (url && anonKey && isValidHttpsUrl(url)) return null;

  const rawEnvKey = readPublishableKeyFromEnv();
  const rawLocalKey =
    typeof window !== "undefined" ? (localStorage.getItem(STORAGE_ANON_KEY) || "").trim() : "";

  if (isForbiddenSecretKey(rawEnvKey) || isForbiddenSecretKey(rawLocalKey)) {
    return "secret-key";
  }

  const rawEnvUrl = (import.meta.env.VITE_SUPABASE_URL || "").trim();
  const rawLocalUrl =
    typeof window !== "undefined" ? (localStorage.getItem(STORAGE_URL_KEY) || "").trim() : "";

  if (
    (rawEnvUrl && !isValidHttpsUrl(rawEnvUrl)) ||
    (rawLocalUrl && !isValidHttpsUrl(rawLocalUrl))
  ) {
    return "invalid-url";
  }

  return "missing";
}

let clientInstance: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (clientInstance) return clientInstance;

  const { url, anonKey } = getStoredSupabaseConfig();
  if (!url || !anonKey || !url.startsWith("https://")) {
    return null;
  }

  try {
    clientInstance = createClient(url, anonKey, {
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
    return clientInstance;
  } catch (err) {
    console.error("Falha ao inicializar Supabase client:", err);
    return null;
  }
}
