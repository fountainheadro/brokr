import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import {
  getPropertyStage,
  isRecordInSterseStatus,
  leadsService,
  type Lead,
} from "../services/leadsService";
import type { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import type { BuildingCategoryType } from "../core/crm/cfg_property-criteria";
import { resolvePublicDisplayTitle } from "../utils/publicContentUtils";
import { compilePropertyImages } from "../utils/propertyPresentationDerivation";
import {
  CriteriaDetailSections,
  derivePropertyCriteriaStateFromLead,
  getCriteriaSectionTitles,
} from "./CriteriaDetailSections";
import { MolSectionJumpNav } from "../ui/molecules/common/mol_section-jump-nav";
import { usePropertyDetailNavigation } from "../hooks/usePropertyDetailNavigation";
import { usePropertyPhotos } from "../hooks/usePropertyPhotos";
import { usePropertyPresentationSections } from "../hooks/usePropertyPresentationSections";
import { OrgPropertyDetailHeader } from "../ui/organisms/property-detail/org_property-detail-header";
import {
  OrgPropertyIntroducereCard,
  OrgPropertyPretConditiiCard,
} from "../ui/organisms/property-detail/org_property-internal-slots";
import { OrgPropertyPhotoGallery } from "../ui/organisms/property-detail/org_property-photo-gallery";
import { OrgPropertyPhotoLightbox } from "../ui/organisms/property-detail/org_property-photo-lightbox";
import { OrgPropertyPublicSections } from "../ui/organisms/property-detail/org_property-public-sections";
import { OrgPropertyPublishingSection } from "../ui/organisms/portals/org_property-publishing-section";
import { OrgMapEditorAiBanner } from "../ui/organisms/property-detail/org_map-editor-ai-banner";
import { OrgPropertySeismicRiskBanner } from "../ui/organisms/property-detail/org_property-seismic-risk-banner";
import type { SelectedGeneratedContractItem } from "../ui/molecules/common/mol_generated-contracts-picker";
import type { PortalValidationIssue } from "../core/portals/typ_portal-provider";
import {
  groupPortalIssuesByField,
  resolvePortalFieldTarget,
} from "../core/portals/cfg_portal-field-targets";
import {
  composePortalDescription,
  readPortalDescriptionAppends,
  type PortalDescriptionAppendConfig,
} from "../core/portals/utl_portal-description-append";
import { publishPublicShareSnapshot } from "../services/publicShareService";
import type { CriteriaSectionKey } from "./CriteriaDetailSections";

export interface PropertyDetailViewProps {
  lead: Lead;
  isPublicShared?: boolean; // When true: STRICTLY HIDES all owner details!
  contacts?: Contact[];
  allContacts?: Contact[];
  staffMembers?: StaffMember[];
  allProperties?: Lead[];
  allLeads?: Lead[];
  onOpenEditForm?: () => void;
  showTopNavbar?: boolean;
  onDelete?: () => void | Promise<void>;
  onAddActivity?: () => void;
  onUpdateLead?: (updatedData: Partial<Lead>) => void;
  onRefreshPublicProperty?: () => void;
  onContactClick?: (contact: Contact) => void;
  onAgentClick?: (agent: StaffMember) => void;
  onSelectProperty?: (property: Lead) => void;
  onContractClick?: (item: SelectedGeneratedContractItem) => void;
  submenuLeftContent?: React.ReactNode;
}

export const PropertyDetailView: React.FC<PropertyDetailViewProps> = ({
  lead,
  isPublicShared = false,
  contacts = [],
  allContacts,
  staffMembers = [],
  allProperties = [],
  allLeads,
  showTopNavbar = false,
  onDelete,
  onAddActivity,
  onUpdateLead,
  onRefreshPublicProperty,
  onContactClick,
  onAgentClick,
  onSelectProperty,
  onContractClick,
  submenuLeftContent,
}) => {
  const { tenant, platformRootDomain } = useTenantContext();
  const containerRef = useRef<HTMLDivElement>(null);

  const syncedCriteria = useMemo(
    () =>
      derivePropertyCriteriaStateFromLead(lead, {
        contacts: allContacts || contacts,
        staffMembers,
        properties: allProperties,
      }),
    [lead, allContacts, contacts, staffMembers, allProperties]
  );

  const [internalBuildingType, setInternalBuildingType] = useState<BuildingCategoryType>(
    () => syncedCriteria.buildingType
  );

  useEffect(() => {
    setInternalBuildingType(derivePropertyCriteriaStateFromLead(lead).buildingType);
  }, [lead?.id, lead?.propertyId]);

  const crmData = lead?.extractedData?.crmData;
  const isRent =
    lead?.transactionType === "Închiriere" ||
    crmData?.detaliiGenerale?.tranzactie === "Închiriere";

  const internalSectionTitles = useMemo(
    () =>
      getCriteriaSectionTitles({
        mode: "property",
        role: isRent ? "Chirias" : "Cumparator",
        buildingType: internalBuildingType,
      }),
    [isRent, internalBuildingType]
  );

  const allImages = useMemo(() => compilePropertyImages(lead), [lead]);

  const displayTitle = isPublicShared
    ? resolvePublicDisplayTitle(lead, "Proprietate Rezidențială")
    : lead?.title || crmData?.descriere?.titlu || "Proprietate Rezidențială";
  const internalCode = lead?.propertyId || (lead?.id ? `P${lead.id.slice(0, 4)}` : "P41");
  const exactId =
    lead?.propertyId ||
    (lead?.id ? (lead.id.length > 8 ? lead.id.slice(-6).toUpperCase() : lead.id) : internalCode);

  useEffect(() => {
    if (displayTitle) {
      document.title = `${displayTitle} • brokr.`;
    }
  }, [displayTitle]);

  const [portalIssues, setPortalIssues] = useState<PortalValidationIssue[]>([]);
  const [validationRefreshKey, setValidationRefreshKey] = useState<number>(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [criteriaEditRequest, setCriteriaEditRequest] = useState<{
    section: CriteriaSectionKey;
    nonce: number;
  } | null>(null);

  const portalFieldIssues = useMemo(
    () => groupPortalIssuesByField(portalIssues),
    [portalIssues]
  );

  const triggerValidationRefresh = useCallback(() => {
    setValidationRefreshKey((prev) => prev + 1);
  }, []);

  useEffect(() => {
    setPortalIssues([]);
    setCriteriaEditRequest(null);
    setConfirmDelete(false);
  }, [lead?.id]);

  useEffect(() => {
    setConfirmDelete(false);
  }, [lead?.status]);

  const photos = usePropertyPhotos({
    lead,
    allImages,
    isPublicShared,
    tenantId: tenant?.id,
    onUpdateLead,
    onPhotosSaved: triggerValidationRefresh,
  });

  const sections = usePropertyPresentationSections({
    lead,
    isPublicShared,
    isRent,
    displayTitle,
    imagesCount: photos.imagesList.length,
    tenantId: tenant?.id,
    onUpdateLead,
    onSectionSaved: triggerValidationRefresh,
  });

  const handleFixPortalIssue = useCallback(
    (issue: PortalValidationIssue) => {
      const target = resolvePortalFieldTarget(issue.field);
      if (!target) return;

      if (target.editorKind === "presentation") {
        sections.handleStartEditSection(target.editorSection);
      } else if (target.editorKind === "criteria") {
        setCriteriaEditRequest({
          section: target.editorSection as CriteriaSectionKey,
          nonce: Date.now(),
        });
      } else if (target.editorKind === "photos") {
        photos.setIsEditingPhotos(true);
      }

      window.setTimeout(() => {
        const el =
          document.getElementById(target.domId) || document.getElementById(target.sectionId);
        if (!el) return;
        el.scrollIntoView({ behavior: "smooth", block: "center" });

        const ringClasses =
          issue.severity === "error"
            ? ["ring-2", "ring-red-400/80", "ring-offset-2"]
            : ["ring-2", "ring-amber-400/80", "ring-offset-2"];
        el.classList.add(...ringClasses);
        window.setTimeout(() => el.classList.remove(...ringClasses), 1800);

        const focusable = el.querySelector<HTMLElement>(
          "input:not([disabled]):not([type='hidden']), select:not([disabled]), textarea:not([disabled]), button:not([disabled])"
        );
        if (focusable) {
          window.setTimeout(() => {
            focusable.focus({ preventScroll: true });
          }, 120);
        }
      }, 60);
    },
    [photos, sections]
  );

  const nav = usePropertyDetailNavigation({
    lead,
    isPublicShared,
    internalIsRent: isRent,
    internalSectionTitles,
    tenantId: tenant?.id,
    tenantSubdomain: tenant?.subdomain,
    platformRootDomain,
    displayTitle,
    formattedPrice: sections.formattedPrice,
  });

  // Escape key cancels active inline section edit or active photo gallery edit (when lightbox closed)
  useEffect(() => {
    if (photos.isGalleryOpen) return;
    if (!sections.editingSection && !photos.isEditingPhotos) return;
    const handleEscapeCancelEdit = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      if (sections.editingSection) {
        sections.handleCancelEditSection(sections.editingSection);
      } else if (photos.isEditingPhotos && !photos.isSavingPhotos) {
        photos.handleCancelPhotos();
      }
    };
    window.addEventListener("keydown", handleEscapeCancelEdit);
    return () => window.removeEventListener("keydown", handleEscapeCancelEdit);
  }, [
    photos.isGalleryOpen,
    photos.isEditingPhotos,
    photos.isSavingPhotos,
    photos.handleCancelPhotos,
    sections.editingSection,
    sections.handleCancelEditSection,
  ]);

  const handleNoopUpdate = useCallback(() => {}, []);
  const handlePretFieldChange = useCallback(
    (label: string, val: string) => sections.handleFieldChange("pret_conditii", label, val),
    [sections.handleFieldChange]
  );
  const handleIntroFieldChange = useCallback(
    (label: "titlu" | "summary", val: string) => sections.handleFieldChange("introducere", label, val),
    [sections.handleFieldChange]
  );

  const [portalDescAppends, setPortalDescAppends] = useState<PortalDescriptionAppendConfig>(() =>
    readPortalDescriptionAppends(lead)
  );
  const [savingPortalDescAppends, setSavingPortalDescAppends] = useState(false);

  useEffect(() => {
    setPortalDescAppends(readPortalDescriptionAppends(lead));
  }, [lead?.id, (lead?.extractedData as any)?.portalDescriptionAppends]);

  const handleTogglePortalDescAppend = useCallback(
    async (key: keyof PortalDescriptionAppendConfig, checked: boolean) => {
      const prevConfig = portalDescAppends;
      const nextConfig: PortalDescriptionAppendConfig = {
        ...prevConfig,
        [key]: checked,
      };
      setPortalDescAppends(nextConfig);
      if (!lead?.id) return;

      setSavingPortalDescAppends(true);
      try {
        const persisted = await leadsService.updateLeadData(lead.id, {
          "extractedData.portalDescriptionAppends": nextConfig,
        } as any);
        const nextExtracted = {
          ...((persisted?.extractedData || lead.extractedData || {}) as Record<string, any>),
          portalDescriptionAppends: nextConfig,
        };
        onUpdateLead?.({
          extractedData: nextExtracted as any,
          ...(persisted?.docVersion !== undefined ? { docVersion: persisted.docVersion } : {}),
          ...(persisted?.updatedAt ? { updatedAt: persisted.updatedAt } : {}),
        });
        await publishPublicShareSnapshot(
          {
            ...lead,
            ...(persisted || {}),
            extractedData: nextExtracted as any,
            isSummary: false,
          },
          { tenantId: (persisted as any)?.tenantId || tenant?.id, force: true }
        );
        triggerValidationRefresh();
      } catch (err) {
        console.error("[PropertyDetailView] Failed to save portalDescriptionAppends:", err);
        setPortalDescAppends(prevConfig);
        toast.error("Nu s-a putut salva opțiunea pentru descriere.");
      } finally {
        setSavingPortalDescAppends(false);
      }
    },
    [lead, onUpdateLead, portalDescAppends, tenant?.id, triggerValidationRefresh]
  );

  const publicIntroText = useMemo(() => {
    const base = (
      sections.sectionData.introducere?.summary ??
      sections.publicSharedDescription ??
      ""
    ).trim();
    return composePortalDescription(
      base,
      {
        ...(lead as any),
        criteriiFormular: {
          ...((lead as any)?.criteriiFormular || {}),
          ...syncedCriteria,
        },
      },
      portalDescAppends
    );
  }, [
    sections.sectionData.introducere?.summary,
    sections.publicSharedDescription,
    lead,
    syncedCriteria,
    portalDescAppends,
  ]);

  return (
    <div
      ref={containerRef}
      className={
        isPublicShared
          ? "w-full min-h-screen bg-transparent text-gray-900 flex flex-col font-sans"
          : "w-full h-full flex-1 min-h-0 bg-white text-gray-900 flex flex-col font-sans selection:bg-brand-gold/20 overflow-hidden"
      }
    >
      <OrgPropertyDetailHeader
        isPublicShared={isPublicShared}
        showTopNavbar={showTopNavbar}
        visiblePublicNavSections={nav.visiblePublicNavSections}
        activeSection={nav.activeSection}
        onSelectSection={nav.scrollToSection}
        onNativeShare={() => void nav.handleNativeShare()}
        onPrint={nav.handlePrint}
        onAddActivity={onAddActivity}
        publicShareUrl={nav.publicShareUrl}
        sourceUrl={lead?.url}
        submenuLeftContent={submenuLeftContent}
      />

      {!isPublicShared ? (
        <main
          ref={nav.mainScrollRef}
          className="w-full flex-1 min-h-0 bg-gray-50 p-0 overflow-y-auto scroll-smooth custom-scrollbar"
        >
          <div className="max-w-6xl mx-auto p-4 sm:p-6 flex items-start gap-8 text-[13px] sm:text-xs">
            <div className="flex-1 min-w-0 space-y-4">
              <OrgMapEditorAiBanner
                lead={lead}
                syncedCriteria={syncedCriteria}
                contacts={allContacts || contacts}
                staffMembers={staffMembers}
                allProperties={allProperties}
                onUpdateLead={onUpdateLead || handleNoopUpdate}
                onCompleted={triggerValidationRefresh}
              />
              <OrgPropertySeismicRiskBanner
                lead={lead}
                syncedCriteria={syncedCriteria}
              />
              <CriteriaDetailSections
                lead={lead}
                role={isRent ? "Chirias" : "Cumparator"}
                mode="property"
                detailVariant="propertyInternal"
                fieldIssues={portalFieldIssues}
                externalEditRequest={criteriaEditRequest}
                onUpdateLead={onUpdateLead || handleNoopUpdate}
                onSectionSaved={triggerValidationRefresh}
                onBuildingTypeDisplayChange={setInternalBuildingType}
                onSectionCompletionChange={sections.setCriteriaCompletion}
                descriptionLayout={sections.activeDescriptionPattern}
                contacts={allContacts || contacts}
                staffMembers={staffMembers}
                properties={allProperties}
                allLeads={allLeads}
                onContactClick={onContactClick}
                onAgentClick={onAgentClick}
                onSelectProperty={onSelectProperty}
                onContractClick={onContractClick}
                pretConditiiSlot={
                  <OrgPropertyPretConditiiCard
                    isRent={isRent}
                    formattedPrice={sections.formattedPrice}
                    defaultCommission={sections.defaultCommission}
                    isEditing={sections.editingSection === "pret_conditii"}
                    isDirty={sections.isSectionDirty("pret_conditii")}
                    values={sections.sectionData.pret_conditii || {}}
                    draftValues={sections.draftSectionData.pret_conditii}
                    fieldIssues={portalFieldIssues}
                    onStartEdit={() => sections.handleStartEditSection("pret_conditii")}
                    onCancel={() => sections.handleCancelEditSection("pret_conditii")}
                    onSave={() => void sections.handleSaveSection("pret_conditii")}
                    onFieldChange={handlePretFieldChange}
                  />
                }
                beforeLocalizareSlot={
                  <OrgPropertyPublishingSection
                    mode="live"
                    propertyId={lead.id}
                    isInPortfolioStage={
                      !isRecordInSterseStatus(lead) && getPropertyStage(lead) === "Portofoliu"
                    }
                    propertyDocVersion={lead?.docVersion ?? null}
                    propertyUpdatedAt={typeof lead?.updatedAt === "string" ? lead.updatedAt : null}
                    refreshKey={validationRefreshKey}
                    onFixIssue={handleFixPortalIssue}
                    onValidationIssuesChange={setPortalIssues}
                  />
                }
              />

              <OrgPropertyIntroducereCard
                displayTitle={displayTitle}
                isEditing={sections.editingSection === "introducere"}
                isDirty={sections.isSectionDirty("introducere")}
                titleValue={sections.sectionData.introducere?.titlu || ""}
                summaryValue={sections.sectionData.introducere?.summary || ""}
                draftTitle={sections.draftSectionData.introducere?.titlu}
                draftSummary={sections.draftSectionData.introducere?.summary}
                fieldIssues={portalFieldIssues}
                onStartEdit={() => sections.handleStartEditSection("introducere")}
                onCancel={() => sections.handleCancelEditSection("introducere")}
                onSave={() => void sections.handleSaveSection("introducere")}
                onFieldChange={handleIntroFieldChange}
                descriptionAppends={portalDescAppends}
                isSavingDescriptionAppends={savingPortalDescAppends}
                onToggleDescriptionAppend={(key, checked) =>
                  void handleTogglePortalDescAppend(key, checked)
                }
              />

              <OrgPropertyPhotoGallery
                mode="internal"
                images={photos.imagesList}
                displayTitle={displayTitle}
                carouselIndex={photos.carouselIndex}
                setCarouselIndex={photos.setCarouselIndex}
                isEditingPhotos={photos.isEditingPhotos}
                setIsEditingPhotos={photos.setIsEditingPhotos}
                isPhotosDirty={photos.isPhotosDirty}
                isSavingPhotos={photos.isSavingPhotos}
                isRemovingWatermarks={photos.isRemovingWatermarks}
                isRotatingPhoto={photos.isRotatingPhoto}
                photoSaveNotice={photos.photoSaveNotice}
                isDraggingOverCard={photos.isDraggingOverCard}
                setIsDraggingOverCard={photos.setIsDraggingOverCard}
                draggedSlotIndex={photos.draggedSlotIndex}
                setDraggedSlotIndex={photos.setDraggedSlotIndex}
                dropTargetIndex={photos.dropTargetIndex}
                setDropTargetIndex={photos.setDropTargetIndex}
                photoFileInputRef={photos.photoFileInputRef}
                onOpenLightbox={photos.openLightboxAt}
                onSavePhotos={() => void photos.handleSavePhotos()}
                onRemoveWatermarks={() => void photos.handleRemoveWatermarks()}
                onCancelPhotos={photos.handleCancelPhotos}
                onAddPhotoFiles={photos.handleAddPhotoFiles}
                onDeletePhotoAt={photos.handleDeletePhotoAt}
                onReorderPhoto={photos.handleReorderPhoto}
                onRotatePhotoAt={(idx, dir) => void photos.handleRotatePhotoAt(idx, dir)}
                isEnhancingCoverAi={photos.isEnhancingCoverAi}
                isSubmittingCoverBatch={photos.isSubmittingCoverBatch}
                isCheckingCoverBatch={photos.isCheckingCoverBatch}
                isRevertingCoverAi={photos.isRevertingCoverAi}
                isAcceptingCoverAi={photos.isAcceptingCoverAi}
                showCoverBeforeAfter={photos.showCoverBeforeAfter}
                coverBeforeUrl={photos.coverBeforeUrl}
                coverAfterUrl={photos.coverAfterUrl}
                coverEnhancementModeLabel={photos.coverEnhancementModeLabel}
                pendingCoverBatchJob={photos.pendingCoverBatchJob}
                onEnhanceCoverAi={() => void photos.handleEnhanceCoverAi()}
                onSubmitCoverBatchAi={() => void photos.handleSubmitCoverBatchAi()}
                onCheckCoverBatchAi={() => void photos.handleCheckCoverBatchAi(false)}
                onToggleCoverBeforeAfter={photos.handleToggleCoverBeforeAfter}
                onRevertCoverAi={() => void photos.handleRevertCoverAi()}
                onKeepEnhancedCoverAi={() => void photos.handleKeepEnhancedCoverAi()}
                validationIssues={portalFieldIssues.pictures}
              />

              {/* Footer Actions — permanent deletion available only when property is in Șterse status */}
              {onDelete && lead?.id && isRecordInSterseStatus(lead) && (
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
                            await onDelete();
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
                ariaLabel="Navigare secțiuni proprietate"
                sections={nav.internalNavSections.map((sect) => ({
                  id: sect.id,
                  label: sect.label,
                  completion: sections.sectionCompletionMap[sect.id] ?? 0,
                }))}
                activeSectionId={nav.activeSection}
                onSelectSection={nav.scrollToSection}
              />
            </aside>
          </div>
        </main>
      ) : (
        <main
          ref={nav.mainScrollRef}
          className={
            showTopNavbar
              ? "w-full bg-transparent overflow-visible pt-[118px] sm:pt-[7rem]"
              : "w-full bg-transparent overflow-visible pt-[62px] sm:pt-[4rem]"
          }
        >
          <div className="w-full max-w-[1024px] mx-auto px-4 sm:px-6 lg:px-0 pb-10 space-y-4">
            <div className="w-full p-0 space-y-4">
              <OrgPropertyPhotoGallery
                mode="public"
                images={allImages}
                displayTitle={displayTitle}
                heroTitle={sections.sectionData.introducere?.titlu || displayTitle}
                priceAmount={sections.priceParts.amount}
                isRent={sections.priceParts.isRent}
                exactId={exactId}
                onOpenLightbox={photos.openLightboxAt}
                onRefreshPublicProperty={onRefreshPublicProperty}
              />

              <OrgPropertyPublicSections
                lead={lead}
                syncedCriteria={syncedCriteria}
                isRent={isRent}
                imobilTitle={internalSectionTitles.imobilTitle}
                formattedPrice={sections.formattedPrice}
                publicIntroText={publicIntroText}
                pretConditiiData={sections.sectionData.pret_conditii}
              />

              <div className="h-[calc(100vh-7rem)] pointer-events-none" aria-hidden="true" />
            </div>
          </div>
        </main>
      )}

      {isPublicShared && nav.showBackToTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          className="fixed bottom-6 right-6 z-40 w-10 h-10 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 hover:text-brand-navy flex items-center justify-center shadow-xs hover:shadow-sm transition-all cursor-pointer select-none group"
          title="Înapoi sus"
          aria-label="Înapoi sus"
        >
          <ArrowUp
            size={18}
            className="text-gray-600 group-hover:text-brand-navy transition-colors"
          />
        </button>
      )}

      <OrgPropertyPhotoLightbox
        isOpen={photos.isGalleryOpen}
        images={photos.galleryImages}
        selectedIndex={photos.selectedPhotoIndex}
        displayTitle={displayTitle}
        isPublicShared={isPublicShared}
        onClose={() => photos.setIsGalleryOpen(false)}
        onSelectIndex={photos.setSelectedPhotoIndex}
        onRefreshPublicProperty={onRefreshPublicProperty}
      />
    </div>
  );
};
