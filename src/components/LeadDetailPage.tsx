import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "react-hot-toast";
import { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import {
  Lead,
  getLeadRole,
  getRecordTransactionSection,
  isCerereRecord,
  isDeletedCerereRecord,
  isRecordInSterseStatus,
} from "../services/leadsService";
import type { BuildingCategoryType } from "../core/crm/cfg_property-criteria";
import {
  CriteriaDetailSections,
  derivePropertyCriteriaStateFromLead,
  getCriteriaSectionTitles,
} from "./CriteriaDetailSections";
import { MolSectionJumpNav } from "../ui/molecules/common/mol_section-jump-nav";
import type { SelectedGeneratedContractItem } from "../ui/molecules/common/mol_generated-contracts-picker";

export const MOBILARE_OPTIONS = ["Fără", "Parțială", "Completă"] as const;
export const PARCARE_OPTIONS = ["Fără", "1 loc", "2 locuri", "3 locuri", "4 locuri", "5 locuri"] as const;
export const SURSA_INCALZIRE_OPTIONS = ["Centrală proprie", "Centrală imobil", "Termoficare"] as const;
export const MOD_INCALZIRE_OPTIONS = ["Calorifere", "În pardoseală"] as const;

interface LeadDetailPageProps {
  lead: Lead;
  contacts: Contact[];
  allContacts?: Contact[];
  staffMembers?: StaffMember[];
  allProperties?: Lead[];
  allLeads?: Lead[];
  onBack: () => void;
  onUpdateLead: (updatedData: Partial<Lead>) => void;
  onContactClick: (contact: Contact) => void;
  onAgentClick?: (agent: StaffMember) => void;
  onSelectProperty?: (property: Lead) => void;
  onContractClick?: (item: SelectedGeneratedContractItem) => void;
  onAddContactClick: () => void;
  onDeleteLead?: (leadId: string) => Promise<void>;
}

export const LeadDetailPage: React.FC<LeadDetailPageProps> = ({
  lead,
  contacts,
  allContacts,
  staffMembers = [],
  allProperties = [],
  allLeads,
  onBack,
  onUpdateLead,
  onContactClick,
  onAgentClick,
  onSelectProperty,
  onContractClick,
  onDeleteLead,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [buildingType, setBuildingType] = useState<BuildingCategoryType>(
    () => derivePropertyCriteriaStateFromLead(lead).buildingType
  );
  const [sectionCompletionMap, setSectionCompletionMap] = useState<Record<string, number>>({});
  const [activeSection, setActiveSection] = useState<string>("sec-agent");

  const mainScrollRef = useRef<HTMLElement>(null);
  const isManualScrollingRef = useRef(false);
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const leadRole = getLeadRole(lead);
  const isPropertyLead = leadRole === "Proprietar";
  const txSection = getRecordTransactionSection(lead);
  const isRent = txSection === "Inchiriere";
  const isCerere = isCerereRecord(lead) || isDeletedCerereRecord(lead);
  const isInchirieriLead = isRent && !isCerere;
  const isInchirieriCerere = isRent && isCerere;
  const criteriaRole: "Chirias" | "Cumparator" = isRent ? "Chirias" : "Cumparator";
  const resolvedVariant = isPropertyLead ? "ownerLead" : "client";

  useEffect(() => {
    setConfirmDelete(false);
    setBuildingType(derivePropertyCriteriaStateFromLead(lead).buildingType);
    setActiveSection("sec-agent");
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [lead.id, lead.propertyId]);

  useEffect(() => {
    setConfirmDelete(false);
  }, [lead.status]);

  const sectionTitles = useMemo(
    () =>
      getCriteriaSectionTitles({
        mode: "lead",
        role: criteriaRole,
        buildingType,
        detailVariant: resolvedVariant,
      }),
    [criteriaRole, buildingType, resolvedVariant]
  );

  const navSections = useMemo(() => {
    if (isInchirieriLead) {
      if (isPropertyLead) {
        return [
          { id: "sec-agent", label: sectionTitles.agentTitle },
          { id: "sec-intermediere", label: "Intermediere" },
          { id: "sec-persoana", label: sectionTitles.persoanaTitle },
          { id: "sec-profil-locator", label: "Profil locator" },
          { id: "sec-chirias-dorit", label: "Interesat de (profil chiriaș)" },
          { id: "sec-pret-conditii", label: "Preț și condiții" },
          { id: "sec-alte-informatii", label: "Note" },
        ];
      }
      return [
        { id: "sec-agent", label: sectionTitles.agentTitle },
        { id: "sec-intermediere", label: "Intermediere" },
        { id: "sec-persoana", label: sectionTitles.persoanaTitle },
        { id: "sec-chirias-dorit", label: "Profil chiriaș" },
        { id: "sec-interesat-de", label: "Interesat de" },
        { id: "sec-pret-conditii", label: "Preț și condiții" },
        { id: "sec-alte-informatii", label: "Note" },
      ];
    }

    if (isInchirieriCerere) {
      return [
        { id: "sec-agent", label: sectionTitles.agentTitle },
        { id: "sec-intermediere", label: "Intermediere" },
        { id: "sec-persoana", label: sectionTitles.persoanaTitle },
        isPropertyLead
          ? { id: "sec-profil-locator", label: "Profil locator" }
          : { id: "sec-chirias-dorit", label: "Profil chiriaș" },
        { id: "sec-pret-conditii", label: "Preț și condiții" },
        { id: "sec-alte-informatii", label: "Note" },
        { id: "sec-imobil", label: sectionTitles.imobilTitle },
        { id: "sec-bloc", label: sectionTitles.blocTitle },
        { id: "sec-imprejurimi", label: sectionTitles.imprejurimiTitle },
        { id: "sec-transport", label: sectionTitles.transportTitle },
        { id: "sec-localizare", label: "Localizare" },
      ];
    }

    const topSections = [
      { id: "sec-agent", label: sectionTitles.agentTitle },
      { id: "sec-intermediere", label: "Intermediere" },
      { id: "sec-persoana", label: sectionTitles.persoanaTitle },
      isRent
        ? { id: "sec-chirias-dorit", label: "Profil chiriaș" }
        : { id: "sec-cumparator-dorit", label: "Profil cumpărător" },
      ...(!isPropertyLead ? [{ id: "sec-interesat-de", label: "Interesat de" }] : []),
      ...(!isRent && isPropertyLead ? [{ id: "sec-situatie-acte", label: "Situație acte" }] : []),
    ];

    return [
      ...topSections,
      { id: "sec-pret-conditii", label: "Preț și condiții" },
      { id: "sec-imobil", label: sectionTitles.imobilTitle },
      { id: "sec-bloc", label: sectionTitles.blocTitle },
      { id: "sec-imprejurimi", label: sectionTitles.imprejurimiTitle },
      { id: "sec-transport", label: sectionTitles.transportTitle },
      { id: "sec-alte-informatii", label: "Alte informații" },
      ...(isPropertyLead ? [{ id: "sec-localizare", label: "Localizare" }] : []),
    ];
  }, [
    isInchirieriLead,
    isInchirieriCerere,
    isRent,
    isPropertyLead,
    sectionTitles.persoanaTitle,
    sectionTitles.agentTitle,
    sectionTitles.imobilTitle,
    sectionTitles.blocTitle,
    sectionTitles.imprejurimiTitle,
    sectionTitles.transportTitle,
  ]);

  useEffect(() => {
    const scrollContainer = mainScrollRef.current;
    if (!scrollContainer) return;

    const handleScroll = () => {
      if (isManualScrollingRef.current) return;

      const isAtBottom =
        scrollContainer.scrollTop + scrollContainer.clientHeight >=
        scrollContainer.scrollHeight - 40;
      if (isAtBottom && navSections.length > 0) {
        setActiveSection(navSections[navSections.length - 1].id);
        return;
      }
      if (scrollContainer.scrollTop <= 40 && navSections.length > 0) {
        setActiveSection(navSections[0].id);
        return;
      }

      const triggerLine = scrollContainer.getBoundingClientRect().top + 70;
      let currentSectionId = navSections[0]?.id || "sec-agent";
      for (const sect of navSections) {
        const el = document.getElementById(sect.id);
        if (el && el.getBoundingClientRect().top <= triggerLine) {
          currentSectionId = sect.id;
        }
      }
      setActiveSection(currentSectionId);
    };

    scrollContainer.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      scrollContainer.removeEventListener("scroll", handleScroll);
      if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    };
  }, [navSections]);

  const scrollToSection = useCallback((sectionId: string) => {
    setActiveSection(sectionId);
    isManualScrollingRef.current = true;
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = setTimeout(() => {
      isManualScrollingRef.current = false;
    }, 850);

    const scrollContainer = mainScrollRef.current;
    if (sectionId === "sec-agent" && scrollContainer) {
      scrollContainer.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const el = document.getElementById(sectionId);
    if (!el || !scrollContainer) return;
    const containerRect = scrollContainer.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const targetTop = scrollContainer.scrollTop + (elRect.top - containerRect.top) - 16;
    scrollContainer.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
  }, []);

  return (
    <main
      ref={mainScrollRef}
      className="w-full flex-1 min-h-0 overflow-y-auto bg-gray-50 scroll-smooth custom-scrollbar"
    >
      <div className="max-w-6xl mx-auto p-4 sm:p-6 flex items-start gap-8 text-[13px] sm:text-xs">
        <div className="flex-1 min-w-0 space-y-4">
          <CriteriaDetailSections
            lead={lead}
            role={criteriaRole}
            mode="lead"
            detailVariant={resolvedVariant}
            isClientLeadLayout={!isPropertyLead}
            isInchirieriLeadLayout={isInchirieriLead}
            isInchirieriCerereLayout={isInchirieriCerere}
            showAdditionalSections
            onUpdateLead={onUpdateLead}
            onBuildingTypeDisplayChange={setBuildingType}
            onSectionCompletionChange={setSectionCompletionMap}
            contacts={allContacts || contacts}
            staffMembers={staffMembers}
            properties={allProperties}
            allLeads={allLeads}
            onContactClick={onContactClick}
            onAgentClick={onAgentClick}
            onSelectProperty={onSelectProperty}
            onContractClick={onContractClick}
          />

          {/* Footer Actions — permanent deletion available only when record is in Șterse status */}
          {onDeleteLead && lead.id && isRecordInSterseStatus(lead) && (
            <div className="px-4 py-3 bg-white border border-gray-200 rounded-xl flex flex-wrap items-center justify-end gap-2 shadow-2xs">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="h-[44px] sm:h-8 px-3 rounded-md bg-red-600 hover:bg-red-700 text-white text-[13px] sm:text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs"
                >
                  <Trash2 size={12} />
                  <span>Șterge definitiv</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={async () => {
                      setDeleting(true);
                      try {
                        await onDeleteLead(lead.id!);
                        toast.success("Înregistrare ștearsă definitiv!");
                        onBack();
                      } finally {
                        setDeleting(false);
                      }
                    }}
                    className="h-[44px] sm:h-8 px-3 rounded-md bg-red-600 hover:bg-red-700 text-white text-[13px] sm:text-xs font-semibold transition-colors cursor-pointer"
                  >
                    {deleting ? "Se șterge..." : "Confirmă ștergerea"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="h-[44px] sm:h-8 px-3 rounded-md border border-gray-200 bg-white text-gray-600 text-[13px] sm:text-xs font-semibold hover:bg-gray-50 cursor-pointer"
                  >
                    Anulează
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="h-[16vh] min-h-[120px] pointer-events-none" aria-hidden="true" />
        </div>

        <aside className="hidden md:block w-52 lg:w-56 shrink-0 sticky top-6 self-start bg-transparent select-none">
          <MolSectionJumpNav
            ariaLabel="Navigare secțiuni"
            sections={navSections.map((sect) => ({
              id: sect.id,
              label: sect.label,
              completion: sectionCompletionMap[sect.id] ?? 0,
            }))}
            activeSectionId={activeSection}
            onSelectSection={scrollToSection}
          />
        </aside>
      </div>
    </main>
  );
};
