import { useState, useCallback } from "react";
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
  const [openAccordion, setOpenAccordion] = useState<string>("persoana");
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    persoana: true,
    agent: true,
    pretConditii: true,
  });
  const [pendingAutoEditKey, setPendingAutoEditKey] = useState<string | null>(null);

  const isSectionOpen = useCallback(
    (key: string): boolean => Boolean(openSections[key]),
    [openSections]
  );

  const toggleSection = useCallback((key: string) => {
    setOpenAccordion(key);
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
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
        return {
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
          ...(h3
            ? {
                ...(!prev.imprejurimiEducatie.trim() && h3.cartierFields.educatie
                  ? { imprejurimiEducatie: h3.cartierFields.educatie }
                  : {}),
                ...(!prev.imprejurimiComert.trim() && h3.cartierFields.comert
                  ? { imprejurimiComert: h3.cartierFields.comert }
                  : {}),
                ...(!prev.imprejurimiBenzinarii.trim() && h3.cartierFields.benzinarii
                  ? { imprejurimiBenzinarii: h3.cartierFields.benzinarii }
                  : {}),
                ...(!prev.imprejurimiSanatate.trim() && h3.cartierFields.sanatate
                  ? { imprejurimiSanatate: h3.cartierFields.sanatate }
                  : {}),
                ...(!prev.imprejurimiRelaxare.trim() && h3.cartierFields.relaxare
                  ? { imprejurimiRelaxare: h3.cartierFields.relaxare }
                  : {}),
                ...(!prev.imprejurimiDivertisment.trim() && h3.cartierFields.divertisment
                  ? { imprejurimiDivertisment: h3.cartierFields.divertisment }
                  : {}),
                ...(!prev.imprejurimiObiective.trim() && h3.cartierFields.obiective
                  ? { imprejurimiObiective: h3.cartierFields.obiective }
                  : {}),
                ...(prev.transportMetrou.length === 0 && h3.transportFields.metrou.length > 0
                  ? { transportMetrou: h3.transportFields.metrou }
                  : {}),
                ...(prev.transportTramvaie.length === 0 && h3.transportFields.tramvaie.length > 0
                  ? { transportTramvaie: h3.transportFields.tramvaie }
                  : {}),
                ...(prev.transportAutobuze.length === 0 && h3.transportFields.autobuze.length > 0
                  ? { transportAutobuze: h3.transportFields.autobuze }
                  : {}),
                ...(prev.transportTroleibuze.length === 0 && h3.transportFields.troleibuze.length > 0
                  ? { transportTroleibuze: h3.transportFields.troleibuze }
                  : {}),
              }
            : {}),
        };
      });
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
    handleApproxAreaChange,
    handleClearLocationPin,
    handleBlocListChange,
    handleChangeNotes,
    handleChangePhotos,
    handleAutoEditHandled,
  };
}
