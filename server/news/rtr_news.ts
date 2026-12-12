import { Router, Request, Response, NextFunction } from "express";
import { authenticateTokenString } from "../middleware/mw_authentication";
import { requireTenantContext } from "../middleware/mw_tenant-context";
import { PersistentStoreService } from "../../src/core/database/svc_persistent-store";
import { PlatformAdminService } from "../../src/core/platform/svc_platform-admin";
import { canManageAgencyMembersRole } from "../../src/core/tenancy/svc_rbac";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";
import {
  NewsStoreService,
  VALID_AGENCY_NEWS_CATEGORIES,
  VALID_PLATFORM_NEWS_CATEGORIES,
} from "./svc_news-store";
import type {
  AgencyNewsCategory,
  PlatformNewsCategory,
  PlatformNewsStatus,
} from "../../src/core/news/typ_news";

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const MAX_TITLE_LEN = 220;
const MAX_SUMMARY_LEN = 500;
const MAX_CONTENT_LEN = 25000;

/**
 * Optional authentication middleware for public/authenticated platform news article pages.
 * Verifies Bearer token if supplied; continues anonymously if omitted or invalid.
 */
function mwOptionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    next();
    return;
  }
  const token = authHeader.substring(7).trim();
  if (!token) {
    next();
    return;
  }
  authenticateTokenString(token)
    .then((verifiedUser) => {
      req.authUser = verifiedUser;
      req.authToken = token;
      const isRealFirebaseJwt = process.env.NODE_ENV !== "test" || token.split(".").length === 3;
      if (isRealFirebaseJwt) {
        PersistentStoreService.runWithRequestAuth(
          {
            bearerToken: token,
            uid: verifiedUser.uid,
            email: verifiedUser.email,
            emailVerified: verifiedUser.emailVerified,
          },
          () => next()
        );
        return;
      }
      next();
    })
    .catch(() => {
      // Treat expired/invalid optional token as anonymous for public article lookup
      next();
    });
}

// ============================================================================
// 1. PUBLIC / AUTHENTICATED PLATFORM NEWS READER ROUTER (`/api/news`)
// ============================================================================
export const publicNewsRouter = Router();

/**
 * GET /api/news/platform
 * Returns latest published platform news.
 * - Authenticated users receive all published platform news (up to limit).
 * - Unauthenticated callers receive only `isPublic === true` published articles.
 */
publicNewsRouter.get("/platform", mwOptionalAuth, async (req: Request, res: Response) => {
  try {
    const rawLimit = Number(req.query.limit || 3);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(rawLimit, 30)) : 3;
    const isAuthenticated = Boolean(req.authUser?.uid);
    const published = await NewsStoreService.listPublishedPlatformNews(30);
    const filtered = isAuthenticated ? published : published.filter((item) => item.isPublic);
    res.json(createSuccessResponse(filtered.slice(0, limit)));
  } catch (err: any) {
    console.error("[publicNewsRouter] GET /platform error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Nu s-au putut încărca știrile platformei."));
  }
});

/**
 * GET /api/news/platform/:id
 * Enforces visibility rules strictly server-side:
 * - Published + isPublic === true -> visible to everyone (public + logged-in).
 * - Published + isPublic === false -> visible ONLY to authenticated users (returns 401 AUTH_REQUIRED otherwise).
 * - Draft -> visible ONLY to Platform Super Admins (returns 404 otherwise).
 */
publicNewsRouter.get("/platform/:id", mwOptionalAuth, async (req: Request, res: Response) => {
  const newsId = String(req.params.id || "").trim();
  if (!SAFE_ID_REGEX.test(newsId)) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", "ID știre invalid."));
    return;
  }

  try {
    const isAuthenticated = Boolean(req.authUser?.uid);
    const article = await NewsStoreService.getPlatformNewsById(newsId, {
      allowUnauthenticatedPublic: !isAuthenticated,
    });

    if (!article) {
      if (!isAuthenticated) {
        res
          .status(401)
          .json(
            createErrorResponse(
              "UNAUTHORIZED",
              "Această știre este disponibilă doar utilizatorilor autentificați sau nu a fost găsită."
            )
          );
        return;
      }
      res.status(404).json(createErrorResponse("NOT_FOUND", "Știrea nu a fost găsită."));
      return;
    }

    const isSuperAdmin = isAuthenticated
      ? PlatformAdminService.isPlatformAdmin(req.authUser!.uid, req.authUser!.email)
      : false;

    if (article.status !== "published" && !isSuperAdmin) {
      res.status(404).json(createErrorResponse("NOT_FOUND", "Știrea nu este publicată."));
      return;
    }

    if (!article.isPublic && !isAuthenticated) {
      res
        .status(401)
        .json(
          createErrorResponse(
            "UNAUTHORIZED",
            "Această știre este vizibilă exclusiv utilizatorilor autentificați în platformă."
          )
        );
      return;
    }

    res.json(createSuccessResponse(article));
  } catch (err: any) {
    console.error("[publicNewsRouter] GET /platform/:id error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Nu s-a putut încărca articolul."));
  }
});

// ============================================================================
// 2. SUPER ADMIN PLATFORM NEWS ROUTER (mounted at `/api/platform/news`)
// ============================================================================
export const platformNewsAdminRouter = Router();

platformNewsAdminRouter.get("/", async (_req: Request, res: Response) => {
  try {
    const items = await NewsStoreService.listAllPlatformNews();
    res.json(createSuccessResponse(items));
  } catch (err: any) {
    console.error("[platformNewsAdminRouter] GET / error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Nu s-au putut încărca știrile platformei."));
  }
});

platformNewsAdminRouter.post("/", async (req: Request, res: Response) => {
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const summary = typeof req.body?.summary === "string" ? req.body.summary.trim() : "";
  const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
  const rawCategory = req.body?.category;
  const rawStatus = req.body?.status;
  const isPublic = Boolean(req.body?.isPublic);

  if (!title || title.length > MAX_TITLE_LEN) {
    res
      .status(400)
      .json(
        createErrorResponse(
          "VALIDATION_ERROR",
          `Titlul este obligatoriu (maxim ${MAX_TITLE_LEN} caractere).`
        )
      );
    return;
  }
  if (summary.length > MAX_SUMMARY_LEN) {
    res
      .status(400)
      .json(
        createErrorResponse(
          "VALIDATION_ERROR",
          `Rezumatul nu poate depăși ${MAX_SUMMARY_LEN} caractere.`
        )
      );
    return;
  }
  if (!content || content.length > MAX_CONTENT_LEN) {
    res
      .status(400)
      .json(
        createErrorResponse(
          "VALIDATION_ERROR",
          `Conținutul este obligatoriu (maxim ${MAX_CONTENT_LEN} caractere).`
        )
      );
    return;
  }

  const category: PlatformNewsCategory = VALID_PLATFORM_NEWS_CATEGORIES.includes(rawCategory)
    ? rawCategory
    : "Anunț";
  const status: PlatformNewsStatus = rawStatus === "draft" ? "draft" : "published";

  try {
    const created = await NewsStoreService.createPlatformNews({
      title,
      summary: summary || content.slice(0, 180),
      content,
      category,
      status,
      isPublic,
      authorUid: req.authUser?.uid || "platform_admin",
      authorName: req.authUser?.name || req.authUser?.email || "Super Admin",
    });
    res.status(201).json(createSuccessResponse(created));
  } catch (err: any) {
    console.error("[platformNewsAdminRouter] POST / error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Nu s-a putut crea știrea platformei."));
  }
});

platformNewsAdminRouter.patch("/:id", async (req: Request, res: Response) => {
  const newsId = String(req.params.id || "").trim();
  if (!SAFE_ID_REGEX.test(newsId)) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", "ID știre invalid."));
    return;
  }

  const patch: Record<string, any> = {};
  if (req.body?.title !== undefined) {
    const title = String(req.body.title || "").trim();
    if (!title || title.length > MAX_TITLE_LEN) {
      res
        .status(400)
        .json(
          createErrorResponse(
            "VALIDATION_ERROR",
            `Titlul trebuie să aibă între 1 și ${MAX_TITLE_LEN} caractere.`
          )
        );
      return;
    }
    patch.title = title;
  }
  if (req.body?.summary !== undefined) {
    const summary = String(req.body.summary || "").trim();
    if (summary.length > MAX_SUMMARY_LEN) {
      res
        .status(400)
        .json(
          createErrorResponse(
            "VALIDATION_ERROR",
            `Rezumatul nu poate depăși ${MAX_SUMMARY_LEN} caractere.`
          )
        );
      return;
    }
    patch.summary = summary;
  }
  if (req.body?.content !== undefined) {
    const content = String(req.body.content || "").trim();
    if (!content || content.length > MAX_CONTENT_LEN) {
      res
        .status(400)
        .json(
          createErrorResponse(
            "VALIDATION_ERROR",
            `Conținutul trebuie să aibă între 1 și ${MAX_CONTENT_LEN} caractere.`
          )
        );
      return;
    }
    patch.content = content;
  }
  if (req.body?.category !== undefined && VALID_PLATFORM_NEWS_CATEGORIES.includes(req.body.category)) {
    patch.category = req.body.category;
  }
  if (req.body?.status === "draft" || req.body?.status === "published") {
    patch.status = req.body.status;
  }
  if (req.body?.isPublic !== undefined) {
    patch.isPublic = Boolean(req.body.isPublic);
  }

  try {
    const updated = await NewsStoreService.updatePlatformNews(newsId, patch);
    if (!updated) {
      res.status(404).json(createErrorResponse("NOT_FOUND", "Știrea nu a fost găsită."));
      return;
    }
    res.json(createSuccessResponse(updated));
  } catch (err: any) {
    console.error("[platformNewsAdminRouter] PATCH /:id error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Nu s-a putut actualiza știrea."));
  }
});

platformNewsAdminRouter.delete("/:id", async (req: Request, res: Response) => {
  const newsId = String(req.params.id || "").trim();
  if (!SAFE_ID_REGEX.test(newsId)) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", "ID știre invalid."));
    return;
  }
  try {
    await NewsStoreService.deletePlatformNews(newsId);
    res.json(createSuccessResponse({ deleted: true, id: newsId }));
  } catch (err: any) {
    console.error("[platformNewsAdminRouter] DELETE /:id error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Nu s-a putut șterge știrea."));
  }
});

// ============================================================================
// 3. TENANT AGENCY NEWS ROUTER (mounted at `/api/tenant/agency-news`)
// ============================================================================
export const agencyNewsRouter = Router();
agencyNewsRouter.use(...requireTenantContext);

agencyNewsRouter.get("/", async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const userId = req.authUser!.uid;
    const items = await NewsStoreService.listAgencyNews(tenantId, userId, 30);
    res.json(createSuccessResponse(items));
  } catch (err: any) {
    console.error("[agencyNewsRouter] GET / error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Nu s-au putut încărca știrile agenției."));
  }
});

agencyNewsRouter.post("/", async (req: Request, res: Response) => {
  const role = req.tenantContext?.role;
  if (!canManageAgencyMembersRole(role)) {
    res
      .status(403)
      .json(
        createErrorResponse(
          "FORBIDDEN",
          "Doar administratorii și managerii agenției pot publica știri interne."
        )
      );
    return;
  }

  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
  const rawCategory = req.body?.category;
  const pinned = Boolean(req.body?.pinned);

  if (!title || title.length > MAX_TITLE_LEN) {
    res
      .status(400)
      .json(
        createErrorResponse(
          "VALIDATION_ERROR",
          `Titlul este obligatoriu (maxim ${MAX_TITLE_LEN} caractere).`
        )
      );
    return;
  }
  if (!content || content.length > MAX_CONTENT_LEN) {
    res
      .status(400)
      .json(
        createErrorResponse(
          "VALIDATION_ERROR",
          `Conținutul este obligatoriu (maxim ${MAX_CONTENT_LEN} caractere).`
        )
      );
    return;
  }

  const category: AgencyNewsCategory = VALID_AGENCY_NEWS_CATEGORIES.includes(rawCategory)
    ? rawCategory
    : "Anunț administrativ";

  try {
    const created = await NewsStoreService.createAgencyNews({
      tenantId: req.tenantContext!.tenantId,
      title,
      content,
      category,
      pinned,
      authorUid: req.authUser!.uid,
      authorName: req.authUser?.name || req.authUser?.email || "Administrator",
      authorRole: role || "administrator",
    });
    res.status(201).json(createSuccessResponse(created));
  } catch (err: any) {
    console.error("[agencyNewsRouter] POST / error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Nu s-a putut publica știrea agenției."));
  }
});

agencyNewsRouter.patch("/:id", async (req: Request, res: Response) => {
  if (!canManageAgencyMembersRole(req.tenantContext?.role)) {
    res
      .status(403)
      .json(
        createErrorResponse(
          "FORBIDDEN",
          "Doar administratorii și managerii agenției pot modifica știrile interne."
        )
      );
    return;
  }

  const newsId = String(req.params.id || "").trim();
  if (!SAFE_ID_REGEX.test(newsId)) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", "ID știre invalid."));
    return;
  }

  const patch: Record<string, any> = {};
  if (req.body?.title !== undefined) {
    const title = String(req.body.title || "").trim();
    if (!title || title.length > MAX_TITLE_LEN) {
      res
        .status(400)
        .json(createErrorResponse("VALIDATION_ERROR", "Titlu invalid."));
      return;
    }
    patch.title = title;
  }
  if (req.body?.content !== undefined) {
    const content = String(req.body.content || "").trim();
    if (!content || content.length > MAX_CONTENT_LEN) {
      res
        .status(400)
        .json(createErrorResponse("VALIDATION_ERROR", "Conținut invalid."));
      return;
    }
    patch.content = content;
  }
  if (req.body?.category !== undefined && VALID_AGENCY_NEWS_CATEGORIES.includes(req.body.category)) {
    patch.category = req.body.category;
  }
  if (req.body?.pinned !== undefined) {
    patch.pinned = Boolean(req.body.pinned);
  }

  try {
    const updated = await NewsStoreService.updateAgencyNews(
      req.tenantContext!.tenantId,
      newsId,
      patch
    );
    if (!updated) {
      res.status(404).json(createErrorResponse("NOT_FOUND", "Știrea agenției nu a fost găsită."));
      return;
    }
    res.json(createSuccessResponse(updated));
  } catch (err: any) {
    console.error("[agencyNewsRouter] PATCH /:id error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Nu s-a putut actualiza știrea agenției."));
  }
});

agencyNewsRouter.delete("/:id", async (req: Request, res: Response) => {
  if (!canManageAgencyMembersRole(req.tenantContext?.role)) {
    res
      .status(403)
      .json(
        createErrorResponse(
          "FORBIDDEN",
          "Doar administratorii și managerii agenției pot șterge știrile interne."
        )
      );
    return;
  }

  const newsId = String(req.params.id || "").trim();
  if (!SAFE_ID_REGEX.test(newsId)) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", "ID știre invalid."));
    return;
  }

  try {
    await NewsStoreService.deleteAgencyNews(req.tenantContext!.tenantId, newsId);
    res.json(createSuccessResponse({ deleted: true, id: newsId }));
  } catch (err: any) {
    console.error("[agencyNewsRouter] DELETE /:id error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Nu s-a putut șterge știrea agenției."));
  }
});

agencyNewsRouter.post("/:id/read", async (req: Request, res: Response) => {
  const newsId = String(req.params.id || "").trim();
  if (!SAFE_ID_REGEX.test(newsId)) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", "ID știre invalid."));
    return;
  }
  try {
    const readNewsIds = await NewsStoreService.markAgencyNewsRead(
      req.tenantContext!.tenantId,
      req.authUser!.uid,
      newsId
    );
    res.json(createSuccessResponse({ newsId, isRead: true, totalRead: readNewsIds.length }));
  } catch (err: any) {
    console.error("[agencyNewsRouter] POST /:id/read error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Nu s-a putut confirma citirea anunțului."));
  }
});
