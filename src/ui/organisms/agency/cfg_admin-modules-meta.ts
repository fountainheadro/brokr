import { PRIMARY_SELLABLE_MODULE_IDS } from "../../../core/subscription/cfg_modules";
import type { ModuleId } from "../../../core/subscription/typ_subscription";
import { ALL_USER_ROLES, ROLE_DISPLAY_LABELS } from "../../../core/tenancy/svc_rbac";
import type { AgencyModuleConfig, UserRole } from "../../../core/tenancy/typ_tenant-context";
import {
  CERERE_PIPELINE_STATUSES,
  LEAD_PIPELINE_STATUSES,
  PROPRIETATI_STATUSES,
} from "../../../utils/leadClassificationUtils";

export type ModuleOriginPackage = "Basic" | "Pro" | "Expert";

const BASIC_TIER_MODULE_SET = new Set<ModuleId>([
  "mod_contacts",
  "mod_rentals",
  "mod_sales",
  "mod_documents",
  "mod_calendar",
]);

const PRO_TIER_MODULE_SET = new Set<ModuleId>([
  "mod_knowledge_base",
  "mod_public_share",
]);

const MODULE_PACKAGE_PREFIX: Record<ModuleOriginPackage, string> = {
  Basic: "MB",
  Pro: "MP",
  Expert: "ME",
};

/**
 * Returns the lowest agency package tier from which a module originates
 * ("Basic", "Pro", or "Expert"). Even if an agency has a higher plan (e.g. Pro or Expert),
 * modules included in Basic stay marked as "Basic", etc.
 */
export function getModuleOriginPackage(moduleId: ModuleId): ModuleOriginPackage {
  if (BASIC_TIER_MODULE_SET.has(moduleId)) return "Basic";
  if (PRO_TIER_MODULE_SET.has(moduleId)) return "Pro";
  return "Expert";
}

const MODULE_CODE_BY_ID: ReadonlyMap<ModuleId, string> = (() => {
  const counters: Record<ModuleOriginPackage, number> = {
    Basic: 0,
    Pro: 0,
    Expert: 0,
  };
  const map = new Map<ModuleId, string>();
  for (const id of PRIMARY_SELLABLE_MODULE_IDS) {
    const pkg = getModuleOriginPackage(id);
    counters[pkg] += 1;
    map.set(id, `${MODULE_PACKAGE_PREFIX[pkg]}${counters[pkg]}`);
  }
  return map;
})();

/**
 * Returns the permanent per-package sequential module code:
 * - Basic:  MB1, MB2, ...
 * - Pro:    MP1, MP2, ...
 * - Expert: ME1, ME2, ...
 */
export function getModuleCode(moduleId: ModuleId, fallbackIndex = 0): string {
  const known = MODULE_CODE_BY_ID.get(moduleId);
  if (known) return known;
  const pkg = getModuleOriginPackage(moduleId);
  return `${MODULE_PACKAGE_PREFIX[pkg]}${fallbackIndex + 1}`;
}

export const MODULE_BRIEF_DESCRIPTIONS: Partial<Record<ModuleId, string>> = {
  mod_contacts: "Agendă centralizată de contacte, proprietari, chiriași și cumpărători.",
  mod_rentals: "Lead-uri, cereri și proprietăți pentru tranzacțiile de închiriere.",
  mod_sales: "Lead-uri, cereri și proprietăți pentru tranzacțiile de vânzare.",
  mod_documents: "Șabloane, generare contracte, fișe de vizionare și semnare electronică.",
  mod_calendar: "Planificare activități, vizionări și programări în calendarul echipei.",
  mod_knowledge_base: "Academie internă cu proceduri, ghiduri și materiale de instruire.",
  mod_public_share: "Link-uri publice de prezentare a proprietăților cu branding-ul agenției.",
  mod_internal_chat: "Comunicare internă rapidă între membrii echipei agenției.",
  mod_matching: "Corelare automată între cererile clienților și proprietățile disponibile.",
  mod_agency_website: "Website public sincronizat automat cu portofoliul agenției.",
  mod_ai_extraction: "Extragere automată a datelor, descrierilor și fotografiilor cu AI.",
  mod_ai_voice: "Apeluri asistate AI, calificare automată și transcriere lead-uri.",
  mod_ai_assistant: "Asistență AI pentru titluri, descrieri, caracteristici (Map Editor) și foto.",
};

export interface ModuleDetailedInfo {
  overview: string;
  capabilities: string[];
}

export const MODULE_DETAILED_INFO: Partial<Record<ModuleId, ModuleDetailedInfo>> = {
  mod_contacts: {
    overview:
      "Modulul Contacte centralizează toate persoanele fizice și juridice cu care lucrează agenția: proprietari, chiriași, cumpărători și reprezentanți, păstrând istoricul complet al asocierilor cu lead-uri, cereri, proprietăți și documente.",
    capabilities: [
      "Fișe complete pentru persoane fizice și juridice, inclusiv date de identificare pentru contracte",
      "Deduplicare automată după telefon și navigare rapidă către entitățile asociate",
      "Acțiuni directe de apelare, WhatsApp Business și editare inline",
    ],
  },
  mod_rentals: {
    overview:
      "Modulul Închirieri gestionează întregul flux operațional pentru tranzacțiile de închiriere — de la preluarea lead-urilor și calificarea cererilor chiriașilor până la administrarea portofoliului de proprietăți și finalizarea contractelor.",
    capabilities: [
      "Pipeline dedicat pe statusuri pentru Lead-uri, Cereri și Proprietăți de închiriat",
      "Criterii imobiliare detaliate, bugete, garanții, avansuri și disponibilitate",
      "Asociere automată între chiriași, proprietari, agenți și documente de intermediere",
    ],
  },
  mod_sales: {
    overview:
      "Modulul Vânzări acoperă fluxul complet de tranzacționare pentru vânzări imobiliare: preluare lead-uri, administrare cereri cumpărători, gestiune portofoliu proprietăți și urmărire până la antecontract și conversie.",
    capabilities: [
      "Pipeline dedicat pe statusuri pentru Lead-uri, Cereri și Proprietăți de vânzare",
      "Urmărire situație acte, modalitate de achiziție, TVA și condiții de tranzacționare",
      "Integrare nativă cu portofoliul agenției, matching și contracte electronice",
    ],
  },
  mod_documents: {
    overview:
      "Modulul Documente permite crearea de șabloane personalizate cu câmpuri dinamice, generarea rapidă a fișelor de vizionare și a contractelor de intermediere, precum și semnarea electronică securizată cu audit complet.",
    capabilities: [
      "Editor WYSIWYG cu tag-uri dinamice pentru persoane fizice, juridice și proprietăți",
      "Link-uri individuale de semnare electronică și generare automată PDF",
      "Control granular al vizibilității șabloanelor pe roluri de echipă",
    ],
  },
  mod_calendar: {
    overview:
      "Modulul Calendar activități centralizează vizionările, întâlnirile cu clienții, apelurile programate și sarcinile zilnice ale agenților într-o vedere clară pe echipă.",
    capabilities: [
      "Programare vizionări legate direct de proprietăți, cereri și contacte",
      "Vizibilitate pe agendă zilnică, săptămânală și lunară pentru coordonarea echipei",
      "Notificări și urmărire status pentru fiecare activitate planificată",
    ],
  },
  mod_knowledge_base: {
    overview:
      "Modulul Bază de cunoștințe (Academie) oferă un spațiu intern structurat pentru proceduri operaționale, scripturi de apelare, ghiduri de onboarding și materiale de instruire pentru echipă.",
    capabilities: [
      "Articole și ghiduri interne organizate pe categorii ușor de căutat",
      "Acces rapid pentru agenți noi și standardizarea proceselor de lucru",
      "Administrare centralizată a conținutului din zona Administrativ",
    ],
  },
  mod_public_share: {
    overview:
      "Modulul Prezentare proprietăți generează pagini publice optimizate pentru mobil și desktop, personalizate cu identitatea vizuală a agenției, ideale pentru distribuire pe WhatsApp sau SMS.",
    capabilities: [
      "Link-uri publice dedicate per proprietate cu galerii foto și specificații complete",
      "Branding personalizat al agenției și date de contact ale agentului responsabil",
      "Preview OpenGraph curat la distribuirea în aplicațiile de mesagerie",
    ],
  },
  mod_internal_chat: {
    overview:
      "Modulul Chat intern facilitează comunicarea rapidă între membrii echipei (agenți, manageri, call center și back-office) direct în interiorul CRM-ului.",
    capabilities: [
      "Conversații în timp real cu clienții sau între colegii din agenție",
      "Centralizare mesaje WhatsApp Business și istoric comunicare per contact",
      "Acces imediat fără a părăsi fluxul operațional al aplicației",
    ],
  },
  mod_matching: {
    overview:
      "Modulul Matching automat corelează bidirecțional cererile active ale clienților cu proprietățile disponibile din portofoliu, calculând scoruri de potrivire pe criterii reale.",
    capabilities: [
      "Identificare instantă a proprietăților compatibile pentru fiecare cerere",
      "Evaluare pe zonă, buget, număr camere, suprafață și facilități",
      "Flux rapid de trimitere oferte și programare vizionări din ecranul de matching",
    ],
  },
  mod_agency_website: {
    overview:
      "Modulul Site agenție sincronizează automat proprietățile active din portofoliul CRM către website-ul public al agenției, eliminând dubla introducere a datelor.",
    capabilities: [
      "Publicare și actualizare automată a ofertelor pe domeniul propriu al agenției",
      "Integrare cu branding-ul, logo-ul și datele de contact configurate în CRM",
      "Captare lead-uri direct din formularele de contact ale site-ului",
    ],
  },
  mod_ai_extraction: {
    overview:
      "Modulul Extragere Date Imobiliare cu AI preia automat caracteristici, suprafețe, descrieri de marketing și fotografii clasificate din link-uri externe de anunțuri.",
    capabilities: [
      "Completare automată a câmpurilor structurate ale proprietății din URL",
      "Clasificare inteligentă a fotografiilor pe încăperi și deduplicare vizuală",
      "Generare descrieri standardizate conform regulilor agenției",
    ],
  },
  mod_ai_voice: {
    overview:
      "Modulul Asistent Vocal & Apeluri AI asistă echipa în preluarea și inițierea apelurilor, calificarea inițială a lead-urilor și transcrierea automată a discuțiilor.",
    capabilities: [
      "Calificare automată a apelurilor noi și extragere criterii cheie",
      "Transcriere și sumarizare structurată atașată direct în CRM",
      "Reducerea timpului de răspuns pentru lead-urile intrate în afara programului",
    ],
  },
  mod_ai_assistant: {
    overview:
      "Modulul Asistență AI integrează instrumente inteligente în editarea proprietăților: generare automată de titluri, descrieri, auto-completare din Map Editor și organizare foto.",
    capabilities: [
      "Generare titluri și descrieri de marketing adaptate tipului de proprietate",
      "Auto-completare puncte de interes și proximități din harta proprietății",
      "Asistență rapidă pentru verificarea completitudinii anunțurilor înainte de publicare",
    ],
  },
};

/**
 * Resolves the effective staff roles allowed to use a module, defaulting to all roles
 * when the agency has not saved a custom restriction yet.
 */
export function resolveModuleAllowedRoles(config?: AgencyModuleConfig | null): UserRole[] {
  if (Array.isArray(config?.allowedRoles)) {
    return config.allowedRoles;
  }
  return [...ALL_USER_ROLES];
}

/** Formats an array of staff role codes as a comma-separated display string for module cards. */
export function formatModuleRolesList(roles: readonly UserRole[]): string {
  if (!roles || roles.length === 0) return "-";
  return roles.map((r) => ROLE_DISPLAY_LABELS[r] || r).join(", ");
}

/** Maps internal staff role codes to their Romanian UI display labels for TagMultiSelect. */
export function getRoleLabelsFromRoles(roles: readonly UserRole[]): string[] {
  return roles.map((r) => ROLE_DISPLAY_LABELS[r] || r);
}

/** Converts selected Romanian role display labels back to canonical UserRole codes. */
export function getRolesFromRoleLabels(labels: readonly string[]): UserRole[] {
  const labelSet = new Set(labels);
  return ALL_USER_ROLES.filter((role) => labelSet.has(ROLE_DISPLAY_LABELS[role]));
}

export type ModuleLimitSectionIconKey =
  | "leads"
  | "cereri"
  | "proprietati"
  | "contacts"
  | "documents"
  | "templates"
  | "calendar"
  | "academy"
  | "share"
  | "chat"
  | "matching"
  | "website"
  | "ai";

export interface ModuleLimitSectionDef {
  key: string;
  domId: string;
  title: string;
  description: string;
  iconKey: ModuleLimitSectionIconKey;
  fields: ReadonlyArray<{ id: string; label: string }>;
}

const PROPERTY_STATUS_FIELDS: ReadonlyArray<{ id: string; label: string }> =
  PROPRIETATI_STATUSES.map((status) => ({
    id: status,
    label: status === "Sterse" ? "Șterse" : status,
  }));

const VERTICAL_PIPELINE_SECTIONS: ReadonlyArray<ModuleLimitSectionDef> = [
  {
    key: "leads",
    domId: "sec-leads",
    title: "Leads",
    description:
      "Setează limita maximă permisă per status pentru lead-uri. Lasă câmpul gol pentru nelimitat.",
    iconKey: "leads",
    fields: LEAD_PIPELINE_STATUSES,
  },
  {
    key: "cereri",
    domId: "sec-cereri",
    title: "Cereri",
    description:
      "Setează limita maximă permisă per status pentru cereri. Lasă câmpul gol pentru nelimitat.",
    iconKey: "cereri",
    fields: CERERE_PIPELINE_STATUSES,
  },
  {
    key: "proprietati",
    domId: "sec-proprietati",
    title: "Proprietăți",
    description:
      "Setează limita maximă permisă per status pentru proprietăți. Lasă câmpul gol pentru nelimitat.",
    iconKey: "proprietati",
    fields: PROPERTY_STATUS_FIELDS,
  },
];

const MODULE_LIMIT_SECTIONS_MAP: Partial<Record<ModuleId, ReadonlyArray<ModuleLimitSectionDef>>> = {
  mod_rentals: VERTICAL_PIPELINE_SECTIONS,
  mod_sales: VERTICAL_PIPELINE_SECTIONS,
  mod_contacts: [
    {
      key: "contacte",
      domId: "sec-contacte",
      title: "Contacte",
      description:
        "Setează limitele maxime permise pe tip de contact. Lasă câmpul gol pentru nelimitat.",
      iconKey: "contacts",
      fields: [
        { id: "PersoanaFizica", label: "Persoane fizice" },
        { id: "PersoanaJuridica", label: "Persoane juridice" },
        { id: "TotalPerAgent", label: "Total per agent" },
      ],
    },
  ],
  mod_documents: [
    {
      key: "sabloane",
      domId: "sec-sabloane",
      title: "Șabloane",
      description:
        "Setează limitele pentru șabloanele de documente ale agenției. Lasă câmpul gol pentru nelimitat.",
      iconKey: "templates",
      fields: [
        { id: "Active", label: "Șabloane active" },
        { id: "MaxSemnatari", label: "Semnatari max / șablon" },
      ],
    },
    {
      key: "documente",
      domId: "sec-documente",
      title: "Documente generate",
      description:
        "Setează limita maximă permisă per status pentru documentele generate. Lasă câmpul gol pentru nelimitat.",
      iconKey: "documents",
      fields: [
        { id: "Draft", label: "Draft" },
        { id: "Trimis", label: "Trimis" },
        { id: "PartialSemnat", label: "Parțial semnat" },
        { id: "Semnat", label: "Semnat" },
      ],
    },
  ],
  mod_calendar: [
    {
      key: "activitati",
      domId: "sec-activitati",
      title: "Activități",
      description:
        "Setează limitele zilnice sau active pe tip de activitate. Lasă câmpul gol pentru nelimitat.",
      iconKey: "calendar",
      fields: [
        { id: "Vizionari", label: "Vizionări" },
        { id: "Intalniri", label: "Întâlniri" },
        { id: "Apeluri", label: "Apeluri programate" },
        { id: "Taskuri", label: "Task-uri" },
      ],
    },
  ],
  mod_knowledge_base: [
    {
      key: "ghiduri",
      domId: "sec-ghiduri",
      title: "Ghiduri și articole",
      description:
        "Setează limitele pentru resursele interne din Academie. Lasă câmpul gol pentru nelimitat.",
      iconKey: "academy",
      fields: [
        { id: "Articole", label: "Articole active" },
        { id: "Categorii", label: "Categorii" },
      ],
    },
  ],
  mod_public_share: [
    {
      key: "linkuri_publice",
      domId: "sec-linkuri-publice",
      title: "Link-uri publice",
      description:
        "Setează limitele pentru prezentările publice distribuite clienților. Lasă câmpul gol pentru nelimitat.",
      iconKey: "share",
      fields: [
        { id: "ActivePerAgent", label: "Link-uri active / agent" },
        { id: "ValabilitateZile", label: "Valabilitate implicită (zile)" },
      ],
    },
  ],
  mod_internal_chat: [
    {
      key: "conversatii",
      domId: "sec-conversatii",
      title: "Conversații",
      description:
        "Setează limitele operaționale pentru modulul de chat. Lasă câmpul gol pentru nelimitat.",
      iconKey: "chat",
      fields: [
        { id: "ActivePerAgent", label: "Conversații active / agent" },
        { id: "MaxAtasamentMb", label: "Dimensiune max atașament (MB)" },
      ],
    },
  ],
  mod_matching: [
    {
      key: "matching",
      domId: "sec-matching",
      title: "Matching",
      description:
        "Configurează pragurile și limitele rezultatelor de potrivire. Lasă câmpul gol pentru implicit.",
      iconKey: "matching",
      fields: [
        { id: "ScorMinim", label: "Scor minim potrivire (%)" },
        { id: "MaxRezultate", label: "Rezultate max / cerere" },
        { id: "TolerantaBuget", label: "Toleranță buget (%)" },
      ],
    },
  ],
  mod_agency_website: [
    {
      key: "site_oferte",
      domId: "sec-site-oferte",
      title: "Oferte publicate",
      description:
        "Setează limitele pentru proprietățile publicate pe site-ul agenției. Lasă câmpul gol pentru nelimitat.",
      iconKey: "website",
      fields: [
        { id: "ProprietatiPublicate", label: "Proprietăți publicate max" },
        { id: "ImaginiPerProprietate", label: "Imagini max / proprietate" },
      ],
    },
  ],
  mod_ai_extraction: [
    {
      key: "extrageri_ai",
      domId: "sec-extrageri-ai",
      title: "Extrageri AI",
      description:
        "Setează limitele de utilizare per agent pentru extragerea automată cu AI. Lasă câmpul gol pentru nelimitat.",
      iconKey: "ai",
      fields: [
        { id: "PeZiPerAgent", label: "Extrageri / zi / agent" },
        { id: "PeLunaPerAgent", label: "Extrageri / lună / agent" },
      ],
    },
  ],
  mod_ai_voice: [
    {
      key: "apeluri_ai",
      domId: "sec-apeluri-ai",
      title: "Apeluri AI",
      description:
        "Setează limitele de utilizare per agent pentru apelurile asistate AI. Lasă câmpul gol pentru nelimitat.",
      iconKey: "ai",
      fields: [
        { id: "ApeluriZiPerAgent", label: "Apeluri / zi / agent" },
        { id: "MinuteLunaPerAgent", label: "Minute / lună / agent" },
      ],
    },
  ],
  mod_ai_assistant: [
    {
      key: "generari_ai",
      domId: "sec-generari-ai",
      title: "Generări AI",
      description:
        "Setează limitele de utilizare per agent pentru asistența AI. Lasă câmpul gol pentru nelimitat.",
      iconKey: "ai",
      fields: [
        { id: "DescrieriZiPerAgent", label: "Titluri & descrieri / zi / agent" },
        { id: "MapEditorZiPerAgent", label: "Auto-completări Map Editor / zi" },
      ],
    },
  ],
};

export function getModuleLimitSections(
  moduleId: ModuleId
): ReadonlyArray<ModuleLimitSectionDef> {
  return MODULE_LIMIT_SECTIONS_MAP[moduleId] || [];
}

/** Builds editable string draft values for a module limit section from persisted numbers. */
export function buildModuleSectionDraft(
  fields: ReadonlyArray<{ id: string }>,
  saved?: Record<string, number | null>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const field of fields) {
    const val = saved?.[field.id];
    out[field.id] = typeof val === "number" && Number.isFinite(val) ? String(val) : "";
  }
  return out;
}

/** Parses numeric string draft values back into bounded integers or null (unlimited). */
export function parseModuleSectionDraft(
  fields: ReadonlyArray<{ id: string }>,
  draft: Record<string, string>
): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const field of fields) {
    const raw = (draft[field.id] ?? "").trim();
    if (!raw) {
      out[field.id] = null;
    } else {
      const n = Number(raw);
      out[field.id] = Number.isFinite(n) && n >= 0 ? Math.min(999999, Math.floor(n)) : null;
    }
  }
  return out;
}

/** Computes completion percentage (0–100) for a module limit section in the jump nav. */
export function computeModuleSectionCompletion(
  fields: ReadonlyArray<{ id: string }>,
  saved?: Record<string, number | null>
): number {
  if (fields.length === 0) return 0;
  let filled = 0;
  for (const field of fields) {
    if (typeof saved?.[field.id] === "number" && Number.isFinite(saved[field.id])) {
      filled += 1;
    }
  }
  return Math.round((filled / fields.length) * 100);
}
