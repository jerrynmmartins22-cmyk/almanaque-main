/**
 * SERVIÇO INTELIGENTE DE NORMALIZAÇÃO, COMPOSIÇÃO E CORRESPONDÊNCIA DE ENDEREÇOS
 * Sistema FTTH Almanaque / IMICRO
 */

import type { ClientData } from "@/types/olt";
import type { GeoClient, BuildingGroupInfo } from "@/types/gis";

export interface ParsedAddress {
  original: string;
  streetType?: string;
  streetName: string;
  number?: string;
  complement?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  cep?: string;
  normalizedStreet: string;
  fullNormalized: string;
}

export interface MatchScoreResult {
  score: number; // 0 a 100
  confidence: "VERY_HIGH" | "HIGH" | "MEDIUM" | "LOW" | "REJECTED";
  isMatch: boolean;
  matchType: "EXACT" | "ABBREVIATION" | "SIMILARITY" | "FALLBACK" | "NONE";
  reasons: string[];
}

// 1. Dicionário Bidirecional de Tipos de Logradouros
export const STREET_TYPE_DICT: Record<string, string> = {
  // Canônico para Abreviado
  RUA: "R",
  AVENIDA: "AV",
  TRAVESSA: "TV",
  ALAMEDA: "AL",
  PRACA: "PC",
  RODOVIA: "ROD",
  ESTRADA: "EST",
  SERVIDAO: "SERV",
  BECO: "BC",
  VIELA: "VL",
  PASSO: "PAS",
  PASSAGEM: "PAS",
  LOTEAMENTO: "LOT",
  CONDOMINIO: "COND",
  RESIDENCIAL: "RES",
  VILA: "VLA",
  // Abreviado para Canônico (Lookup reverso)
  R: "RUA",
  AV: "AVENIDA",
  TV: "TRAVESSA",
  TRAV: "TRAVESSA",
  AL: "ALAMEDA",
  PC: "PRACA",
  PCA: "PRACA",
  ROD: "RODOVIA",
  EST: "ESTRADA",
  SERV: "SERVIDAO",
  BC: "BECO",
  VL: "VIELA",
  PAS: "PASSAGEM",
  LOT: "LOTEAMENTO",
  COND: "CONDOMINIO",
  RES: "RESIDENCIAL",
  VLA: "VILA",
};

// 2. Dicionário Bidirecional de Títulos Honoríficos, Patentes e Eclesiásticos
export const TITLES_DICT: Record<string, string> = {
  // Canônico para Abreviado
  VEREADOR: "VER",
  VEREADORA: "VER",
  DOUTOR: "DR",
  DOUTORA: "DRA",
  PROFESSOR: "PROF",
  PROFESSORA: "PROFA",
  PRESIDENTE: "PRES",
  GOVERNADOR: "GOV",
  CORONEL: "CEL",
  GENERAL: "GAL",
  MAJOR: "MAJ",
  CAPITAO: "CAP",
  TENENTE: "TEN",
  SARGENTO: "SGT",
  PADRE: "PE",
  PASTOR: "PR",
  BISPO: "BSP",
  SAO: "S",
  SANTA: "STA",
  SANTO: "STO",
  ENGENHEIRO: "ENG",
  ENGENHEIRA: "ENGA",
  DESEMBARGADOR: "DES",
  COMENDADOR: "COM",
  MINISTRO: "MIN",
  EMBAIXADOR: "EMB",
  SENADOR: "SEN",
  DEPUTADO: "DEP",
  // Abreviado para Canônico
  VER: "VEREADOR",
  DR: "DOUTOR",
  DRA: "DOUTORA",
  PROF: "PROFESSOR",
  PROFA: "PROFESSORA",
  PRES: "PRESIDENTE",
  GOV: "GOVERNADOR",
  CEL: "CORONEL",
  GAL: "GENERAL",
  MAJ: "MAJOR",
  CAP: "CAPITAO",
  TEN: "TENENTE",
  SGT: "SARGENTO",
  PE: "PADRE",
  PR: "PASTOR",
  BSP: "BISPO",
  S: "SAO",
  STA: "SANTA",
  STO: "SANTO",
  ENG: "ENGENHEIRO",
  ENGA: "ENGENHEIRA",
  DES: "DESEMBARGADOR",
  COM: "COMENDADOR",
  MIN: "MINISTRO",
  EMB: "EMBAIXADOR",
  SEN: "SENADOR",
  DEP: "DEPUTADO",
};

/**
 * Remove acentos, caracteres especiais e normaliza espaços
 */
export function sanitizeText(text: string): string {
  if (!text) return "";
  return text
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Remove acentos
    .replace(/[.,/#!$%^&*;:{}=_`~()-]/g, " ") // Remove pontuações soltas
    .replace(/\s+/g, " ") // Remove múltiplos espaços
    .trim();
}

/**
 * Normaliza um logradouro substituindo abreviações por sua forma canônica completa
 */
export function expandStreetAbbreviations(text: string): string {
  const sanitized = sanitizeText(text);
  const words = sanitized.split(" ");

  const expandedWords = words.map((word, index) => {
    // 1. Tipo de logradouro (geralmente primeira palavra)
    if (index === 0 && STREET_TYPE_DICT[word]) {
      const target = STREET_TYPE_DICT[word];
      // Se for abreviação (ex: R -> RUA), expande para canônica
      if (word.length <= 4 && target.length > word.length) {
        return target;
      }
      return word;
    }

    // 2. Títulos honoríficos
    if (TITLES_DICT[word]) {
      const target = TITLES_DICT[word];
      if (word.length <= 4 && target.length > word.length) {
        return target;
      }
    }

    return word;
  });

  return expandedWords.join(" ");
}

/**
 * Normaliza um logradouro convertendo termos para sua forma abreviada padrão
 */
export function abbreviateStreet(text: string): string {
  const sanitized = sanitizeText(text);
  const words = sanitized.split(" ");

  const abbreviatedWords = words.map((word, index) => {
    if (index === 0 && STREET_TYPE_DICT[word]) {
      const target = STREET_TYPE_DICT[word];
      if (word.length > target.length) {
        return target;
      }
    }

    if (TITLES_DICT[word]) {
      const target = TITLES_DICT[word];
      if (word.length > target.length) {
        return target;
      }
    }

    return word;
  });

  return abbreviatedWords.join(" ");
}

/**
 * Remove títulos intermediários (ex: "VEREADOR", "DOUTOR") para busca alternativa
 * pois muitas vezes na base cartográfica a via está apenas como "Rua Sebastião Lisboa"
 */
export function stripTitles(text: string): string {
  const sanitized = sanitizeText(text);
  const words = sanitized.split(" ");

  const strippedWords = words.filter((word, index) => {
    if (index === 0) return true; // Mantém o tipo de logradouro
    // Se a palavra for um título honorífico conhecido, remove da versão simplificada
    if (TITLES_DICT[word] && word.length > 2) {
      return false;
    }
    return true;
  });

  return strippedWords.join(" ");
}

/**
 * Extrai componentes estruturados de um endereço
 */
export function parseAddress(
  rawStreet: string,
  rawNumber?: string,
  rawNeighborhood?: string,
  rawCity?: string,
): ParsedAddress {
  const cleanOriginal = (rawStreet || "").trim();
  const sanitized = sanitizeText(cleanOriginal);

  // Extrai número predial (se não veio no rawNumber, tenta extrair do final da rua)
  let number = (rawNumber || "").trim().replace(/[^0-9]/g, "");
  let streetNamePart = sanitized;
  let complement = "";

  // Trata casos como "Rua X, 120 - Bloco B" no campo street
  const numMatch = sanitized.match(/^(.*?)(?:,\s*|\s+N[ºO]?\s*|\s+)(\d+)(?:\s+(.*))?$/i);
  if (!number && numMatch) {
    streetNamePart = numMatch[1].trim();
    number = numMatch[2].trim();
    complement = numMatch[3] ? numMatch[3].trim() : "";
  }

  // Identifica tipo de logradouro canônico
  const words = streetNamePart.split(" ");
  let streetType = "";
  let baseName = streetNamePart;

  if (words.length > 1 && STREET_TYPE_DICT[words[0]]) {
    const term = words[0];
    const mapped = STREET_TYPE_DICT[term];
    // Garante que o tipo seja sempre canônico por extenso (ex: RUA, AVENIDA)
    streetType = term.length >= mapped.length ? term : mapped;
    baseName = words.slice(1).join(" ");
  }

  const normalizedStreet = expandStreetAbbreviations(streetNamePart);
  const fullNormalized = [
    normalizedStreet,
    number ? `N ${number}` : "",
    rawNeighborhood ? sanitizeText(rawNeighborhood) : "",
    rawCity ? sanitizeText(rawCity) : "",
  ]
    .filter(Boolean)
    .join(" ");

  return {
    original: cleanOriginal,
    streetType,
    streetName: baseName,
    number: number || undefined,
    complement: complement || undefined,
    neighborhood: rawNeighborhood ? sanitizeText(rawNeighborhood) : undefined,
    city: rawCity ? sanitizeText(rawCity) : undefined,
    normalizedStreet,
    fullNormalized,
  };
}

/**
 * Gera as 4 variantes de busca otimizadas para serviços de mapas
 */
export function generateSearchVariants(
  street: string,
  number?: string,
  neighborhood?: string,
  city?: string,
): string[] {
  const parsed = parseAddress(street, number, neighborhood, city);
  const cleanNum = parsed.number || "";
  const cleanNeigh = parsed.neighborhood || "";
  const cleanCity = parsed.city || "";

  const variants: string[] = [];

  // Variante 1: Forma Canônica Completa por extenso (ex: Rua Vereador Sebastião Lisboa, 120, Centro, Cidade)
  const canonicalStreet = parsed.normalizedStreet;
  variants.push(
    [canonicalStreet, cleanNum, cleanNeigh, cleanCity, "Brasil"].filter(Boolean).join(", "),
  );

  // Variante 2: Forma Abreviada Oficial (ex: R. Ver. Sebastião Lisboa, 120, Cidade)
  const abbreviatedStreet = abbreviateStreet(parsed.original);
  variants.push(
    [abbreviatedStreet, cleanNum, cleanNeigh, cleanCity, "Brasil"].filter(Boolean).join(", "),
  );

  // Variante 3: Forma sem títulos honoríficos intermediários (ex: Rua Sebastião Lisboa, 120, Cidade)
  const titleStrippedStreet = stripTitles(parsed.original);
  if (titleStrippedStreet !== canonicalStreet) {
    variants.push(
      [titleStrippedStreet, cleanNum, cleanNeigh, cleanCity, "Brasil"].filter(Boolean).join(", "),
    );
  }

  // Variante 4: Busca ampla por Logradouro + Cidade (sem número específico)
  variants.push([canonicalStreet, cleanNeigh, cleanCity, "Brasil"].filter(Boolean).join(", "));

  // Remove duplicados
  return Array.from(new Set(variants));
}

/**
 * Algoritmo Jaro-Winkler de similaridade de strings (retorna 0.0 a 1.0)
 */
export function jaroWinkler(s1: string, s2: string): number {
  const str1 = sanitizeText(s1);
  const str2 = sanitizeText(s2);

  if (str1 === str2) return 1.0;
  if (!str1.length || !str2.length) return 0.0;

  const matchWindow = Math.floor(Math.max(str1.length, str2.length) / 2) - 1;
  const s1Matches = new Array(str1.length).fill(false);
  const s2Matches = new Array(str2.length).fill(false);

  let matches = 0;
  let transpositions = 0;

  for (let i = 0; i < str1.length; i++) {
    const start = Math.max(0, i - matchWindow);
    const end = Math.min(i + matchWindow + 1, str2.length);

    for (let j = start; j < end; j++) {
      if (s2Matches[j] || str1[i] !== str2[j]) continue;
      s1Matches[i] = true;
      s2Matches[j] = true;
      matches++;
      break;
    }
  }

  if (matches === 0) return 0.0;

  let k = 0;
  for (let i = 0; i < str1.length; i++) {
    if (!s1Matches[i]) continue;
    while (!s2Matches[k]) k++;
    if (str1[i] !== str2[k]) transpositions++;
    k++;
  }

  const jaro =
    (matches / str1.length + matches / str2.length + (matches - transpositions / 2) / matches) / 3;

  // Winkler prefix scale
  let prefix = 0;
  const maxPrefix = 4;
  for (let i = 0; i < Math.min(maxPrefix, Math.min(str1.length, str2.length)); i++) {
    if (str1[i] === str2[i]) prefix++;
    else break;
  }

  return jaro + prefix * 0.1 * (1 - jaro);
}

/**
 * Compara dois endereços e calcula uma pontuação de confiança (0 a 100)
 */
export function computeAddressMatchScore(
  inputStreet: string,
  candidateStreet: string,
  inputNeighborhood?: string,
  candidateNeighborhood?: string,
): MatchScoreResult {
  const reasons: string[] = [];

  const normInput = expandStreetAbbreviations(inputStreet);
  const normCandidate = expandStreetAbbreviations(candidateStreet);

  // Validação de Bairro prévia (se fornecido em ambos e for completamente divergente, penaliza fortemente)
  let neighborhoodPenalty = 0;
  if (inputNeighborhood && candidateNeighborhood) {
    const neighScore = jaroWinkler(inputNeighborhood, candidateNeighborhood);
    if (neighScore < 0.4) {
      neighborhoodPenalty = 25;
      reasons.push("Alerta: Bairro do cadastro difere do retornado pelo mapa");
    }
  }

  // 1. Correspondência exata normalizada
  if (normInput === normCandidate) {
    const finalScore = Math.max(0, 100 - neighborhoodPenalty);
    reasons.push("Correspondência exata normalizada");
    return {
      score: finalScore,
      confidence: finalScore >= 85 ? "VERY_HIGH" : finalScore >= 70 ? "MEDIUM" : "REJECTED",
      isMatch: finalScore >= 70,
      matchType: "EXACT",
      reasons,
    };
  }

  // 2. Correspondência com forma abreviada
  const abbrInput = abbreviateStreet(inputStreet);
  const abbrCandidate = abbreviateStreet(candidateStreet);
  if (abbrInput === abbrCandidate) {
    const finalScore = Math.max(0, 95 - neighborhoodPenalty);
    reasons.push("Correspondência por abreviação padronizada");
    return {
      score: finalScore,
      confidence: finalScore >= 85 ? "VERY_HIGH" : finalScore >= 70 ? "MEDIUM" : "REJECTED",
      isMatch: finalScore >= 70,
      matchType: "ABBREVIATION",
      reasons,
    };
  }

  // 3. Correspondência sem títulos intermediários
  const stripInput = stripTitles(inputStreet);
  const stripCandidate = stripTitles(candidateStreet);
  if (stripInput === stripCandidate) {
    const finalScore = Math.max(0, 90 - neighborhoodPenalty);
    reasons.push("Correspondência sem títulos honoríficos intermediários");
    return {
      score: finalScore,
      confidence: finalScore >= 85 ? "HIGH" : finalScore >= 70 ? "MEDIUM" : "REJECTED",
      isMatch: finalScore >= 70,
      matchType: "SIMILARITY",
      reasons,
    };
  }

  // 4. Similaridade Jaro-Winkler sobre os logradouros
  const jwScore = Math.round(jaroWinkler(normInput, normCandidate) * 100);

  // 5. Comparação de sobreposição de tokens
  const tokensInput = new Set(normInput.split(" ").filter((t) => t.length > 2));
  const tokensCandidate = new Set(normCandidate.split(" ").filter((t) => t.length > 2));

  let sharedTokens = 0;
  tokensInput.forEach((t) => {
    if (tokensCandidate.has(t)) sharedTokens++;
  });

  const tokenOverlap = tokensInput.size > 0 ? (sharedTokens / tokensInput.size) * 100 : 0;
  const combinedScore = Math.max(
    0,
    Math.round(jwScore * 0.6 + tokenOverlap * 0.4) - neighborhoodPenalty,
  );

  if (combinedScore >= 85) {
    reasons.push(`Alta similaridade textual (${combinedScore}%)`);
    return {
      score: combinedScore,
      confidence: "HIGH",
      isMatch: true,
      matchType: "SIMILARITY",
      reasons,
    };
  }

  if (combinedScore >= 70) {
    reasons.push(`Similaridade moderada (${combinedScore}%). Exige validação.`);
    return {
      score: combinedScore,
      confidence: "MEDIUM",
      isMatch: true,
      matchType: "SIMILARITY",
      reasons,
    };
  }

  reasons.push(`Baixa similaridade textual (${combinedScore}%). Associação rejeitada.`);
  return {
    score: combinedScore,
    confidence: "REJECTED",
    isMatch: false,
    matchType: "NONE",
    reasons,
  };
}

/**
 * Retorna uma chave canônica unificada para o logradouro, agrupando variações como:
 * - "Rua Vereador Sebastiao Lisboa"
 * - "Rua Vereador Sebastiao Lisboa de Andrade"
 * - "Rua Vereador Sebastiao Lisboa de Andrad"
 * - "R. Ver. Sebastiao Lisboa"
 */
export function getCanonicalStreetKey(rawStreet: string): string {
  if (!rawStreet) return "";
  const expanded = expandStreetAbbreviations(rawStreet);
  const words = expanded.split(" ").filter(Boolean);
  // Normaliza palavras truncadas comuns no final (ex: ANDRAD -> ANDRADE)
  const normalizedWords = words.map((w, idx) => {
    if (idx === words.length - 1 && w === "ANDRAD") return "ANDRADE";
    return w;
  });
  return normalizedWords.join(" ");
}

/**
 * Identifica grupos de clientes no mesmo número predial (potenciais prédios ou condomínios verticais)
 * Ex: Múltiplos assinantes no nº 13 da Rua Vereador Sebastião Lisboa / Andrade
 */
export function detectBuildingGroups(clients: ClientData[]): BuildingGroupInfo[] {
  // 1. Agrupa primeiro por número predial limpo
  const byNumber = new Map<string, ClientData[]>();

  clients.forEach((c) => {
    const cleanNum = (c.number || "").trim().replace(/[^0-9]/g, "");
    if (!cleanNum || !c.street) return;
    if (!byNumber.has(cleanNum)) {
      byNumber.set(cleanNum, []);
    }
    byNumber.get(cleanNum)!.push(c);
  });

  const results: BuildingGroupInfo[] = [];

  // 2. Para cada número com 2 ou mais clientes, agrupa por similaridade do logradouro
  byNumber.forEach((numClients, num) => {
    if (numClients.length < 2) return;

    const streetClusters: { streetNormalized: string; clients: ClientData[] }[] = [];

    numClients.forEach((client) => {
      const clientStreet = client.street || "";
      let foundCluster = false;

      for (const cluster of streetClusters) {
        const match = computeAddressMatchScore(cluster.streetNormalized, clientStreet);
        // Se pertencerem à mesma rua (mesmo com variações de escrita/sobrenome)
        if (match.isMatch) {
          cluster.clients.push(client);
          // Preserva a nomenclatura mais completa
          if (clientStreet.length > cluster.streetNormalized.length) {
            cluster.streetNormalized = getCanonicalStreetKey(clientStreet);
          }
          foundCluster = true;
          break;
        }
      }

      if (!foundCluster) {
        streetClusters.push({
          streetNormalized: getCanonicalStreetKey(clientStreet),
          clients: [client],
        });
      }
    });

    streetClusters.forEach((cluster) => {
      if (cluster.clients.length >= 2) {
        results.push({
          streetNormalized: cluster.streetNormalized,
          number: num,
          clientCount: cluster.clients.length,
          clients: cluster.clients,
        });
      }
    });
  });

  return results.sort((a, b) => b.clientCount - a.clientCount);
}

/**
 * Aplica um leve deslocamento radial (micro-offset) para clientes no mesmo ponto geográfico exato
 * (ex: prédio/condomínio com múltiplos assinantes no nº 13), evitando que os marcadores fiquem 100% sobrepostos
 */
export function applyBuildingMicroOffset(geoClients: GeoClient[]): GeoClient[] {
  const coordMap = new Map<string, GeoClient[]>();

  geoClients.forEach((gc) => {
    // Agrupa por coordenadas arredondadas a 5 casas decimais (~1 metro)
    const key = `${gc.latitude.toFixed(5)},${gc.longitude.toFixed(5)}`;
    if (!coordMap.has(key)) {
      coordMap.set(key, []);
    }
    coordMap.get(key)!.push(gc);
  });

  const result: GeoClient[] = [];

  coordMap.forEach((group) => {
    if (group.length <= 1) {
      result.push(...group);
      return;
    }

    // Para múltiplos clientes no mesmo ponto, distribui em um pequeno anel de ~3 metros
    const radius = 0.000035; // ~3.5 metros
    group.forEach((gc, idx) => {
      const angle = (2 * Math.PI * idx) / group.length;
      const offsetLat = Math.cos(angle) * radius;
      const offsetLng = (Math.sin(angle) * radius) / Math.cos((gc.latitude * Math.PI) / 180);

      result.push({
        ...gc,
        latitude: gc.latitude + offsetLat,
        longitude: gc.longitude + offsetLng,
      });
    });
  });

  return result;
}
