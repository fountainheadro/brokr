import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Lead, leadsService } from "../services/leadsService";
import { automationSettingsService } from "../services/automationSettingsService";
import { publishPublicShareSnapshot } from "../services/publicShareService";
import {
  DescriptionAutomationRule,
  DescriptionPatternConfig,
  normalizeDescriptionAutomationRule,
} from "../core/automation/typ_title-automation";
import {
  derivePropertyAddressDetails,
  derivePropertyCharacteristics,
  derivePropertyPriceParts,
  extractDigitsOnlyPrice,
} from "../utils/propertyPresentationDerivation";
import {
  buildInitialPresentationSections,
  buildPropertySummaryDescription,
  computePropertySectionCompletion,
} from "../utils/propertyPresentationSections";
import {
  buildPresentationLocalPatch,
  buildPresentationSectionUpdate,
} from "../utils/propertySectionPatchBuilder";
import {
  isTodayOrFutureIsoDate,
  parseAvailabilityIsoDate,
} from "../utils/availabilityDateUtils";
import { resolvePublicDisplayDescription } from "../utils/publicContentUtils";

export interface UsePropertyPresentationSectionsParams {
  lead: Lead;
  isPublicShared: boolean;
  isRent: boolean;
  displayTitle: string;
  imagesCount: number;
  tenantId?: string;
  onUpdateLead?: (updatedData: Partial<Lead>) => void;
  onSectionSaved?: (sectionId: string) => void;
}

export function usePropertyPresentationSections({
  lead,
  isPublicShared,
  isRent,
  displayTitle,
  imagesCount,
  tenantId,
  onUpdateLead,
  onSectionSaved,
}: UsePropertyPresentationSectionsParams) {
  const [agencyDescriptionRule, setAgencyDescriptionRule] = useState<DescriptionAutomationRule>(() =>
    normalizeDescriptionAutomationRule(
      automationSettingsService.getCachedTitleRule(tenantId).descriptionLayout
    )
  );

  useEffect(() => {
    if (isPublicShared) return;
    let active = true;
    setAgencyDescriptionRule(
      normalizeDescriptionAutomationRule(
        automationSettingsService.getCachedTitleRule(tenantId).descriptionLayout
      )
    );
    automationSettingsService
      .fetchTitleRule(tenantId)
      .then((rec) => {
        if (active && rec?.titleRule?.descriptionLayout) {
          setAgencyDescriptionRule(
            normalizeDescriptionAutomationRule(rec.titleRule.descriptionLayout)
          );
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isPublicShared, tenantId]);

  const effectiveDescriptionRule = useMemo<DescriptionAutomationRule>(() => {
    if (isPublicShared) {
      const attached = (lead as any)?.automationDescriptionLayout;
      if (attached) {
        return normalizeDescriptionAutomationRule(attached);
      }
    }
    return agencyDescriptionRule;
  }, [isPublicShared, lead, agencyDescriptionRule]);

  const activeDescriptionPattern: DescriptionPatternConfig = isRent
    ? effectiveDescriptionRule.rent
    : effectiveDescriptionRule.sale;

  const addressDetails = useMemo(() => derivePropertyAddressDetails(lead), [lead]);
  const priceParts = useMemo(() => derivePropertyPriceParts(lead, isRent), [lead, isRent]);
  const formattedPrice = priceParts.fullText;
  const defaultCommission = isRent ? "50%+TVA" : "0%";

  const chars = useMemo(
    () => derivePropertyCharacteristics(lead, addressDetails),
    [lead, addressDetails]
  );

  const summaryDescription = useMemo(
    () => buildPropertySummaryDescription(lead, chars, addressDetails.zona),
    [lead, chars, addressDetails.zona]
  );

  const publicSharedDescription = useMemo(
    () => resolvePublicDisplayDescription(lead, summaryDescription),
    [lead, summaryDescription]
  );

  const initialPresentationSections = useMemo(
    () =>
      buildInitialPresentationSections({
        lead,
        displayTitle,
        summaryDescription,
        formattedPrice,
        defaultCommission,
        chars,
      }),
    [lead, displayTitle, summaryDescription, formattedPrice, defaultCommission, chars]
  );

  const [sectionData, setSectionData] = useState<Record<string, Record<string, string>>>(
    initialPresentationSections
  );
  const [editingSection, setEditingSection] = useState<string | null>(null);
  const [draftSectionData, setDraftSectionData] = useState<
    Record<string, Record<string, string>>
  >({});
  const [criteriaCompletion, setCriteriaCompletion] = useState<Record<string, number>>({});

  useEffect(() => {
    setSectionData((prev) => ({
      ...initialPresentationSections,
      ...(editingSection && prev[editingSection] ? { [editingSection]: prev[editingSection] } : {}),
    }));
  }, [initialPresentationSections, editingSection]);

  const sectionCompletionMap = useMemo(
    () =>
      computePropertySectionCompletion({
        criteriaCompletion,
        activeDescriptionPattern,
        editingSection,
        draftSectionData,
        sectionData,
        imagesCount,
        isRent,
      }),
    [
      criteriaCompletion,
      activeDescriptionPattern,
      editingSection,
      draftSectionData,
      sectionData,
      imagesCount,
      isRent,
    ]
  );

  const handleStartEditSection = useCallback(
    (sectionId: string) => {
      setEditingSection(sectionId);
      setDraftSectionData((prev) => {
        const base = { ...(sectionData[sectionId] || {}) };
        if (sectionId === "pret_conditii" && base["Preț"] !== undefined) {
          base["Preț"] = extractDigitsOnlyPrice(base["Preț"]);
        }
        return {
          ...prev,
          [sectionId]: base,
        };
      });
    },
    [sectionData]
  );

  const handleCancelEditSection = useCallback((sectionId: string) => {
    setEditingSection(null);
    setDraftSectionData((prev) => {
      const copy = { ...prev };
      delete copy[sectionId];
      return copy;
    });
  }, []);

  const handleFieldChange = useCallback(
    (sectionId: string, label: string, value: string) => {
      const sanitizedValue =
        sectionId === "pret_conditii" && label === "Preț"
          ? value.replace(/\D+/g, "")
          : value;
      setDraftSectionData((prev) => ({
        ...prev,
        [sectionId]: {
          ...(prev[sectionId] || sectionData[sectionId] || {}),
          [label]: sanitizedValue,
        },
      }));
    },
    [sectionData]
  );

  const isSectionDirty = useCallback(
    (sectionId: string) => {
      if (editingSection !== sectionId) return false;
      const currentDraft = draftSectionData[sectionId];
      if (!currentDraft) return false;
      const original = sectionData[sectionId] || {};
      return Object.keys(currentDraft).some((k) => {
        if (sectionId === "pret_conditii" && k === "Preț") {
          return extractDigitsOnlyPrice(currentDraft[k]) !== extractDigitsOnlyPrice(original[k]);
        }
        return (currentDraft[k] ?? "") !== (original[k] ?? "");
      });
    },
    [draftSectionData, editingSection, sectionData]
  );

  const handleSaveSection = useCallback(
    async (sectionId: string) => {
      const updatedSec = { ...(draftSectionData[sectionId] || sectionData[sectionId]) };
      if (sectionId === "pret_conditii") {
        const nextDisp = String(updatedSec["Disponibilitate"] ?? "").trim();
        const prevDisp = String(sectionData.pret_conditii?.["Disponibilitate"] ?? "").trim();
        if (nextDisp && nextDisp !== prevDisp && !isTodayOrFutureIsoDate(nextDisp)) {
          toast.error("Disponibilitatea trebuie să fie azi sau o dată viitoare.");
          return;
        }
        if (nextDisp && parseAvailabilityIsoDate(nextDisp)) {
          updatedSec["Disponibilitate"] = parseAvailabilityIsoDate(nextDisp);
        }
      }
      const cachedTitleRule = automationSettingsService.getCachedTitleRule(tenantId);

      const { nextSectionData, updates, autoRebuiltTitle, autoSyncedDescription } =
        buildPresentationSectionUpdate({
          lead,
          sectionId,
          updatedSec,
          sectionData,
          isRent,
          cachedTitleRule,
        });

      setSectionData(nextSectionData);
      setEditingSection(null);

      if (!lead?.id) return;
      try {
        const persisted = await leadsService.updateLeadData(lead.id, updates);
        const localPatch = buildPresentationLocalPatch({
          lead,
          sectionId,
          updatedSec,
          nextSectionData,
          autoRebuiltTitle,
          autoSyncedDescription,
          persisted,
        });

        onUpdateLead?.(localPatch);

        await publishPublicShareSnapshot(
          { ...lead, ...localPatch, ...(persisted || {}), isSummary: false },
          { tenantId: (persisted as any)?.tenantId || tenantId, force: true }
        );

        onSectionSaved?.(sectionId);
        toast.success("Modificările au fost salvate cu succes!");
      } catch (e) {
        console.error("Failed to save inline changes:", e);
        toast.error("Eroare la salvarea modificărilor.");
      }
    },
    [draftSectionData, isRent, lead, onSectionSaved, onUpdateLead, sectionData, tenantId]
  );

  return {
    activeDescriptionPattern,
    priceParts,
    formattedPrice,
    defaultCommission,
    publicSharedDescription,
    sectionData,
    editingSection,
    draftSectionData,
    sectionCompletionMap,
    setCriteriaCompletion,
    handleStartEditSection,
    handleCancelEditSection,
    handleFieldChange,
    isSectionDirty,
    handleSaveSection,
  };
}
