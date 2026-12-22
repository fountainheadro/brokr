import React, { useEffect, useMemo, useState } from "react";
import { CmpAgencyAdminLayout } from "../../ui/agency/cmp_agency-admin-layout";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
import { useAuth } from "../../core/auth/ctx_auth";
import {
  DEFAULT_TITLE_AUTOMATION_RULE,
  TitleAutomationRule,
  normalizeTitleAutomationRule,
} from "../../core/automation/typ_title-automation";
import {
  PhotoEnhancementConfig,
  createDefaultPhotoEnhancementConfig,
  normalizePhotoEnhancementConfig,
} from "../../core/automation/typ_photo-automation";
import {
  AgencyAiAssistConfig,
  AutomationAiSectionId,
  createDefaultAiAssistConfig,
  normalizeAiAssistConfig,
} from "../../core/automation/typ_ai-assist-automation";
import { automationSettingsService } from "../../services/automationSettingsService";
import { CmpTitleAutomationEditor } from "../../ui/automation/cmp_title-automation-editor";
import { CmpDescriptionAutomationEditor } from "../../ui/automation/cmp_description-automation-editor";
import { CmpPhotoAutomationEditor } from "../../ui/automation/cmp_photo-automation-editor";
import { CmpAutomationAiCard } from "../../ui/automation/cmp_automation-ai-card";
import { MolPageSubmenuBar } from "../../ui/molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs, type SubmenuTabItem } from "../../ui/molecules/common/mol_submenu-tabs";
import { Camera, FileText, SlidersHorizontal, Type } from "lucide-react";
import toast from "react-hot-toast";

type AutomationTabId = AutomationAiSectionId;

const AUTOMATION_TABS: ReadonlyArray<SubmenuTabItem<AutomationTabId>> = [
  { id: "titlu", label: "Titlu", icon: <Type size={13} /> },
  { id: "descriere", label: "Descriere", icon: <FileText size={13} /> },
  { id: "caracteristici", label: "Caracteristici", icon: <SlidersHorizontal size={13} /> },
  { id: "fotografii", label: "Fotografii", icon: <Camera size={13} /> },
];

export const PgAgencyAdminAutomation: React.FC = () => {
  const { tenant, hasModule } = useTenantContext();
  const { user } = useAuth();
  const hasAiAssistantModule = hasModule("mod_ai_assistant");

  const [activeTab, setActiveTab] = useState<AutomationTabId>("titlu");
  const [rule, setRule] = useState<TitleAutomationRule>(() =>
    normalizeTitleAutomationRule(DEFAULT_TITLE_AUTOMATION_RULE)
  );
  const [isCustomOverride, setIsCustomOverride] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Fotografii AI enhancement preset state
  const [photoConfig, setPhotoConfig] = useState<PhotoEnhancementConfig>(() =>
    createDefaultPhotoEnhancementConfig()
  );
  const [savedPhotoConfigSnapshot, setSavedPhotoConfigSnapshot] = useState<string>(() =>
    JSON.stringify(createDefaultPhotoEnhancementConfig().toggles)
  );
  const [isPhotoLoading, setIsPhotoLoading] = useState<boolean>(true);
  const [isPhotoSaving, setIsPhotoSaving] = useState<boolean>(false);
  const [photoSaveSuccess, setPhotoSaveSuccess] = useState<boolean>(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Per-section AI assistance toggles (Titlu, Descriere, Caracteristici, Fotografii)
  const [aiAssistConfig, setAiAssistConfig] = useState<AgencyAiAssistConfig>(() =>
    createDefaultAiAssistConfig()
  );
  const [isAiAssistLoading, setIsAiAssistLoading] = useState<boolean>(true);
  const [savingAiSection, setSavingAiSection] = useState<AutomationAiSectionId | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setIsLoading(true);
      setIsPhotoLoading(true);
      setIsAiAssistLoading(true);
      setError(null);
      setPhotoError(null);

      const [titleRes, photoRes, aiAssistRes] = await Promise.allSettled([
        automationSettingsService.fetchTitleRule(tenant?.id),
        automationSettingsService.fetchPhotoConfig(tenant?.id),
        automationSettingsService.fetchAiAssistConfig(tenant?.id),
      ]);

      if (!active) return;

      if (titleRes.status === "fulfilled" && titleRes.value?.titleRule) {
        setRule(normalizeTitleAutomationRule(titleRes.value.titleRule));
        setIsCustomOverride(Boolean(titleRes.value.isCustomOverride));
      } else if (titleRes.status === "rejected") {
        setRule(automationSettingsService.getCachedTitleRule(tenant?.id));
        setError(
          titleRes.reason?.message || "Nu s-a putut încărca configurația de automatizare."
        );
      }
      setIsLoading(false);

      if (photoRes.status === "fulfilled" && photoRes.value?.photoConfig) {
        const normalizedPhoto = normalizePhotoEnhancementConfig(photoRes.value.photoConfig);
        setPhotoConfig(normalizedPhoto);
        setSavedPhotoConfigSnapshot(JSON.stringify(normalizedPhoto.toggles));
      } else if (photoRes.status === "rejected") {
        const cachedPhoto = automationSettingsService.getCachedPhotoConfig(tenant?.id);
        setPhotoConfig(cachedPhoto);
        setSavedPhotoConfigSnapshot(JSON.stringify(cachedPhoto.toggles));
        setPhotoError(
          photoRes.reason?.message || "Nu s-au putut încărca setările AI pentru fotografii."
        );
      }
      setIsPhotoLoading(false);

      if (aiAssistRes.status === "fulfilled" && aiAssistRes.value?.aiAssistConfig) {
        setAiAssistConfig(normalizeAiAssistConfig(aiAssistRes.value.aiAssistConfig));
      } else {
        setAiAssistConfig(automationSettingsService.getCachedAiAssistConfig(tenant?.id));
      }
      setIsAiAssistLoading(false);
    };
    void load();
    return () => {
      active = false;
    };
  }, [tenant?.id, user?.uid]);

  const isPhotoDirty = useMemo(
    () => JSON.stringify(photoConfig.toggles) !== savedPhotoConfigSnapshot,
    [photoConfig.toggles, savedPhotoConfigSnapshot]
  );

  const handleToggleAiAssist = async (section: AutomationAiSectionId, nextValue: boolean) => {
    const previous = aiAssistConfig;
    const optimistic: AgencyAiAssistConfig = {
      ...aiAssistConfig,
      [section]: nextValue,
    };
    setAiAssistConfig(optimistic);
    setSavingAiSection(section);
    try {
      const saved = await automationSettingsService.saveAiAssistConfig(optimistic, tenant?.id);
      setAiAssistConfig(normalizeAiAssistConfig(saved.aiAssistConfig));
      toast.success(
        nextValue
          ? "Opțiunea Asistență AI a fost activată și salvată."
          : "Opțiunea Asistență AI a fost dezactivată."
      );
    } catch (err: any) {
      setAiAssistConfig(previous);
      toast.error(err?.message || "Eroare la salvarea setării de asistență AI.");
    } finally {
      setSavingAiSection(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveSuccess(false);
    setError(null);
    try {
      const saved = await automationSettingsService.saveTitleRule(rule, tenant?.id);
      setRule(saved.titleRule);
      setIsCustomOverride(true);
      setSaveSuccess(true);
      toast.success("Regula agenției a fost salvată!");
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      const msg = err?.message || "Eroare la salvarea regulii.";
      setError(msg);
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    setIsSaving(true);
    setError(null);
    try {
      const reset = await automationSettingsService.resetTitleRule(tenant?.id);
      setRule(reset.titleRule);
      setIsCustomOverride(false);
      toast.success("Regula agenției a fost resetată la configurația implicită a platformei.");
    } catch (err: any) {
      toast.error(err?.message || "Nu s-a putut reseta regula.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSavePhotoConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsPhotoSaving(true);
    setPhotoSaveSuccess(false);
    setPhotoError(null);
    try {
      const saved = await automationSettingsService.savePhotoConfig(photoConfig, tenant?.id);
      const normalized = normalizePhotoEnhancementConfig(saved.photoConfig);
      setPhotoConfig(normalized);
      setSavedPhotoConfigSnapshot(JSON.stringify(normalized.toggles));
      setPhotoSaveSuccess(true);
      toast.success("Setările AI pentru fotografii au fost salvate!");
      setTimeout(() => setPhotoSaveSuccess(false), 3000);
    } catch (err: any) {
      const msg = err?.message || "Eroare la salvarea setărilor AI pentru fotografii.";
      setPhotoError(msg);
      toast.error(msg);
    } finally {
      setIsPhotoSaving(false);
    }
  };

  const handleResetPhotoConfig = async () => {
    setIsPhotoSaving(true);
    setPhotoError(null);
    try {
      const reset = await automationSettingsService.resetPhotoConfig(tenant?.id);
      const normalized = normalizePhotoEnhancementConfig(reset.photoConfig);
      setPhotoConfig(normalized);
      setSavedPhotoConfigSnapshot(JSON.stringify(normalized.toggles));
      toast.success("Setările AI pentru fotografii au fost resetate la valorile implicite.");
    } catch (err: any) {
      toast.error(err?.message || "Nu s-au putut reseta setările AI pentru fotografii.");
    } finally {
      setIsPhotoSaving(false);
    }
  };

  const tabsBar = (
    <MolPageSubmenuBar
      surface="white"
      leftSlot={
        <MolSubmenuTabs<AutomationTabId>
          tabs={AUTOMATION_TABS}
          activeId={activeTab}
          onSelect={setActiveTab}
          className="flex items-center gap-1.5"
        />
      }
    />
  );

  return (
    <CmpAgencyAdminLayout title="Automatizare" subHeader={tabsBar}>
      <div className="space-y-5">
        <CmpAutomationAiCard
          section={activeTab}
          checked={aiAssistConfig[activeTab]}
          hasAiModule={hasAiAssistantModule}
          isLoading={isAiAssistLoading}
          isSaving={savingAiSection === activeTab}
          onToggle={(next) => void handleToggleAiAssist(activeTab, next)}
        />

        {activeTab === "titlu" ? (
          <CmpTitleAutomationEditor
            mode="agency"
            rule={rule}
            onChangeRule={setRule}
            isCustomOverride={isCustomOverride}
            isLoading={isLoading}
            isSaving={isSaving}
            saveSuccess={saveSuccess}
            error={error}
            onSave={handleSave}
            onReset={handleReset}
          />
        ) : activeTab === "descriere" ? (
          <CmpDescriptionAutomationEditor
            mode="agency"
            rule={rule}
            onChangeRule={setRule}
            isCustomOverride={isCustomOverride}
            isLoading={isLoading}
            isSaving={isSaving}
            saveSuccess={saveSuccess}
            error={error}
            onSave={handleSave}
            onReset={handleReset}
          />
        ) : activeTab === "caracteristici" ? null : (
          <CmpPhotoAutomationEditor
            config={photoConfig}
            onChangeConfig={setPhotoConfig}
            isDirty={isPhotoDirty}
            isLoading={isPhotoLoading}
            isSaving={isPhotoSaving}
            saveSuccess={photoSaveSuccess}
            error={photoError}
            onSave={handleSavePhotoConfig}
            onReset={handleResetPhotoConfig}
          />
        )}
      </div>
    </CmpAgencyAdminLayout>
  );
};
