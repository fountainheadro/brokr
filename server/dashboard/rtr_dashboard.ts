import { Router, Request, Response } from "express";
import { requireTenantContext } from "../middleware/mw_tenant-context";
import { QuotaService } from "../../src/core/subscription/svc_quota";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";
import { AgentDashboardService } from "./svc_agent-dashboard";

export const dashboardRouter = Router();

dashboardRouter.use(...requireTenantContext);

/**
 * GET /api/tenant/dashboard/agent
 * Returns the complete Agent Dashboard payload scoped strictly to the authenticated agent
 * and the current tenant, respecting active subscription modules.
 */
dashboardRouter.get("/agent", async (req: Request, res: Response) => {
  try {
    const ctx = req.tenantContext!;
    const tenantId = ctx.tenantId;
    const userId = ctx.userId || req.authUser!.uid;
    const authUid = req.authUser?.uid || "";
    const membershipId = ctx.membershipId || "";
    const userEmail = ctx.userEmail || req.authUser?.email || "";
    const authEmail = req.authUser?.email || "";
    const fullCtxName =
      ctx.userName ||
      [ctx.userFirstName, ctx.userLastName].filter(Boolean).join(" ").trim();
    const userName = fullCtxName || req.authUser?.name || "";
    const authName = req.authUser?.name || "";

    await QuotaService.hydrateTenantStateAsync(tenantId);
    const { modules: effectiveModules } = QuotaService.getEffectiveQuotas(tenantId);

    const payload = await AgentDashboardService.buildDashboardPayload({
      tenantId,
      userId,
      authUid,
      membershipId,
      userEmail,
      authEmail,
      userName,
      authName,
      effectiveModules,
    });

    res.setHeader("Cache-Control", "no-store");
    res.json(createSuccessResponse(payload));
  } catch (err: any) {
    console.error("[dashboardRouter] GET /agent error:", err);
    res
      .status(500)
      .json(
        createErrorResponse(
          "INTERNAL_ERROR",
          "Nu s-au putut încărca datele pentru Dashboard-ul agentului."
        )
      );
  }
});
