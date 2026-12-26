export interface PlatformNavTab {
  id: string;
  label: string;
  path: string;
  matchPaths?: string[];
}

export interface PlatformNavChild {
  id: string;
  label: string;
  path: string;
  tabs?: PlatformNavTab[];
}

export interface PlatformNavGroup {
  id: string;
  label: string;
  path: string;
  children?: PlatformNavChild[];
  tabs?: PlatformNavTab[];
}

/**
 * Canonical simplified 7-section navigation tree for the Sistem (Platform Super Admin) workspace.
 * Mirrors Administrativ's clean collapsible sidebar grammar while using top horizontal tabs
 * for multi-view sections.
 */
export const PLATFORM_NAV_TREE: PlatformNavGroup[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    path: "/platform/dashboard",
  },
  {
    id: "agentii",
    label: "Agenții",
    path: "/platform/agencies",
    tabs: [
      {
        id: "agentii-lista",
        label: "Listă",
        path: "/platform/agencies",
        matchPaths: ["/platform/agencies"],
      },
      {
        id: "agentii-aprobari",
        label: "Aprobări",
        path: "/platform/approvals",
      },
    ],
  },
  {
    id: "financiar",
    label: "Financiar",
    path: "/platform/subscriptions",
    tabs: [
      {
        id: "financiar-abonamente",
        label: "Abonamente",
        path: "/platform/subscriptions",
      },
      {
        id: "financiar-facturare",
        label: "Facturare",
        path: "/platform/billing",
      },
      {
        id: "financiar-planuri",
        label: "Planuri & Module",
        path: "/platform/plans",
        matchPaths: ["/platform/plans", "/platform/modules"],
      },
    ],
  },
  {
    id: "monitorizare",
    label: "Monitorizare",
    path: "/platform/performance",
    tabs: [
      {
        id: "monitorizare-performanta",
        label: "Performanță",
        path: "/platform/performance",
      },
      {
        id: "monitorizare-ai",
        label: "AI",
        path: "/platform/ai",
        matchPaths: ["/platform/ai", "/platform/ai-usage"],
      },
      {
        id: "monitorizare-cote",
        label: "Cote & Resurse",
        path: "/platform/usage",
      },
      {
        id: "monitorizare-audit",
        label: "Audit",
        path: "/platform/audit-logs",
      },
    ],
  },
  {
    id: "configurare",
    label: "Configurare",
    path: "/platform/matching",
    children: [
      {
        id: "configurare-motoare",
        label: "Motoare",
        path: "/platform/matching",
        tabs: [
          {
            id: "motoare-matching",
            label: "Matching",
            path: "/platform/matching",
          },
          {
            id: "motoare-auto-crawl",
            label: "Auto Crawl",
            path: "/platform/auto-crawl",
          },
          {
            id: "motoare-publicare",
            label: "Publicare",
            path: "/platform/publicare",
          },
          {
            id: "motoare-zone",
            label: "Zone",
            path: "/platform/harta-zone",
          },
          {
            id: "motoare-automatizari",
            label: "Automatizări",
            path: "/platform/automatizare",
          },
        ],
      },
      {
        id: "configurare-sistem",
        label: "Sistem",
        path: "/platform/users",
        tabs: [
          {
            id: "sistem-echipa",
            label: "Echipă",
            path: "/platform/users",
          },
          {
            id: "sistem-setari",
            label: "Setări & Domenii",
            path: "/platform/settings",
            matchPaths: ["/platform/settings", "/platform/domains"],
          },
        ],
      },
    ],
  },
  {
    id: "comunicare",
    label: "Comunicare",
    path: "/platform/news",
    tabs: [
      {
        id: "comunicare-stiri",
        label: "Știri",
        path: "/platform/news",
      },
      {
        id: "comunicare-anunturi",
        label: "Anunțuri",
        path: "/platform/comunicare/anunturi",
      },
      {
        id: "comunicare-suport",
        label: "Suport",
        path: "/platform/comunicare/suport",
      },
    ],
  },
  {
    id: "development",
    label: "Development",
    path: "/platform/development/jurnal",
    tabs: [
      {
        id: "development-jurnal",
        label: "Jurnal",
        path: "/platform/development/jurnal",
      },
      {
        id: "development-raportari",
        label: "Raportări",
        path: "/platform/development/raportari",
      },
      {
        id: "development-backlog",
        label: "Backlog",
        path: "/platform/development/backlog",
      },
    ],
  },
];

export interface ResolvedPlatformRoute {
  topGroupId: string;
  topGroupLabel: string;
  childId?: string;
  childLabel?: string;
  activeTabId?: string;
  activeTabLabel?: string;
  tabs?: PlatformNavTab[];
  breadcrumbs: string[];
}

function normalizePath(pathname: string): string {
  const clean = String(pathname || "").trim().toLowerCase().replace(/\/+$/, "");
  return clean || "/platform/dashboard";
}

function matchesTab(tab: PlatformNavTab, normalized: string): boolean {
  if (normalizePath(tab.path) === normalized) return true;
  if (tab.matchPaths?.some((p) => normalizePath(p) === normalized)) return true;
  return false;
}

/**
 * Resolves any `/platform/*` pathname into its active sidebar node, breadcrumbs,
 * and horizontal section tabs.
 */
export function resolvePlatformRoute(pathname: string): ResolvedPlatformRoute {
  const normalized = normalizePath(pathname);

  // Agency detail view belongs under Agenții -> Listă
  if (normalized.startsWith("/platform/agencies/")) {
    const agentii = PLATFORM_NAV_TREE.find((g) => g.id === "agentii")!;
    return {
      topGroupId: agentii.id,
      topGroupLabel: agentii.label,
      activeTabId: "agentii-lista",
      activeTabLabel: "Listă",
      tabs: agentii.tabs,
      breadcrumbs: ["Sistem", agentii.label, "Detalii agenție"],
    };
  }

  // Hidden dev-only migration route maps gracefully under Development
  if (normalized === "/platform/migration") {
    const dev = PLATFORM_NAV_TREE.find((g) => g.id === "development")!;
    return {
      topGroupId: dev.id,
      topGroupLabel: dev.label,
      tabs: dev.tabs,
      breadcrumbs: ["Sistem", dev.label, "Migrare Date"],
    };
  }

  for (const group of PLATFORM_NAV_TREE) {
    if (group.children) {
      for (const child of group.children) {
        if (child.tabs) {
          for (const tab of child.tabs) {
            if (matchesTab(tab, normalized)) {
              return {
                topGroupId: group.id,
                topGroupLabel: group.label,
                childId: child.id,
                childLabel: child.label,
                activeTabId: tab.id,
                activeTabLabel: tab.label,
                tabs: child.tabs,
                breadcrumbs: ["Sistem", group.label, child.label, tab.label],
              };
            }
          }
        }
        if (normalizePath(child.path) === normalized) {
          return {
            topGroupId: group.id,
            topGroupLabel: group.label,
            childId: child.id,
            childLabel: child.label,
            tabs: child.tabs,
            breadcrumbs: ["Sistem", group.label, child.label],
          };
        }
      }
    }

    if (group.tabs) {
      for (const tab of group.tabs) {
        if (matchesTab(tab, normalized)) {
          return {
            topGroupId: group.id,
            topGroupLabel: group.label,
            activeTabId: tab.id,
            activeTabLabel: tab.label,
            tabs: group.tabs,
            breadcrumbs: ["Sistem", group.label, tab.label],
          };
        }
      }
    }

    if (normalizePath(group.path) === normalized) {
      return {
        topGroupId: group.id,
        topGroupLabel: group.label,
        tabs: group.tabs,
        breadcrumbs: ["Sistem", group.label],
      };
    }
  }

  const dashboard = PLATFORM_NAV_TREE[0];
  return {
    topGroupId: dashboard.id,
    topGroupLabel: dashboard.label,
    breadcrumbs: ["Sistem", dashboard.label],
  };
}
