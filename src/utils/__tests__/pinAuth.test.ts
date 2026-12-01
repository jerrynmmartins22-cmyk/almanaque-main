/**
 * Testes do bloqueio por PIN.
 *
 * O ponto central é a regressão de segurança: antes, não haver PIN configurado
 * significava aceitar o valor padrão `1234`. Agora deve significar "não
 * configurado", e o acesso só é liberado depois de criar um PIN.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  clear(): void;
  key(index: number): string | null;
  readonly length: number;
}

function createStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    clear: () => map.clear(),
    key: (i) => Array.from(map.keys())[i] ?? null,
    get length() {
      return map.size;
    },
  };
}

const local = createStorage();
const session = createStorage();

vi.stubGlobal("window", { localStorage: local, sessionStorage: session });
vi.stubGlobal("localStorage", local);
vi.stubGlobal("sessionStorage", session);
// Usa o WebCrypto real (Node/Bun fornecem PBKDF2). Um stub que devolve sempre o
// mesmo hash tornaria todo PIN válido e esconderia exatamente a regressão que
// estes testes existem para pegar.
vi.stubGlobal("btoa", (s: string) => Buffer.from(s, "binary").toString("base64"));
vi.stubGlobal("atob", (s: string) => Buffer.from(s, "base64").toString("binary"));

const pinAuth = await import("@/utils/pinAuth");

beforeEach(() => {
  local.clear();
  session.clear();
  session.removeItem("almanaque_noc_pin_fails");
});

describe("pinAuth", () => {
  it("não aceita um PIN padrão quando nada está configurado", async () => {
    expect(pinAuth.isNocPinConfigured()).toBe(false);
    // A regressão antiga: este era o caminho que aceitava "1234".
    await expect(pinAuth.verifyNocPin("1234")).resolves.toBe("unconfigured");
  });

  it("desbloqueia depois de gravar um PIN novo", async () => {
    await pinAuth.saveNocPin("8421");
    expect(pinAuth.isNocPinConfigured()).toBe(true);
    await expect(pinAuth.verifyNocPin("8421")).resolves.toBe("ok");
    await expect(pinAuth.verifyNocPin("0000")).resolves.toBe("wrong");
  });

  it("recusa PIN com menos de 4 caracteres", async () => {
    await expect(pinAuth.saveNocPin("12")).rejects.toThrow(/mínimo 4/);
  });

  it("bloqueia após 5 tentativas erradas", async () => {
    await pinAuth.saveNocPin("8421");
    for (let i = 0; i < 5; i += 1) {
      await expect(pinAuth.verifyNocPin("nope")).resolves.toBe("wrong");
    }
    await expect(pinAuth.verifyNocPin("8421")).resolves.toBe("locked");
    expect(pinAuth.remainingPinAttempts()).toBe(0);
  });

  it("migra um PIN legado em texto puro", async () => {
    local.setItem("almanaque_noc_pin", "7777");
    await expect(pinAuth.verifyNocPin("7777")).resolves.toBe("ok");
    expect(local.getItem("almanaque_noc_pin")).toBeNull();
    expect(local.getItem("almanaque_noc_pin_hash")).not.toBeNull();
  });

  it("sessão começa deslogada e reflete o estado gravado", () => {
    expect(pinAuth.isNocSessionAuthenticated()).toBe(false);
    pinAuth.setNocSessionAuthenticated(true);
    expect(pinAuth.isNocSessionAuthenticated()).toBe(true);
    pinAuth.setNocSessionAuthenticated(false);
    expect(pinAuth.isNocSessionAuthenticated()).toBe(false);
  });
});
