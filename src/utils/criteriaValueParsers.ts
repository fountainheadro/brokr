import { ETAJ_OPTIONS } from "../constants";
import {
  NUMAR_CAMERE_OPTIONS,
  NUMAR_BAI_OPTIONS,
  type BuildingCategoryType,
} from "../core/crm/cfg_property-criteria";

export type CriteriaSectionKey =
  | "persoana"
  | "agent"
  | "intermediere"
  | "situatieActe"
  | "chiriasDorit"
  | "cumparatorDorit"
  | "pretConditii"
  | "interesati"
  | "propuse"
  | "alteInformatii"
  | "imobil"
  | "localizare"
  | "imobilAvansat"
  | "bloc"
  | "imprejurimi"
  | "transport";

export type CriteriaDetailVariant = "client" | "ownerLead" | "propertyInternal";

export const normalizeBuildingType = (raw?: string | null): BuildingCategoryType => {
  const val = String(raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (val.includes("casa") || val.includes("vila")) return "Casa/Vila";
  if (val.includes("teren") && !val.includes("invest")) return "Teren";
  if (
    val.includes("comercial") ||
    val.includes("birou") ||
    val.includes("industrial") ||
    val.includes("hotel") ||
    val.includes("pensiune") ||
    val.includes("special") ||
    val.includes("spatiu")
  ) {
    return "Spatiu Comercial";
  }
  return "Apartament";
};

export const isPlaceholderText = (raw: unknown): boolean => {
  if (raw === null || raw === undefined) return true;
  const s = String(raw).trim().toLowerCase();
  if (!s) return true;
  return (
    s === "-" ||
    s === "n/a" ||
    s === "nespecificat" ||
    s === "nespecificata" ||
    s === "nespecificată"
  );
};

export const splitCleanTagList = (rawList: unknown, rawText?: unknown): string[] => {
  if (Array.isArray(rawList) && rawList.length > 0) {
    return rawList
      .map((item) => String(item || "").trim())
      .filter((item) => !isPlaceholderText(item));
  }
  if (typeof rawText === "string" && !isPlaceholderText(rawText)) {
    return rawText
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter((s) => !isPlaceholderText(s));
  }
  return [];
};

export const parseRangePair = (raw?: unknown): [string, string] => {
  if (raw === null || raw === undefined) return ["", ""];
  const s = String(raw)
    .replace(/\b(?:mp|m2|€|eur|euro|lei|ron)\b/gi, "")
    .replace(/€/g, "")
    .trim();
  if (!s || s === "-" || s.toUpperCase() === "N/A") return ["", ""];

  const minOnly = s.match(/^min\.?\s*([\d.,]+)/i);
  if (minOnly) return [minOnly[1].trim(), ""];

  const maxOnly = s.match(/^max\.?\s*([\d.,]+)/i);
  if (maxOnly) return ["", maxOnly[1].trim()];

  const rangeMatch = s.match(/^([\d.,]+)\s*[-–]\s*([\d.,]+)/);
  if (rangeMatch) return [rangeMatch[1].trim(), rangeMatch[2].trim()];

  const singleMatch = s.match(/([\d.,]+)/);
  if (singleMatch) return [singleMatch[1].trim(), ""];

  return ["", ""];
};

export const parseRoomsToOptions = (raw?: unknown): string[] => {
  if (!raw) return [];
  const s = String(raw).trim();
  if (!s || s === "-") return [];
  const parts = s
    .split(/[,;/]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const part of parts) {
    const exact = NUMAR_CAMERE_OPTIONS.find(
      (opt) => opt.toLowerCase() === part.toLowerCase()
    );
    if (exact) {
      if (!out.includes(exact)) out.push(exact);
      continue;
    }
    const lower = part.toLowerCase();
    if (lower.includes("garsonier") || lower.includes("studio") || /^1\b/.test(lower)) {
      if (!out.includes("1 cameră / Garsonieră")) out.push("1 cameră / Garsonieră");
    } else if (/^2\b/.test(lower)) {
      if (!out.includes("2 camere")) out.push("2 camere");
    } else if (/^3\b/.test(lower)) {
      if (!out.includes("3 camere")) out.push("3 camere");
    } else if (/^4\b/.test(lower)) {
      if (!out.includes("4 camere")) out.push("4 camere");
    } else {
      const m = lower.match(/(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        const mapped =
          n <= 1
            ? "1 cameră / Garsonieră"
            : n === 2
              ? "2 camere"
              : n === 3
                ? "3 camere"
                : n === 4
                  ? "4 camere"
                  : "5+ camere";
        if (!out.includes(mapped)) out.push(mapped);
      }
    }
  }
  return out;
};

export const parseBathsToOptions = (raw?: unknown): string[] => {
  if (!raw) return [];
  const s = String(raw).trim();
  if (!s || s === "-") return [];
  const parts = s
    .split(/[,;/]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const part of parts) {
    const exact = NUMAR_BAI_OPTIONS.find((opt) => opt.toLowerCase() === part.toLowerCase());
    if (exact) {
      if (!out.includes(exact)) out.push(exact);
      continue;
    }
    const m = part.match(/(\d+)/);
    if (m) {
      const n = parseInt(m[1], 10);
      const mapped = n <= 1 ? "1 baie" : n === 2 ? "2 băi" : n === 3 ? "3 băi" : "4+ băi";
      if (!out.includes(mapped)) out.push(mapped);
    }
  }
  return out;
};

export const parseFloorsToOptions = (raw?: unknown): string[] => {
  if (!raw) return [];
  const s = String(raw).trim();
  if (!s || s === "-") return [];
  const parts = s
    .split(/[,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const part of parts) {
    const exact = ETAJ_OPTIONS.find((opt) => opt.toLowerCase() === part.toLowerCase());
    if (exact) {
      if (!out.includes(exact)) out.push(exact);
      continue;
    }
    const lower = part.toLowerCase();
    if (lower.includes("parter")) {
      if (!out.includes("Parter")) out.push("Parter");
    } else if (lower.includes("demisol")) {
      if (!out.includes("Demisol")) out.push("Demisol");
    } else if (lower.includes("mansard")) {
      if (!out.includes("Mansarda")) out.push("Mansarda");
    } else {
      const m = part.match(/(\d+)/);
      if (m) {
        const candidate = `Etaj ${m[1]}`;
        const matched = ETAJ_OPTIONS.find(
          (opt) => opt.toLowerCase() === candidate.toLowerCase()
        );
        if (matched && !out.includes(matched)) out.push(matched);
      }
    }
  }
  return out;
};

export const matchOptionInsensitive = (
  raw: unknown,
  allowed: readonly string[]
): string => {
  if (!raw) return "";
  const val = String(raw).trim();
  if (!val) return "";
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  const target = norm(val);
  const exact = allowed.find((opt) => norm(opt) === target);
  if (exact) return exact;
  const partial = allowed.find(
    (opt) => target.includes(norm(opt)) || norm(opt).includes(target)
  );
  return partial || "";
};

export const formatRange = (minVal: string, maxVal: string, suffix = ""): string => {
  const a = minVal.trim();
  const b = maxVal.trim();
  if (a && b) return `${a} - ${b}${suffix}`;
  if (a) return `min. ${a}${suffix}`;
  if (b) return `max. ${b}${suffix}`;
  return "";
};

export function getCriteriaSectionTitles(params: {
  mode: "lead" | "property";
  role: "Chirias" | "Cumparator";
  buildingType: BuildingCategoryType;
  detailVariant?: CriteriaDetailVariant;
}): {
  persoanaTitle: string;
  agentTitle: string;
  interesatiTitle: string;
  propuseTitle: string;
  imobilTitle: string;
  blocTitle: string;
  imprejurimiTitle: string;
  transportTitle: string;
} {
  const { mode, role, buildingType, detailVariant } = params;
  const isOwnerVariant =
    detailVariant === "ownerLead" ||
    detailVariant === "propertyInternal" ||
    (!detailVariant && mode === "property");
  const persoanaTitle = isOwnerVariant
    ? role === "Chirias"
      ? "Locator"
      : "Proprietar"
    : role === "Chirias"
      ? "Chiriaș"
      : "Cumpărător";

  const imobilTitle =
    buildingType === "Casa/Vila"
      ? "Casă / vilă"
      : buildingType === "Teren"
        ? "Teren"
        : buildingType === "Spatiu Comercial"
          ? "Spațiu comercial"
          : "Apartament";

  return {
    persoanaTitle,
    agentTitle: "Agent",
    interesatiTitle: mode === "property" ? "Interesați" : "Interesat de",
    propuseTitle: "Propuse",
    imobilTitle,
    blocTitle: "Bloc",
    imprejurimiTitle: "Cartier",
    transportTitle: "Transport",
  };
}
