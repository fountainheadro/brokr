import React, { useEffect, useState } from "react";
import {
  Database,
  ShieldCheck,
  Play,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  ArrowRight,
  Loader2,
  HardDrive,
  Server,
  Lock,
  UserCheck,
  RefreshCw,
} from "lucide-react";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import {
  LegacyCollectionInventoryItem,
  ManualReviewRecord,
  MigrationCheckpoint,
  MigrationReport,
} from "../../core/migration/typ_migration-report";
import { useAuth } from "../../core/auth/ctx_auth";
import { VirtualizedStack, VirtualizedTbody } from "../../components/VirtualizedList";

interface InfraStatusSummary {
  checkedAt: string;
  environment: string;
  firebaseProjectId: string;
  firestoreDatabaseId: string;
  storageBucket: string;
  authMethod?: string;
  firestore: {
    configured: boolean;
    liveReachable: boolean;
    httpStatus: number | null;
    status: string;
    details: string;
  };
  cloudStorage: {
    activeBackend: string;
    liveGcsReachable: boolean;
    httpStatus: number | null;
    status: string;
    details: string;
  };
  localUploadsDirFileCount: number;
  liveExecutionReady: boolean;
  blockers: string[];
}

interface CutoverReadinessSummary {
  safeToDisableLegacyRules: boolean;
  legacyRootRulesStillRequired: boolean;
  backupVerified: boolean;
  liveGcpBackupVerified?: boolean;
  latestBackupId: string | null;
  blockers: string[];
  cutoverMode: {
    mode: "tenant_scoped" | "legacy_rollback_standby";
    updatedAt: string;
    updatedBy: string;
    reason: string;
  };
  latestValidationPassed: boolean;
  servicesInventory: Array<{
    serviceName: string;
    currentCollection: string;
    targetTenantPath: string;
    usesTenantContext: boolean;
  }>;
}

export const PgPlatformMigration: React.FC = () => {
  const { user } = useAuth();

  const [reports, setReports] = useState<MigrationReport[]>([]);
  const [latestReport, setLatestReport] = useState<MigrationReport | null>(null);
  const [targetTenantId, setTargetTenantId] = useState<string>("ten_brokr_default");
  const [isRunningDryRun, setIsRunningDryRun] = useState<boolean>(false);
  const [isExecutingLive, setIsExecutingLive] = useState<boolean>(false);
  const [isConfirmingExecute, setIsConfirmingExecute] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [infraStatus, setInfraStatus] = useState<InfraStatusSummary | null>(null);
  const [inventory, setInventory] = useState<LegacyCollectionInventoryItem[]>([]);
  const [cutoverReadiness, setCutoverReadiness] = useState<CutoverReadinessSummary | null>(null);
  const [checkpoints, setCheckpoints] = useState<MigrationCheckpoint[]>([]);
  const [pendingReviews, setPendingReviews] = useState<ManualReviewRecord[]>([]);
  const [reviewTenants, setReviewTenants] = useState<Record<string, string>>({});
  const [reviewConfirmed, setReviewConfirmed] = useState<Record<string, boolean>>({});
  const [backupType, setBackupType] = useState<"firestore_gcs_export" | "firestore_pitr">("firestore_gcs_export");
  const [backupUri, setBackupUri] = useState<string>("gs://brokr-42038-backups/manual-snapshot");
  const [backupPitrTs, setBackupPitrTs] = useState<string>("");
  const [backupNotes, setBackupNotes] = useState<string>("");
  const [backupConfirmed, setBackupConfirmed] = useState<boolean>(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const fetchAllMigrationTelemetry = async (deepProbe = false) => {
    try {
      const token = await user?.getIdToken();
      if (!token) return;
      const headers = { Authorization: `Bearer ${token}` };

      const [histRes, infraRes, invRes, cutRes, cpRes, revRes] = await Promise.all([
        fetch("/api/platform/migration/history", { headers }),
        fetch(`/api/platform/migration/infra-status${deepProbe ? "?deep=true" : ""}`, { headers }),
        fetch("/api/platform/migration/inventory", { headers }),
        fetch("/api/platform/migration/cutover-readiness", { headers }),
        fetch("/api/platform/migration/checkpoints", { headers }),
        fetch("/api/platform/migration/manual-review", { headers }),
      ]);

      if (histRes.ok) {
        const j = await histRes.json();
        if (j.success && Array.isArray(j.data)) {
          setReports(j.data);
          if (j.data.length > 0 && !latestReport) {
            setLatestReport(j.data[0]);
          }
        }
      }
      if (infraRes.ok) {
        const j = await infraRes.json();
        if (j.success) setInfraStatus(j.data);
      }
      if (invRes.ok) {
        const j = await invRes.json();
        if (j.success && Array.isArray(j.data?.items)) setInventory(j.data.items);
      }
      if (cutRes.ok) {
        const j = await cutRes.json();
        if (j.success) setCutoverReadiness(j.data);
      }
      if (cpRes.ok) {
        const j = await cpRes.json();
        if (j.success && Array.isArray(j.data)) setCheckpoints(j.data);
      }
      if (revRes.ok) {
        const j = await revRes.json();
        if (j.success && Array.isArray(j.data?.pending)) setPendingReviews(j.data.pending);
      }
    } catch (err: any) {
      console.warn("Error fetching migration telemetry:", err);
    }
  };

  useEffect(() => {
    void fetchAllMigrationTelemetry();
  }, [user]);

  const handleRunDryRun = async () => {
    try {
      setIsRunningDryRun(true);
      setError(null);
      setActionNotice(null);
      const token = await user?.getIdToken();
      const res = await fetch("/api/platform/migration/dry-run", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ targetTenantId }),
      });

      const json = await res.json();
      if (json.success && json.data) {
        setLatestReport(json.data);
        await fetchAllMigrationTelemetry();
      } else {
        setError(json.error?.message || "Eroare la rularea verificării de siguranță.");
      }
    } catch (err: any) {
      setError(err?.message || "Eroare rețea la rularea verificării.");
    } finally {
      setIsRunningDryRun(false);
    }
  };

  const handleExecuteLive = async () => {
    if (!latestReport || !latestReport.summary.isSafeToMigrate) {
      setError("Trebuie să rulați mai întâi o verificare de siguranță (Dry-Run) validă!");
      return;
    }

    if (!isConfirmingExecute) {
      setIsConfirmingExecute(true);
      return;
    }

    try {
      setIsConfirmingExecute(false);
      setIsExecutingLive(true);
      setError(null);
      setActionNotice(null);
      const token = await user?.getIdToken();
      const res = await fetch("/api/platform/migration/execute", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ targetTenantId }),
      });

      const json = await res.json();
      if (json.success && json.data) {
        setLatestReport(json.data);
        await fetchAllMigrationTelemetry();
      } else {
        setError(json.error?.message || "Eroare la executarea migrării.");
      }
    } catch (err: any) {
      setError(err?.message || "Eroare de conexiune la executare.");
    } finally {
      setIsExecutingLive(false);
    }
  };

  const handleVerifyLiveBackup = async () => {
    try {
      setError(null);
      setActionNotice(null);
      const token = await user?.getIdToken();
      const res = await fetch("/api/platform/migration/backup/verify-live", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          backupType,
          exportGcsUri: backupType === "firestore_gcs_export" ? backupUri : undefined,
          pitrTimestamp: backupType === "firestore_pitr" ? backupPitrTs : undefined,
          notes: backupNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json?.error?.message || "Verificarea live GCP a backup-ului a eșuat.");
        return;
      }
      setActionNotice(
        `Backup verificat real în GCP (${json.data.evidence.verificationLevel}) cu ID ${json.data.record.backupId}.`
      );
      await fetchAllMigrationTelemetry();
    } catch (err: any) {
      setError(err?.message || "Eroare rețea la verificarea live a backup-ului.");
    }
  };

  const handleVerifyBackup = async () => {
    try {
      setError(null);
      setActionNotice(null);
      const token = await user?.getIdToken();
      const res = await fetch("/api/platform/migration/backup/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          backupType,
          exportGcsUri: backupType === "firestore_gcs_export" ? backupUri : undefined,
          pitrTimestamp: backupType === "firestore_pitr" ? backupPitrTs : undefined,
          notes: backupNotes,
          confirmedRecoverable: backupConfirmed,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json?.error?.message || "Nu s-a putut înregistra verificarea backup-ului.");
        return;
      }
      setActionNotice(`Atestare înregistrată cu ID ${json.data.backupId} (necesită verificare GCP pentru migrare live).`);
      setBackupConfirmed(false);
      await fetchAllMigrationTelemetry();
    } catch (err: any) {
      setError(err?.message || "Eroare rețea la înregistrarea backup-ului.");
    }
  };

  const handleAssignManualReview = async (rec: ManualReviewRecord) => {
    const key = `${rec.collectionName}::${rec.recordId}`;
    const chosenTenant = reviewTenants[key] || rec.candidateTenantIds?.[0] || "ten_brokr_default";
    if (!reviewConfirmed[key]) {
      setError(`Bifați confirmarea pentru atribuirea manuală a înregistrării ${rec.recordId}.`);
      return;
    }

    try {
      setError(null);
      const token = await user?.getIdToken();
      const res = await fetch("/api/platform/migration/manual-review/assign", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          collectionName: rec.collectionName,
          recordId: rec.recordId,
          targetTenantId: chosenTenant,
          decision: "assigned",
          confirmed: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json?.error?.message || "Eroare atribuire manuală.");
        return;
      }
      setActionNotice(`Înregistrarea ${rec.recordId} a fost atribuită tenantului ${chosenTenant} în jurnalul de audit.`);
      await fetchAllMigrationTelemetry();
    } catch (err: any) {
      setError(err?.message || "Eroare atribuire manuală.");
    }
  };

  const handleToggleCutoverMode = async (mode: "tenant_scoped" | "legacy_rollback_standby") => {
    try {
      setError(null);
      const token = await user?.getIdToken();
      const res = await fetch("/api/platform/migration/cutover-mode", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mode }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json?.error?.message || "Nu s-a putut schimba modul de cutover.");
        return;
      }
      setActionNotice(`Mod operațional actualizat: ${json.data.mode}.`);
      await fetchAllMigrationTelemetry();
    } catch (err: any) {
      setError(err?.message || "Eroare actualizare mod cutover.");
    }
  };

  return (
    <CmpPlatformLayout title="Centru Migrare Date CRM & Cutover Tenant">
      <div className="max-w-6xl mx-auto space-y-4 font-sans">
        {/* Safety Header Notice */}
        <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden hover:border-brand-gold/50 transition-all">
          <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-navy/5 border border-brand-navy/10 text-brand-gold flex items-center justify-center shrink-0">
                <Database size={15} />
              </div>
              <h2 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy flex items-center gap-2">
                <span>Migrare Date Interne & Cutover Multi-Tenant</span>
                <span className="text-[12px] sm:text-[10px] font-sans px-2 py-0.5 leading-none rounded bg-brand-gold/15 text-brand-navy border border-brand-gold/30 font-medium">
                  Faza 11 · Super Admin
                </span>
              </h2>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void fetchAllMigrationTelemetry(true)}
                className="h-[44px] sm:h-8 px-3.5 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md text-[13px] sm:text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                <ShieldCheck size={13} className="text-brand-gold" />
                <span>Test Izolat Scriere/Citire</span>
              </button>
              <button
                type="button"
                onClick={() => void fetchAllMigrationTelemetry(false)}
                className="h-[44px] sm:h-8 px-3 bg-white border border-gray-200 rounded-md text-[13px] sm:text-xs font-medium text-gray-700 hover:text-brand-navy hover:bg-gray-50 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCw size={13} className="text-brand-gold" />
                <span>Reîmprospătează</span>
              </button>
            </div>
          </div>
          <div className="p-4 bg-white">
            <p className="text-[13px] sm:text-xs text-gray-600 leading-relaxed max-w-3xl">
              Verifică infrastructura reală GCP/Firestore/GCS, impune existența unui backup recuperabil verificat înaintea oricărei migrări live și oferă control complet pentru rezolvarea manuală a înregistrărilor ambigue. Procesul este strict <strong className="text-brand-navy font-semibold">non-distructiv</strong>.
            </p>
          </div>
        </div>

        {/* Real Infrastructure & Backup Verification Status */}
        {infraStatus && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[13px] sm:text-xs">
            <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden hover:border-brand-gold/50 hover:shadow-md transition-all flex flex-col">
              <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
                <span className="font-semibold text-brand-navy flex items-center gap-2">
                  <Server size={14} className="text-brand-gold" />
                  <span>Firestore Live</span>
                </span>
                <span
                  className={`px-2 py-0.5 leading-none rounded text-[12px] sm:text-[10px] font-medium border ${
                    infraStatus.firestore.status === "verified"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : infraStatus.firestore.status === "permission_denied"
                      ? "bg-rose-50 text-rose-700 border-rose-200"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                  }`}
                >
                  {infraStatus.firestore.status}
                </span>
              </div>
              <div className="p-4 flex-1 bg-white">
                <p className="text-[13px] sm:text-[11px] font-normal text-gray-600 leading-relaxed">{infraStatus.firestore.details}</p>
              </div>
              <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 text-[12px] sm:text-[10px] font-sans tabular-nums font-normal text-gray-500">
                {infraStatus.firebaseProjectId} / {infraStatus.firestoreDatabaseId} ({infraStatus.authMethod || "none"})
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden hover:border-brand-gold/50 hover:shadow-md transition-all flex flex-col">
              <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
                <span className="font-semibold text-brand-navy flex items-center gap-2">
                  <HardDrive size={14} className="text-brand-gold" />
                  <span>Cloud Storage ({infraStatus.cloudStorage.activeBackend})</span>
                </span>
                <span
                  className={`px-2 py-0.5 leading-none rounded text-[12px] sm:text-[10px] font-medium border ${
                    infraStatus.cloudStorage.status === "verified"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : infraStatus.cloudStorage.status === "permission_denied"
                      ? "bg-rose-50 text-rose-700 border-rose-200"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                  }`}
                >
                  {infraStatus.cloudStorage.status}
                </span>
              </div>
              <div className="p-4 flex-1 bg-white">
                <p className="text-[13px] sm:text-[11px] font-normal text-gray-600 leading-relaxed">{infraStatus.cloudStorage.details}</p>
              </div>
              <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 text-[12px] sm:text-[10px] font-sans tabular-nums font-normal text-gray-500">
                Bucket: {infraStatus.storageBucket} · /uploads local: {infraStatus.localUploadsDirFileCount} fișiere
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden hover:border-brand-gold/50 hover:shadow-md transition-all flex flex-col">
              <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
                <span className="font-semibold text-brand-navy flex items-center gap-2">
                  <Lock size={14} className="text-brand-gold" />
                  <span>Poartă Backup & Cutover</span>
                </span>
                <span
                  className={`px-2 py-0.5 leading-none rounded text-[12px] sm:text-[10px] font-medium border ${
                    cutoverReadiness?.liveGcpBackupVerified
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : cutoverReadiness?.backupVerified
                      ? "bg-amber-50 text-amber-800 border-amber-200"
                      : "bg-rose-50 text-rose-700 border-rose-200"
                  }`}
                >
                  {cutoverReadiness?.liveGcpBackupVerified
                    ? "LIVE GCP VERIFICAT"
                    : cutoverReadiness?.backupVerified
                    ? "DOAR ATESTAT LOCAL"
                    : "BACKUP NEVERIFICAT"}
                </span>
              </div>
              <div className="p-4 flex-1 bg-white">
                <p className="text-[13px] sm:text-[11px] font-normal text-gray-600 leading-relaxed">
                  Regulile legacy firestore.rules rămân {cutoverReadiness?.legacyRootRulesStillRequired ? "active (protejate)" : "dezactivate"}.
                </p>
              </div>
              <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 text-[12px] sm:text-[10px] font-sans tabular-nums font-normal text-gray-500">
                Mod activ: {cutoverReadiness?.cutoverMode?.mode || "tenant_scoped"}
              </div>
            </div>
          </div>
        )}

        {/* Action Panel & Settings */}
        <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden hover:border-brand-gold/50 transition-all">
          <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">Configurare Operațiune Migrare</h3>
              <p className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5">
                Selectați tenantul destinație și rulați inspecția preliminară pentru confirmarea integrității relațiilor.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={handleRunDryRun}
                disabled={isRunningDryRun || isExecutingLive}
                className="h-[44px] sm:h-8 px-3 bg-white hover:bg-gray-50 text-gray-700 hover:text-brand-navy border border-gray-200 rounded-md font-medium text-[13px] sm:text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {isRunningDryRun ? <Loader2 size={13} className="animate-spin text-brand-gold" /> : <ShieldCheck size={13} className="text-brand-gold" />}
                <span>Rulează Verificare (Dry-Run)</span>
              </button>

              <button
                type="button"
                onClick={handleExecuteLive}
                disabled={
                  isExecutingLive ||
                  isRunningDryRun ||
                  !latestReport ||
                  latestReport.mode === "live" ||
                  !latestReport.summary.isSafeToMigrate
                }
                className="h-[44px] sm:h-8 px-3.5 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md font-semibold text-[13px] sm:text-xs flex items-center gap-2 shadow-xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                title={
                  !latestReport
                    ? "Rulați mai întâi un Dry-Run!"
                    : !latestReport.summary.isSafeToMigrate
                    ? "Erori detectate la verificare"
                    : "Execută migrarea în baza de date a tenantului"
                }
              >
                {isExecutingLive ? (
                  <Loader2 size={13} className="animate-spin text-brand-gold" />
                ) : (
                  <Play size={13} className="text-brand-gold" />
                )}
                <span>Execută Migrarea în Tenant</span>
              </button>
            </div>
          </div>

          <div className="p-4 bg-white space-y-4">
            {isConfirmingExecute && (
              <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[13px] sm:text-xs">
                <div className="text-amber-900">
                  <strong className="font-semibold block">Confirmare migrare în tenantul inițial:</strong>
                  <span>Datele originale din colecțiile root NU vor fi șterse sau modificate.</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsConfirmingExecute(false)}
                    className="h-[44px] sm:h-8 px-3 border border-gray-200 bg-white text-gray-700 rounded-md font-medium hover:bg-gray-50 cursor-pointer"
                  >
                    Anulează
                  </button>
                  <button
                    type="button"
                    onClick={handleExecuteLive}
                    className="h-[44px] sm:h-8 px-3.5 bg-brand-navy text-white rounded-md font-semibold hover:bg-brand-navy-hover cursor-pointer shadow-xs"
                  >
                    Confirmă și Execută
                  </button>
                </div>
              </div>
            )}

            {actionNotice && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px] sm:text-xs rounded-lg flex items-center gap-2">
                <CheckCircle2 size={15} className="shrink-0" />
                <span>{actionNotice}</span>
              </div>
            )}

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-[13px] sm:text-xs rounded-lg flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Target Tenant Info + Cutover Rollback Controls */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[13px] sm:text-xs">
              <div className="p-3.5 bg-gray-50 border border-gray-200 rounded-lg">
                <span className="text-gray-500 font-semibold block text-[13px] sm:text-[11px]">Tenant Destinație Implicit</span>
                <input
                  type="text"
                  value={targetTenantId}
                  onChange={(e) => setTargetTenantId(e.target.value)}
                  className="font-sans font-normal text-brand-navy text-[13px] sm:text-xs bg-white border border-gray-200 rounded-md px-2.5 h-[44px] sm:h-8 mt-1.5 w-full focus:outline-none focus:border-brand-gold transition-colors"
                />
              </div>

              <div className="p-3.5 bg-gray-50 border border-gray-200 rounded-lg">
                <span className="text-gray-500 font-semibold block text-[13px] sm:text-[11px]">Garanție de Siguranță</span>
                <span className="font-medium text-emerald-700 text-[13px] sm:text-xs flex items-center gap-1.5 mt-1.5">
                  <CheckCircle2 size={14} />
                  <span>Non-distructiv (Fără ștergeri)</span>
                </span>
                <span className="text-gray-500 text-[13px] sm:text-[11px] block mt-1">Colecțiile root rămân 100% conservate</span>
              </div>

              <div className="p-3.5 bg-gray-50 border border-gray-200 rounded-lg space-y-2">
                <span className="text-gray-500 font-semibold block text-[13px] sm:text-[11px]">Comutator Cutover / Rollback</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleToggleCutoverMode("tenant_scoped")}
                    className={`h-[44px] sm:h-8 px-3 rounded-md text-[13px] sm:text-xs font-semibold cursor-pointer transition-colors ${
                      cutoverReadiness?.cutoverMode?.mode !== "legacy_rollback_standby"
                        ? "bg-brand-navy text-white shadow-xs"
                        : "bg-white border border-gray-200 text-gray-700 hover:bg-gray-100"
                    }`}
                  >
                    Tenant-Scoped
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleCutoverMode("legacy_rollback_standby")}
                    className={`h-[44px] sm:h-8 px-3 rounded-md text-[13px] sm:text-xs font-semibold cursor-pointer transition-colors ${
                      cutoverReadiness?.cutoverMode?.mode === "legacy_rollback_standby"
                        ? "bg-amber-600 text-white shadow-xs"
                        : "bg-white border border-gray-200 text-gray-700 hover:bg-gray-100"
                    }`}
                  >
                    Rollback Standby
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Backup Verification Registration Card */}
        <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden hover:border-brand-gold/50 transition-all text-[13px] sm:text-xs">
          <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100">
            <h3 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">Înregistrare & Verificare Backup Recuperabil</h3>
          </div>
          <div className="p-4 bg-white space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-600 mb-1">Tip Backup</label>
                <select
                  value={backupType}
                  onChange={(e) => setBackupType(e.target.value as any)}
                  className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md font-normal focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                >
                  <option value="firestore_gcs_export">Export Firestore în Cloud Storage (gs://)</option>
                  <option value="firestore_pitr">Point-In-Time Recovery (PITR Timestamp)</option>
                </select>
              </div>
              <div>
                <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-600 mb-1">
                  {backupType === "firestore_gcs_export" ? "URI Export GCS" : "Timestamp PITR"}
                </label>
                {backupType === "firestore_gcs_export" ? (
                  <input
                    type="text"
                    value={backupUri}
                    onChange={(e) => setBackupUri(e.target.value)}
                    className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md font-sans font-normal focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                  />
                ) : (
                  <input
                    type="text"
                    placeholder="2026-11-13T12:00:00Z"
                    value={backupPitrTs}
                    onChange={(e) => setBackupPitrTs(e.target.value)}
                    className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md font-sans font-normal focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                  />
                )}
              </div>
              <div>
                <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-600 mb-1">Notițe verificare restaurare</label>
                <input
                  type="text"
                  value={backupNotes}
                  onChange={(e) => setBackupNotes(e.target.value)}
                  placeholder="ex: Export verificat înainte de migrarea live"
                  className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md font-sans font-normal focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                />
              </div>
            </div>
          </div>
          <div className="px-4 py-2.5 bg-gray-50/70 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 font-medium text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={backupConfirmed}
                onChange={(e) => setBackupConfirmed(e.target.checked)}
                className="accent-brand-navy cursor-pointer"
              />
              <span>Confirm existența backup-ului (pentru testare locală; migrarea live necesită verificare directă GCP)</span>
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleVerifyBackup()}
                className="h-[44px] sm:h-8 px-3 bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 hover:text-brand-navy rounded-md font-medium transition-colors cursor-pointer"
              >
                Înregistrează Atestare
              </button>
              <button
                type="button"
                onClick={() => void handleVerifyLiveBackup()}
                className="h-[44px] sm:h-8 px-3.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-md font-semibold transition-colors cursor-pointer shadow-xs"
              >
                Verifică Real în GCP (PITR / Export)
              </button>
            </div>
          </div>
        </div>

        {/* Manual Ownership Resolution Queue */}
        {pendingReviews.length > 0 && (
          <div className="bg-white border border-amber-300 rounded-xl shadow-xs overflow-hidden text-[13px] sm:text-xs">
            <div className="px-4 py-2.5 bg-amber-50/70 border-b border-amber-200">
              <h3 className="font-title text-[13px] sm:text-xs font-semibold text-amber-900 flex items-center gap-2">
                <UserCheck size={15} />
                <span>Coadă Revizie Manuală Proprietate ({pendingReviews.length} înregistrări)</span>
              </h3>
              <p className="text-amber-800/80 text-[13px] sm:text-[11px] mt-0.5">
                Înregistrările fără apartenență sigură sunt excluse automat de la migrarea live până la atribuirea explicită de către Super Admin.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                    <th className="py-3 px-4">Colecție / ID</th>
                    <th className="py-3 px-4">Motiv</th>
                    <th className="py-3 px-4">Tenant Țintă</th>
                    <th className="py-3 px-4">Confirmare</th>
                    <th className="py-3 px-4">Acțiune</th>
                  </tr>
                </thead>
                <VirtualizedTbody
                  items={pendingReviews}
                  colSpan={5}
                  estimateRowHeight={44}
                  getItemKey={(rec) => `${rec.collectionName}::${rec.recordId}`}
                  className="divide-y divide-gray-100"
                  renderRow={(rec, _idx, rowRef) => {
                    const key = `${rec.collectionName}::${rec.recordId}`;
                    return (
                      <tr ref={rowRef} className="hover:bg-gray-50/70 transition-colors">
                        <td className="py-3 px-4 font-sans font-normal">
                          <span className="table-id-badge">{rec.collectionName}/{rec.recordId}</span>
                        </td>
                        <td className="py-3 px-4 font-normal text-gray-600">{rec.reason}</td>
                        <td className="py-3 px-4">
                          <input
                            type="text"
                            value={reviewTenants[key] || rec.candidateTenantIds?.[0] || "ten_brokr_default"}
                            onChange={(e) =>
                              setReviewTenants((prev) => ({ ...prev, [key]: e.target.value }))
                            }
                            className="bg-gray-50 border border-gray-200 rounded-md px-2.5 h-[44px] sm:h-8 font-sans font-normal text-[13px] sm:text-[11px] w-40 focus:outline-none focus:bg-white focus:border-brand-gold"
                          />
                        </td>
                        <td className="py-3 px-4">
                          <label className="flex items-center gap-2 font-medium text-[13px] sm:text-[11px] cursor-pointer text-gray-700">
                            <input
                              type="checkbox"
                              checked={Boolean(reviewConfirmed[key])}
                              onChange={(e) =>
                                setReviewConfirmed((prev) => ({ ...prev, [key]: e.target.checked }))
                              }
                              className="accent-brand-navy cursor-pointer"
                            />
                            <span>Confirm</span>
                          </label>
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => void handleAssignManualReview(rec)}
                            className="h-[44px] sm:h-8 px-3 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md font-semibold text-[13px] sm:text-xs cursor-pointer transition-colors"
                          >
                            Atribuie
                          </button>
                        </td>
                      </tr>
                    );
                  }}
                />
              </table>
            </div>
          </div>
        )}

        {/* Latest Report Diagnostic Breakdown */}
        {latestReport && (
          <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden hover:border-brand-gold/50 transition-all">
            <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`px-2.5 py-1 rounded-md flex items-center justify-center font-semibold text-[12px] sm:text-[10px] border ${
                    latestReport.mode === "live"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-brand-gold/15 text-brand-navy border-brand-gold/30"
                  }`}
                >
                  {latestReport.mode === "live" ? "LIVE" : "TEST"}
                </div>
                <div>
                  <h3 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy flex items-center gap-2">
                    <span>
                      Raport Migrare: {latestReport.mode === "live" ? "Executare Încheiată" : "Verificare Preliminară"}
                    </span>
                    <span className="table-id-badge">{latestReport.id}</span>
                  </h3>
                  <div className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5">
                    Data: {new Date(latestReport.completedAt).toLocaleString("ro-RO")} · Operator:{" "}
                    {latestReport.executedBy}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={`px-2.5 py-1 rounded text-[13px] sm:text-[11px] font-medium border ${
                    latestReport.summary.isSafeToMigrate
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-rose-50 text-rose-700 border-rose-200"
                  }`}
                >
                  {latestReport.summary.isSafeToMigrate
                    ? "Siguranță Validată"
                    : "Erori Identificate"}
                </span>
              </div>
            </div>

            <div className="p-4 bg-white space-y-4">
              {/* Metric Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-[13px] sm:text-xs">
                <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
                  <div className="px-3 py-1.5 bg-gray-50/70 border-b border-gray-100 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                    Total Găsite
                  </div>
                  <div className="p-3 text-[18px] sm:text-lg font-semibold tabular-nums text-brand-navy">
                    {latestReport.summary.totalRecordsFound}
                  </div>
                </div>
                <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
                  <div className="px-3 py-1.5 bg-gray-50/70 border-b border-gray-100 text-[13px] sm:text-[11px] font-semibold text-brand-navy">
                    Valide pentru Migrare
                  </div>
                  <div className="p-3 text-[18px] sm:text-lg font-semibold tabular-nums text-brand-navy">
                    {latestReport.summary.totalValidRecords}
                  </div>
                </div>
                <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
                  <div className="px-3 py-1.5 bg-gray-50/70 border-b border-gray-100 text-[13px] sm:text-[11px] font-semibold text-emerald-700">
                    Migrate în Subcolecții
                  </div>
                  <div className="p-3 text-[18px] sm:text-lg font-semibold tabular-nums text-emerald-700">
                    {latestReport.summary.totalMigrated}
                  </div>
                </div>
                <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
                  <div className="px-3 py-1.5 bg-gray-50/70 border-b border-gray-100 text-[13px] sm:text-[11px] font-semibold text-amber-700">
                    Duplicate Evitate
                  </div>
                  <div className="p-3 text-[18px] sm:text-lg font-semibold tabular-nums text-amber-700">
                    {latestReport.summary.totalSkippedDuplicates}
                  </div>
                </div>
              </div>

              {/* Collection Detail Breakdown */}
              <div className="space-y-2.5">
                <h4 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                  Defalcare pe Colecții CRM
                </h4>

                <div className="border border-gray-200 rounded-xl overflow-x-auto text-[13px] sm:text-xs">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                        <th className="py-3 px-4">Colecție</th>
                        <th className="py-3 px-4">Găsite</th>
                        <th className="py-3 px-4">Valide</th>
                        <th className="py-3 px-4">Migrate</th>
                        <th className="py-3 px-4">Duplicate</th>
                        <th className="py-3 px-4">Erori</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {Object.values(latestReport.collections).map((col) => (
                        <tr key={col.collectionName} className="hover:bg-gray-50/70 transition-colors">
                          <td className="py-3 px-4 font-sans font-semibold text-brand-navy">{col.collectionName}</td>
                          <td className="py-3 px-4 font-normal tabular-nums text-gray-700">{col.totalFound}</td>
                          <td className="py-3 px-4 text-brand-navy font-medium tabular-nums">{col.validRecords}</td>
                          <td className="py-3 px-4 text-emerald-700 font-medium tabular-nums">{col.migrated}</td>
                          <td className="py-3 px-4 text-amber-700 font-medium tabular-nums">{col.skippedDuplicates}</td>
                          <td className="py-3 px-4">
                            {col.failed > 0 ? (
                              <span className="text-rose-600 font-medium tabular-nums">{col.failed}</span>
                            ) : (
                              <span className="text-gray-400 font-normal tabular-nums">0</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {latestReport.warnings.length > 0 && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg space-y-1 text-[13px] sm:text-xs text-amber-800">
                  <span className="font-semibold flex items-center gap-2">
                    <AlertTriangle size={14} />
                    <span>Avertizări Integritate Relațională ({latestReport.warnings.length}):</span>
                  </span>
                  <ul className="list-disc pl-5 space-y-1 text-[13px] sm:text-[11px]">
                    {latestReport.warnings.map((w, idx) => (
                      <li key={`warn-${idx}`}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Inventory & Checkpoints Overview */}
        {inventory.length > 0 && (
          <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden text-[13px] sm:text-xs">
            <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100">
              <h3 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                Inventar Colecții Legacy & Status Refactorizare Servicii CRM
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                    <th className="py-3 px-4">Colecție Sursă</th>
                    <th className="py-3 px-4">Destinație Tenant</th>
                    <th className="py-3 px-4">Documente Live</th>
                    <th className="py-3 px-4">Checkpoints</th>
                  </tr>
                </thead>
                <VirtualizedTbody
                  items={inventory}
                  colSpan={4}
                  estimateRowHeight={40}
                  getItemKey={(item) => item.collectionName}
                  className="divide-y divide-gray-100"
                  renderRow={(item, _idx, rowRef) => (
                    <tr ref={rowRef} className="hover:bg-gray-50/70 transition-colors">
                      <td className="py-3 px-4 font-sans font-semibold text-brand-navy">{item.currentLocation}</td>
                      <td className="py-3 px-4 font-sans font-normal text-gray-600">{item.expectedDestination}</td>
                      <td className="py-3 px-4">
                        {item.recordCount !== null ? (
                          <span className="font-normal tabular-nums text-brand-navy">{item.recordCount}</span>
                        ) : (
                          <span className="font-normal text-amber-700">Necesită credențiale server GCP</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-normal tabular-nums text-gray-500">
                        {checkpoints.length > 0 ? `${checkpoints.length} salvate` : "0"}
                      </td>
                    </tr>
                  )}
                />
              </table>
            </div>
          </div>
        )}

        {/* Historical Runs */}
        {reports.length > 1 && (
          <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
            <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100">
              <h3 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                Istoric Rulări Migrare
              </h3>
            </div>
            <VirtualizedStack
              items={reports}
              getItemKey={(rep) => rep.id}
              estimateItemHeight={44}
              overscanRatio={0.5}
              className="divide-y divide-gray-100 text-[13px] sm:text-xs"
              renderItem={(rep, _idx, itemRef) => (
                <div
                  ref={itemRef}
                  onClick={() => setLatestReport(rep)}
                  className="py-3 px-4 flex items-center justify-between cursor-pointer hover:bg-gray-50/70 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`px-2 py-0.5 leading-none rounded text-[12px] sm:text-[10px] font-medium border ${
                        rep.mode === "live"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-brand-gold/15 text-brand-navy border-brand-gold/30"
                      }`}
                    >
                      {rep.mode.toUpperCase()}
                    </span>
                    <span className="table-id-badge">{rep.id}</span>
                    <span className="text-gray-400 font-normal text-[13px] sm:text-[11px] tabular-nums">
                      {new Date(rep.completedAt).toLocaleString("ro-RO")}
                    </span>
                  </div>

                  <div className="flex items-center gap-4 text-gray-500 font-normal text-[13px] sm:text-[11px] tabular-nums">
                    <span>Total găsite: {rep.summary.totalRecordsFound}</span>
                    <span>Migrate: {rep.summary.totalMigrated}</span>
                    <ArrowRight size={13} className="text-brand-gold" />
                  </div>
                </div>
              )}
            />
          </div>
        )}
      </div>
    </CmpPlatformLayout>
  );
};
