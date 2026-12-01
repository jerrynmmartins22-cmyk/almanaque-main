/**
 * TESTES UNITÁRIOS DO MOTOR DE NORMALIZAÇÃO, COMPOSIÇÃO E CORRESPONDÊNCIA DE ENDEREÇOS FTTH
 */

import { describe, expect, it } from "vitest";
import {
  sanitizeText,
  expandStreetAbbreviations,
  abbreviateStreet,
  stripTitles,
  parseAddress,
  generateSearchVariants,
  jaroWinkler,
  computeAddressMatchScore,
  getCanonicalStreetKey,
  detectBuildingGroups,
} from "../addressNormalizationService";
import type { ClientData } from "@/types/olt";

// Framework simples de asserções caso execute via runner nativo ou Node
function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`[FALHA DE TESTE]: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string) {
  if (actual !== expected) {
    throw new Error(`[FALHA DE TESTE]: ${message} - Esperado: ${expected}, Obtido: ${actual}`);
  }
}

export function runAddressNormalizationTests() {
  console.log("=== INICIANDO TESTES DO MOTOR DE NORMALIZAÇÃO GIS ===");

  // 1. Teste de Sanitização
  {
    const sanitized = sanitizeText("Rua Vereador Sebastião Lisboa, nº 13 - Apto 101!");
    assertEqual(
      sanitized,
      "RUA VEREADOR SEBASTIAO LISBOA Nº 13 APTO 101",
      "Sanitização de texto e acentuação",
    );
    console.log("✓ Teste 1: Sanitização e remoção de acentos passou.");
  }

  // 2. Teste de Expansão de Abreviações e Títulos Honoríficos
  {
    const expanded1 = expandStreetAbbreviations("R. Ver. Sebastiao Lisboa");
    assertEqual(expanded1, "RUA VEREADOR SEBASTIAO LISBOA", "Expansão de R. Ver.");

    const expanded2 = expandStreetAbbreviations("Av. Dr. Joao");
    assertEqual(expanded2, "AVENIDA DOUTOR JOAO", "Expansão de Av. Dr.");

    const expanded3 = expandStreetAbbreviations("Tv. S. Jose");
    assertEqual(expanded3, "TRAVESSA SAO JOSE", "Expansão de Tv. S.");

    const expanded4 = expandStreetAbbreviations("Pc. Pres. Vargas");
    assertEqual(expanded4, "PRACA PRESIDENTE VARGAS", "Expansão de Pc. Pres.");

    console.log("✓ Teste 2: Expansão de abreviações e títulos passou.");
  }

  // 3. Teste de Abreviação Padronizada
  {
    const abbr1 = abbreviateStreet("Rua Vereador Sebastiao Lisboa");
    assertEqual(abbr1, "R VER SEBASTIAO LISBOA", "Abreviação de Rua Vereador");

    const abbr2 = abbreviateStreet("Avenida Doutor Henrique");
    assertEqual(abbr2, "AV DR HENRIQUE", "Abreviação de Avenida Doutor");

    console.log("✓ Teste 3: Abreviação padronizada passou.");
  }

  // 4. Teste de Remoção de Títulos (Strip Titles)
  {
    const stripped1 = stripTitles("Rua Vereador Sebastiao Lisboa");
    assertEqual(stripped1, "RUA SEBASTIAO LISBOA", "Remoção de título Vereador");

    const stripped2 = stripTitles("Avenida Professor Doutor Henrique");
    assertEqual(stripped2, "AVENIDA HENRIQUE", "Remoção de Professor Doutor");

    console.log("✓ Teste 4: Remoção de títulos intermediários passou.");
  }

  // 5. Teste de Extração e Composição Estruturada (parseAddress)
  {
    const parsed1 = parseAddress("Rua Vereador Sebastiao Lisboa", "13", "Centro", "Caruaru");
    assertEqual(parsed1.streetType, "RUA", "Tipo de logradouro");
    assertEqual(parsed1.number, "13", "Número predial");
    assertEqual(
      parsed1.normalizedStreet,
      "RUA VEREADOR SEBASTIAO LISBOA",
      "Logradouro normalizado",
    );

    const parsed2 = parseAddress("Avenida Brasil, 1500 - Bloco B", undefined, "Jardim", "Recife");
    assertEqual(parsed2.number, "1500", "Número extraído da string da rua");
    assert(parsed2.complement?.includes("BLOCO B") || false, "Complemento extraído");

    console.log("✓ Teste 5: Parser estruturado de endereços passou.");
  }

  // 6. Teste de Geração de Variantes de Busca
  {
    const variants = generateSearchVariants(
      "Rua Vereador Sebastiao Lisboa",
      "13",
      "Centro",
      "Caruaru",
    );
    assert(variants.length >= 3, "Gera pelo menos 3 variantes de busca distintas");
    assert(
      variants.some((v) => v.includes("RUA VEREADOR SEBASTIAO LISBOA")),
      "Contém variante canônica",
    );
    assert(
      variants.some((v) => v.includes("R VER SEBASTIAO LISBOA")),
      "Contém variante abreviada",
    );
    assert(
      variants.some((v) => v.includes("RUA SEBASTIAO LISBOA")),
      "Contém variante sem títulos",
    );

    console.log("✓ Teste 6: Geração de variantes de busca passou.");
  }

  // 7. Teste de Pontuação de Correspondência (computeAddressMatchScore)
  {
    // Abreviado vs Canônico
    const match1 = computeAddressMatchScore(
      "Rua Vereador Sebastiao Lisboa",
      "R. Ver. Sebastiao Lisboa",
    );
    assert(match1.isMatch, "Deve casar Rua Vereador com R. Ver.");
    assert(match1.score >= 90, "Score alto para forma abreviada");

    // Variações com sufixo (ex: Andrade vs Andrad vs sem sobrenome)
    const match2 = computeAddressMatchScore(
      "Rua Vereador Sebastiao Lisboa de Andrade",
      "Rua Vereador Sebastiao Lisboa de Andrad",
    );
    assert(match2.isMatch, "Deve casar Andrade com Andrad truncado");
    assert(match2.score >= 85, "Score alto para sufixo quase idêntico");

    // Validação com bairro divergente (prevenção de homônimos em bairros distintos)
    const matchDivergent = computeAddressMatchScore(
      "Rua das Flores",
      "Rua das Flores",
      "Centro",
      "Bairro Muito Longe",
    );
    assert(matchDivergent.score < 80, "Penalização quando bairro cadastrado difere do mapa");

    console.log("✓ Teste 7: Cálculo de similaridade e correspondência passou.");
  }

  // 8. Teste de Detecção de Prédios / Condomínios (Números Prediais Repetidos)
  {
    const mockClients: Partial<ClientData>[] = [
      { id: "1", clientName: "Cliente A", street: "Rua Vereador Sebastiao Lisboa", number: "13" },
      {
        id: "2",
        clientName: "Cliente B",
        street: "Rua Vereador Sebastiao Lisboa de Andrade",
        number: "13",
      },
      {
        id: "3",
        clientName: "Cliente C",
        street: "Rua Vereador Sebastiao Lisboa de Andrad",
        number: "13",
      },
      {
        id: "4",
        clientName: "Cliente D",
        street: "Rua Vereador Sebastiao Lisboa de Andrade",
        number: "13",
      },
      {
        id: "5",
        clientName: "Cliente E",
        street: "Rua Vereador Sebastiao Lisboa de Andrade",
        number: "15",
      },
      {
        id: "6",
        clientName: "Cliente F",
        street: "Rua Vereador Sebastiao Lisboa de Andrad",
        number: "18",
      },
    ];

    const buildings = detectBuildingGroups(mockClients as ClientData[]);
    assertEqual(buildings.length, 1, "Detecta 1 grupo de prédio com repetições");
    assertEqual(buildings[0].number, "13", "Identifica o nº 13 como prédio");
    assertEqual(buildings[0].clientCount, 4, "Identifica 4 assinantes no nº 13");

    console.log("✓ Teste 8: Detecção de prédios e condomínios com números repetidos passou.");
  }

  // 9. Teste de Chave Canônica Unificada
  {
    const key1 = getCanonicalStreetKey("Rua Vereador Sebastiao Lisboa de Andrade");
    const key2 = getCanonicalStreetKey("Rua Vereador Sebastiao Lisboa de Andrad");
    assertEqual(key1, key2, "Chaves canônicas de Andrade e Andrad devem ser idênticas");

    console.log("✓ Teste 9: Chave canônica unificada passou.");
  }

  console.log("=== TODOS OS TESTES PASSARAM COM SUCESSO! ===");
  return true;
}

describe("Motor de Normalização GIS", () => {
  it("executa todos os cenários de sanitização, abreviação, parser e detecção de prédios", () => {
    expect(runAddressNormalizationTests()).toBe(true);
  });
});
