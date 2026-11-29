import { createClient, SupabaseClient } from "@supabase/supabase-js";

const STORAGE_URL_KEY = "supabase_project_url";
const STORAGE_ANON_KEY = "supabase_anon_key";

// Credenciais padrão do Supabase para garantir funcionamento imediato
const DEFAULT_SUPABASE_URL = "https://aumgnjecokpwunwpxwox.supabase.co";
const DEFAULT_SUPABASE_ANON_KEY = "sb_publishable_ixGXGcnacOrbQdQ_TaNizg_WYNnbjBO";

export function getStoredSupabaseConfig(): { url: string; anonKey: string } {
  const envUrl = import.meta.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL;
  let envKey = import.meta.env.VITE_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;

  // Chaves que começam com sb_secret_ são chaves de serviço/backend e são proibidas no navegador
  if (envKey.startsWith("sb_secret_")) {
    envKey = DEFAULT_SUPABASE_ANON_KEY;
  }

  if (typeof window === "undefined") {
    return { url: envUrl, anonKey: envKey };
  }

  const localUrl = localStorage.getItem(STORAGE_URL_KEY) || "";
  let localKey = localStorage.getItem(STORAGE_ANON_KEY) || "";
  // Se houver uma chave secreta antiga salva no localStorage, limpa para usar a nova chave pública
  if (localKey.startsWith("sb_secret_")) {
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
  localStorage.setItem(STORAGE_URL_KEY, url.trim());
  localStorage.setItem(STORAGE_ANON_KEY, anonKey.trim());
  // Invalidate client instance
  clientInstance = null;
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getStoredSupabaseConfig();
  return Boolean(url && anonKey && url.startsWith("https://"));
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
