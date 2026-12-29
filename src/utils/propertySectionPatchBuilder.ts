import type { Lead } from "../services/leadsService";
import type { TitleAutomationRule } from "../core/automation/typ_title-automation";
import { buildSyncedTitleAndDescription } from "./titleAutomationEngine";

export interface BuildPresentationUpdateInput {
  lead: Lead;
  sectionId: string;
  updatedSec: Record<string, string>;
  sectionData: Record<string, Record<string, string>>;
  isRent: boolean;
  cachedTitleRule: TitleAutomationRule;
}

export interface BuildPresentationUpdateResult {
  nextSectionData: Record<string, Record<string, string>>;
  updates: Record<string, any>;
  autoRebuiltTitle: string;
  autoSyncedDescription: string | null;
}

export function buildPresentationSectionUpdate({
  lead,
  sectionId,
  updatedSec,
  sectionData,
  isRent,
  cachedTitleRule,
}: BuildPresentationUpdateInput): BuildPresentationUpdateResult {
  const nextSectionData: Record<string, Record<string, string>> = {
    ...sectionData,
    [sectionId]: updatedSec,
  };

  const updates: Record<string, any> = {
    "extractedData.presentationSections": nextSectionData,
  };

  if (sectionId === "configuratie") {
    if (updatedSec["Suprafață utilă"] !== undefined) {
      updates["extractedData.crmData.caracteristici.suprafete.utila"] = updatedSec["Suprafață utilă"];
    }
    if (updatedSec["Compartimentare"] !== undefined) {
      updates["extractedData.crmData.caracteristici.detalii.compartimentare"] = updatedSec["Compartimentare"];
    }
    if (updatedSec["Etaj"] !== undefined) {
      updates["extractedData.crmData.caracteristici.detalii.etaj"] = updatedSec["Etaj"];
    }
    if (updatedSec["Etaje bloc"] !== undefined || updatedSec["Etaje total bloc"] !== undefined) {
      const tf = updatedSec["Etaje bloc"] ?? updatedSec["Etaje total bloc"] ?? "";
      updates["totalFloors"] = tf;
      updates["extractedData.crmData.caracteristici.detalii.totalEtaje"] = tf;
    }
    if (updatedSec["An construcție"] !== undefined) {
      updates["extractedData.crmData.caracteristici.alteDetalii.anConstructie"] = updatedSec["An construcție"];
    }
    if (updatedSec["Număr camere"] !== undefined) {
      updates["extractedData.crmData.caracteristici.detalii.camere"] = updatedSec["Număr camere"];
    }
    if (updatedSec["Număr băi"] !== undefined) {
      updates["extractedData.crmData.caracteristici.detalii.bai"] = updatedSec["Număr băi"];
    }
    if (updatedSec["Balcon"] !== undefined) {
      updates["extractedData.crmData.caracteristici.suprafete.balcoane"] = updatedSec["Balcon"];
    }
    if (updatedSec["Stare"] !== undefined) {
      updates["extractedData.crmData.caracteristici.alteDetalii.stadiuConstructie"] = updatedSec["Stare"];
    }
    if (updatedSec["Mobilare"] !== undefined) {
      updates["mobilare"] = updatedSec["Mobilare"];
      updates["extractedData.crmData.dotari.mobilat"] = updatedSec["Mobilare"] ? [updatedSec["Mobilare"]] : [];
      if (lead.criteriiFormular && typeof lead.criteriiFormular === "object") {
        updates["criteriiFormular.mobilare"] = updatedSec["Mobilare"];
      }
    }
    if (updatedSec["Utilare"] !== undefined) {
      updates["utilare"] = updatedSec["Utilare"];
      updates["extractedData.crmData.dotari.utilare"] = updatedSec["Utilare"];
      if (lead.criteriiFormular && typeof lead.criteriiFormular === "object") {
        updates["criteriiFormular.utilare"] = updatedSec["Utilare"];
      }
    }
    if (updatedSec["Tip parcare"] !== undefined) {
      updates["tipParcare"] = updatedSec["Tip parcare"];
      updates["parcare"] = updatedSec["Tip parcare"];
      updates["extractedData.crmData.dotari.tipParcare"] = updatedSec["Tip parcare"];
      updates["extractedData.crmData.dotari.parcare"] = updatedSec["Tip parcare"];
      if (lead.criteriiFormular && typeof lead.criteriiFormular === "object") {
        updates["criteriiFormular.tipParcare"] = updatedSec["Tip parcare"];
      }
    }
    if (updatedSec["Zonă"] !== undefined) {
      updates["zone"] = updatedSec["Zonă"];
    }
  } else if (sectionId === "parcare") {
    const nextParcareVal = updatedSec["Parcare"] ?? updatedSec["Tip parcare"] ?? "";
    updates["parcare"] = nextParcareVal;
    updates["tipParcare"] = nextParcareVal;
    updates["extractedData.crmData.dotari.parcare"] = nextParcareVal;
    updates["extractedData.crmData.dotari.tipParcare"] = nextParcareVal;
    if (lead.criteriiFormular && typeof lead.criteriiFormular === "object") {
      updates["criteriiFormular.tipParcare"] = nextParcareVal;
    }
  } else if (sectionId === "pret_conditii" || sectionId === "tranzactie") {
    const rawNextPrice = String(updatedSec["Preț"] ?? "").trim();
    let normalizedPrice = rawNextPrice;
    if (rawNextPrice && /^[\d.,\s]+$/.test(rawNextPrice)) {
      normalizedPrice = `${rawNextPrice} €${isRent ? " / lună" : ""}`;
    } else if (rawNextPrice && isRent && !/\/\s*lun[aă]/i.test(rawNextPrice) && /\d/.test(rawNextPrice)) {
      const stripped = rawNextPrice.replace(/\s*(?:EUR|eur|euro|€)\s*$/i, "").trim();
      normalizedPrice = `${stripped} € / lună`;
    } else if (rawNextPrice && !isRent && !/€/.test(rawNextPrice) && /\d/.test(rawNextPrice)) {
      const stripped = rawNextPrice.replace(/\s*(?:EUR|eur|euro)\s*$/i, "").trim();
      normalizedPrice = `${stripped} €`;
    }

    nextSectionData.pret_conditii = {
      ...(nextSectionData.pret_conditii || {}),
      ...updatedSec,
      ...(normalizedPrice ? { "Preț": normalizedPrice } : {}),
    };
    nextSectionData.tranzactie = {
      ...(nextSectionData.tranzactie || {}),
      ...(normalizedPrice ? { "Preț": normalizedPrice } : {}),
      ...(updatedSec["TVA"] !== undefined ? { "TVA": updatedSec["TVA"] } : {}),
      ...(updatedSec["Comision"] !== undefined ? { "Comision": updatedSec["Comision"] } : {}),
    };
    nextSectionData.acte = {
      ...(nextSectionData.acte || {}),
      ...(updatedSec["Situație juridică"] !== undefined ? { "Situație juridică": updatedSec["Situație juridică"] } : {}),
      ...(updatedSec["Disponibilitate"] !== undefined ? { "Disponibilitate": updatedSec["Disponibilitate"] } : {}),
      ...(updatedSec["Avans"] !== undefined ? { "Avans": updatedSec["Avans"] } : {}),
      ...(updatedSec["Garanție"] !== undefined ? { "Garanție": updatedSec["Garanție"] } : {}),
      ...(updatedSec["Durată minimă contract"] !== undefined
        ? {
            "Condiții contractuale": updatedSec["Durată minimă contract"],
            "Contract": updatedSec["Durată minimă contract"],
          }
        : {}),
    };
    updates["extractedData.presentationSections"] = nextSectionData;

    if (normalizedPrice) {
      updates["price"] = normalizedPrice;
      updates["extractedData.crmData.pret.detalii.pret"] = normalizedPrice;
    }
    if (updatedSec["TVA"] !== undefined) updates["extractedData.crmData.pret.detalii.tva"] = updatedSec["TVA"];
    if (updatedSec["Comision"] !== undefined) updates["extractedData.crmData.pret.detalii.comision"] = updatedSec["Comision"];
    if (updatedSec["Avans"] !== undefined) updates["extractedData.crmData.pret.detalii.avans"] = updatedSec["Avans"];
    if (updatedSec["Garanție"] !== undefined) updates["extractedData.crmData.pret.detalii.garantie"] = updatedSec["Garanție"];
    if (updatedSec["Disponibilitate"] !== undefined) updates["extractedData.crmData.pret.detalii.disponibilitate"] = updatedSec["Disponibilitate"];

    if (normalizedPrice) {
      updates["criteriiFormular.pret"] = normalizedPrice;
      updates["extractedData.crmData.criteriiFormular.pret"] = normalizedPrice;
    }
    if (updatedSec["TVA"] !== undefined) {
      updates["criteriiFormular.tva"] = updatedSec["TVA"];
      updates["extractedData.crmData.criteriiFormular.tva"] = updatedSec["TVA"];
    }
    if (updatedSec["Comision"] !== undefined) {
      updates["criteriiFormular.comision"] = updatedSec["Comision"];
      updates["extractedData.crmData.criteriiFormular.comision"] = updatedSec["Comision"];
    }
    if (updatedSec["Situație juridică"] !== undefined) {
      updates["criteriiFormular.situatieJuridica"] = updatedSec["Situație juridică"];
      updates["extractedData.crmData.criteriiFormular.situatieJuridica"] = updatedSec["Situație juridică"];
    }
    if (updatedSec["Disponibilitate"] !== undefined) {
      updates["disponibilitate"] = updatedSec["Disponibilitate"];
      updates["extractedData.crmData.descriere.disponibilitate"] = updatedSec["Disponibilitate"];
      updates["criteriiFormular.disponibilitate"] = updatedSec["Disponibilitate"];
      updates["extractedData.crmData.criteriiFormular.disponibilitate"] = updatedSec["Disponibilitate"];
    }
    if (updatedSec["Finanțare"] !== undefined) {
      updates["criteriiFormular.modalitateAchizitie"] = updatedSec["Finanțare"];
      updates["extractedData.crmData.criteriiFormular.modalitateAchizitie"] = updatedSec["Finanțare"];
    }
    if (updatedSec["Avans"] !== undefined) {
      updates["criteriiFormular.avans"] = updatedSec["Avans"];
      updates["extractedData.crmData.criteriiFormular.avans"] = updatedSec["Avans"];
    }
    if (updatedSec["Garanție"] !== undefined) {
      updates["criteriiFormular.garantie"] = updatedSec["Garanție"];
      updates["extractedData.crmData.criteriiFormular.garantie"] = updatedSec["Garanție"];
    }
    if (updatedSec["Durată minimă contract"] !== undefined) {
      updates["criteriiFormular.chiriasDoritDurataMinima"] = updatedSec["Durată minimă contract"];
      updates["criteriiFormular.contractDurata"] = updatedSec["Durată minimă contract"];
      updates["extractedData.crmData.criteriiFormular.chiriasDoritDurataMinima"] = updatedSec["Durată minimă contract"];
      updates["extractedData.crmData.criteriiFormular.contractDurata"] = updatedSec["Durată minimă contract"];
    }
  } else if (sectionId === "introducere") {
    const trimmedTitle = (updatedSec["titlu"] || "").trim();
    if (trimmedTitle) {
      updates["title"] = trimmedTitle;
      updates["extractedData.originalTitle"] = trimmedTitle;
      updates["extractedData.crmData.descriere.titlu"] = trimmedTitle;
      updates["extractedData.titleManuallyEdited"] = true;
      if ((lead.extractedData as any)?.olxMeta && typeof (lead.extractedData as any).olxMeta === "object") {
        updates["extractedData.olxMeta.originalTitle"] = trimmedTitle;
      }
      if (lead.criteriiFormular && typeof lead.criteriiFormular === "object") {
        updates["criteriiFormular.propertyTitle"] = trimmedTitle;
      }
    }
    if (updatedSec["summary"] !== undefined) {
      updates["extractedData.crmData.descriere.continut"] = updatedSec["summary"];
      updates["extractedData.originalDescription"] = updatedSec["summary"];
      updates["extractedData.markdownMarketing"] = updatedSec["summary"];
      updates["extractedData.summary"] = String(updatedSec["summary"]).slice(0, 300);
      updates["extractedData.descriptionManuallyEdited"] = true;
      updates["requirements"] = updatedSec["summary"];
      if (lead.criteriiFormular && typeof lead.criteriiFormular === "object") {
        updates["criteriiFormular.requirements"] = updatedSec["summary"];
      }
    }
  }

  let autoRebuiltTitle = "";
  let autoSyncedDescription: string | null = null;

  if (sectionId !== "introducere") {
    const simulatedNextLead: any = {
      ...lead,
      ...(updates["price"] !== undefined ? { price: updates["price"] } : {}),
      ...(updates["zone"] !== undefined ? { zone: updates["zone"] } : {}),
      ...(updates["totalFloors"] !== undefined ? { totalFloors: updates["totalFloors"] } : {}),
      ...(updates["mobilare"] !== undefined ? { mobilare: updates["mobilare"] } : {}),
      ...(updates["utilare"] !== undefined ? { utilare: updates["utilare"] } : {}),
      ...(updates["parcare"] !== undefined ? { parcare: updates["parcare"] } : {}),
      ...(updates["tipParcare"] !== undefined ? { tipParcare: updates["tipParcare"] } : {}),
      ...(sectionId === "configuratie" && updatedSec["Etaj"] !== undefined ? { floor: updatedSec["Etaj"] } : {}),
      ...(sectionId === "configuratie" && updatedSec["Număr camere"] !== undefined ? { rooms: updatedSec["Număr camere"] } : {}),
      ...(sectionId === "configuratie" && updatedSec["Număr băi"] !== undefined ? { baths: updatedSec["Număr băi"] } : {}),
      ...(sectionId === "configuratie" && updatedSec["Compartimentare"] !== undefined ? { compartimentare: updatedSec["Compartimentare"] } : {}),
      ...(sectionId === "configuratie" && updatedSec["An construcție"] !== undefined ? { constructionYear: updatedSec["An construcție"] } : {}),
      ...(lead.criteriiFormular && typeof lead.criteriiFormular === "object"
        ? {
            criteriiFormular: {
              ...lead.criteriiFormular,
              ...(updates["criteriiFormular.mobilare"] !== undefined ? { mobilare: updates["criteriiFormular.mobilare"] } : {}),
              ...(updates["criteriiFormular.utilare"] !== undefined ? { utilare: updates["criteriiFormular.utilare"] } : {}),
              ...(updates["criteriiFormular.tipParcare"] !== undefined ? { tipParcare: updates["criteriiFormular.tipParcare"] } : {}),
            },
          }
        : {}),
      extractedData: {
        ...(lead.extractedData || {}),
        presentationSections: nextSectionData,
        crmData: {
          ...(lead.extractedData?.crmData || {}),
          caracteristici: {
            ...(lead.extractedData?.crmData?.caracteristici || {}),
            suprafete: {
              ...(lead.extractedData?.crmData?.caracteristici?.suprafete || {}),
              ...(sectionId === "configuratie" && updatedSec["Suprafață utilă"] !== undefined
                ? { utila: updatedSec["Suprafață utilă"] }
                : {}),
            },
            detalii: {
              ...(lead.extractedData?.crmData?.caracteristici?.detalii || {}),
              ...(sectionId === "configuratie" && updatedSec["Etaj"] !== undefined ? { etaj: updatedSec["Etaj"] } : {}),
              ...(updates["totalFloors"] !== undefined ? { totalEtaje: updates["totalFloors"] } : {}),
              ...(sectionId === "configuratie" && updatedSec["Număr camere"] !== undefined ? { camere: updatedSec["Număr camere"] } : {}),
              ...(sectionId === "configuratie" && updatedSec["Număr băi"] !== undefined ? { bai: updatedSec["Număr băi"] } : {}),
              ...(sectionId === "configuratie" && updatedSec["Compartimentare"] !== undefined ? { compartimentare: updatedSec["Compartimentare"] } : {}),
            },
            alteDetalii: {
              ...(lead.extractedData?.crmData?.caracteristici?.alteDetalii || {}),
              ...(sectionId === "configuratie" && updatedSec["An construcție"] !== undefined ? { anConstructie: updatedSec["An construcție"] } : {}),
            },
          },
          dotari: {
            ...((lead.extractedData?.crmData as any)?.dotari || {}),
            ...(updates["extractedData.crmData.dotari.mobilat"] !== undefined ? { mobilat: updates["extractedData.crmData.dotari.mobilat"] } : {}),
            ...(updates["extractedData.crmData.dotari.utilare"] !== undefined ? { utilare: updates["extractedData.crmData.dotari.utilare"] } : {}),
            ...(updates["extractedData.crmData.dotari.parcare"] !== undefined ? { parcare: updates["extractedData.crmData.dotari.parcare"] } : {}),
            ...(updates["extractedData.crmData.dotari.tipParcare"] !== undefined ? { tipParcare: updates["extractedData.crmData.dotari.tipParcare"] } : {}),
          },
          pret: {
            ...(lead.extractedData?.crmData?.pret || {}),
            detalii: {
              ...(lead.extractedData?.crmData?.pret?.detalii || {}),
              ...(updates["extractedData.crmData.pret.detalii.pret"] !== undefined ? { pret: updates["extractedData.crmData.pret.detalii.pret"] } : {}),
              ...(updates["extractedData.crmData.pret.detalii.tva"] !== undefined ? { tva: updates["extractedData.crmData.pret.detalii.tva"] } : {}),
              ...(updates["extractedData.crmData.pret.detalii.comision"] !== undefined ? { comision: updates["extractedData.crmData.pret.detalii.comision"] } : {}),
              ...(updates["extractedData.crmData.pret.detalii.avans"] !== undefined ? { avans: updates["extractedData.crmData.pret.detalii.avans"] } : {}),
              ...(updates["extractedData.crmData.pret.detalii.garantie"] !== undefined ? { garantie: updates["extractedData.crmData.pret.detalii.garantie"] } : {}),
              ...(updates["extractedData.crmData.pret.detalii.disponibilitate"] !== undefined ? { disponibilitate: updates["extractedData.crmData.pret.detalii.disponibilitate"] } : {}),
            },
          },
        },
      },
    };

    const synced = buildSyncedTitleAndDescription({
      prevLead: lead,
      nextLead: simulatedNextLead,
      titleRule: cachedTitleRule,
    });

    updates["extractedData.automationSource"] = synced.updatedAutomationSource;
    updates["extractedData.titleManuallyEdited"] = Boolean(lead.extractedData?.titleManuallyEdited);
    updates["extractedData.descriptionManuallyEdited"] = Boolean(lead.extractedData?.descriptionManuallyEdited);

    if (synced.titleChanged && synced.title) {
      autoRebuiltTitle = synced.title;
      nextSectionData.introducere = {
        ...(nextSectionData.introducere || {}),
        titlu: autoRebuiltTitle,
      };
      updates["extractedData.presentationSections"] = nextSectionData;
      updates["title"] = autoRebuiltTitle;
      updates["extractedData.originalTitle"] = autoRebuiltTitle;
      updates["extractedData.crmData.descriere.titlu"] = autoRebuiltTitle;
      if (lead.criteriiFormular && typeof lead.criteriiFormular === "object") {
        updates["criteriiFormular.propertyTitle"] = autoRebuiltTitle;
      }
    }

    if (synced.descriptionChanged) {
      autoSyncedDescription = synced.description;
      nextSectionData.introducere = {
        ...(nextSectionData.introducere || {}),
        summary: autoSyncedDescription,
      };
      updates["extractedData.presentationSections"] = nextSectionData;
      updates["extractedData.crmData.descriere.continut"] = autoSyncedDescription;
      updates["extractedData.originalDescription"] = autoSyncedDescription;
      updates["extractedData.markdownMarketing"] = autoSyncedDescription;
      updates["extractedData.summary"] = autoSyncedDescription.slice(0, 300);
      updates["requirements"] = autoSyncedDescription;
      if (lead.criteriiFormular && typeof lead.criteriiFormular === "object") {
        updates["criteriiFormular.requirements"] = autoSyncedDescription;
      }
    }
  }

  return { nextSectionData, updates, autoRebuiltTitle, autoSyncedDescription };
}

export function buildPresentationLocalPatch(params: {
  lead: Lead;
  sectionId: string;
  updatedSec: Record<string, string>;
  nextSectionData: Record<string, Record<string, string>>;
  autoRebuiltTitle: string;
  autoSyncedDescription: string | null;
  persisted: Lead | null | undefined;
}): Partial<Lead> {
  const {
    lead,
    sectionId,
    updatedSec,
    nextSectionData,
    autoRebuiltTitle,
    autoSyncedDescription,
    persisted,
  } = params;

  if (sectionId === "pret_conditii" || sectionId === "tranzactie") {
    const nextPrice = nextSectionData.pret_conditii?.["Preț"]
      ? String(nextSectionData.pret_conditii["Preț"]).trim()
      : undefined;
    const patchedExtracted = (persisted?.extractedData || {
      ...(lead.extractedData || {}),
      ...(autoRebuiltTitle ? { originalTitle: autoRebuiltTitle } : {}),
      ...(autoSyncedDescription !== null
        ? {
            originalDescription: autoSyncedDescription,
            markdownMarketing: autoSyncedDescription,
            summary: autoSyncedDescription.slice(0, 300),
          }
        : {}),
      presentationSections: nextSectionData,
      crmData: {
        ...(lead.extractedData?.crmData || {}),
        ...(autoRebuiltTitle ||
        autoSyncedDescription !== null ||
        updatedSec["Disponibilitate"] !== undefined
          ? {
              descriere: {
                ...(lead.extractedData?.crmData?.descriere || {}),
                ...(autoRebuiltTitle ? { titlu: autoRebuiltTitle } : {}),
                ...(autoSyncedDescription !== null ? { continut: autoSyncedDescription } : {}),
                ...(updatedSec["Disponibilitate"] !== undefined
                  ? { disponibilitate: updatedSec["Disponibilitate"] }
                  : {}),
              },
            }
          : {}),
        pret: {
          ...(lead.extractedData?.crmData?.pret || {}),
          detalii: {
            ...(lead.extractedData?.crmData?.pret?.detalii || {}),
            ...(nextPrice ? { pret: nextPrice } : {}),
            ...(updatedSec["TVA"] !== undefined ? { tva: updatedSec["TVA"] } : {}),
            ...(updatedSec["Comision"] !== undefined ? { comision: updatedSec["Comision"] } : {}),
            ...(updatedSec["Avans"] !== undefined ? { avans: updatedSec["Avans"] } : {}),
            ...(updatedSec["Garanție"] !== undefined ? { garantie: updatedSec["Garanție"] } : {}),
            ...(updatedSec["Disponibilitate"] !== undefined
              ? { disponibilitate: updatedSec["Disponibilitate"] }
              : {}),
          },
        },
      },
    }) as any;
    const mergedCriteriiFormular = {
      ...(lead.criteriiFormular && typeof lead.criteriiFormular === "object"
        ? lead.criteriiFormular
        : {}),
      ...(nextPrice ? { pret: nextPrice } : {}),
      ...(autoRebuiltTitle ? { propertyTitle: autoRebuiltTitle } : {}),
      ...(autoSyncedDescription !== null ? { requirements: autoSyncedDescription } : {}),
      ...(updatedSec["TVA"] !== undefined ? { tva: updatedSec["TVA"] } : {}),
      ...(updatedSec["Comision"] !== undefined ? { comision: updatedSec["Comision"] } : {}),
      ...(updatedSec["Situație juridică"] !== undefined
        ? { situatieJuridica: updatedSec["Situație juridică"] }
        : {}),
      ...(updatedSec["Disponibilitate"] !== undefined
        ? { disponibilitate: updatedSec["Disponibilitate"] }
        : {}),
      ...(updatedSec["Finanțare"] !== undefined
        ? { modalitateAchizitie: updatedSec["Finanțare"] }
        : {}),
      ...(updatedSec["Avans"] !== undefined ? { avans: updatedSec["Avans"] } : {}),
      ...(updatedSec["Garanție"] !== undefined ? { garantie: updatedSec["Garanție"] } : {}),
      ...(updatedSec["Durată minimă contract"] !== undefined
        ? {
            chiriasDoritDurataMinima: updatedSec["Durată minimă contract"],
            contractDurata: updatedSec["Durată minimă contract"],
          }
        : {}),
    };
    if (patchedExtracted?.crmData && typeof patchedExtracted.crmData === "object") {
      patchedExtracted.crmData = {
        ...patchedExtracted.crmData,
        criteriiFormular: {
          ...((patchedExtracted.crmData as any).criteriiFormular || {}),
          ...mergedCriteriiFormular,
        },
      };
    }
    return {
      ...(nextPrice ? { price: nextPrice } : {}),
      ...(updatedSec["Disponibilitate"] !== undefined
        ? { disponibilitate: updatedSec["Disponibilitate"] }
        : {}),
      ...(autoRebuiltTitle ? { title: autoRebuiltTitle } : {}),
      ...(autoSyncedDescription !== null ? { requirements: autoSyncedDescription } : {}),
      criteriiFormular: mergedCriteriiFormular as Lead["criteriiFormular"],
      extractedData: patchedExtracted,
      ...(persisted?.updatedAt ? { updatedAt: persisted.updatedAt } : {}),
    };
  }

  if (sectionId === "introducere") {
    const trimmedTitle = (updatedSec["titlu"] || "").trim();
    return {
      ...(trimmedTitle ? { title: trimmedTitle } : {}),
      ...(updatedSec["summary"] !== undefined ? { requirements: updatedSec["summary"] } : {}),
      ...(lead.criteriiFormular && typeof lead.criteriiFormular === "object"
        ? {
            criteriiFormular: {
              ...lead.criteriiFormular,
              ...(trimmedTitle ? { propertyTitle: trimmedTitle } : {}),
              ...(updatedSec["summary"] !== undefined ? { requirements: updatedSec["summary"] } : {}),
            },
          }
        : {}),
      extractedData: (persisted?.extractedData || {
        ...(lead.extractedData || {}),
        ...(trimmedTitle ? { originalTitle: trimmedTitle, titleManuallyEdited: true } : {}),
        ...(updatedSec["summary"] !== undefined
          ? {
              originalDescription: updatedSec["summary"],
              markdownMarketing: updatedSec["summary"],
              descriptionManuallyEdited: true,
            }
          : {}),
        presentationSections: nextSectionData,
        crmData: {
          ...(lead.extractedData?.crmData || {}),
          descriere: {
            ...(lead.extractedData?.crmData?.descriere || {}),
            ...(trimmedTitle ? { titlu: trimmedTitle } : {}),
            ...(updatedSec["summary"] !== undefined ? { continut: updatedSec["summary"] } : {}),
          },
        },
      }) as any,
      ...(persisted?.updatedAt ? { updatedAt: persisted.updatedAt } : {}),
      ...(persisted?.docVersion !== undefined ? { docVersion: persisted.docVersion } : {}),
    };
  }

  return {
    ...(autoRebuiltTitle ? { title: autoRebuiltTitle } : {}),
    ...(autoSyncedDescription !== null ? { requirements: autoSyncedDescription } : {}),
    ...((autoRebuiltTitle || autoSyncedDescription !== null) &&
    lead.criteriiFormular &&
    typeof lead.criteriiFormular === "object"
      ? {
          criteriiFormular: {
            ...lead.criteriiFormular,
            ...(autoRebuiltTitle ? { propertyTitle: autoRebuiltTitle } : {}),
            ...(autoSyncedDescription !== null ? { requirements: autoSyncedDescription } : {}),
          },
        }
      : {}),
    extractedData: (persisted?.extractedData || {
      ...(lead.extractedData || {}),
      ...(autoRebuiltTitle ? { originalTitle: autoRebuiltTitle } : {}),
      ...(autoSyncedDescription !== null
        ? {
            originalDescription: autoSyncedDescription,
            markdownMarketing: autoSyncedDescription,
            summary: autoSyncedDescription.slice(0, 300),
          }
        : {}),
      presentationSections: nextSectionData,
      ...(autoRebuiltTitle || autoSyncedDescription !== null
        ? {
            crmData: {
              ...(lead.extractedData?.crmData || {}),
              descriere: {
                ...(lead.extractedData?.crmData?.descriere || {}),
                ...(autoRebuiltTitle ? { titlu: autoRebuiltTitle } : {}),
                ...(autoSyncedDescription !== null ? { continut: autoSyncedDescription } : {}),
              },
            },
          }
        : {}),
    }) as any,
    ...(persisted?.updatedAt ? { updatedAt: persisted.updatedAt } : {}),
    ...(persisted?.docVersion !== undefined ? { docVersion: persisted.docVersion } : {}),
  };
}
