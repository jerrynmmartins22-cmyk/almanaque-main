/**
 * Autenticação local do painel NOC.
 *
 * IMPORTANTE: este PIN é apenas um bloqueio de conveniência na interface. Ele
 * NÃO autoriza operações no banco — essas passam a exigir sessão autenticada
 * (ver supabase/migrations/0001_lockdown.sql).
 *
 * Endurecimentos aplicados (plano Fase 0):
 *  - PBKDF2-SHA-256 com salt aleatório por PIN, em vez de SHA-256 sem salt.
 *  - Não existe mais PIN padrão: sem PIN configurado, o acesso é negado e a
 *    interface pede a criação de um PIN. Antes, apagar a chave do localStorage
 *    devolvia o PIN `1234`, o que anulava o bloqueio por completo.
 *  - Comparação em tempo constante.
 *  - Limite de tentativas por sessão, contra força bruta no cliente.
 */

const PIN_HASH_KEY = "almanaque_noc_pin_hash";
const PIN_SALT_KEY = "almanaque_noc_pin_salt";
const PIN_ITERATIONS_KEY = "almanaque_noc_pin_iterations";
const LEGACY_PLAIN_KEY = "almanaque_noc_pin";
const SESSION_AUTH_KEY = "almanaque_noc_authed";
const SESSION_FAILS_KEY = "almanaque_noc_pin_fails";

const PBKDF2_ITERATIONS = 210_000;
const MAX_ATTEMPTS = 5;

function toBase64(bytes: Uint8Array): string {
  let out = "";
  for (const b of bytes) out += String.fromCharCode(b);
  return btoa(out);
}

function fromBase64(value: string): Uint8Array {
  const raw = atob(value);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function derivePinHash(pin: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt as unknown as BufferSource, iterations, hash: "SHA-256" },
    key,
    256,
  );
  return toHex(new Uint8Array(bits));
}

/** Indica se existe um PIN configurado (definido por ambiente ou gravado no dispositivo). */
export function isNocPinConfigured(): boolean {
  if (typeof window === "undefined") return false;
  if (localStorage.getItem(PIN_HASH_KEY)) return true;
  return getPinFromEnv().length > 0;
}

/** PIN vindo de variável de ambiente (bundle), sem valor padrão. */
function getPinFromEnv(): string {
  return (import.meta.env.VITE_NOC_PIN || "").trim();
}

export function isNocSessionAuthenticated(): boolean {
  if (typeof window === "undefined") return false;
  return sessionStorage.getItem(SESSION_AUTH_KEY) === "true";
}

export function setNocSessionAuthenticated(authenticated: boolean): void {
  if (typeof window === "undefined") return;
  if (authenticated) {
    sessionStorage.setItem(SESSION_AUTH_KEY, "true");
  } else {
    sessionStorage.removeItem(SESSION_AUTH_KEY);
  }
}

/** Tentativas restantes nesta sessão; 0 significa bloqueado. */
export function remainingPinAttempts(): number {
  if (typeof window === "undefined") return MAX_ATTEMPTS;
  const fails = Number(sessionStorage.getItem(SESSION_FAILS_KEY) || "0");
  return Math.max(0, MAX_ATTEMPTS - fails);
}

function registerFailure(): void {
  if (typeof window === "undefined") return;
  const fails = Number(sessionStorage.getItem(SESSION_FAILS_KEY) || "0") + 1;
  sessionStorage.setItem(SESSION_FAILS_KEY, String(fails));
}

function clearFailures(): void {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(SESSION_FAILS_KEY);
}

/**
 * Verifica o PIN informado.
 *
 * Retorna "unconfigured" quando não há PIN definido: a interface deve oferecer
 * a criação de um, em vez de aceitar um valor padrão.
 */
export type PinCheckResult = "ok" | "wrong" | "locked" | "unconfigured";

export async function verifyNocPin(inputPin: string): Promise<PinCheckResult> {
  const candidate = inputPin.trim();
  if (!candidate) return "wrong";
  if (typeof window === "undefined") return "unconfigured";
  if (remainingPinAttempts() === 0) return "locked";

  const storedHash = localStorage.getItem(PIN_HASH_KEY);
  const storedSalt = localStorage.getItem(PIN_SALT_KEY);
  const storedIterations = Number(localStorage.getItem(PIN_ITERATIONS_KEY) || "0");

  if (storedHash && storedSalt && storedIterations > 0) {
    const hash = await derivePinHash(candidate, fromBase64(storedSalt), storedIterations);
    const ok = timingSafeEqualHex(hash, storedHash);
    if (ok) clearFailures();
    else registerFailure();
    return ok ? "ok" : "wrong";
  }

  // PIN legado em texto puro: migra para o formato com salt e remove o original.
  const legacyPin = (localStorage.getItem(LEGACY_PLAIN_KEY) || "").trim();
  if (legacyPin) {
    if (candidate === legacyPin) {
      await saveNocPin(candidate);
      localStorage.removeItem(LEGACY_PLAIN_KEY);
      clearFailures();
      return "ok";
    }
    registerFailure();
    return "wrong";
  }

  const envPin = getPinFromEnv();
  if (envPin.length >= 4) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await derivePinHash(envPin, salt, PBKDF2_ITERATIONS);
    localStorage.setItem(PIN_HASH_KEY, hash);
    localStorage.setItem(PIN_SALT_KEY, toBase64(salt));
    localStorage.setItem(PIN_ITERATIONS_KEY, String(PBKDF2_ITERATIONS));
    return candidate === envPin ? "ok" : "wrong";
  }

  return "unconfigured";
}

/** Grava um novo PIN (mínimo 4 caracteres), derivando o hash com salt. */
export async function saveNocPin(newPin: string): Promise<void> {
  const trimmed = newPin.trim();
  if (trimmed.length < 4) {
    throw new Error("O PIN deve ter no mínimo 4 caracteres.");
  }
  if (typeof window === "undefined") return;

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivePinHash(trimmed, salt, PBKDF2_ITERATIONS);

  localStorage.setItem(PIN_HASH_KEY, hash);
  localStorage.setItem(PIN_SALT_KEY, toBase64(salt));
  localStorage.setItem(PIN_ITERATIONS_KEY, String(PBKDF2_ITERATIONS));
  localStorage.removeItem(LEGACY_PLAIN_KEY);
  clearFailures();
}
