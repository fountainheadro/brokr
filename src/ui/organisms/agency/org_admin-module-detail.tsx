import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Boxes, CheckCircle2, Info, Shield } from "lucide-react";
import { MolDetailHeaderBar } from "../../molecules/common/mol_detail-header-bar";
import { MolPageSubmenuBar } from "../../molecules/common/mol_page-submenu-bar";
import { MolStatusRadioGroup } from "../../molecules/common/mol_status-radio-group";
import { MolSectionJumpNav } from "../../molecules/common/mol_section-jump-nav";
import {
  ReadOnlyTagsField,
  SectionActionButtons,
} from "../../molecules/common/mol_detail-section-controls";
import { TagMultiSelect } from "../../../components/TagMultiSelect";
import type { ModuleDefinition, ModuleId } from "../../../core/subscription/typ_subscription";
import { ALL_USER_ROLES, ROLE_DISPLAY_LABELS } from "../../../core/tenancy/svc_rbac";
import type {
  AgencyModuleConfig,
  ModuleEntityStatusLimits,
  UserRole,
} from "../../../core/tenancy/typ_tenant-context";
import {
  MODULE_BRIEF_DESCRIPTIONS,
  MODULE_DETAILED_INFO,
  buildModuleSectionDraft,
  computeModuleSectionCompletion,
  getModuleCode,
  getModuleLimitSections,
  getModuleOriginPackage,
  getRoleLabelsFromRoles,
  getRolesFromRoleLabels,
  parseModuleSectionDraft,
  resolveModuleAllowedRoles,
  type ModuleLimitSectionDef,
} from "./cfg_admin-modules-meta";
import { OrgAdminModuleLimitSection } from "./org_admin-module-limit-section";

const CARD_SHELL_CLASS =
  "bg-white rounded-xl border border-gray-200 shadow-2xs font-sans scroll-mt-[104px]";
const CARD_HEADER_CLASS =
  "px-5 py-3.5 bg-gray-50/80 border-b border-gray-200 rounded-t-xl flex items-center justify-between gap-2 select-none";
const ICON_BOX_CLASS =
  "w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center shrink-0";

const ALL_ROLE_LABELS = ALL_USER_ROLES.map((r) => ROLE_DISPLAY_LABELS[r]);
const EMPTY_DRAFT_MAP: Record<string, string> = {};

export interface OrgAdministrativModuleDetailProps {
  moduleDef: ModuleDefinition;
  moduleIndex: number;
  isEnabled: boolean;
  isTogglingStatus: boolean;
  moduleConfig?: AgencyModuleConfig;
  onBack: () => void;
  onToggleStatus: (moduleId: ModuleId, moduleName: string, nextEnabled: boolean) => Promise<void>;
  onSaveModuleConfig: (
    moduleId: ModuleId,
    patch: { allowedRoles?: UserRole[]; limits?: ModuleEntityStatusLimits }
  ) => Promise<boolean>;
}

export const OrgAdministrativModuleDetail: React.FC<OrgAdministrativModuleDetailProps> = React.memo(
  ({
    moduleDef,
    moduleIndex,
    isEnabled,
    isTogglingStatus,
    moduleConfig,
    onBack,
    onToggleStatus,
    onSaveModuleConfig,
  }) => {
    const moduleCode = getModuleCode(moduleDef.id, moduleIndex);
    const originPackage = getModuleOriginPackage(moduleDef.id);
    const detailedInfo = MODULE_DETAILED_INFO[moduleDef.id];
    const fallbackBrief = MODULE_BRIEF_DESCRIPTIONS[moduleDef.id] || moduleDef.description;

    const limitSections = useMemo<ReadonlyArray<ModuleLimitSectionDef>>(
      () => getModuleLimitSections(moduleDef.id),
      [moduleDef.id]
    );

    const savedRoles = useMemo(
      () => resolveModuleAllowedRoles(moduleConfig),
      [moduleConfig]
    );
    const savedRoleLabels = useMemo(
      () => getRoleLabelsFromRoles(savedRoles),
      [savedRoles]
    );

    const [editingSection, setEditingSection] = useState<string | null>(null);
    const [savingSection, setSavingSection] = useState<string | null>(null);
    const [activeSection, setActiveSection] = useState<string>("sec-informatii");

    const [draftRoleLabels, setDraftRoleLabels] = useState<string[]>(savedRoleLabels);
    const [draftLimitsBySection, setDraftLimitsBySection] = useState<
      Record<string, Record<string, string>>
    >({});

    const mainScrollRef = useRef<HTMLElement>(null);
    const isManualScrollingRef = useRef(false);
    const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
      setEditingSection(null);
      setActiveSection("sec-informatii");
      if (mainScrollRef.current) {
        mainScrollRef.current.scrollTop = 0;
      }
    }, [moduleDef.id]);

    useEffect(() => {
      if (editingSection !== "control") {
        setDraftRoleLabels(savedRoleLabels);
      }
    }, [savedRoleLabels, editingSection]);

    useEffect(() => {
      setDraftLimitsBySection((prev) => {
        const next: Record<string, Record<string, string>> = { ...prev };
        for (const section of limitSections) {
          if (editingSection !== section.key) {
            next[section.key] = buildModuleSectionDraft(
              section.fields,
              moduleConfig?.limits?.[section.key]
            );
          }
        }
        return next;
      });
    }, [limitSections, moduleConfig?.limits, editingSection]);

    const navSections = useMemo(
      () => [
        { id: "sec-informatii", label: "Informații", completion: 100 },
        {
          id: "sec-control",
          label: "Control",
          completion: savedRoles.length > 0 ? 100 : 0,
        },
        ...limitSections.map((section) => ({
          id: section.domId,
          label: section.title,
          completion: computeModuleSectionCompletion(
            section.fields,
            moduleConfig?.limits?.[section.key]
          ),
        })),
      ],
      [savedRoles.length, limitSections, moduleConfig?.limits]
    );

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
        let currentId = navSections[0]?.id || "sec-informatii";
        for (const sect of navSections) {
          const el = document.getElementById(sect.id);
          if (el && el.getBoundingClientRect().top <= triggerLine) {
            currentId = sect.id;
          }
        }
        setActiveSection(currentId);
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
      if (sectionId === "sec-informatii" && scrollContainer) {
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

    const handleStartEdit = useCallback(
      (sectionKey: string) => {
        if (savingSection) return;
        if (sectionKey === "control") {
          setDraftRoleLabels(savedRoleLabels);
        } else {
          const section = limitSections.find((s) => s.key === sectionKey);
          if (section) {
            setDraftLimitsBySection((prev) => ({
              ...prev,
              [section.key]: buildModuleSectionDraft(
                section.fields,
                moduleConfig?.limits?.[section.key]
              ),
            }));
          }
        }
        setEditingSection(sectionKey);
      },
      [savingSection, savedRoleLabels, limitSections, moduleConfig?.limits]
    );

    const handleCancelEdit = useCallback(() => {
      if (savingSection) return;
      setEditingSection(null);
      setDraftRoleLabels(savedRoleLabels);
      const resetMap: Record<string, Record<string, string>> = {};
      for (const section of limitSections) {
        resetMap[section.key] = buildModuleSectionDraft(
          section.fields,
          moduleConfig?.limits?.[section.key]
        );
      }
      setDraftLimitsBySection(resetMap);
    }, [savingSection, savedRoleLabels, limitSections, moduleConfig?.limits]);

    const handleSaveSection = useCallback(
      async (sectionKey: string) => {
        if (savingSection) return;
        setSavingSection(sectionKey);
        try {
          let ok = false;
          if (sectionKey === "control") {
            const nextRoles = getRolesFromRoleLabels(draftRoleLabels);
            ok = await onSaveModuleConfig(moduleDef.id, { allowedRoles: nextRoles });
          } else {
            const section = limitSections.find((s) => s.key === sectionKey);
            if (section) {
              const parsed = parseModuleSectionDraft(
                section.fields,
                draftLimitsBySection[section.key] || {}
              );
              ok = await onSaveModuleConfig(moduleDef.id, {
                limits: { [section.key]: parsed },
              });
            }
          }
          if (ok) {
            setEditingSection(null);
          }
        } finally {
          setSavingSection(null);
        }
      },
      [
        savingSection,
        draftRoleLabels,
        limitSections,
        draftLimitsBySection,
        moduleDef.id,
        onSaveModuleConfig,
      ]
    );

    const handleChangeLimitField = useCallback(
      (sectionKey: string, fieldId: string, digitsOnly: string) => {
        setDraftLimitsBySection((prev) => ({
          ...prev,
          [sectionKey]: {
            ...(prev[sectionKey] || {}),
            [fieldId]: digitsOnly,
          },
        }));
      },
      []
    );

    const handleSaveLimitSection = useCallback(
      (sectionKey: string) => {
        void handleSaveSection(sectionKey);
      },
      [handleSaveSection]
    );

    return (
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-gray-50">
        {/* Detail Header Bar (exact Operational Cereri detalii header) */}
        <MolDetailHeaderBar
          sticky={false}
          zClass="z-30"
          onBack={onBack}
          backTitle="Înapoi la module"
          centerSlot={
            <div className="flex items-center gap-2 min-w-0 flex-1 h-full py-2 px-2">
              <span className="table-id-badge h-full !py-0 !px-3 sm:!px-2 shrink-0 select-text">
                <Boxes size={11} className="text-gray-400 shrink-0" />
                <span>{moduleCode}</span>
              </span>
              <div className="flex-1 min-w-0 flex items-center gap-2">
                <h2
                  className="font-title text-[15px] sm:text-[13px] font-semibold text-gray-900 truncate tracking-tight leading-tight"
                  title={moduleDef.name}
                >
                  {moduleDef.name}
                </h2>
              </div>
            </div>
          }
          rightSlot={
            <div className="flex items-center gap-2 py-2 px-2 h-full shrink-0">
              <span className="table-id-badge h-full !py-0 !px-3 sm:!px-2 shrink-0">
                {originPackage}
              </span>
            </div>
          }
        />

        {/* Status Bar (exact Operational Cereri detalii status submenu bar) */}
        <MolPageSubmenuBar variant="detail" surface="transparent" className="select-none">
          <MolStatusRadioGroup
            ariaLabel="Status modul"
            mobileLabel="Status curent:"
            value={isEnabled ? "Activ" : "Inactiv"}
            options={[
              {
                value: "Activ",
                label: "Activ",
                title: `Activează modulul ${moduleDef.name}`,
              },
              {
                value: "Inactiv",
                label: "Inactiv",
                title: `Dezactivează modulul ${moduleDef.name}`,
              },
            ]}
            onChange={(nextStatus) => {
              if (isTogglingStatus) return;
              const nextEnabled = nextStatus === "Activ";
              if (nextEnabled === isEnabled) return;
              void onToggleStatus(moduleDef.id, moduleDef.name, nextEnabled);
            }}
          />
        </MolPageSubmenuBar>

        {/* Scrollable Body — every section is full row width */}
        <main
          ref={mainScrollRef}
          className="w-full flex-1 min-h-0 overflow-y-auto bg-gray-50 scroll-smooth custom-scrollbar"
        >
          <div className="max-w-6xl mx-auto p-4 sm:p-6 flex items-start gap-8 text-[13px] sm:text-xs">
            <div className="flex-1 min-w-0 space-y-4">
              {/* Section 1 (Full Width): Informații */}
              <section id="sec-informatii" className={CARD_SHELL_CLASS}>
                <div className={CARD_HEADER_CLASS}>
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={ICON_BOX_CLASS}>
                      <Info size={15} />
                    </div>
                    <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
                      Informații
                    </h2>
                  </div>
                </div>
                <div className="p-5 space-y-3.5">
                  <p className="text-[14px] sm:text-[12px] text-gray-700 leading-relaxed">
                    {detailedInfo?.overview || fallbackBrief}
                  </p>
                  {detailedInfo?.capabilities && detailedInfo.capabilities.length > 0 && (
                    <ul className="space-y-2 pt-1">
                      {detailedInfo.capabilities.map((cap) => (
                        <li
                          key={cap}
                          className="flex items-start gap-2 text-[13px] sm:text-[11px] text-gray-600 leading-relaxed"
                        >
                          <CheckCircle2
                            size={13}
                            className="text-brand-gold shrink-0 mt-0.5"
                          />
                          <span>{cap}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              {/* Section 2 (Full Width): Control */}
              <section id="sec-control" className={CARD_SHELL_CLASS}>
                <div className={CARD_HEADER_CLASS}>
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={ICON_BOX_CLASS}>
                      <Shield size={15} />
                    </div>
                    <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
                      Control
                    </h2>
                  </div>
                  <SectionActionButtons
                    isEditing={editingSection === "control"}
                    isSaving={savingSection === "control"}
                    onStartEdit={() => handleStartEdit("control")}
                    onCancel={handleCancelEdit}
                    onSave={() => void handleSaveSection("control")}
                  />
                </div>
                <div className="p-5 space-y-3">
                  {editingSection === "control" ? (
                    <TagMultiSelect
                      label="Roluri"
                      options={ALL_ROLE_LABELS}
                      selected={draftRoleLabels}
                      onChange={setDraftRoleLabels}
                      placeholder="Selectează roluri..."
                    />
                  ) : (
                    <ReadOnlyTagsField
                      label="Roluri"
                      items={savedRoleLabels}
                      emptyText="Niciun rol selectat"
                    />
                  )}
                  <p className="text-[13px] sm:text-[11px] text-gray-500 leading-relaxed">
                    Selectează rolurile din echipă cărora le va apărea și care vor putea utiliza
                    acest modul în zona Operațional.
                  </p>
                </div>
              </section>

              {/* Module-Specific Limit Sections (Full Width each) */}
              {limitSections.map((section) => (
                <OrgAdminModuleLimitSection
                  key={section.key}
                  section={section}
                  isEditing={editingSection === section.key}
                  isSaving={savingSection === section.key}
                  savedMap={moduleConfig?.limits?.[section.key]}
                  draftMap={draftLimitsBySection[section.key] || EMPTY_DRAFT_MAP}
                  onStartEdit={handleStartEdit}
                  onCancel={handleCancelEdit}
                  onSave={handleSaveLimitSection}
                  onChangeField={handleChangeLimitField}
                />
              ))}
            </div>

            {/* Right Sticky Section Jump Nav (exact Cereri detalii layout) */}
            <aside className="hidden lg:block w-52 shrink-0 sticky top-6 self-start">
              <MolSectionJumpNav
                ariaLabel="Navigare rapidă secțiuni modul"
                sections={navSections}
                activeSectionId={activeSection}
                onSelectSection={scrollToSection}
              />
            </aside>
          </div>
        </main>
      </div>
    );
  }
);

OrgAdministrativModuleDetail.displayName = "OrgAdministrativModuleDetail";
