export type PlatformNewsCategory =
  | "Actualizare"
  | "Funcționalitate"
  | "Anunț"
  | "Mentenanță";

export type PlatformNewsStatus = "draft" | "published";

export interface PlatformNewsArticle {
  id: string;
  title: string;
  summary: string;
  content: string;
  category: PlatformNewsCategory;
  status: PlatformNewsStatus;
  /**
   * When true, article page is accessible both to logged-in users AND publicly (unauthenticated).
   * When false, article page is accessible exclusively to authenticated users.
   */
  isPublic: boolean;
  publishedAt: string | null;
  authorUid: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
}

export type AgencyNewsCategory =
  | "Anunț administrativ"
  | "Noutăți"
  | "Obiective"
  | "Comunicare internă";

export interface AgencyNewsItem {
  id: string;
  tenantId: string;
  title: string;
  content: string;
  category: AgencyNewsCategory;
  pinned: boolean;
  authorUid: string;
  authorName: string;
  authorRole: string;
  createdAt: string;
  updatedAt: string;
  /** Computed per authenticated user from tenants/{tenantId}/agency_news_reads/{uid} */
  isRead?: boolean;
}

export type DashboardVerticalFilter = "total" | "rent" | "sale";

export interface DashboardStatusSegment {
  status: string;
  label: string;
  count: number;
  color: string;
}

export interface DashboardEntityDistribution {
  total: number;
  segments: DashboardStatusSegment[];
}

export interface DashboardEntityChartData {
  total: DashboardEntityDistribution;
  rent: DashboardEntityDistribution;
  sale: DashboardEntityDistribution;
}

export type DashboardAttentionSeverity = "high" | "medium" | "low";

export type DashboardAttentionEntityType =
  | "lead"
  | "cerere"
  | "property"
  | "activity";

export interface DashboardAttentionItem {
  id: string;
  severity: DashboardAttentionSeverity;
  entityType: DashboardAttentionEntityType;
  recordId: string;
  recordCode?: string;
  title: string;
  subtitle?: string;
  reason: string;
  transactionType?: "Închiriere" | "Vânzare";
  dateIso?: string;
  actionLabel: string;
}

export interface DashboardMatchingItem {
  id: string;
  scope: "rent" | "sale";
  cerereId: string;
  cerereCode: string;
  cerereClientName: string;
  cerereTitle: string;
  propertyId: string;
  propertyCode: string;
  propertyTitle: string;
  propertyZone: string;
  propertyPrice: string;
  score: number;
  status: string;
  generatedAt: string;
}

export interface DashboardActivityItem {
  id: string;
  title: string;
  type: string;
  date: string;
  hour: string;
  status: string;
  clientId?: string;
  clientName?: string;
  propertyId?: string;
  propertyTitle?: string;
  notes?: string;
}

export interface DashboardRecentLeadItem {
  id: string;
  code: string;
  name: string;
  type: string;
  transactionType: "Închiriere" | "Vânzare";
  status: string;
  createdAt: string;
}

export interface DashboardRecentCerereItem {
  id: string;
  code: string;
  clientName: string;
  requestType: string;
  transactionType: "Închiriere" | "Vânzare";
  status: string;
  createdAt: string;
}

export interface DashboardRecentPropertyItem {
  id: string;
  code: string;
  title: string;
  address: string;
  propertyType: string;
  transactionType: "Închiriere" | "Vânzare";
  price: string;
  status: string;
  createdAt: string;
}

export interface AgentDashboardPayload {
  generatedAt: string;
  agentName: string;
  agentUid: string;
  enabledVerticals: {
    rent: boolean;
    sale: boolean;
    matching: boolean;
    calendar: boolean;
  };
  platformNews: PlatformNewsArticle[];
  charts: {
    leads: DashboardEntityChartData;
    cereri: DashboardEntityChartData;
    properties: DashboardEntityChartData;
  };
  attentionItems: DashboardAttentionItem[];
  matching: {
    rent: DashboardMatchingItem[];
    sale: DashboardMatchingItem[];
  };
  upcomingActivities: DashboardActivityItem[];
  recentLeads: DashboardRecentLeadItem[];
  recentCereri: DashboardRecentCerereItem[];
  recentProperties: DashboardRecentPropertyItem[];
  agencyNews: AgencyNewsItem[];
}
