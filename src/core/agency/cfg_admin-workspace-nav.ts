export interface AdministrativNavLeaf {
  id: string;
  label: string;
  path: string;
  description: string;
}

export interface AdministrativNavSubGroup {
  id: string;
  label: string;
  path: string;
  description: string;
  children?: AdministrativNavLeaf[];
}

export interface AdministrativNavGroup {
  id: string;
  label: string;
  path: string;
  description: string;
  children?: AdministrativNavSubGroup[];
}

/**
 * Canonical navigation tree for the new Administrativ (Agency Admin) workspace.
 * Supports up to 3 levels: Top-level -> Group/Sub-item -> Nested Leaf (under Configurare).
 */
export const ADMINISTRATIV_NAV_TREE: AdministrativNavGroup[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    path: "/agency/admin",
    description:
      "Privire de ansamblu asupra activității administrative a agenției, echipei și configurărilor active.",
  },
  {
    id: "rapoarte",
    label: "Rapoarte",
    path: "/agency/admin/rapoarte/call-center",
    description: "Indicatori de performanță și rapoarte operaționale pentru departamentele agenției.",
    children: [
      {
        id: "rapoarte-call-center",
        label: "Call Center",
        path: "/agency/admin/rapoarte/call-center",
        description: "Rapoarte de volum, timpi de răspuns și conversii pentru echipa Call Center.",
      },
      {
        id: "rapoarte-agenti",
        label: "Agenți",
        path: "/agency/admin/rapoarte/agenti",
        description: "Performanță individuală, tranzacții, vizionări și obiective ale agenților.",
      },
    ],
  },
  {
    id: "echipa",
    label: "Echipă",
    path: "/agency/admin/echipa/call-center",
    description: "Administrarea membrilor agenției, structurați pe roluri și departamente.",
    children: [
      {
        id: "echipa-call-center",
        label: "Call Center",
        path: "/agency/admin/echipa/call-center",
        description: "Membrii cu rol de Call Center, alocări de lead-uri și permisiuni.",
      },
      {
        id: "echipa-agenti",
        label: "Agenți",
        path: "/agency/admin/echipa/agenti",
        description: "Agenții imobiliari ai agenției, comisioane și zone atribuite.",
      },
      {
        id: "echipa-back-office",
        label: "Back Office",
        path: "/agency/admin/echipa/back-office",
        description: "Echipa de suport administrativ și procesare documente.",
      },
      {
        id: "echipa-management",
        label: "Management",
        path: "/agency/admin/echipa/management",
        description: "Managerii de echipă și coordonatorii operaționali.",
      },
      {
        id: "echipa-administratori",
        label: "Administratori",
        path: "/agency/admin/echipa/administratori",
        description: "Conturile cu drepturi complete de administrare ale agenției.",
      },
    ],
  },
  {
    id: "comunicare",
    label: "Comunicare",
    path: "/agency/admin/comunicare/chat",
    description: "Canale interne de comunicare, informare și instruire pentru echipa agenției.",
    children: [
      {
        id: "comunicare-chat",
        label: "Chat",
        path: "/agency/admin/comunicare/chat",
        description: "Conversații WhatsApp Business cu clienții CRM și configurarea canalului de mesagerie.",
      },
      {
        id: "comunicare-academie",
        label: "Academie",
        path: "/agency/admin/comunicare/academie",
        description: "Ghiduri interne, proceduri și materiale de onboarding pentru agenție.",
      },
    ],
  },
  {
    id: "documente",
    label: "Documente",
    path: "/agency/admin/documente",
    description: "Șabloane de contracte, fișe de vizionare și arhiva administrativă a documentelor.",
  },
  {
    id: "configurare",
    label: "Configurare",
    path: "/agency/admin/configurare/identitate/date-generale",
    description: "Identitatea agenției și regulile de funcționare pentru fiecare modul operațional.",
    children: [
      {
        id: "configurare-identitate",
        label: "Identitate",
        path: "/agency/admin/configurare/identitate/date-generale",
        description: "Datele oficiale și elementele de identitate vizuală ale agenției.",
        children: [
          {
            id: "configurare-identitate-date-generale",
            label: "Date generale",
            path: "/agency/admin/configurare/identitate/date-generale",
            description: "Informații fiscale, adresă, date de contact și detalii generale ale agenției.",
          },
          {
            id: "configurare-identitate-branding",
            label: "Branding",
            path: "/agency/admin/configurare/identitate/branding",
            description: "Logo, paletă de culori, watermark și elemente de prezentare publică.",
          },
        ],
      },
      {
        id: "configurare-module",
        label: "Module",
        path: "/agency/admin/configurare/module",
        description:
          "Activarea sau dezactivarea vizibilității modulelor în zona Operațional pentru toți utilizatorii agenției.",
      },
      {
        id: "configurare-publicare",
        label: "Publicare",
        path: "/agency/admin/configurare/publicare",
        description:
          "Configurarea conturilor API ale agenției pentru portalurile imobiliare (Publi24, Storia, Imobiliare.ro).",
      },
      {
        id: "configurare-social-media",
        label: "Social media",
        path: "/agency/admin/configurare/social-media",
        description:
          "Activarea platformelor social media disponibile ca surse pentru Call Center și rapoarte.",
      },
      {
        id: "configurare-whatsapp",
        label: "WhatsApp",
        path: "/agency/admin/configurare/whatsapp",
        description:
          "Configurarea numărului WhatsApp Business Cloud API, webhook-ului Meta și șabloanelor aprobate.",
      },
    ],
  },
  {
    id: "abonament",
    label: "Abonament",
    path: "/agency/admin/abonament/configurare",
    description: "Planul activ al agenției, metodele de plată și istoricul facturilor.",
    children: [
      {
        id: "abonament-configurare",
        label: "Configurare",
        path: "/agency/admin/abonament/configurare",
        description: "Planul curent, modulele incluse, limitele de utilizatori și opțiunile de upgrade.",
      },
      {
        id: "abonament-metode-de-plata",
        label: "Metode de plată",
        path: "/agency/admin/abonament/metode-de-plata",
        description: "Carduri salvate, date de facturare și preferințe de reînnoire automată.",
      },
      {
        id: "abonament-facturi",
        label: "Facturi",
        path: "/agency/admin/abonament/facturi",
        description: "Istoricul facturilor emise, statusurile de plată și descărcarea documentelor fiscale.",
      },
    ],
  },
];

export interface ResolvedAdministrativRoute {
  id: string;
  label: string;
  path: string;
  description: string;
  breadcrumbs: string[];
  topGroupId: string;
  subGroupId?: string;
  tabs?: AdministrativNavLeaf[];
}

const LEGACY_ADMIN_PATH_REDIRECTS: Record<string, string> = {
  "/agency/admin/settings": "/agency/admin/configurare/identitate/date-generale",
  "/agency/admin/members": "/agency/admin/echipa/agenti",
  "/agency/admin/subscription": "/agency/admin/abonament/configurare",
  "/agency/admin/automatizare": "/agency/admin/configurare/module",
  "/agency/admin/piata-imobiliara": "/agency/admin/configurare/module",
  "/agency/admin/publicare": "/agency/admin/configurare/publicare",
  "/agency/admin/contracte-electronice": "/agency/admin/documente",
  "/agency/admin/academie": "/agency/admin/comunicare/academie",
  "/agency/admin/configurare": "/agency/admin/configurare/identitate/date-generale",
  "/agency/admin/configurare/identitate": "/agency/admin/configurare/identitate/date-generale",
};

function normalizePath(pathname: string): string {
  const clean = String(pathname || "").trim().toLowerCase().replace(/\/+$/, "");
  return clean || "/agency/admin";
}

/**
 * Resolves any `/agency/admin/*` pathname (including legacy redirect paths) into its
 * canonical Administrativ navigation node, breadcrumbs, and optional sub-tab list.
 */
export function resolveAdministrativRoute(pathname: string): ResolvedAdministrativRoute {
  let normalized = normalizePath(pathname);

  if (normalized.startsWith("/agency/admin/members/")) {
    normalized = "/agency/admin/echipa/agenti";
  } else if (normalized.startsWith("/agency/admin/configurare/module/")) {
    normalized = "/agency/admin/configurare/module";
  } else if (LEGACY_ADMIN_PATH_REDIRECTS[normalized]) {
    normalized = LEGACY_ADMIN_PATH_REDIRECTS[normalized];
  }

  for (const group of ADMINISTRATIV_NAV_TREE) {
    if (!group.children && normalizePath(group.path) === normalized) {
      return {
        id: group.id,
        label: group.label,
        path: group.path,
        description: group.description,
        breadcrumbs: ["Administrativ", group.label],
        topGroupId: group.id,
      };
    }

    if (group.children) {
      for (const sub of group.children) {
        if (!sub.children && normalizePath(sub.path) === normalized) {
          return {
            id: sub.id,
            label: sub.label,
            path: sub.path,
            description: sub.description,
            breadcrumbs: ["Administrativ", group.label, sub.label],
            topGroupId: group.id,
            subGroupId: sub.id,
          };
        }

        if (sub.children) {
          for (const leaf of sub.children) {
            if (normalizePath(leaf.path) === normalized) {
              return {
                id: leaf.id,
                label: leaf.label,
                path: leaf.path,
                description: leaf.description,
                breadcrumbs: ["Administrativ", group.label, sub.label, leaf.label],
                topGroupId: group.id,
                subGroupId: sub.id,
                tabs: sub.children,
              };
            }
          }
        }
      }
    }
  }

  const dashboard = ADMINISTRATIV_NAV_TREE[0];
  return {
    id: dashboard.id,
    label: dashboard.label,
    path: dashboard.path,
    description: dashboard.description,
    breadcrumbs: ["Administrativ", dashboard.label],
    topGroupId: groupIdOrDefault(dashboard.id),
  };
}

function groupIdOrDefault(id: string): string {
  return id || "dashboard";
}
