import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import { isCerereRecord, leadsService, type Lead } from "../services/leadsService";
import {
  contactsService,
  type Contact,
  type ContactPersonType,
  type ContactType,
} from "../services/contactsService";
import { isLeadRecordActive } from "../utils/leadPresentationUtils";
import type { StaffMember } from "../services/staffService";
import { auth } from "../lib/firebase";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import { automationSettingsService } from "../services/automationSettingsService";
import { publishPublicShareSnapshot } from "../services/publicShareService";
import { applySyncedTitleAndDescriptionToPatch } from "../utils/titleAutomationEngine";
import type {
  BuildingCategoryType,
  PropertyCriteriaFormState,
} from "../core/crm/cfg_property-criteria";
import type {
  CriteriaDetailVariant,
  CriteriaSectionKey,
} from "../utils/criteriaValueParsers";
import { derivePropertyCriteriaStateFromLead } from "../utils/criteriaStateDerivation";
import { buildLeadUpdatePatch } from "../utils/criteriaPatchBuilder";
import { parseCoordValue, type OsmResolvedLocation } from "../utils/osmMapsClient";
import type {
  BuildPublicMapOverlayOptions,
  H3PinResolutionResult,
} from "../core/geo/typ_h3-grid";
import { clampApproximateRadius } from "../utils/locationPrivacyUtils";
import {
  applyH3ExtrasToLeadPatch,
  applyH3ResolutionToCriteriaState,
} from "../utils/mapEditorPropertyAutofill";
import {
  computeCriteriaSectionCompletion,
  resolveLeadClientDisplay,
  resolveLeadAgentDisplay,
} from "../utils/criteriaCompletion";
import {
  findExistingContactByPhone,
  resolveCurrentUserAsStaffItem,
  type MatchedExistingContact,
  type SelectedContactItem,
} from "../components/EntityTagPickers";
import {
  createInitialManualContactData,
  buildContactPayloadFromManualData,
  splitFullNameToLastAndFirst,
  formatManualContactFullName,
  MAX_MANUAL_OWNERS,
  type ManualContactFormData,
} from "../components/ManualContactFields";

const syncPrimaryContactFields = (
  nextList: SelectedContactItem[],
  prev: PropertyCriteriaFormState
): PropertyCriteriaFormState => {
  const primary = nextList[0];
  return {
    ...prev,
    selectedContacts: nextList,
    selectedContactId: primary?.id || "",
    selectedContactCode: primary?.code || "",
    selectedContactName: primary?.name || "",
    clientName: nextList.map((c) => c.name).join(", "),
    clientPhone: nextList.map((c) => c.phone).filter(Boolean).join(", "),
    manualContactMode: false,
  };
};

export interface UseCriteriaDetailStateParams {
  lead: Lead;
  role: "Chirias" | "Cumparator";
  mode: "lead" | "property";
  detailVariant?: CriteriaDetailVariant;
  isClientLeadLayout: boolean;
  contacts: Contact[];
  staffMembers: StaffMember[];
  properties: Lead[];
  allLeads?: Lead[];
  onUpdateLead: (updatedData: Partial<Lead>) => void;
  onSectionSaved?: (section: CriteriaSectionKey) => void;
  onBuildingTypeDisplayChange?: (buildingType: BuildingCategoryType) => void;
  onSectionCompletionChange?: (completion: Record<string, number>) => void;
}

export function useCriteriaDetailState({
  lead,
  role,
  mode,
  detailVariant,
  isClientLeadLayout,
  contacts,
  staffMembers,
  properties,
  allLeads,
  onUpdateLead,
  onSectionSaved,
  onBuildingTypeDisplayChange,
  onSectionCompletionChange,
}: UseCriteriaDetailStateParams) {
  const { tenant } = useTenantContext();

  const persistedState = useMemo(
    () => derivePropertyCriteriaStateFromLead(lead, { contacts, staffMembers, properties }),
    [lead, contacts, staffMembers, properties]
  );

  const [draft, setDraft] = useState<PropertyCriteriaFormState>(persistedState);
  const [editingSection, setEditingSection] = useState<CriteriaSectionKey | null>(null);
  const [savingSection, setSavingSection] = useState<CriteriaSectionKey | null>(null);
  const [pendingAutoEditKey, setPendingAutoEditKey] = useState<string | null>(null);

  useEffect(() => {
    setEditingSection(null);
    setSavingSection(null);
    setPendingAutoEditKey(null);
    setDraft(derivePropertyCriteriaStateFromLead(lead, { contacts, staffMembers, properties }));
  }, [lead.id]);

  useEffect(() => {
    if (!editingSection) {
      setDraft(persistedState);
    }
  }, [editingSection, persistedState]);

  const activeState = editingSection ? draft : persistedState;
  const isPropertyMode = mode === "property";
  const resolvedVariant: CriteriaDetailVariant =
    detailVariant ||
    (isPropertyMode ? "propertyInternal" : isClientLeadLayout ? "client" : "ownerLead");
  const isOwnerVariant =
    resolvedVariant === "ownerLead" || resolvedVariant === "propertyInternal";
  const isVanzari = role === "Cumparator";
  const isInchirieri = role === "Chirias";

  useEffect(() => {
    onBuildingTypeDisplayChange?.(activeState.buildingType);
  }, [activeState.buildingType, onBuildingTypeDisplayChange]);

  const isCerere = isCerereRecord(lead);

  const sectionCompletion = useMemo(
    () =>
      computeCriteriaSectionCompletion(activeState, {
        isOwnerVariant,
        isInchirieri,
        isLeadOrCerere: mode === "lead",
        hideComision: isCerere,
      }),
    [activeState, isOwnerVariant, isInchirieri, mode, isCerere]
  );

  const lastCompletionSignatureRef = useRef<string>("");
  useEffect(() => {
    if (!onSectionCompletionChange) return;
    const signature = JSON.stringify(sectionCompletion);
    if (signature !== lastCompletionSignatureRef.current) {
      lastCompletionSignatureRef.current = signature;
      onSectionCompletionChange(sectionCompletion);
    }
  }, [sectionCompletion, onSectionCompletionChange]);

  const setField = useCallback(
    <K extends keyof PropertyCriteriaFormState>(key: K, value: PropertyCriteriaFormState[K]) => {
      setDraft((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const handleSelectOwnerContacts = useCallback((nextList: SelectedContactItem[]) => {
    setDraft((prev) => syncPrimaryContactFields(nextList, prev));
  }, []);

  const handleEnableManualContactMode = useCallback((prefillName?: string) => {
    setDraft((prev) => {
      const nextManual = { ...prev.manualContact };
      if (prefillName && prefillName.trim()) {
        if (nextManual.personType === "juridica") {
          if (!nextManual.denumire.trim()) nextManual.denumire = prefillName.trim();
        } else if (!nextManual.lastName.trim() && !nextManual.firstName.trim()) {
          const { lastName, firstName } = splitFullNameToLastAndFirst(prefillName);
          nextManual.lastName = lastName;
          nextManual.firstName = firstName;
        }
      }
      const existingOwners =
        prev.manualContacts && prev.manualContacts.length > 0
          ? prev.manualContacts
          : [createInitialManualContactData({ personType: "fizica" })];
      const nextOwners = existingOwners.map((owner, idx) =>
        idx === 0 ? { ...owner, ...nextManual, personType: "fizica" as ContactPersonType } : owner
      );
      return {
        ...prev,
        manualContactMode: true,
        manualContact: nextManual,
        manualContacts: nextOwners,
      };
    });
  }, []);

  const handleBackToContactSearch = useCallback(() => {
    setDraft((prev) => ({ ...prev, manualContactMode: false }));
  }, []);

  const handleManualPersonTypeChange = useCallback((nextType: ContactPersonType) => {
    setDraft((prev) => {
      const nextManual = { ...prev.manualContact, personType: nextType };
      const existingOwners =
        prev.manualContacts && prev.manualContacts.length > 0
          ? prev.manualContacts
          : [createInitialManualContactData({ personType: "fizica" })];
      const nextOwners =
        nextType === "fizica"
          ? existingOwners.map((o, idx) =>
              idx === 0 ? { ...o, ...nextManual, personType: "fizica" as ContactPersonType } : o
            )
          : existingOwners;
      return { ...prev, manualContact: nextManual, manualContacts: nextOwners };
    });
  }, []);

  const handleManualContactChange = useCallback(
    (updater: (prev: ManualContactFormData) => ManualContactFormData) => {
      setDraft((prev) => {
        const nextManual = updater(prev.manualContact);
        const existingOwners =
          prev.manualContacts && prev.manualContacts.length > 0
            ? prev.manualContacts
            : [createInitialManualContactData({ personType: "fizica" })];
        const nextOwners =
          nextManual.personType === "fizica"
            ? existingOwners.map((o, idx) =>
                idx === 0 ? { ...nextManual, personType: "fizica" as ContactPersonType } : o
              )
            : existingOwners;
        return { ...prev, manualContact: nextManual, manualContacts: nextOwners };
      });
    },
    []
  );

  const handleManualOwnerChangeAt = useCallback(
    (index: number, updater: (prev: ManualContactFormData) => ManualContactFormData) => {
      setDraft((prev) => {
        const baseList =
          prev.manualContacts && prev.manualContacts.length > 0
            ? prev.manualContacts
            : [prev.manualContact];
        const nextOwners = baseList.map((owner, idx) => (idx === index ? updater(owner) : owner));
        return {
          ...prev,
          manualContacts: nextOwners,
          manualContact: index === 0 ? nextOwners[0] : prev.manualContact,
        };
      });
    },
    []
  );

  const handleAddManualOwner = useCallback(() => {
    setDraft((prev) => {
      const baseList =
        prev.manualContacts && prev.manualContacts.length > 0
          ? prev.manualContacts
          : [prev.manualContact];
      if (baseList.length >= MAX_MANUAL_OWNERS) return prev;
      return {
        ...prev,
        manualContacts: [...baseList, createInitialManualContactData({ personType: "fizica" })],
      };
    });
  }, []);

  const handleRemoveManualOwner = useCallback((index: number) => {
    setDraft((prev) => {
      const baseList =
        prev.manualContacts && prev.manualContacts.length > 0
          ? prev.manualContacts
          : [prev.manualContact];
      if (baseList.length <= 1) return prev;
      const nextOwners = baseList.filter((_, idx) => idx !== index);
      return {
        ...prev,
        manualContacts: nextOwners,
        manualContact: nextOwners[0] || prev.manualContact,
      };
    });
  }, []);

  const handleResolveDuplicateContact = useCallback(
    (matched: MatchedExistingContact, openEdit: boolean) => {
      setDraft((prev) => {
        const alreadyExists = prev.selectedContacts.some(
          (c) =>
            (c.id && matched.item.id && c.id === matched.item.id) ||
            (c.code && matched.item.code && c.code === matched.item.code)
        );
        const nextList = alreadyExists
          ? prev.selectedContacts
          : [...prev.selectedContacts, matched.item];
        return syncPrimaryContactFields(nextList, prev);
      });
      setPendingAutoEditKey(openEdit ? matched.item.id || matched.item.code : null);
    },
    []
  );

  const handlePropertyCityChange = useCallback((nextCity: string) => {
    setDraft((prev) => {
      const cityChanged = prev.propertyCity !== nextCity;
      return {
        ...prev,
        propertyCountry: "România",
        propertyCity: nextCity,
        ...(cityChanged
          ? {
              sector: "",
              zona: "",
              zoneList: [],
              transportTramvaie: [],
              transportAutobuze: [],
              transportTroleibuze: [],
              transportMetrou: [],
            }
          : {}),
      };
    });
  }, []);

  const handleZonesChange = useCallback((next: string[], syncZonaString: boolean) => {
    setDraft((prev) => ({
      ...prev,
      zoneList: next,
      ...(syncZonaString ? { zona: next.join(", ") } : {}),
    }));
  }, []);

  const handleLocationPinResolved = useCallback((resolved: OsmResolvedLocation) => {
    setDraft((prev) => {
      const nextCity = resolved.city || prev.propertyCity;
      const nextZones = resolved.zona
        ? [resolved.zona]
        : prev.zoneList;
      const prevALat = Number(prev.approxLatitude);
      const prevALng = Number(prev.approxLongitude);
      const resetFarApprox =
        prev.approxLatitude.trim() !== "" &&
        prev.approxLongitude.trim() !== "" &&
        Number.isFinite(prevALat) &&
        Number.isFinite(prevALng) &&
        (Math.abs(prevALat - resolved.lat) > 0.025 || Math.abs(prevALng - resolved.lng) > 0.035);
      const isExactMode = prev.locationPublishMode === "exact";
      const h3 = resolved.h3Resolution;
      const baseNext: PropertyCriteriaFormState = {
        ...prev,
        latitude: String(resolved.lat),
        longitude: String(resolved.lng),
        ...(isExactMode
          ? {
              approxLatitude: String(Number(resolved.lat.toFixed(6))),
              approxLongitude: String(Number(resolved.lng.toFixed(6))),
            }
          : resetFarApprox
            ? { approxLatitude: "", approxLongitude: "" }
            : {}),
        propertyCountry: "România",
        ...(nextCity ? { propertyCity: nextCity } : {}),
        ...(resolved.sector !== undefined ? { sector: resolved.sector } : {}),
        ...(resolved.strada !== undefined ? { strada: resolved.strada } : {}),
        ...(resolved.numar !== undefined ? { numar: resolved.numar } : {}),
        ...(resolved.bloc !== undefined ? { bloc: resolved.bloc } : {}),
        ...(resolved.scara !== undefined ? { scara: resolved.scara } : {}),
        ...(resolved.zona
          ? {
              zoneList: nextZones,
              zona: nextZones.join(", "),
            }
          : {}),
      };
      if (!h3) return baseNext;
      return applyH3ResolutionToCriteriaState(baseNext, h3, { overwrite: isExactMode }).nextState;
    });
  }, []);

  const handleApplyH3ToListing = useCallback(
    async (h3: H3PinResolutionResult) => {
      const { nextState, filledCategories } = applyH3ResolutionToCriteriaState(draft, h3, {
        overwrite: true,
      });
      setDraft(nextState);

      if (!lead.id) {
        toast.success(
          filledCategories.length > 0
            ? `Date aplicate: ${filledCategories.join(", ")}.`
            : "Datele H3 au fost aplicate în formular."
        );
        return;
      }

      setSavingSection("localizare");
      try {
        const basePatch = buildLeadUpdatePatch({
          lead,
          state: nextState,
          mode,
          isOwnerVariant,
        });

        let overlayOptions: BuildPublicMapOverlayOptions | undefined;
        try {
          const { loadCityH3Bundle } = await import("../core/geo/svc_geo-grid-store");
          const { bundle } = await loadCityH3Bundle(
            h3.cityName || nextState.propertyCity || "București"
          );
          const exactLat = parseCoordValue(nextState.latitude);
          const exactLng = parseCoordValue(nextState.longitude);
          const approxLatNum = parseCoordValue(nextState.approxLatitude);
          const approxLngNum = parseCoordValue(nextState.approxLongitude);
          const effectiveRadius = clampApproximateRadius(nextState.approxRadius);
          const useApproxCenter =
            nextState.locationPublishMode === "approximate" &&
            approxLatNum !== null &&
            approxLngNum !== null;
          overlayOptions = {
            cityPois: bundle.pois.pois,
            areaCenterLat:
              nextState.locationPublishMode === "none" && h3.zoneCenter
                ? h3.zoneCenter.lat
                : useApproxCenter
                  ? (approxLatNum as number)
                  : exactLat ?? undefined,
            areaCenterLng:
              nextState.locationPublishMode === "none" && h3.zoneCenter
                ? h3.zoneCenter.lng
                : useApproxCenter
                  ? (approxLngNum as number)
                  : exactLng ?? undefined,
            areaRadiusMeters: effectiveRadius,
          };
        } catch {
          // Non-fatal: falls back to H3 matched POIs
        }

        const patchWithExtras = applyH3ExtrasToLeadPatch(basePatch, h3, overlayOptions);
        const finalPatch = isPropertyMode
          ? applySyncedTitleAndDescriptionToPatch({
              prevLead: lead,
              patch: patchWithExtras,
              titleRule: automationSettingsService.getCachedTitleRule(tenant?.id),
            })
          : patchWithExtras;

        const persisted = await leadsService.updateLeadData(lead.id, finalPatch);
        const mergedPatch: Partial<Lead> = {
          ...finalPatch,
          ...(persisted?.title ? { title: persisted.title } : {}),
          ...(persisted?.requirements !== undefined
            ? { requirements: persisted.requirements }
            : {}),
          ...(persisted?.criteriiFormular ? { criteriiFormular: persisted.criteriiFormular } : {}),
          ...(persisted?.extractedData ? { extractedData: persisted.extractedData } : {}),
          ...(persisted?.propertyId ? { propertyId: persisted.propertyId } : {}),
          ...(persisted?.sourcePropertyId ? { sourcePropertyId: persisted.sourcePropertyId } : {}),
          ...(persisted?.isSharedLead === false ? { isSharedLead: false } : {}),
          ...(persisted?.docVersion !== undefined ? { docVersion: persisted.docVersion } : {}),
          ...(persisted?.updatedAt ? { updatedAt: persisted.updatedAt } : {}),
        };
        onUpdateLead(mergedPatch);
        try {
          await publishPublicShareSnapshot(
            { ...lead, ...(persisted || {}), ...mergedPatch, isSummary: false },
            { tenantId: (persisted as any)?.tenantId || tenant?.id, force: true }
          );
        } catch {
          // Non-fatal public share refresh
        }

        const countLabel =
          h3.totalMatchedPois > 0 ? ` (${h3.totalMatchedPois} repere & transport)` : "";
        toast.success(
          filledCategories.length > 0
            ? `Date aplicate în anunț${countLabel}: ${filledCategories.join(", ")}.`
            : "Datele detectate H3 au fost aplicate în anunț."
        );
      } catch (err: any) {
        console.error("[CriteriaDetailSections] Failed to apply H3 data to listing:", err);
        toast.error(err?.message || "Eroare la aplicarea datelor H3 în anunț.");
      } finally {
        setSavingSection(null);
      }
    },
    [draft, isOwnerVariant, isPropertyMode, lead, mode, onUpdateLead, tenant?.id]
  );

  const handleApproxAreaChange = useCallback(
    (area: { lat: number; lng: number; radiusMeters: number }) => {
      setDraft((prev) => ({
        ...prev,
        approxLatitude: String(Number(area.lat.toFixed(6))),
        approxLongitude: String(Number(area.lng.toFixed(6))),
        approxRadius: String(Math.round(area.radiusMeters)),
      }));
    },
    []
  );

  const handleClearLocationPin = useCallback(() => {
    setDraft((prev) => ({
      ...prev,
      latitude: "",
      longitude: "",
      approxLatitude: "",
      approxLongitude: "",
      approxRadius: "",
    }));
  }, []);

  const defaultCurrentAgent = useMemo(
    () => resolveCurrentUserAsStaffItem(auth.currentUser, staffMembers),
    [staffMembers]
  );

  const startEdit = useCallback(
    (section: CriteriaSectionKey) => {
      setPendingAutoEditKey(null);
      setDraft({
        ...persistedState,
        ...(section === "agent" && !persistedState.selectedAgent && defaultCurrentAgent
          ? { selectedAgent: defaultCurrentAgent }
          : {}),
        manualContactMode: false,
        manualContact: createInitialManualContactData(),
        manualContacts: [createInitialManualContactData()],
      });
      setEditingSection(section);
    },
    [persistedState, defaultCurrentAgent]
  );

  const cancelEdit = useCallback(() => {
    setPendingAutoEditKey(null);
    setDraft(persistedState);
    setEditingSection(null);
  }, [persistedState]);

  useEffect(() => {
    if (!editingSection || savingSection) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        cancelEdit();
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [editingSection, savingSection, cancelEdit]);

  const saveSection = useCallback(
    async (section: CriteriaSectionKey) => {
      if (!lead.id) return;
      let effectiveDraft = draft;

      if (
        section === "agent" &&
        (!draft.selectedAgent || !(draft.selectedAgent.name || draft.selectedAgent.code).trim())
      ) {
        toast.error("Agentul este obligatoriu.");
        return;
      }

      if (section === "persoana" && isOwnerVariant && draft.manualContactMode) {
        const ownerLabelGenitive = "contactului";
        const entriesToCreate =
          draft.manualContact.personType === "fizica"
            ? draft.manualContacts && draft.manualContacts.length > 0
              ? draft.manualContacts
              : [draft.manualContact]
            : [draft.manualContact];

        for (let i = 0; i < entriesToCreate.length; i++) {
          const entry = entriesToCreate[i];
          const prefix =
            entriesToCreate.length > 1
              ? `Contact ${i + 1}: `
              : "";
          if (entry.personType === "juridica") {
            if (!entry.denumire.trim()) {
              toast.error(`${prefix}Denumirea ${ownerLabelGenitive} este obligatorie.`);
              return;
            }
            if (!entry.phone.trim()) {
              toast.error(`${prefix}Telefonul ${ownerLabelGenitive} este obligatoriu.`);
              return;
            }
          } else {
            if (!entry.lastName.trim() || !entry.firstName.trim()) {
              toast.error(`${prefix}Numele și prenumele ${ownerLabelGenitive} sunt obligatorii.`);
              return;
            }
            if (!entry.phone.trim()) {
              toast.error(`${prefix}Telefonul ${ownerLabelGenitive} este obligatoriu.`);
              return;
            }
          }
          const existingMatch = findExistingContactByPhone(contacts, entry.phone);
          if (existingMatch) {
            toast.error(
              `Există deja un contact cu acest număr de telefon (${existingMatch.item.name}). Folosește sau editează contactul existent.`
            );
            return;
          }
        }

        setSavingSection(section);
        try {
          const createdItems: SelectedContactItem[] = [];
          for (const entry of entriesToCreate) {
            const createdContact = await contactsService.addContact(
              buildContactPayloadFromManualData(entry, {
                type: isVanzari ? "Seller" : "Landlord",
                propertyId: lead.propertyId || "",
              })
            );
            createdItems.push({
              id: createdContact.id || "",
              code: createdContact.contactId || "",
              name: formatManualContactFullName(entry),
              phone: entry.phone.trim(),
            });
          }
          effectiveDraft = syncPrimaryContactFields(
            [...draft.selectedContacts, ...createdItems],
            draft
          );
          setDraft(effectiveDraft);
        } catch (createErr) {
          console.error("[CriteriaDetailSections] Failed to create manual owner contact:", createErr);
          toast.error("Eroare la crearea contactului. Încercați din nou.");
          setSavingSection(null);
          return;
        }
      } else {
        setSavingSection(section);
      }

      try {
        // When saving Localizare in "exact" mode, center area on exact pin and ALWAYS pull
        // Map Editor data around that exact location. Also refresh public Map Editor POIs if
        // already imported and the agent moved/resized the approximate circle.
        let resolvedH3ForSave: H3PinResolutionResult | null = null;
        let overlayOptionsForSave: BuildPublicMapOverlayOptions | undefined;

        if (section === "localizare" && isPropertyMode) {
          const pinLat = parseCoordValue(effectiveDraft.latitude);
          const pinLng = parseCoordValue(effectiveDraft.longitude);
          const isExactSave = effectiveDraft.locationPublishMode === "exact";
          const hadImportedMapEditor =
            (lead?.extractedData as any)?.mapEditorPublicData?.imported === true;

          if (pinLat !== null && pinLng !== null) {
            if (isExactSave) {
              effectiveDraft = {
                ...effectiveDraft,
                approxLatitude: String(Number(pinLat.toFixed(6))),
                approxLongitude: String(Number(pinLng.toFixed(6))),
              };
            }

            if (isExactSave || hadImportedMapEditor) {
              try {
                const [{ loadCityH3Bundle }, { resolveH3PinContext }] = await Promise.all([
                  import("../core/geo/svc_geo-grid-store"),
                  import("../core/geo/utl_h3-engine"),
                ]);
                const { bundle, existsInDb } = await loadCityH3Bundle(
                  effectiveDraft.propertyCity || "București"
                );
                const hasMapEditorCityData =
                  existsInDb &&
                  (Object.keys(bundle.grid.cellZones).length > 0 ||
                    Object.keys(bundle.grid.cellFeatures).length > 0 ||
                    bundle.pois.pois.length > 0);
                if (hasMapEditorCityData) {
                  const h3 = resolveH3PinContext(pinLat, pinLng, bundle.grid, bundle.pois);
                  resolvedH3ForSave = h3;
                  if (isExactSave) {
                    effectiveDraft = applyH3ResolutionToCriteriaState(effectiveDraft, h3, {
                      overwrite: true,
                    }).nextState;
                    setDraft(effectiveDraft);
                  }
                  const approxLatNum = parseCoordValue(effectiveDraft.approxLatitude);
                  const approxLngNum = parseCoordValue(effectiveDraft.approxLongitude);
                  const effectiveRadius = clampApproximateRadius(effectiveDraft.approxRadius);
                  const useApproxCenter =
                    effectiveDraft.locationPublishMode === "approximate" &&
                    approxLatNum !== null &&
                    approxLngNum !== null;
                  overlayOptionsForSave = {
                    cityPois: bundle.pois.pois,
                    areaCenterLat:
                      effectiveDraft.locationPublishMode === "none" && h3.zoneCenter
                        ? h3.zoneCenter.lat
                        : useApproxCenter
                          ? (approxLatNum as number)
                          : pinLat,
                    areaCenterLng:
                      effectiveDraft.locationPublishMode === "none" && h3.zoneCenter
                        ? h3.zoneCenter.lng
                        : useApproxCenter
                          ? (approxLngNum as number)
                          : pinLng,
                    areaRadiusMeters: effectiveRadius,
                  };
                }
              } catch {
                // Non-fatal: keep saving location even if Map Editor bundle is unavailable
              }
            }
          }
        }

        const baseRawPatch = buildLeadUpdatePatch({
          lead,
          state: effectiveDraft,
          mode,
          isOwnerVariant,
        });
        const rawPatch = resolvedH3ForSave
          ? applyH3ExtrasToLeadPatch(baseRawPatch, resolvedH3ForSave, overlayOptionsForSave)
          : baseRawPatch;
        let patch = rawPatch;
        if (isPropertyMode) {
          const titleRule = automationSettingsService.getCachedTitleRule(tenant?.id);
          patch = applySyncedTitleAndDescriptionToPatch({
            prevLead: lead,
            patch: rawPatch,
            titleRule,
          });
        }
        const persisted = await leadsService.updateLeadData(lead.id, patch);
        const mergedPatch: Partial<Lead> = {
          ...patch,
          ...(persisted?.title ? { title: persisted.title } : {}),
          ...(persisted?.requirements !== undefined ? { requirements: persisted.requirements } : {}),
          ...(persisted?.criteriiFormular ? { criteriiFormular: persisted.criteriiFormular } : {}),
          ...(persisted?.extractedData ? { extractedData: persisted.extractedData } : {}),
          ...(persisted?.propertyId ? { propertyId: persisted.propertyId } : {}),
          ...(persisted?.sourcePropertyId ? { sourcePropertyId: persisted.sourcePropertyId } : {}),
          ...(persisted?.isSharedLead === false ? { isSharedLead: false } : {}),
          ...(persisted?.docVersion !== undefined ? { docVersion: persisted.docVersion } : {}),
          ...(persisted?.updatedAt ? { updatedAt: persisted.updatedAt } : {}),
        };
        onUpdateLead(mergedPatch);
        if (section === "persoana" && isLeadRecordActive({ ...lead, ...mergedPatch })) {
          const targetContactType: ContactType = isOwnerVariant
            ? isVanzari
              ? "Seller"
              : "Landlord"
            : isVanzari
              ? "Buyer"
              : "Renter";
          const recordRef =
            mergedPatch.propertyId || lead.propertyId || lead.id || "";
          for (const sc of effectiveDraft.selectedContacts) {
            if (!sc?.id) continue;
            const matched = contacts.find((c) => c.id === sc.id);
            const updates: Partial<Contact> = {};
            if (matched && matched.type !== "Agent" && matched.type !== targetContactType) {
              updates.type = targetContactType;
            }
            if (recordRef && (!matched || !matched.propertyId)) {
              updates.propertyId = recordRef;
            }
            if (Object.keys(updates).length > 0) {
              void contactsService.updateContact(sc.id, updates).catch((syncErr) => {
                console.warn("[CriteriaDetailSections] Failed to sync contact type:", syncErr);
              });
            }
          }
        }
        await publishPublicShareSnapshot(
          { ...lead, ...(persisted || {}), ...mergedPatch, isSummary: false },
          { tenantId: (persisted as any)?.tenantId || tenant?.id, force: true }
        );
        setEditingSection(null);
        onSectionSaved?.(section);
        toast.success("Modificările au fost salvate!");
      } catch (err) {
        console.error("[CriteriaDetailSections] Failed to save section:", err);
        toast.error("Eroare la salvare. Încercați din nou.");
      } finally {
        setSavingSection(null);
      }
    },
    [lead, draft, isOwnerVariant, isVanzari, contacts, mode, isPropertyMode, tenant?.id, onUpdateLead, onSectionSaved]
  );

  const resolvedLeadClient = useMemo(
    () =>
      resolveLeadClientDisplay({
        sourceContacts:
          editingSection === "persoana" ? draft.selectedContacts : activeState.selectedContacts,
        contacts,
        role,
        isOwnerVariant,
        currentLead: lead,
        allLeads,
      }),
    [
      editingSection,
      draft.selectedContacts,
      activeState.selectedContacts,
      contacts,
      role,
      isOwnerVariant,
      lead,
      allLeads,
    ]
  );

  const resolvedLeadAgent = useMemo(
    () =>
      resolveLeadAgentDisplay(
        editingSection === "agent" ? draft.selectedAgent : activeState.selectedAgent,
        staffMembers
      ),
    [editingSection, draft.selectedAgent, activeState.selectedAgent, staffMembers]
  );

  const handleAutoEditHandled = useCallback(() => setPendingAutoEditKey(null), []);

  return {
    activeState,
    draft,
    editingSection,
    savingSection,
    pendingAutoEditKey,
    resolvedVariant,
    isOwnerVariant,
    isVanzari,
    isInchirieri,
    resolvedLeadClient,
    resolvedLeadAgent,
    setField,
    startEdit,
    cancelEdit,
    saveSection,
    handleSelectOwnerContacts,
    handleEnableManualContactMode,
    handleBackToContactSearch,
    handleManualPersonTypeChange,
    handleManualContactChange,
    handleManualOwnerChangeAt,
    handleAddManualOwner,
    handleRemoveManualOwner,
    handleResolveDuplicateContact,
    handlePropertyCityChange,
    handleZonesChange,
    handleLocationPinResolved,
    handleApplyH3ToListing,
    handleApproxAreaChange,
    handleClearLocationPin,
    handleAutoEditHandled,
  };
}
