import { describe, expect, it } from "vitest";
import { classifySignal, mergeData } from "@/utils/data-merger";
import { getStoredSupabaseConfig } from "@/lib/supabase";

describe("Classificação de sinal óptico e merge de dados FTTH", () => {
  it("classifica corretamente níveis de sinal óptico", () => {
    expect(classifySignal(0)).toBe("offline");
    expect(classifySignal(-20)).toBe("good");
    expect(classifySignal(-26.5)).toBe("warning");
    expect(classifySignal(-29.2)).toBe("critical");
  });

  it("faz merge entre TOPSAPP, UNM2000 e Telemetria por PPPoE e ONU", () => {
    const merged = mergeData({
      topsapp: [
        {
          date: "2026-11-29",
          serviceCode: "1001",
          clientName: "João da Silva",
          street: "Rua das Flores",
          number: "120",
          neighborhood: "Centro",
          reference: "Próximo à praça",
          ppoe: "joao.silva",
          rxMedia: -19.5,
          txMedia: 2.1,
          rxPower: -19.5,
          txPower: 2.1,
        },
      ],
      unm: [
        {
          slot: 1,
          pon: 2,
          onuNumber: 5,
          ppoe: "joao.silva",
          status: "ON LINE",
          mac: "AA:BB:CC:DD:EE:FF",
          model: "AN5506-04",
          serial: "FHTT12345678",
        },
      ],
      telemetry: [
        {
          onuNumber: 5,
          onuState: 1,
          opticalModuleType: 1,
          oltReceivePower: -21.4,
          onuRxPower: -20.8,
          onuTxPower: 2.3,
          temperature: 42,
          voltage: 3.3,
          biasCurrent: 12,
        },
      ],
      targetSlot: 1,
      targetPon: 2,
    });

    expect(merged).toHaveLength(1);
    expect(merged[0].clientName).toBe("João da Silva");
    expect(merged[0].status).toBe("ON LINE");
    expect(merged[0].onuNumber).toBe(5);
    expect(merged[0].oltReceivePower).toBe(-21.4);
  });

  it("não expõe credenciais hardcoded no cliente Supabase quando env está vazio", () => {
    const config = getStoredSupabaseConfig();
    expect(config.anonKey.startsWith("sb_secret_")).toBe(false);
  });
});
