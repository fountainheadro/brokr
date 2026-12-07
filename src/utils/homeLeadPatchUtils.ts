import { type Lead, isPropertyRecord } from "../services/leadsService";
import { buildSyncedTitleAndDescription } from "./titleAutomationEngine";
import type { TitleAutomationRule } from "../core/automation/typ_title-automation";

export interface BasicDetailsDraft {
  name: string;
  phone: string;
  propertyId: string;
  title: string;
  zone: string;
  price: string;
  transactionType: "Vânzare" | "Închiriere";
  categoria: string;
}

export function createBasicDetailsDraft(lead: Lead | null | undefined): BasicDetailsDraft {
  return {
    name: lead?.ownerName || "",
    phone: lead?.ownerPhone || "",
    propertyId: lead?.propertyId || "",
    title: lead?.title || "",
    zone: lead?.zone || "",
    price: lead?.price || "",
    transactionType: lead?.transactionType || "Vânzare",
    categoria: lead?.categoria || "",
  };
}

export const updateDescriptionId = (text: string, newId: string): string => {
  if (!text) return "";
  const lines = text.split("\n");
  const updatedLines = lines.map((line) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("📌 ID Proprietate:")) {
      return `📌 ID Proprietate: ${newId}`;
    }
    if (trimmed.startsWith("📌 ID")) {
      return `📌 ID ${newId}`;
    }
    return line;
  });
  return updatedLines.join("\n");
};

export function applyCrmPathToLead(prev: any, path: string, val: any): any {
  if (!prev) return prev;
  const isDirectTitleEdit = path === "crmData.descriere.titlu";
  const isDirectDescEdit = path === "crmData.descriere.continut";

  const next = { ...prev };
  const nextExtracted = next.extractedData ? { ...next.extractedData } : {};

  let current = nextExtracted;
  const parts = path.split(".");
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    current[key] = current[key] ? { ...current[key] } : {};
    current = current[key];
  }
  current[parts[parts.length - 1]] = val;
  next.extractedData = nextExtracted;

  if (path === "crmData.detaliiGenerale.categoria") {
    next.categoria = val;
  } else if (path === "crmData.detaliiGenerale.tranzactie") {
    next.transactionType = val;
  } else if (path === "crmData.caracteristici.detalii.etaj") {
    next.floor = String(val ?? "");
  } else if (path === "crmData.caracteristici.detalii.totalEtaje") {
    next.totalFloors = String(val ?? "");
  } else if (path === "crmData.caracteristici.detalii.camere") {
    next.rooms = String(val ?? "");
  } else if (path === "crmData.caracteristici.detalii.bai") {
    next.baths = String(val ?? "");
  } else if (path === "crmData.caracteristici.detalii.compartimentare") {
    next.compartimentare = String(val ?? "");
  } else if (path === "crmData.caracteristici.suprafete.utila") {
    const num = parseFloat(String(val ?? "").replace(",", "."));
    if (Number.isFinite(num) && num > 0) next.usefulArea = num;
  } else if (path === "crmData.pret.detalii.pret") {
    next.price = String(val ?? "");
  } else if (path === "crmData.dotari.mobilat" || path === "crmData.utilitati.dotari.mobilat") {
    const mobVal = Array.isArray(val) ? String(val[0] ?? "") : String(val ?? "");
    next.mobilare = mobVal;
    if (next.criteriiFormular && typeof next.criteriiFormular === "object") {
      next.criteriiFormular = { ...next.criteriiFormular, mobilare: mobVal };
    }
  } else if (path === "crmData.dotari.utilare" || path === "crmData.utilitati.dotari.utilare") {
    const utilVal = String(val ?? "");
    next.utilare = utilVal;
    if (next.criteriiFormular && typeof next.criteriiFormular === "object") {
      next.criteriiFormular = { ...next.criteriiFormular, utilare: utilVal };
    }
  } else if (
    path === "crmData.dotari.parcare" ||
    path === "crmData.dotari.tipParcare" ||
    path === "crmData.utilitati.dotari.parcare" ||
    path === "crmData.caracteristici.detalii.parcari"
  ) {
    const parcVal = String(val ?? "");
    next.parcare = parcVal;
    next.tipParcare = parcVal;
    if (next.criteriiFormular && typeof next.criteriiFormular === "object") {
      next.criteriiFormular = { ...next.criteriiFormular, tipParcare: parcVal };
    }
  }

  if (isDirectTitleEdit) {
    next.title = val;
    nextExtracted.originalTitle = val;
    nextExtracted.titleManuallyEdited = true;
    if (nextExtracted.olxMeta && typeof nextExtracted.olxMeta === "object") {
      nextExtracted.olxMeta = { ...nextExtracted.olxMeta, originalTitle: val };
    }
    if (
      nextExtracted.presentationSections &&
      typeof nextExtracted.presentationSections === "object"
    ) {
      nextExtracted.presentationSections = {
        ...nextExtracted.presentationSections,
        introducere: {
          ...(nextExtracted.presentationSections.introducere || {}),
          titlu: val,
        },
      };
    }
    if (next.criteriiFormular && typeof next.criteriiFormular === "object") {
      next.criteriiFormular = { ...next.criteriiFormular, propertyTitle: val };
    }
  }

  if (isDirectDescEdit) {
    nextExtracted.originalDescription = val;
    nextExtracted.markdownMarketing = val;
    nextExtracted.descriptionManuallyEdited = true;
    next.requirements = val;
    if (
      nextExtracted.presentationSections &&
      typeof nextExtracted.presentationSections === "object"
    ) {
      nextExtracted.presentationSections = {
        ...nextExtracted.presentationSections,
        introducere: {
          ...(nextExtracted.presentationSections.introducere || {}),
          summary: val,
        },
      };
    }
    if (next.criteriiFormular && typeof next.criteriiFormular === "object") {
      next.criteriiFormular = { ...next.criteriiFormular, requirements: val };
    }
  }

  return next;
}

export function buildCrmFieldUpdateBundle(params: {
  path: string;
  val: any;
  baseLeadSnapshot: Lead | null;
  titleRule: TitleAutomationRule | null;
}): {
  applyOptimistic: (prev: any) => any;
  atomicPatch: Record<string, any>;
  syncedTitle: string | null;
} {
  const { path, val, baseLeadSnapshot, titleRule } = params;
  const isDirectTitleEdit = path === "crmData.descriere.titlu";
  const isDirectDescEdit = path === "crmData.descriere.continut";

  let syncedTitleResult: string | null = null;
  let syncedDescResult: string | null = null;
  let syncedAutoSource: any = null;

  if (
    path.startsWith("crmData.") &&
    !isDirectTitleEdit &&
    !isDirectDescEdit &&
    baseLeadSnapshot &&
    isPropertyRecord(baseLeadSnapshot)
  ) {
    const simulatedNext = applyCrmPathToLead(baseLeadSnapshot, path, val);
    const synced = buildSyncedTitleAndDescription({
      prevLead: baseLeadSnapshot,
      nextLead: simulatedNext,
      titleRule,
    });
    syncedAutoSource = synced.updatedAutomationSource;
    if (synced.titleChanged && synced.title) {
      syncedTitleResult = synced.title;
    }
    if (synced.descriptionChanged) {
      syncedDescResult = synced.description;
    }
  }

  const applyOptimistic = (prev: any) => {
    const next = applyCrmPathToLead(prev, path, val);
    if (!next) return prev;
    const nextExtracted = next.extractedData ? { ...next.extractedData } : {};
    if (syncedAutoSource) {
      nextExtracted.automationSource = syncedAutoSource;
    }
    if (syncedTitleResult) {
      next.title = syncedTitleResult;
      nextExtracted.originalTitle = syncedTitleResult;
      nextExtracted.crmData = {
        ...(nextExtracted.crmData || {}),
        descriere: {
          ...(nextExtracted.crmData?.descriere || {}),
          titlu: syncedTitleResult,
        },
      };
      if (
        nextExtracted.presentationSections &&
        typeof nextExtracted.presentationSections === "object"
      ) {
        nextExtracted.presentationSections = {
          ...nextExtracted.presentationSections,
          introducere: {
            ...(nextExtracted.presentationSections.introducere || {}),
            titlu: syncedTitleResult,
          },
        };
      }
      if (next.criteriiFormular && typeof next.criteriiFormular === "object") {
        next.criteriiFormular = { ...next.criteriiFormular, propertyTitle: syncedTitleResult };
      }
    }
    if (syncedDescResult !== null) {
      next.requirements = syncedDescResult;
      nextExtracted.originalDescription = syncedDescResult;
      nextExtracted.markdownMarketing = syncedDescResult;
      nextExtracted.summary = syncedDescResult.slice(0, 300);
      nextExtracted.crmData = {
        ...(nextExtracted.crmData || {}),
        descriere: {
          ...(nextExtracted.crmData?.descriere || {}),
          continut: syncedDescResult,
        },
      };
      if (
        nextExtracted.presentationSections &&
        typeof nextExtracted.presentationSections === "object"
      ) {
        nextExtracted.presentationSections = {
          ...nextExtracted.presentationSections,
          introducere: {
            ...(nextExtracted.presentationSections.introducere || {}),
            summary: syncedDescResult,
          },
        };
      }
      if (next.criteriiFormular && typeof next.criteriiFormular === "object") {
        next.criteriiFormular = { ...next.criteriiFormular, requirements: syncedDescResult };
      }
    }
    next.extractedData = nextExtracted;
    return next;
  };

  const atomicPatch: Record<string, any> = {
    [`extractedData.${path}`]: val,
  };
  if (path === "crmData.detaliiGenerale.categoria") {
    atomicPatch.categoria = val;
  } else if (path === "crmData.detaliiGenerale.tranzactie") {
    atomicPatch.transactionType = val;
  } else if (path === "crmData.caracteristici.detalii.etaj") {
    atomicPatch.floor = String(val ?? "");
  } else if (path === "crmData.caracteristici.detalii.totalEtaje") {
    atomicPatch.totalFloors = String(val ?? "");
  } else if (path === "crmData.caracteristici.detalii.camere") {
    atomicPatch.rooms = String(val ?? "");
  } else if (path === "crmData.caracteristici.detalii.bai") {
    atomicPatch.baths = String(val ?? "");
  } else if (path === "crmData.caracteristici.detalii.compartimentare") {
    atomicPatch.compartimentare = String(val ?? "");
  } else if (path === "crmData.caracteristici.suprafete.utila") {
    const num = parseFloat(String(val ?? "").replace(",", "."));
    if (Number.isFinite(num) && num > 0) atomicPatch.usefulArea = num;
  } else if (path === "crmData.pret.detalii.pret") {
    atomicPatch.price = String(val ?? "");
  }
  if (isDirectTitleEdit) {
    atomicPatch.title = val;
    atomicPatch["extractedData.originalTitle"] = val;
    atomicPatch["extractedData.titleManuallyEdited"] = true;
    atomicPatch["extractedData.presentationSections.introducere.titlu"] = val;
  }
  if (isDirectDescEdit) {
    atomicPatch["extractedData.originalDescription"] = val;
    atomicPatch["extractedData.markdownMarketing"] = val;
    atomicPatch["extractedData.descriptionManuallyEdited"] = true;
    atomicPatch["extractedData.presentationSections.introducere.summary"] = val;
    atomicPatch.requirements = val;
  }
  if (syncedAutoSource) {
    atomicPatch["extractedData.automationSource"] = syncedAutoSource;
    atomicPatch["extractedData.titleManuallyEdited"] = Boolean(
      baseLeadSnapshot?.extractedData?.titleManuallyEdited
    );
    atomicPatch["extractedData.descriptionManuallyEdited"] = Boolean(
      baseLeadSnapshot?.extractedData?.descriptionManuallyEdited
    );
  }
  if (syncedTitleResult) {
    atomicPatch.title = syncedTitleResult;
    atomicPatch["extractedData.originalTitle"] = syncedTitleResult;
    atomicPatch["extractedData.crmData.descriere.titlu"] = syncedTitleResult;
    atomicPatch["extractedData.presentationSections.introducere.titlu"] = syncedTitleResult;
    if (
      baseLeadSnapshot?.criteriiFormular &&
      typeof baseLeadSnapshot.criteriiFormular === "object"
    ) {
      atomicPatch["criteriiFormular.propertyTitle"] = syncedTitleResult;
    }
  }
  if (syncedDescResult !== null) {
    atomicPatch["extractedData.crmData.descriere.continut"] = syncedDescResult;
    atomicPatch["extractedData.originalDescription"] = syncedDescResult;
    atomicPatch["extractedData.markdownMarketing"] = syncedDescResult;
    atomicPatch["extractedData.summary"] = syncedDescResult.slice(0, 300);
    atomicPatch["extractedData.presentationSections.introducere.summary"] = syncedDescResult;
    atomicPatch.requirements = syncedDescResult;
    if (
      baseLeadSnapshot?.criteriiFormular &&
      typeof baseLeadSnapshot.criteriiFormular === "object"
    ) {
      atomicPatch["criteriiFormular.requirements"] = syncedDescResult;
    }
  }

  return { applyOptimistic, atomicPatch, syncedTitle: syncedTitleResult };
}

export function buildBasicDetailsUpdateBundle(params: {
  lead: Lead;
  draft: BasicDetailsDraft;
  titleRule: TitleAutomationRule | null;
}): {
  updatePayload: Record<string, any>;
  updatedExtractedData: any;
  effectiveFinalTitle: string;
  resolvedFinalDescription: string | null;
} {
  const { lead, draft, titleRule } = params;
  const trimmedEditedTitle = (draft.title || "").trim();
  const titleChanged = Boolean(
    trimmedEditedTitle && trimmedEditedTitle !== String(lead.title || "").trim()
  );

  let updatedExtractedData: any = undefined;
  let resolvedFinalTitle = draft.title;
  let resolvedFinalDescription: string | null = null;

  if (lead.extractedData || titleChanged || isPropertyRecord(lead)) {
    updatedExtractedData = lead.extractedData
      ? JSON.parse(JSON.stringify(lead.extractedData))
      : {};
    if (updatedExtractedData.crmData) {
      updatedExtractedData.crmData.detaliiGenerale = {
        ...(updatedExtractedData.crmData.detaliiGenerale || {}),
        tranzactie: draft.transactionType,
        categoria: draft.categoria,
        localizare: {
          ...(updatedExtractedData.crmData.detaliiGenerale?.localizare || {}),
          zona: draft.zone,
        },
      };
      updatedExtractedData.crmData.pret = {
        ...(updatedExtractedData.crmData.pret || {}),
        detalii: {
          ...(updatedExtractedData.crmData.pret?.detalii || {}),
          pret: draft.price,
        },
      };
    }
    if (updatedExtractedData.presentationSections?.tranzactie) {
      updatedExtractedData.presentationSections = {
        ...updatedExtractedData.presentationSections,
        tranzactie: {
          ...updatedExtractedData.presentationSections.tranzactie,
          Preț: draft.price,
        },
      };
    }

    if (isPropertyRecord(lead)) {
      const simulatedNext = {
        ...lead,
        propertyId: draft.propertyId,
        title: trimmedEditedTitle || lead.title,
        zone: draft.zone,
        zoneList: draft.zone ? [draft.zone] : [],
        price: draft.price,
        transactionType: draft.transactionType,
        categoria: draft.categoria,
        extractedData: updatedExtractedData,
      };
      const synced = buildSyncedTitleAndDescription({
        prevLead: lead,
        nextLead: simulatedNext,
        titleRule,
        userEditedTitleDirectly: titleChanged,
      });
      updatedExtractedData.automationSource = synced.updatedAutomationSource;
      updatedExtractedData.titleManuallyEdited = titleChanged
        ? true
        : Boolean(lead.extractedData?.titleManuallyEdited);
      updatedExtractedData.descriptionManuallyEdited = Boolean(
        lead.extractedData?.descriptionManuallyEdited
      );
      if (!titleChanged && synced.titleChanged && synced.title) {
        resolvedFinalTitle = synced.title;
      }
      if (synced.descriptionChanged) {
        resolvedFinalDescription = synced.description;
      }
    }

    const effectiveTitle = (resolvedFinalTitle || "").trim();
    if (effectiveTitle) {
      updatedExtractedData.originalTitle = effectiveTitle;
      if (titleChanged) {
        updatedExtractedData.titleManuallyEdited = true;
      }
      if (updatedExtractedData.olxMeta && typeof updatedExtractedData.olxMeta === "object") {
        updatedExtractedData.olxMeta = {
          ...updatedExtractedData.olxMeta,
          originalTitle: effectiveTitle,
        };
      }
      if (
        updatedExtractedData.presentationSections &&
        typeof updatedExtractedData.presentationSections === "object"
      ) {
        updatedExtractedData.presentationSections = {
          ...updatedExtractedData.presentationSections,
          introducere: {
            ...(updatedExtractedData.presentationSections.introducere || {}),
            titlu: effectiveTitle,
            ...(resolvedFinalDescription !== null ? { summary: resolvedFinalDescription } : {}),
          },
        };
      }
      if (typeof updatedExtractedData.summary === "string" && updatedExtractedData.summary.trim()) {
        updatedExtractedData.summary =
          resolvedFinalDescription !== null
            ? resolvedFinalDescription.slice(0, 300)
            : updatedExtractedData.summary.replace(
                /^((?:📌[^\n]*\n)?(?:🏡|🏢)\s*).+$/m,
                `$1${effectiveTitle}`
              );
      }
    }
    if (updatedExtractedData.crmData?.descriere) {
      updatedExtractedData.crmData.descriere = {
        ...updatedExtractedData.crmData.descriere,
        ...(effectiveTitle ? { titlu: effectiveTitle } : {}),
        continut: updateDescriptionId(
          resolvedFinalDescription !== null
            ? resolvedFinalDescription
            : updatedExtractedData.crmData.descriere.continut || "",
          draft.propertyId
        ),
      };
    }
    if (resolvedFinalDescription !== null) {
      updatedExtractedData.originalDescription = updateDescriptionId(
        resolvedFinalDescription,
        draft.propertyId
      );
      updatedExtractedData.markdownMarketing = updateDescriptionId(
        resolvedFinalDescription,
        draft.propertyId
      );
    } else if (updatedExtractedData.markdownMarketing) {
      updatedExtractedData.markdownMarketing = updateDescriptionId(
        updatedExtractedData.markdownMarketing,
        draft.propertyId
      );
    }
  }

  const effectiveFinalTitle = (resolvedFinalTitle || draft.title || "").trim();
  const updatePayload: Record<string, any> = {
    ownerName: draft.name,
    ownerPhone: draft.phone,
    propertyId: draft.propertyId,
    title: effectiveFinalTitle || draft.title,
    zone: draft.zone,
    price: draft.price,
    transactionType: draft.transactionType,
    categoria: draft.categoria,
    ...(resolvedFinalDescription !== null
      ? {
          description: updateDescriptionId(resolvedFinalDescription, draft.propertyId),
          requirements: resolvedFinalDescription,
        }
      : {}),
  };

  if (
    (effectiveFinalTitle || resolvedFinalDescription !== null) &&
    lead.criteriiFormular &&
    typeof lead.criteriiFormular === "object"
  ) {
    updatePayload.criteriiFormular = {
      ...lead.criteriiFormular,
      ...(effectiveFinalTitle ? { propertyTitle: effectiveFinalTitle } : {}),
      ...(resolvedFinalDescription !== null ? { requirements: resolvedFinalDescription } : {}),
    };
  }

  if (updatedExtractedData) {
    updatePayload.extractedData = updatedExtractedData;
  }

  return {
    updatePayload,
    updatedExtractedData,
    effectiveFinalTitle,
    resolvedFinalDescription,
  };
}
