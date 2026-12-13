import { CrmTenantStoreService } from "../../src/core/crm/svc_crm-tenant-store";
import { PersistentStoreService } from "../../src/core/database/svc_persistent-store";
import { summaryToLeadRecord, type LeadSummary } from "../../src/core/crm/svc_lead-projection";
import { MatchingWorkspaceService } from "../../src/core/matching/svc_matching-workspace";
import { hasModuleAccess } from "../../src/core/subscription/cfg_modules";
import { TenantMembershipService } from "../../src/core/tenancy/svc_tenant-membership";
import { assembleAgentDashboardPayload } from "../../src/core/dashboard/utl_agent-dashboard-assembler";
import { NewsStoreService } from "../news/svc_news-store";
import type { AgentDashboardPayload } from "../../src/core/news/typ_news";

function isExpectedUserScoped403(err: any): boolean {
  const statusCode = Number(err?.statusCode || err?.response?.status || 0);
  return statusCode === 403 && PersistentStoreService.isUsingUserScopedToken();
}

export class AgentDashboardService {
  private static async listTenantLeadsWithSummaryFallback(
    tenantId: string
  ): Promise<Array<Record<string, any>>> {
    try {
      const canonical = await CrmTenantStoreService.list(tenantId, "leads", {
        excludeDeleted: true,
        limit: 1000,
      });
      if (canonical.length > 0) {
        return canonical;
      }
    } catch (err: any) {
      if (isExpectedUserScoped403(err)) {
        // User-scoped REST reads can be denied when client SDK hydration handles tenant data.
        // Skip redundant leads_summary list (same Firestore rule) and let the client SDK hydrate.
        return [];
      }
      console.warn(
        `[AgentDashboardService] Failed to list leads for ${tenantId}:`,
        err?.message || err
      );
    }

    try {
      const summaries = await CrmTenantStoreService.listLeadSummaries(tenantId, {
        excludeDeleted: true,
        limit: 1000,
      });
      return summaries.map((s) => summaryToLeadRecord(s as LeadSummary & Record<string, any>));
    } catch (err: any) {
      if (!isExpectedUserScoped403(err)) {
        console.warn(
          `[AgentDashboardService] Failed to list leads_summary for ${tenantId}:`,
          err?.message || err
        );
      }
      return [];
    }
  }

  public static async buildDashboardPayload(params: {
    tenantId: string;
    userId: string;
    authUid?: string;
    membershipId?: string;
    userEmail: string;
    authEmail?: string;
    userName?: string;
    authName?: string;
    effectiveModules: readonly string[];
  }): Promise<AgentDashboardPayload> {
    const {
      tenantId,
      userId,
      authUid,
      membershipId,
      userEmail,
      authEmail,
      userName,
      authName,
      effectiveModules,
    } = params;

    const canRent = hasModuleAccess(effectiveModules, "mod_rentals");
    const canSale = hasModuleAccess(effectiveModules, "mod_sales");
    const canMatching = hasModuleAccess(effectiveModules, "mod_matching") && (canRent || canSale);
    const canCalendar = hasModuleAccess(effectiveModules, "mod_calendar");

    // 1. Fetch bounded tenant CRM data + memberships + news in parallel
    const [
      rawLeads,
      rawStaff,
      rawMembers,
      rawActivities,
      rawViewings,
      platformNews,
      agencyNews,
      rentMatchingPayload,
      saleMatchingPayload,
    ] = await Promise.all([
      this.listTenantLeadsWithSummaryFallback(tenantId),
      CrmTenantStoreService.list(tenantId, "staff", { limit: 200 }).catch((err) => {
        if (!isExpectedUserScoped403(err)) {
          console.warn("[AgentDashboardService] Failed to list staff:", err?.message || err);
        }
        return [];
      }),
      TenantMembershipService.listTenantMembersAsync(tenantId).catch(() => []),
      canCalendar
        ? CrmTenantStoreService.list(tenantId, "activities", { limit: 300 }).catch(() => [])
        : Promise.resolve([]),
      canCalendar
        ? CrmTenantStoreService.list(tenantId, "viewings", { limit: 200 }).catch(() => [])
        : Promise.resolve([]),
      NewsStoreService.listPublishedPlatformNews(3).catch(() => []),
      NewsStoreService.listAgencyNews(tenantId, userId, 20).catch(() => []),
      canMatching && canRent
        ? MatchingWorkspaceService.getWorkspacePayloadAsync(tenantId, "rent").catch(() => null)
        : Promise.resolve(null),
      canMatching && canSale
        ? MatchingWorkspaceService.getWorkspacePayloadAsync(tenantId, "sale").catch(() => null)
        : Promise.resolve(null),
    ]);

    return assembleAgentDashboardPayload({
      userId,
      authUid,
      membershipId,
      userEmail,
      authEmail,
      userName,
      authName,
      enabledVerticals: {
        rent: canRent,
        sale: canSale,
        matching: canMatching,
        calendar: canCalendar,
      },
      rawLeads,
      rawStaff,
      rawMembers: rawMembers as unknown as Array<Record<string, any>>,
      rawActivities,
      rawViewings,
      platformNews,
      agencyNews,
      rentMatchingPayload,
      saleMatchingPayload,
    });
  }
}
