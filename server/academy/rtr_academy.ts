import { Router, type Request, type Response } from "express";
import { requireTenantContext } from "../middleware/mw_tenant-context";
import { canManageAgencyMembersRole } from "../../src/core/tenancy/svc_rbac";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";
import {
  MAX_ACADEMY_CHAPTERS,
  MAX_ACADEMY_GUIDE_SUMMARY_LEN,
  MAX_ACADEMY_GUIDE_TITLE_LEN,
  type AcademyGuideDraftInput,
} from "../../src/core/academy/typ_academy";
import { AcademyStoreService } from "./svc_academy-store";
import { CrmTenantStoreService } from "../../src/core/crm/svc_crm-tenant-store";
import { TenantMembershipService } from "../../src/core/tenancy/svc_tenant-membership";
import { buildAcademyNewMaterialNotificationContent } from "../../src/core/notifications/cfg_notifications";

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

async function emitAcademyNewMaterialNotification(params: {
  tenantId: string;
  guideId: string;
  guideTitle: string;
  chapterId?: string;
  actorUid: string;
}): Promise<void> {
  try {
    const recipientUids = new Set<string>();
    const [members, staff] = await Promise.all([
      TenantMembershipService.listTenantMembersAsync(params.tenantId).catch(() => []),
      CrmTenantStoreService.list(params.tenantId, "staff", { limit: 200 }).catch(() => []),
    ]);
    for (const m of members) {
      if (m.status === "active" && m.userId) {
        recipientUids.add(m.userId);
      }
    }
    for (const s of staff) {
      const uid = typeof (s as any)?.userId === "string" ? (s as any).userId.trim() : "";
      if (uid && String((s as any)?.status || "").toLowerCase() !== "inactiv") {
        recipientUids.add(uid);
      }
    }
    if (params.actorUid) {
      recipientUids.add(params.actorUid);
    }

    const content = buildAcademyNewMaterialNotificationContent({
      guideTitle: params.guideTitle,
    });

    for (const uid of recipientUids) {
      try {
        await CrmTenantStoreService.create(
          params.tenantId,
          "notifications",
          {
            title: content.title,
            message: content.message,
            type: content.category,
            subtype: content.subtype,
            targetType: "academie",
            entityId: params.guideId,
            guideId: params.guideId,
            ...(params.chapterId ? { chapterId: params.chapterId } : {}),
            read: false,
            userId: uid,
          },
          params.actorUid
        );
      } catch {
        // ignore individual recipient write errors
      }
    }
  } catch {
    // never block guide persistence
  }
}

export const academyRouter = Router();
academyRouter.use(...requireTenantContext);

function validateDraftPayload(body: any): { draft?: AcademyGuideDraftInput; error?: string } {
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  if (!title || title.length > MAX_ACADEMY_GUIDE_TITLE_LEN) {
    return {
      error: `Titlul ghidului este obligatoriu (maxim ${MAX_ACADEMY_GUIDE_TITLE_LEN} caractere).`,
    };
  }

  const summary = typeof body?.summary === "string" ? body.summary.trim() : "";
  if (summary.length > MAX_ACADEMY_GUIDE_SUMMARY_LEN) {
    return {
      error: `Descrierea scurtă nu poate depăși ${MAX_ACADEMY_GUIDE_SUMMARY_LEN} caractere.`,
    };
  }

  const rawChapters = Array.isArray(body?.chapters) ? body.chapters : [];
  if (rawChapters.length === 0) {
    return {
      error: "Ghidul trebuie să conțină cel puțin un capitol.",
    };
  }
  if (rawChapters.length > MAX_ACADEMY_CHAPTERS) {
    return {
      error: `Un ghid poate avea cel mult ${MAX_ACADEMY_CHAPTERS} capitole.`,
    };
  }

  const status = body?.status === "draft" ? "draft" : "published";

  return {
    draft: {
      title,
      summary,
      status,
      chapters: rawChapters.map((ch: any) => ({
        id: typeof ch?.id === "string" ? ch.id.trim() : undefined,
        title: typeof ch?.title === "string" ? ch.title.trim() : "",
        depth: Number.isFinite(Number(ch?.depth)) ? Math.floor(Number(ch.depth)) : 0,
        contentHtml: typeof ch?.contentHtml === "string" ? ch.contentHtml : "",
        updatedAt: typeof ch?.updatedAt === "string" ? ch.updatedAt : undefined,
      })),
    },
  };
}

/**
 * GET /api/tenant/academy/guides
 * Lists Academy guides for the active agency.
 * Drafts are only returned when `?includeDrafts=true` AND caller has admin/manager/back_office role.
 */
academyRouter.get("/guides", async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const canManage = canManageAgencyMembersRole(req.tenantContext?.role);
    const includeDrafts = canManage && String(req.query.includeDrafts || "") === "true";
    const guides = await AcademyStoreService.listGuides(tenantId, { includeDrafts });
    res.json(createSuccessResponse(guides));
  } catch (err: any) {
    console.error("[academyRouter] GET /guides error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Nu s-au putut încărca ghidurile Academiei."));
  }
});

/**
 * GET /api/tenant/academy/guides/:id
 */
academyRouter.get("/guides/:id", async (req: Request, res: Response) => {
  const guideId = String(req.params.id || "").trim();
  if (!SAFE_ID_REGEX.test(guideId)) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", "ID ghid invalid."));
    return;
  }

  try {
    const tenantId = req.tenantContext!.tenantId;
    const guide = await AcademyStoreService.getGuideById(tenantId, guideId);
    if (!guide) {
      res.status(404).json(createErrorResponse("NOT_FOUND", "Ghidul nu a fost găsit."));
      return;
    }
    const canManage = canManageAgencyMembersRole(req.tenantContext?.role);
    if (guide.status === "draft" && !canManage) {
      res.status(404).json(createErrorResponse("NOT_FOUND", "Ghidul nu este publicat."));
      return;
    }
    res.json(createSuccessResponse(guide));
  } catch (err: any) {
    console.error("[academyRouter] GET /guides/:id error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Nu s-a putut încărca ghidul."));
  }
});

/**
 * POST /api/tenant/academy/guides
 * Agency admin/manager/back_office creates a new Academy guide.
 */
academyRouter.post("/guides", async (req: Request, res: Response) => {
  if (!canManageAgencyMembersRole(req.tenantContext?.role)) {
    res
      .status(403)
      .json(
        createErrorResponse(
          "FORBIDDEN",
          "Doar administratorii și managerii agenției pot crea ghiduri în Academie."
        )
      );
    return;
  }

  const validation = validateDraftPayload(req.body);
  if (validation.error || !validation.draft) {
    res
      .status(400)
      .json(createErrorResponse("VALIDATION_ERROR", validation.error || "Date invalide."));
    return;
  }

  try {
    const created = await AcademyStoreService.createGuide({
      tenantId: req.tenantContext!.tenantId,
      draft: validation.draft,
      authorUid: req.authUser!.uid,
      authorName: req.authUser?.name || req.authUser?.email || "Administrator",
    });
    if (created.status === "published") {
      void emitAcademyNewMaterialNotification({
        tenantId: req.tenantContext!.tenantId,
        guideId: created.id,
        guideTitle: created.title,
        chapterId: created.chapters[0]?.id,
        actorUid: req.authUser!.uid,
      });
    }
    res.status(201).json(createSuccessResponse(created));
  } catch (err: any) {
    console.error("[academyRouter] POST /guides error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Nu s-a putut salva ghidul."));
  }
});

/**
 * PUT /api/tenant/academy/guides/:id
 * Agency admin/manager/back_office updates an existing Academy guide.
 */
academyRouter.put("/guides/:id", async (req: Request, res: Response) => {
  if (!canManageAgencyMembersRole(req.tenantContext?.role)) {
    res
      .status(403)
      .json(
        createErrorResponse(
          "FORBIDDEN",
          "Doar administratorii și managerii agenției pot edita ghidurile din Academie."
        )
      );
    return;
  }

  const guideId = String(req.params.id || "").trim();
  if (!SAFE_ID_REGEX.test(guideId)) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", "ID ghid invalid."));
    return;
  }

  const validation = validateDraftPayload(req.body);
  if (validation.error || !validation.draft) {
    res
      .status(400)
      .json(createErrorResponse("VALIDATION_ERROR", validation.error || "Date invalide."));
    return;
  }

  try {
    const previousGuide = await AcademyStoreService.getGuideById(
      req.tenantContext!.tenantId,
      guideId
    ).catch(() => null);
    const updated = await AcademyStoreService.updateGuide(
      req.tenantContext!.tenantId,
      guideId,
      validation.draft
    );
    if (!updated) {
      res.status(404).json(createErrorResponse("NOT_FOUND", "Ghidul nu a fost găsit."));
      return;
    }

    if (updated.status === "published") {
      const prevChapterIds = new Set((previousGuide?.chapters || []).map((ch) => ch.id));
      const newlyAddedChapters = (updated.chapters || []).filter(
        (ch) => !prevChapterIds.has(ch.id)
      );
      const justPublished = previousGuide?.status === "draft";
      if (justPublished || newlyAddedChapters.length > 0) {
        const targetChapter =
          newlyAddedChapters[newlyAddedChapters.length - 1] || updated.chapters[0];
        void emitAcademyNewMaterialNotification({
          tenantId: req.tenantContext!.tenantId,
          guideId: updated.id,
          guideTitle: updated.title,
          chapterId: targetChapter?.id,
          actorUid: req.authUser!.uid,
        });
      }
    }

    res.json(createSuccessResponse(updated));
  } catch (err: any) {
    console.error("[academyRouter] PUT /guides/:id error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Nu s-a putut actualiza ghidul."));
  }
});

/**
 * DELETE /api/tenant/academy/guides/:id
 */
academyRouter.delete("/guides/:id", async (req: Request, res: Response) => {
  if (!canManageAgencyMembersRole(req.tenantContext?.role)) {
    res
      .status(403)
      .json(
        createErrorResponse(
          "FORBIDDEN",
          "Doar administratorii și managerii agenției pot șterge ghiduri din Academie."
        )
      );
    return;
  }

  const guideId = String(req.params.id || "").trim();
  if (!SAFE_ID_REGEX.test(guideId)) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", "ID ghid invalid."));
    return;
  }

  try {
    await AcademyStoreService.deleteGuide(req.tenantContext!.tenantId, guideId);
    res.json(createSuccessResponse({ deleted: true, id: guideId }));
  } catch (err: any) {
    console.error("[academyRouter] DELETE /guides/:id error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Nu s-a putut șterge ghidul."));
  }
});
