import { ADMINISTRATIV_NAV_TREE } from "./cfg_admin-workspace-nav";
import {
  DEFAULT_MODULE_DEFINITIONS,
  PRIMARY_SELLABLE_MODULE_IDS,
} from "../subscription/cfg_modules";
import type { ModuleId } from "../subscription/typ_subscription";
import { SOCIAL_MEDIA_PLATFORMS } from "./cfg_social-media-platforms";
import { listAllCatalogPortals } from "../portals/cfg_portal-catalog";
import type { UserRole } from "../tenancy/typ_tenant-context";
import { normalizeSearchText } from "../../utils/crmSearchMatcher";

export type AdminSearchEntryKind = "page" | "section";

export interface AdminSearchIndexItem {
  id: string;
  kind: AdminSearchEntryKind;
  title: string;
  subtitle: string;
  breadcrumb: string;
  path: string;
  routeId: string;
  keywords: string[];
  /** Optional target step when opening Administrativ > Documente */
  documentStep?: 1 | 2 | 3 | 4;
  /** Optional DOM element ID to scroll into view inside the target page */
  sectionAnchorId?: string;
  /** Optional operational module ID to auto-expand in Configurare > Module */
  moduleId?: ModuleId;
}

const ROLE_TO_ADMIN_TEAM_PATH: Record<UserRole, string> = {
  call_center: "/agency/admin/echipa/call-center",
  agent: "/agency/admin/echipa/agenti",
  back_office: "/agency/admin/echipa/back-office",
  manager: "/agency/admin/echipa/management",
  administrator: "/agency/admin/echipa/administratori",
};

/** Maps a member's canonical RBAC role to its Administrativ > Echipă route path. */
export function resolveAdminTeamPathForRole(role: UserRole): string {
  return ROLE_TO_ADMIN_TEAM_PATH[role] || "/agency/admin/echipa/agenti";
}

function buildNavPageItems(): AdminSearchIndexItem[] {
  const items: AdminSearchIndexItem[] = [];

  for (const group of ADMINISTRATIV_NAV_TREE) {
    if (!group.children || group.children.length === 0) {
      items.push({
        id: `page:${group.id}`,
        kind: "page",
        title: group.label,
        subtitle: group.description,
        breadcrumb: `Administrativ › ${group.label}`,
        path: group.path,
        routeId: group.id,
        keywords: [group.label, group.description, group.id],
      });
      continue;
    }

    for (const sub of group.children) {
      if (!sub.children || sub.children.length === 0) {
        items.push({
          id: `page:${sub.id}`,
          kind: "page",
          title: `${group.label} — ${sub.label}`,
          subtitle: sub.description,
          breadcrumb: `Administrativ › ${group.label} › ${sub.label}`,
          path: sub.path,
          routeId: sub.id,
          keywords: [group.label, sub.label, sub.description, sub.id],
        });
        continue;
      }

      for (const leaf of sub.children) {
        items.push({
          id: `page:${leaf.id}`,
          kind: "page",
          title: `${sub.label} — ${leaf.label}`,
          subtitle: leaf.description,
          breadcrumb: `Administrativ › ${group.label} › ${sub.label} › ${leaf.label}`,
          path: leaf.path,
          routeId: leaf.id,
          keywords: [group.label, sub.label, leaf.label, leaf.description, leaf.id],
        });
      }
    }
  }

  return items;
}

function buildInPageSectionItems(): AdminSearchIndexItem[] {
  const sections: AdminSearchIndexItem[] = [
    // Documente wizard steps
    {
      id: "section:documente-step-1",
      kind: "section",
      title: "1. Informații document",
      subtitle: "Denumire document, categorie și vizibilitate pe roluri",
      breadcrumb: "Administrativ › Documente › Pasul 1",
      path: "/agency/admin/documente",
      routeId: "documente",
      documentStep: 1,
      keywords: [
        "informatii",
        "categorie",
        "vizibilitate",
        "roluri",
        "contract",
        "antecontract",
        "documente",
        "pasul 1",
      ],
    },
    {
      id: "section:documente-step-2",
      kind: "section",
      title: "2. Semnatari document",
      subtitle: "Configurare listă semnatari, titlu și opțiune utilizator curent",
      breadcrumb: "Administrativ › Documente › Pasul 2",
      path: "/agency/admin/documente",
      routeId: "documente",
      documentStep: 2,
      keywords: ["semnatari", "semnatar", "utilizator curent", "documente", "pasul 2"],
    },
    {
      id: "section:documente-step-3",
      kind: "section",
      title: "3. Conținut document",
      subtitle: "Editor text, import .docx și câmpuri dinamice",
      breadcrumb: "Administrativ › Documente › Pasul 3",
      path: "/agency/admin/documente",
      routeId: "documente",
      documentStep: 3,
      keywords: ["continut", "creare", "docx", "import", "editor", "variabile", "campuri", "documente", "pasul 3"],
    },
    {
      id: "section:documente-step-4",
      kind: "section",
      title: "4. Previzualizare PDF & Semnături",
      subtitle: "Verificare PDF, casete de semnătură și publicare șablon",
      breadcrumb: "Administrativ › Documente › Pasul 4",
      path: "/agency/admin/documente",
      routeId: "documente",
      documentStep: 4,
      keywords: ["previzualizare", "pdf", "semnatura", "publica", "sablon", "documente", "pasul 4"],
    },

    // Configurare > Identitate > Date generale
    {
      id: "section:identitate-general",
      kind: "section",
      title: "Date generale agenție",
      subtitle: "Nume agenție, Tenant ID, email oficial și telefon asistență",
      breadcrumb: "Administrativ › Configurare › Identitate › Date generale",
      path: "/agency/admin/configurare/identitate/date-generale",
      routeId: "configurare-identitate-date-generale",
      sectionAnchorId: "admin-section-identitate-general",
      keywords: ["nume agentie", "email", "telefon", "contact", "tenant", "date generale", "identitate"],
    },
    {
      id: "section:identitate-domain",
      kind: "section",
      title: "Subdomeniu & Domeniu personalizat DNS",
      subtitle: "Configurare subdomeniu, domeniu custom și verificare DNS",
      breadcrumb: "Administrativ › Configurare › Identitate › Date generale",
      path: "/agency/admin/configurare/identitate/date-generale",
      routeId: "configurare-identitate-date-generale",
      sectionAnchorId: "admin-section-identitate-domain",
      keywords: ["domeniu", "subdomeniu", "dns", "cname", "website", "url", "identitate"],
    },

    // Configurare > Identitate > Branding
    {
      id: "section:identitate-logo",
      kind: "section",
      title: "Logo Primar & Logo Watermark",
      subtitle: "Încărcare logo principal al agenției și logo watermark pentru imagini",
      breadcrumb: "Administrativ › Configurare › Identitate › Branding",
      path: "/agency/admin/configurare/identitate/branding",
      routeId: "configurare-identitate-branding",
      sectionAnchorId: "admin-section-identitate-logo",
      keywords: ["logo", "watermark", "sigla", "imagine", "branding", "identitate"],
    },
    {
      id: "section:identitate-colors",
      kind: "section",
      title: "Culori de Brand & Accente Vizuale",
      subtitle: "Culoare primară, culoare accent și resetare la tema implicită",
      breadcrumb: "Administrativ › Configurare › Identitate › Branding",
      path: "/agency/admin/configurare/identitate/branding",
      routeId: "configurare-identitate-branding",
      sectionAnchorId: "admin-section-identitate-colors",
      keywords: ["culori", "culoare", "paleta", "tema", "brand", "accent", "hex", "branding"],
    },

    // Configurare > WhatsApp
    {
      id: "section:whatsapp-meta",
      kind: "section",
      title: "Date identificare Meta & Rutare CRM",
      subtitle: "Număr WhatsApp Business, Phone Number ID, WABA ID și Webhook Callback URL",
      breadcrumb: "Administrativ › Configurare › WhatsApp",
      path: "/agency/admin/configurare/whatsapp",
      routeId: "configurare-whatsapp",
      sectionAnchorId: "admin-section-whatsapp-meta",
      keywords: ["whatsapp", "meta", "waba", "webhook", "numar", "rutare", "api"],
    },
    {
      id: "section:whatsapp-templates",
      kind: "section",
      title: "Șabloane mesaje aprobate WhatsApp",
      subtitle: "Administrare și sincronizare șabloane aprobate în Meta WhatsApp Business",
      breadcrumb: "Administrativ › Configurare › WhatsApp",
      path: "/agency/admin/configurare/whatsapp",
      routeId: "configurare-whatsapp",
      sectionAnchorId: "admin-section-whatsapp-templates",
      keywords: ["whatsapp", "sabloane", "mesaje", "aprobate", "template", "meta"],
    },
  ];

  // Operational modules under Configurare > Module
  for (const mod of DEFAULT_MODULE_DEFINITIONS) {
    if (!PRIMARY_SELLABLE_MODULE_IDS.includes(mod.id)) continue;
    sections.push({
      id: `section:module-${mod.id}`,
      kind: "section",
      title: `Modul: ${mod.name}`,
      subtitle: mod.description,
      breadcrumb: "Administrativ › Configurare › Module",
      path: "/agency/admin/configurare/module",
      routeId: "configurare-module",
      moduleId: mod.id,
      keywords: ["modul", "module", "operational", mod.name, mod.description, mod.id],
    });
  }

  // Real estate portals under Configurare > Publicare
  for (const portal of listAllCatalogPortals()) {
    if (portal.status !== "active") continue;
    sections.push({
      id: `section:portal-${portal.providerId}`,
      kind: "section",
      title: `Portal: ${portal.displayName}`,
      subtitle: portal.tagline || "Configurare credențiale API și activare publicare",
      breadcrumb: "Administrativ › Configurare › Publicare",
      path: "/agency/admin/configurare/publicare",
      routeId: "configurare-publicare",
      keywords: ["portal", "publicare", "export", "api", portal.displayName, portal.providerId],
    });
  }

  // Social media platforms under Configurare > Social media
  for (const platform of SOCIAL_MEDIA_PLATFORMS) {
    sections.push({
      id: `section:social-${platform.id}`,
      kind: "section",
      title: `Social media: ${platform.label}`,
      subtitle: platform.description,
      breadcrumb: "Administrativ › Configurare › Social media",
      path: "/agency/admin/configurare/social-media",
      routeId: "configurare-social-media",
      keywords: ["social media", "sursa", "call center", platform.label, platform.description],
    });
  }

  return sections;
}

let cachedIndex: AdminSearchIndexItem[] | null = null;

export function getAdministrativSearchIndex(): AdminSearchIndexItem[] {
  if (!cachedIndex) {
    cachedIndex = [...buildNavPageItems(), ...buildInPageSectionItems()];
  }
  return cachedIndex;
}

export function searchAdministrativPagesAndSections(rawQuery: string): AdminSearchIndexItem[] {
  const q = normalizeSearchText(rawQuery);
  if (!q) return [];
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];

  const index = getAdministrativSearchIndex();
  const scored: Array<{ item: AdminSearchIndexItem; score: number }> = [];

  for (const item of index) {
    const titleNorm = normalizeSearchText(item.title);
    const breadcrumbNorm = normalizeSearchText(item.breadcrumb);
    const fullHaystack = normalizeSearchText(
      `${item.title} ${item.breadcrumb} ${item.subtitle} ${item.keywords.join(" ")}`
    );

    const allMatch = tokens.every((tok) => fullHaystack.includes(tok));
    if (!allMatch) continue;

    let score = item.kind === "page" ? 20 : 10;
    if (titleNorm.startsWith(q)) score += 60;
    else if (titleNorm.includes(q)) score += 40;
    else if (breadcrumbNorm.includes(q)) score += 25;

    scored.push({ item, score });
  }

  scored.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title, "ro"));
  return scored.slice(0, 10).map((entry) => entry.item);
}
