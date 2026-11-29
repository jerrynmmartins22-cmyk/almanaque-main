const PIN_HASH_KEY = "almanaque_noc_pin_hash";
const SESSION_AUTH_KEY = "almanaque_noc_authed";

async function sha256Hex(value: string): Promise<string> {
  if (typeof window === "undefined" || !window.crypto?.subtle) {
    return value;
  }
  const encoded = new TextEncoder().encode(value);
  const digest = await window.crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function getDefaultPin(): string {
  const envPin = (import.meta.env.VITE_NOC_PIN || "").trim();
  return envPin.length >= 4 ? envPin : "1234";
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

export async function verifyNocPin(inputPin: string): Promise<boolean> {
  const candidate = inputPin.trim();
  if (!candidate) return false;

  if (typeof window !== "undefined") {
    const storedHash = localStorage.getItem(PIN_HASH_KEY);
    if (storedHash) {
      const candidateHash = await sha256Hex(candidate);
      return candidateHash === storedHash;
    }
    // Migração automática de PIN legado em texto puro, se existir
    const legacyPin = localStorage.getItem("almanaque_noc_pin");
    if (legacyPin) {
      if (candidate === legacyPin.trim()) {
        await saveNocPin(candidate);
        localStorage.removeItem("almanaque_noc_pin");
        return true;
      }
      return false;
    }
  }

  return candidate === getDefaultPin();
}

export async function saveNocPin(newPin: string): Promise<void> {
  const trimmed = newPin.trim();
  if (trimmed.length < 4) {
    throw new Error("O PIN deve ter no mínimo 4 dígitos.");
  }
  if (typeof window === "undefined") return;
  const hash = await sha256Hex(trimmed);
  localStorage.setItem(PIN_HASH_KEY, hash);
  localStorage.removeItem("almanaque_noc_pin");
}
