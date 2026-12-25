/**
 * Declarative External Portal Catalog & Credential Schema Registry.
 *
 * Designed for scaling cleanly to dozens of real-estate portals (Publi24/Romimo,
 * Storia.ro, Imobiliare.ro, OLX.ro, Anuntul.ro, etc.). Adding a new portal only
 * requires registering its `ExternalPortalProvider` adapter and adding one entry
 * here — Agency Admin, Add Property, and Property Detail UIs render automatically.
 */

export type PortalCredentialFieldType = "text" | "email" | "password" | "tel" | "select";

export interface PortalCredentialFieldSchema {
  key: string;
  label: string;
  type: PortalCredentialFieldType;
  required?: boolean;
  placeholder?: string;
  helperText?: string;
  secret?: boolean;
  options?: Array<{ value: string; label: string }>;
}

export interface PortalPublishOptionSchema {
  key: string;
  label: string;
  description: string;
  defaultValue: boolean;
}

export interface PortalCatalogEntry {
  providerId: string;
  displayName: string;
  shortCode: string;
  accentBgClass: string;
  accentTextClass: string;
  accentBorderClass: string;
  websiteUrl: string;
  tagline: string;
  description: string;
  partnerNetworkNote?: string;
  status: "active" | "coming_soon";
  credentialFields: PortalCredentialFieldSchema[];
  publishOptions?: PortalPublishOptionSchema[];
}

export const PORTAL_CATALOG: readonly PortalCatalogEntry[] = [
  {
    providerId: "publi24_romimo",
    displayName: "Publi24.ro & Romimo.ro",
    shortCode: "P24",
    accentBgClass: "bg-amber-50",
    accentTextClass: "text-amber-800",
    accentBorderClass: "border-amber-200",
    websiteUrl: "https://www.publi24.ro",
    tagline: "Publicare simultană pe Publi24.ro și Romimo.ro (Import API V2)",
    description:
      "Publică, actualizează, pune pe pauză, repostează și retrage anunțuri automat prin Import API V2. Anunțurile publicate pe Romimo/Publi24 se sincronizează pe ambele platforme.",
    partnerNetworkNote: "Publicarea sincronizează automat anunțul atât pe Publi24.ro, cât și pe Romimo.ro.",
    status: "active",
    credentialFields: [
      {
        key: "apiKey",
        label: "API Key (Import API V2)",
        type: "password",
        required: true,
        secret: true,
        placeholder: "Introduceți cheia API primită de la Publi24 / Romimo",
        helperText: "Cheia API unică din email-ul de integrare Romimo / Publi24.",
      },
      {
        key: "accountEmail",
        label: "Adresa de email cont Romimo / Publi24",
        type: "email",
        required: true,
        placeholder: "ex. agentie@domeniu.ro",
        helperText: "Adresa contului cu pachet activ pe platforma Romimo / Publi24.",
      },
      {
        key: "defaultContactName",
        label: "Nume contact implicit (opțional)",
        type: "text",
        required: false,
        placeholder: "ex. Echipa Agenției",
        helperText:
          "Dacă este completat, va fi folosit implicit pentru toate anunțurile publicate; dacă rămâne gol, se va folosi numele agentului asociat.",
      },
      {
        key: "defaultContactPhone",
        label: "Telefon contact implicit (opțional)",
        type: "tel",
        required: false,
        placeholder: "ex. 07xx xxx xxx",
        helperText: "Folosit ca fallback dacă agentul asignat nu are telefon configurat.",
      },
    ],
    publishOptions: [
      {
        key: "promoted",
        label: "Promovare anunț",
        description: "Promovează anunțul dacă pachetul activ dispune de promovări disponibile.",
        defaultValue: false,
      },
      {
        key: "allowWhatsApp",
        label: "Afișează buton WhatsApp",
        description: "Afișează butonul «Contactează pe WhatsApp» lângă numărul de telefon.",
        defaultValue: true,
      },
    ],
  },
  {
    providerId: "storia_ro",
    displayName: "Storia.ro",
    shortCode: "STO",
    accentBgClass: "bg-indigo-50",
    accentTextClass: "text-indigo-800",
    accentBorderClass: "border-indigo-200",
    websiteUrl: "https://www.storia.ro",
    tagline: "Storia.ro Real Estate Partner API",
    description:
      "Integrare directă prin Partner API Storia.ro pentru publicare, actualizare, pauză și sincronizare status.",
    status: "active",
    credentialFields: [
      {
        key: "clientId",
        label: "Client ID (OAuth2)",
        type: "text",
        required: false,
        placeholder: "Client ID Storia Partner API",
      },
      {
        key: "clientSecret",
        label: "Client Secret (OAuth2)",
        type: "password",
        required: false,
        secret: true,
        placeholder: "Client Secret Storia Partner API",
      },
      {
        key: "apiKey",
        label: "Partner API Key (alternativă OAuth2)",
        type: "password",
        required: false,
        secret: true,
        placeholder: "Bearer API Key Storia (dacă nu folosiți OAuth2)",
      },
      {
        key: "environment",
        label: "Mediu API",
        type: "select",
        required: false,
        options: [
          { value: "production", label: "Producție (api.storia.ro)" },
          { value: "sandbox", label: "Sandbox (api.sandbox.storia.ro)" },
        ],
      },
    ],
  },
  {
    providerId: "imobiliare_ro",
    displayName: "Imobiliare.ro",
    shortCode: "IMO",
    accentBgClass: "bg-emerald-50",
    accentTextClass: "text-emerald-800",
    accentBorderClass: "border-emerald-200",
    websiteUrl: "https://www.imobiliare.ro",
    tagline: "Publicare directă pe Imobiliare.ro (Publishing API v3)",
    description:
      "Publică, actualizează, pune pe pauză (draft), retrage și sincronizează statusul anunțurilor direct prin API-ul oficial Imobiliare.ro v3.",
    partnerNetworkNote:
      "Atenție la activarea contului live Imobiliare.ro: activarea legăturii API necesită ștergerea tuturor ofertelor și agenților existenți din ImoPro (nu există import invers). Asigurați-vă că aveți agenții și anunțurile deja în CRM înainte de confirmarea golirii contului; agenții din CRM sunt creați automat în Imobiliare.ro la publicare.",
    status: "active",
    credentialFields: [
      {
        key: "username",
        label: "Username / Cod cont API Imobiliare.ro",
        type: "text",
        required: true,
        placeholder: "ex. X36V",
        helperText:
          "Codul de cont / username-ul API furnizat de Imobiliare.ro (ex. X36V) pentru autentificarea POST /api/v1/auth/oauth/token.",
      },
      {
        key: "password",
        label: "Parolă API Imobiliare.ro",
        type: "password",
        required: true,
        secret: true,
        placeholder: "Introduceți parola contului API Imobiliare.ro",
        helperText: "Stocată criptat AES-256-GCM în seiful backend; nu este afișată niciodată în interfață.",
      },
      {
        key: "defaultAgentId",
        label: "ID Agent implicit Imobiliare.ro (opțional)",
        type: "text",
        required: false,
        placeholder: "ex. 121 (lăsați gol pentru potrivire / creare automată)",
        helperText:
          "Dacă rămâne gol, CRM-ul caută automat agentul proprietății după email în Imobiliare.ro și îl creează automat prin API dacă lipsește.",
      },
      {
        key: "environment",
        label: "Mediu API",
        type: "select",
        required: false,
        options: [
          { value: "production", label: "Producție / Test live (www.imobiliare.ro)" },
          { value: "staging", label: "Staging (imo-prop-staging-web.ringier.tech)" },
        ],
      },
    ],
    publishOptions: [
      {
        key: "publishAsDraft",
        label: "Salvează ca ciornă (Draft)",
        description:
          "Trimite anunțul și fotografiile pe Imobiliare.ro în starea «draft» (nepublicat) pentru revizuire înainte de activare.",
        defaultValue: false,
      },
    ],
  },
  {
    providerId: "olx_ro",
    displayName: "OLX.ro",
    shortCode: "OLX",
    accentBgClass: "bg-teal-50",
    accentTextClass: "text-teal-800",
    accentBorderClass: "border-teal-200",
    websiteUrl: "https://www.olx.ro",
    tagline: "OLX.ro Partner API",
    description: "Integrare planificată pentru publicarea directă pe OLX Imobiliare.",
    status: "coming_soon",
    credentialFields: [],
  },
  {
    providerId: "anuntul_ro",
    displayName: "Anuntul.ro",
    shortCode: "ANU",
    accentBgClass: "bg-rose-50",
    accentTextClass: "text-rose-800",
    accentBorderClass: "border-rose-200",
    websiteUrl: "https://www.anuntul.ro",
    tagline: "Anunțul Telefonic API / Feed",
    description: "Integrare planificată pentru publicarea anunțurilor imobiliare pe Anuntul.ro.",
    status: "coming_soon",
    credentialFields: [],
  },
] as const;

const CATALOG_MAP = new Map<string, PortalCatalogEntry>(
  PORTAL_CATALOG.map((entry) => [entry.providerId, entry])
);

export function getPortalCatalogEntry(providerId: string): PortalCatalogEntry | undefined {
  return CATALOG_MAP.get(providerId);
}

export function listActiveCatalogPortals(): PortalCatalogEntry[] {
  return PORTAL_CATALOG.filter((entry) => entry.status === "active");
}

export function listAllCatalogPortals(): PortalCatalogEntry[] {
  return [...PORTAL_CATALOG];
}

/**
 * Maximum title and description character limits enforced by active real-estate portals:
 * - Imobiliare.ro: title 80, description 21,000
 * - Publi24.ro & Romimo.ro: title 100, description 8,000
 * - Storia.ro: title 150, description 10,000
 */
export const PORTAL_TEXT_LIMITS = {
  imobiliare_ro: { titleMax: 80, descriptionMax: 21_000 },
  publi24_romimo: { titleMax: 100, descriptionMax: 8_000 },
  storia_ro: { titleMax: 150, descriptionMax: 10_000 },
} as const;

export const SHORTEST_PORTAL_TITLE_MAX = Math.min(
  ...Object.values(PORTAL_TEXT_LIMITS).map((limits) => limits.titleMax)
);

export const SHORTEST_PORTAL_DESCRIPTION_MAX = Math.min(
  ...Object.values(PORTAL_TEXT_LIMITS).map((limits) => limits.descriptionMax)
);

