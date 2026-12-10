import { Router, Request, Response } from "express";
import { mwAuthentication } from "../middleware/mw_authentication";
import { createRateLimiter, extractClientIp } from "../middleware/mw_rate-limiter";
import { createSuccessResponse, createErrorResponse } from "../../src/core/api/api_response";
import { AgencySignupService } from "../../src/core/onboarding/svc_agency-signup";
import { PlanService } from "../../src/core/subscription/svc_plan";
import { ModuleCatalogService } from "../../src/core/subscription/svc_module";
import { PRIMARY_SELLABLE_MODULE_IDS } from "../../src/core/subscription/cfg_modules";
import { getPlatformRootDomain } from "../../src/core/tenancy/svc_tenant-resolution";

const subdomainCheckLimiter = createRateLimiter({
  name: "onboarding_subdomain_check",
  windowMs: 60 * 1000,
  maxRequests: 30,
  keyGenerator: (req) => `${req.authUser?.uid || "anon"}:${extractClientIp(req)}`,
});

const signupSubmitLimiter = createRateLimiter({
  name: "onboarding_signup_submit",
  windowMs: 15 * 60 * 1000,
  maxRequests: 5,
  keyGenerator: (req) => `${req.authUser?.uid || "anon"}:${extractClientIp(req)}`,
  message: "Ați trimis prea multe cereri într-un interval scurt. Încercați din nou mai târziu.",
});

export const onboardingRouter = Router();

onboardingRouter.use(mwAuthentication);

/**
 * GET /api/onboarding/catalog
 * Returns active predefined plans, sellable modules (with Contacts marked free), and root domain.
 */
onboardingRouter.get("/catalog", (_req: Request, res: Response) => {
  try {
    const plans = PlanService.listPlans("active").sort(
      (a, b) => (a.displayOrder ?? 99) - (b.displayOrder ?? 99)
    );
    const primarySet = new Set<string>(PRIMARY_SELLABLE_MODULE_IDS);
    const modules = ModuleCatalogService.getAllModules()
      .filter((m) => m.isActive && primarySet.has(m.id))
      .sort((a, b) => (a.displayOrder ?? 99) - (b.displayOrder ?? 99));

    res.json(
      createSuccessResponse({
        rootDomain: getPlatformRootDomain() || "highline.ro",
        plans,
        modules,
      })
    );
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la încărcarea catalogului."));
  }
});

/**
 * GET /api/onboarding/subdomain-check?subdomain=exemplu
 */
onboardingRouter.get(
  "/subdomain-check",
  subdomainCheckLimiter,
  async (req: Request, res: Response) => {
    try {
      const raw = String(req.query.subdomain || "");
      const result = await AgencySignupService.checkSubdomainAvailabilityAsync(raw);
      res.json(createSuccessResponse(result));
    } catch (err: any) {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la verificarea subdomeniului."));
    }
  }
);

/**
 * GET /api/onboarding/my-requests
 * Lists the authenticated user's own agency registration requests.
 */
onboardingRouter.get("/my-requests", async (req: Request, res: Response) => {
  try {
    const uid = req.authUser?.uid;
    if (!uid) {
      res.status(401).json(createErrorResponse("UNAUTHORIZED", "Autentificare necesară."));
      return;
    }
    const items = await AgencySignupService.listMySignupsAsync(uid);
    res.json(createSuccessResponse({ items, rootDomain: getPlatformRootDomain() || "highline.ro" }));
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la citirea cererilor."));
  }
});

/**
 * POST /api/onboarding/signup
 * Submits a new pending agency registration request for Super Admin review.
 */
onboardingRouter.post("/signup", signupSubmitLimiter, async (req: Request, res: Response) => {
  try {
    if (!req.authUser?.uid || !req.authUser?.email) {
      res.status(401).json(createErrorResponse("UNAUTHORIZED", "Autentificare necesară."));
      return;
    }

    const created = await AgencySignupService.submitSignupRequestAsync(
      {
        uid: req.authUser.uid,
        email: req.authUser.email,
        name: req.authUser.name,
      },
      req.body || {}
    );

    res.status(201).json(createSuccessResponse(created));
  } catch (err: any) {
    const status = Number(err?.statusCode) || 400;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "VALIDATION_ERROR", err?.message || "Cererea nu a putut fi înregistrată."));
  }
});
