import { useState, useCallback } from "react";
import toast from "react-hot-toast";
import type { ContactPersonType } from "../services/contactsService";
import type {
  MatchedExistingContact,
  SelectedContactItem,
} from "../components/EntityTagPickers";
import {
  createInitialManualContactData,
  splitFullNameToLastAndFirst,
  formatManualContactFullName,
  MAX_MANUAL_OWNERS,
  type ManualContactFormData,
} from "../components/ManualContactFields";
import type {
  BuildingCategoryType,
  PropertyCriteriaFormState,
} from "../core/crm/cfg_property-criteria";
import type { OsmResolvedLocation } from "../utils/osmMapsClient";
import type { H3PinResolutionResult } from "../core/geo/typ_h3-grid";
import { applyH3ResolutionToCriteriaState } from "../utils/mapEditorPropertyAutofill";

export const syncPrimaryContactFields = (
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
    clientPhone: nextList.map((c) => c.phone).filter(Boolean).join(", ") || "",
    manualContactMode: false,
  };
};

export function useCriteriaFormHandlers(
  onChange: React.Dispatch<React.SetStateAction<PropertyCriteriaFormState>>,
  firstInputRef?: React.RefObject<HTMLInputElement | null>
) {
  const [openAccordion, setOpenAccordion] = useState<string | null>("persoana");
  const [pendingAutoEditKey, setPendingAutoEditKey] = useState<string | null>(null);

  const isSectionOpen = useCallback(
    (key: string): boolean => openAccordion === key,
    [openAccordion]
  );

  const toggleSection = useCallback((key: string) => {
    setOpenAccordion((prev) => (prev === key ? null : key));
  }, []);

  const setField = useCallback(
    <K extends keyof PropertyCriteriaFormState>(key: K, value: PropertyCriteriaFormState[K]) => {
      onChange((prev) => ({ ...prev, [key]: value }));
    },
    [onChange]
  );

  const handleSelectContacts = useCallback(
    (nextList: SelectedContactItem[]) => {
      onChange((prev) => syncPrimaryContactFields(nextList, prev));
    },
    [onChange]
  );

  const handleEnableManualContactMode = useCallback(
    (pendingName = "") => {
      onChange((prev) => {
        const currentList =
          prev.manualContacts && prev.manualContacts.length > 0
            ? [...prev.manualContacts]
            : [prev.manualContact];
        const firstManual = currentList[0];
        const hasExistingManualName = Boolean(
          firstManual.personType === "juridica"
            ? firstManual.denumire.trim()
            : firstManual.lastName.trim() || firstManual.firstName.trim()
        );
        const split = pendingName.trim()
          ? splitFullNameToLastAndFirst(pendingName)
          : !hasExistingManualName && prev.clientName.trim()
            ? splitFullNameToLastAndFirst(prev.clientName)
            : null;
        const nextManualContact: ManualContactFormData = {
          ...firstManual,
          ...(split
            ? firstManual.personType === "juridica"
              ? { denumire: pendingName.trim() || prev.clientName.trim() }
              : { lastName: split.lastName, firstName: split.firstName }
            : {}),
          phone: firstManual.phone || prev.clientPhone || "",
        };
        currentList[0] = nextManualContact;
        return {
          ...prev,
          manualContact: nextManualContact,
          manualContacts: currentList,
          clientName:
            currentList.map(formatManualContactFullName).filter(Boolean).join(", ") ||
            pendingName ||
            prev.clientName,
          clientPhone: currentList.map((c) => c.phone.trim()).filter(Boolean).join(", "),
          selectedContacts: [],
          selectedContactId: "",
          selectedContactCode: "",
          selectedContactName: "",
          manualContactMode: true,
        };
      });
      setTimeout(() => firstInputRef?.current?.focus(), 0);
    },
    [onChange, firstInputRef]
  );

  const handleManualContactChange = useCallback(
    (updater: (prev: ManualContactFormData) => ManualContactFormData) => {
      onChange((prev) => {
        const nextManual = updater(prev.manualContact);
        const existingList =
          prev.manualContacts && prev.manualContacts.length > 0
            ? [...prev.manualContacts]
            : [prev.manualContact];
        const nextList =
          nextManual.personType === "juridica"
            ? [nextManual]
            : [nextManual, ...existingList.slice(1)];
        return {
          ...prev,
          manualContact: nextManual,
          manualContacts: nextList,
          clientName: nextList.map(formatManualContactFullName).filter(Boolean).join(", "),
          clientPhone: nextList.map((c) => c.phone.trim()).filter(Boolean).join(", "),
        };
      });
    },
    [onChange]
  );

  const handleManualOwnerChangeAt = useCallback(
    (index: number, updater: (prev: ManualContactFormData) => ManualContactFormData) => {
      onChange((prev) => {
        const currentList =
          prev.manualContacts && prev.manualContacts.length > 0
            ? [...prev.manualContacts]
            : [prev.manualContact];
        if (!currentList[index]) return prev;
        currentList[index] = updater(currentList[index]);
        return {
          ...prev,
          manualContact: currentList[0],
          manualContacts: currentList,
          clientName: currentList.map(formatManualContactFullName).filter(Boolean).join(", "),
          clientPhone: currentList.map((c) => c.phone.trim()).filter(Boolean).join(", "),
        };
      });
    },
    [onChange]
  );

  const handleManualPersonTypeChange = useCallback(
    (nextType: ContactPersonType) => {
      onChange((prev) => {
        const primary = { ...prev.manualContact, personType: nextType };
        const existingList =
          prev.manualContacts && prev.manualContacts.length > 0
            ? prev.manualContacts.map((item) => ({ ...item, personType: nextType }))
            : [primary];
        const nextList = nextType === "juridica" ? [primary] : [primary, ...existingList.slice(1)];
        return {
          ...prev,
          manualContact: primary,
          manualContacts: nextList,
          clientName: nextList.map(formatManualContactFullName).filter(Boolean).join(", "),
          clientPhone: nextList.map((c) => c.phone.trim()).filter(Boolean).join(", "),
        };
      });
    },
    [onChange]
  );

  const handleAddManualOwner = useCallback(() => {
    onChange((prev) => {
      const currentList =
        prev.manualContacts && prev.manualContacts.length > 0
          ? [...prev.manualContacts]
          : [prev.manualContact];
      if (currentList.length >= MAX_MANUAL_OWNERS) return prev;
      const nextList = [...currentList, createInitialManualContactData({ personType: "fizica" })];
      return { ...prev, manualContact: nextList[0], manualContacts: nextList };
    });
  }, [onChange]);

  const handleRemoveManualOwner = useCallback(
    (index: number) => {
      onChange((prev) => {
        const currentList =
          prev.manualContacts && prev.manualContacts.length > 0
            ? [...prev.manualContacts]
            : [prev.manualContact];
        if (currentList.length <= 1) return prev;
        const nextList = currentList.filter((_, idx) => idx !== index);
        return {
          ...prev,
          manualContact: nextList[0],
          manualContacts: nextList,
          clientName: nextList.map(formatManualContactFullName).filter(Boolean).join(", "),
          clientPhone: nextList.map((c) => c.phone.trim()).filter(Boolean).join(", "),
        };
      });
    },
    [onChange]
  );

  const handleBackToContactSearch = useCallback(() => {
    setPendingAutoEditKey(null);
    onChange((prev) => ({ ...prev, manualContactMode: false }));
    if (
      openAccordion === "persoanaAvansat" ||
      openAccordion === "pjAvansat" ||
      openAccordion === "reprezentant"
    ) {
      setOpenAccordion("persoana");
    }
    setTimeout(() => firstInputRef?.current?.focus(), 0);
  }, [onChange, openAccordion, firstInputRef]);

  const handleResolveDuplicateContact = useCallback(
    (matched: MatchedExistingContact, openEdit: boolean) => {
      onChange((prev) => syncPrimaryContactFields([matched.item], prev));
      if (
        openAccordion === "persoanaAvansat" ||
        openAccordion === "pjAvansat" ||
        openAccordion === "reprezentant"
      ) {
        setOpenAccordion("persoana");
      }
      setPendingAutoEditKey(openEdit ? matched.item.id || matched.item.code : null);
    },
    [onChange, openAccordion]
  );

  const handleBuildingTypeChange = useCallback(
    (nextType: BuildingCategoryType) => {
      onChange((prev) => ({ ...prev, buildingType: nextType }));
    },
    [onChange]
  );

  const handlePropertyCityChange = useCallback(
    (nextCity: string) => {
      onChange((prev) => {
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
    },
    [onChange]
  );

  const handleZonesChange = useCallback(
    (next: string[], syncZonaString: boolean) => {
      onChange((prev) => ({
        ...prev,
        zoneList: next,
        ...(syncZonaString ? { zona: next.join(", ") } : {}),
      }));
    },
    [onChange]
  );

  const handleLocationPinResolved = useCallback(
    (resolved: OsmResolvedLocation) => {
      onChange((prev) => {
        const nextCity = resolved.city || prev.propertyCity;
        const nextZones = resolved.zona ? [resolved.zona] : prev.zoneList;
        const prevALat = Number(prev.approxLatitude);
        const prevALng = Number(prev.approxLongitude);
        const resetFarApprox =
          prev.approxLatitude.trim() !== "" &&
          prev.approxLongitude.trim() !== "" &&
          Number.isFinite(prevALat) &&
          Number.isFinite(prevALng) &&
          (Math.abs(prevALat - resolved.lat) > 0.025 || Math.abs(prevALng - resolved.lng) > 0.035);
        const h3 = resolved.h3Resolution;
        const baseNext: PropertyCriteriaFormState = {
          ...prev,
          latitude: String(resolved.lat),
          longitude: String(resolved.lng),
          ...(resetFarApprox ? { approxLatitude: "", approxLongitude: "" } : {}),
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
        return applyH3ResolutionToCriteriaState(baseNext, h3, { overwrite: false }).nextState;
      });
    },
    [onChange]
  );

  const handleApplyH3ToListing = useCallback(
    (h3: H3PinResolutionResult) => {
      onChange((prev) => applyH3ResolutionToCriteriaState(prev, h3, { overwrite: true }).nextState);
      const appliedCategories: string[] = [];
      if (h3.zoneName || h3.microZones.length > 0) appliedCategories.push("Cartier / Zonă");
      if (
        h3.transportFields.metrou.length > 0 ||
        h3.transportFields.tramvaie.length > 0 ||
        h3.transportFields.autobuze.length > 0 ||
        h3.transportFields.troleibuze.length > 0 ||
        h3.transportFields.tren.length > 0 ||
        h3.transportFields.aeroport.length > 0
      ) {
        appliedCategories.push("Transport public");
      }
      if (
        h3.cartierFields.educatie ||
        h3.cartierFields.comert ||
        h3.cartierFields.benzinarii ||
        h3.cartierFields.sanatate ||
        h3.cartierFields.relaxare ||
        h3.cartierFields.sport ||
        h3.cartierFields.divertisment ||
        h3.cartierFields.obiective ||
        h3.cartierFields.lacasuri_cult
      ) {
        appliedCategories.push("Împrejurimi & Puncte de interes");
      }
      if (h3.suggestedViews.length > 0) appliedCategories.push("Priveliște");

      const countLabel =
        h3.totalMatchedPois > 0 ? ` (${h3.totalMatchedPois} repere & transport)` : "";
      toast.success(
        appliedCategories.length > 0
          ? `Date aplicate în formular${countLabel}: ${appliedCategories.join(", ")}.`
          : `Datele detectate H3${countLabel} au fost aplicate în formular.`
      );
    },
    [onChange]
  );

  const handleApproxAreaChange = useCallback(
    (area: { lat: number; lng: number; radiusMeters: number }) => {
      onChange((prev) => ({
        ...prev,
        approxLatitude: String(Number(area.lat.toFixed(6))),
        approxLongitude: String(Number(area.lng.toFixed(6))),
        approxRadius: String(Math.round(area.radiusMeters)),
      }));
    },
    [onChange]
  );

  const handleClearLocationPin = useCallback(() => {
    onChange((prev) => ({
      ...prev,
      latitude: "",
      longitude: "",
      approxLatitude: "",
      approxLongitude: "",
      approxRadius: "",
    }));
  }, [onChange]);

  const handleBlocListChange = useCallback(
    (
      listKey: "blocSpatiiList" | "blocDotariList" | "blocServiciiList",
      strKey: "blocSpatii" | "blocDotari" | "blocServicii",
      next: string[]
    ) => {
      onChange((prev) => ({ ...prev, [listKey]: next, [strKey]: next.join(", ") }));
    },
    [onChange]
  );

  const handleChangeNotes = useCallback(
    (next: string) => onChange((prev) => ({ ...prev, notes: next })),
    [onChange]
  );

  const handleChangePhotos = useCallback(
    (updater: (prev: string[]) => string[]) => {
      onChange((prev) => ({ ...prev, manualPhotos: updater(prev.manualPhotos || []) }));
    },
    [onChange]
  );

  const handleAutoEditHandled = useCallback(() => setPendingAutoEditKey(null), []);

  return {
    pendingAutoEditKey,
    isSectionOpen,
    toggleSection,
    setField,
    handleSelectContacts,
    handleEnableManualContactMode,
    handleManualContactChange,
    handleManualOwnerChangeAt,
    handleManualPersonTypeChange,
    handleAddManualOwner,
    handleRemoveManualOwner,
    handleBackToContactSearch,
    handleResolveDuplicateContact,
    handleBuildingTypeChange,
    handlePropertyCityChange,
    handleZonesChange,
    handleLocationPinResolved,
    handleApplyH3ToListing,
    handleApproxAreaChange,
    handleClearLocationPin,
    handleBlocListChange,
    handleChangeNotes,
    handleChangePhotos,
    handleAutoEditHandled,
  };
}
