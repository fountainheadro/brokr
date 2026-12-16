import React, { useState, useRef, useCallback } from "react";
import { toast } from "react-hot-toast";
import {
  leadsService,
  type Lead,
  type LeadStatus,
  getLeadRole,
  isPropertyRecord,
  isClientLeadRecord,
  isCerereRecord,
  getLeadPipelineStatus,
  buildCererePayloadFromLead,
} from "../services/leadsService";
import { isSummaryLeadRecord, needsCanonicalHydration } from "../core/crm/svc_lead-projection";
import { automationSettingsService } from "../services/automationSettingsService";
import { publishPublicShareSnapshot } from "../services/publicShareService";
import { getPublicShareUrl } from "../utils/shareUtils";
import { copyTextToClipboard } from "../utils/clipboardUtils";
import { getActiveCrmTenantId } from "../core/crm/svc_crm-client";
import {
  type BasicDetailsDraft,
  buildBasicDetailsUpdateBundle,
  buildCrmFieldUpdateBundle,
} from "../utils/homeLeadPatchUtils";

export interface UseHomeLeadMutationsParams {
  leads: Lead[];
  selectedLead: Lead | null;
  setLeads: (updater: React.SetStateAction<Lead[]>) => void;
  setLiveLeads: React.Dispatch<React.SetStateAction<Lead[]>>;
  setSelectedLead: React.Dispatch<React.SetStateAction<Lead | null>>;
  lastOptimisticUpdateRef: React.MutableRefObject<{ id: string; time: number } | null>;
  tenant: any;
  platformRootDomain?: string;
}

export function useHomeLeadMutations(params: UseHomeLeadMutationsParams) {
  const {
    leads,
    selectedLead,
    setLeads,
    setLiveLeads,
    setSelectedLead,
    lastOptimisticUpdateRef,
    tenant,
    platformRootDomain,
  } = params;

  const [copiedShareId, setCopiedShareId] = useState<string | null>(null);
  const convertingLeadIdsRef = useRef<Set<string>>(new Set());

  const leadsRef = useRef(leads);
  leadsRef.current = leads;
  const selectedLeadRef = useRef(selectedLead);
  selectedLeadRef.current = selectedLead;

  const handleCopyShareLink = useCallback(
    async (leadOrId: Lead | string) => {
      if (typeof leadOrId !== "string") {
        const targetTenantId =
          (leadOrId as any)?.tenantId || tenant?.id || getActiveCrmTenantId();
        if (needsCanonicalHydration(leadOrId) && leadOrId.id) {
          void leadsService.getLead(leadOrId.id).then((canonical) => {
            if (canonical) {
              void publishPublicShareSnapshot(canonical, { tenantId: targetTenantId, force: true });
            }
          });
        } else {
          void publishPublicShareSnapshot(leadOrId, { tenantId: targetTenantId, force: true });
        }
      }
      const targetId =
        typeof leadOrId === "string" ? leadOrId : leadOrId.id || leadOrId.propertyId || "";
      const url = getPublicShareUrl(leadOrId, {
        agencySubdomain: tenant?.subdomain,
        rootDomain: platformRootDomain,
      });
      const copiedOk = await copyTextToClipboard(url);
      if (copiedOk) {
        setCopiedShareId(targetId);
        setTimeout(() => setCopiedShareId(null), 3000);
        toast.success("Linkul public fără autentificare a fost copiat!");
      } else {
        toast.error("Vă rugăm să copiați linkul manual.");
      }
    },
    [tenant?.id, tenant?.subdomain, platformRootDomain]
  );

  const handleUpdate = useCallback(
    async (leadId: string, path: string, val: any) => {
      lastOptimisticUpdateRef.current = { id: leadId, time: Date.now() };

      const currentSelected = selectedLeadRef.current;
      const baseLeadSnapshot =
        (currentSelected?.id === leadId
          ? currentSelected
          : leadsRef.current.find((l) => l.id === leadId)) || null;

      const titleRule = automationSettingsService.getCachedTitleRule(tenant?.id);
      const { applyOptimistic, atomicPatch } = buildCrmFieldUpdateBundle({
        path,
        val,
        baseLeadSnapshot,
        titleRule,
      });

      if (path.startsWith("crmData.")) {
        setSelectedLead((prev) => (prev?.id === leadId ? applyOptimistic(prev) : prev));
        setLeads((prev) => prev.map((l) => (l.id === leadId ? applyOptimistic(l) : l)));
      }

      try {
        const persisted = await leadsService.updateLeadData(leadId, atomicPatch as Partial<Lead>);
        if (persisted) {
          await publishPublicShareSnapshot(
            { ...persisted, isSummary: false },
            { tenantId: (persisted as any)?.tenantId || tenant?.id, force: true }
          );
        }
      } catch (e) {
        console.error("[Home] Firestore write failed:", e);
      }
    },
    [tenant?.id, setSelectedLead, setLeads, lastOptimisticUpdateRef]
  );

  const handleSaveDetails = useCallback(
    async (draft: BasicDetailsDraft): Promise<{ saved: boolean; finalTitle?: string }> => {
      const currentSelected = selectedLeadRef.current;
      if (!currentSelected?.id) return { saved: false };

      try {
        const titleRule = automationSettingsService.getCachedTitleRule(tenant?.id);
        const {
          updatePayload,
          updatedExtractedData,
          effectiveFinalTitle,
          resolvedFinalDescription,
        } = buildBasicDetailsUpdateBundle({
          lead: currentSelected,
          draft,
          titleRule,
        });

        const persisted = await leadsService.updateLeadData(currentSelected.id, updatePayload);
        const mergedLead = {
          ...currentSelected,
          ...updatePayload,
          ...(persisted || {}),
          ...(persisted?.propertyId ? { propertyId: persisted.propertyId } : {}),
          ...(persisted?.updatedAt ? { updatedAt: persisted.updatedAt } : {}),
          isSummary: false,
        };

        await publishPublicShareSnapshot(mergedLead, {
          tenantId: (persisted as any)?.tenantId || tenant?.id,
          force: true,
        });

        setSelectedLead((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            ownerName: draft.name,
            ownerPhone: draft.phone,
            propertyId: persisted?.propertyId || draft.propertyId,
            title: persisted?.title || effectiveFinalTitle || draft.title,
            zone: draft.zone,
            price: draft.price,
            transactionType: draft.transactionType,
            categoria: draft.categoria,
            ...(resolvedFinalDescription !== null ? { requirements: resolvedFinalDescription } : {}),
            ...(updatePayload.criteriiFormular
              ? { criteriiFormular: updatePayload.criteriiFormular }
              : {}),
            ...(persisted?.extractedData
              ? { extractedData: persisted.extractedData }
              : updatedExtractedData
                ? { extractedData: updatedExtractedData }
                : {}),
          };
        });

        setLeads((prev) =>
          prev.map((l) => {
            if (l.id === currentSelected.id) {
              return {
                ...l,
                ownerName: draft.name,
                ownerPhone: draft.phone,
                propertyId: persisted?.propertyId || draft.propertyId,
                title: persisted?.title || effectiveFinalTitle || draft.title,
                zone: draft.zone,
                price: draft.price,
                transactionType: draft.transactionType,
                categoria: draft.categoria,
                ...(resolvedFinalDescription !== null
                  ? { requirements: resolvedFinalDescription }
                  : {}),
                ...(updatedExtractedData ? { extractedData: updatedExtractedData } : {}),
              };
            }
            return l;
          })
        );

        return { saved: true, finalTitle: persisted?.title || effectiveFinalTitle || draft.title };
      } catch (error) {
        console.error("Failed to save lead details:", error);
        return { saved: false };
      }
    },
    [tenant?.id, setSelectedLead, setLeads]
  );

  const updateStatus = useCallback(
    async (leadId: string, newStatus: LeadStatus) => {
      try {
        const currentSelected = selectedLeadRef.current;
        const prevRecord =
          (currentSelected?.id === leadId ? currentSelected : undefined) ||
          leadsRef.current.find((l) => l.id === leadId);
        const prevPipelineStatus = prevRecord ? getLeadPipelineStatus(prevRecord) : undefined;
        const shouldConvertLeadToCerere =
          Boolean(prevRecord) &&
          isClientLeadRecord(prevRecord) &&
          getLeadRole(prevRecord) !== "Proprietar" &&
          newStatus === "Convertit" &&
          prevPipelineStatus !== "Convertit";

        lastOptimisticUpdateRef.current = { id: leadId, time: Date.now() };
        const nextDeletedAt = newStatus === "Sterse" ? new Date().toISOString() : null;

        setSelectedLead((prev) =>
          prev && prev.id === leadId
            ? { ...prev, status: newStatus, deletedAt: nextDeletedAt }
            : prev
        );
        if (newStatus === "Sterse") {
          setLeads((prev) => prev.filter((l) => l.id !== leadId));
        } else {
          setLeads((prev) =>
            prev.map((l) =>
              l.id === leadId ? { ...l, status: newStatus, deletedAt: null } : l
            )
          );
        }
        const persisted = await leadsService.updateLeadStatus(leadId, newStatus);

        if (newStatus !== "Sterse") {
          const restoredRecord: Lead | null = persisted
            ? { ...persisted, status: newStatus, deletedAt: null }
            : prevRecord
              ? { ...prevRecord, status: newStatus, deletedAt: null }
              : null;
          if (restoredRecord?.id) {
            setLiveLeads((prev) => {
              const exists = prev.some((item) => item.id === restoredRecord.id);
              if (exists) {
                return prev.map((item) =>
                  item.id === restoredRecord.id ? { ...item, ...restoredRecord } : item
                );
              }
              return [restoredRecord, ...prev];
            });
          }
        }

        const effectiveRecord = persisted || prevRecord;
        if (effectiveRecord && isPropertyRecord({ ...effectiveRecord, status: newStatus })) {
          void publishPublicShareSnapshot(
            { ...effectiveRecord, status: newStatus, deletedAt: null, isSummary: false },
            {
              tenantId: (effectiveRecord as any)?.tenantId || tenant?.id || getActiveCrmTenantId(),
              force: true,
            }
          );
        }

        if (shouldConvertLeadToCerere && prevRecord) {
          const alreadyHasActiveCerere = leadsRef.current.some(
            (item) =>
              isCerereRecord(item) &&
              (item.sourceLeadId === leadId ||
                (prevRecord.convertedCerereId && item.id === prevRecord.convertedCerereId))
          );

          if (!alreadyHasActiveCerere && !convertingLeadIdsRef.current.has(leadId)) {
            convertingLeadIdsRef.current.add(leadId);
            try {
              const canonicalLead = isSummaryLeadRecord(prevRecord)
                ? (await leadsService.getLead(leadId)) || prevRecord
                : prevRecord;
              const cererePayload = buildCererePayloadFromLead(canonicalLead);
              const createdCerere = await leadsService.addLead(cererePayload);

              if (createdCerere) {
                setLiveLeads((prev) =>
                  prev.some((item) => item.id === createdCerere.id)
                    ? prev
                    : [createdCerere, ...prev]
                );
                if (createdCerere.id) {
                  try {
                    await leadsService.updateLeadData(leadId, {
                      convertedCerereId: createdCerere.id,
                    });
                    setSelectedLead((prev) =>
                      prev && prev.id === leadId
                        ? { ...prev, convertedCerereId: createdCerere.id }
                        : prev
                    );
                    setLeads((prev) =>
                      prev.map((l) =>
                        l.id === leadId ? { ...l, convertedCerereId: createdCerere.id } : l
                      )
                    );
                  } catch {
                    // Best-effort back-reference on source lead
                  }
                }
                toast.success(
                  createdCerere.propertyId
                    ? `Lead convertit! Cererea #${createdCerere.propertyId} a fost creată cu status Noi.`
                    : "Lead convertit! Cererea a fost creată cu status Noi."
                );
              }
            } catch (convertErr) {
              console.error("Failed to create Cerere from converted lead:", convertErr);
              toast.error("Lead-ul a fost convertit, dar crearea cererii a eșuat.");
            } finally {
              convertingLeadIdsRef.current.delete(leadId);
            }
          }
        }
      } catch (error) {
        console.error("Failed to update status:", error);
        toast.error("Eroare la actualizarea etapei.");
      }
    },
    [tenant?.id, setSelectedLead, setLeads, setLiveLeads, lastOptimisticUpdateRef]
  );

  const handleDeleteRecordById = useCallback(
    async (leadId: string) => {
      try {
        await leadsService.deleteLead(leadId);
        setLeads((prev) => prev.filter((l) => l.id !== leadId));
      } catch (e) {
        console.error("Failed to delete lead:", e);
        throw e;
      }
    },
    [setLeads]
  );

  const handleOptimisticLeadPatch = useCallback(
    (leadId: string, updatedData: Partial<Lead>) => {
      if (leadId) {
        lastOptimisticUpdateRef.current = { id: leadId, time: Date.now() };
      }
      setSelectedLead((prev) => (prev && prev.id === leadId ? { ...prev, ...updatedData } : prev));
      setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, ...updatedData } : l)));
    },
    [setSelectedLead, setLeads, lastOptimisticUpdateRef]
  );

  return {
    copiedShareId,
    handleCopyShareLink,
    handleUpdate,
    handleSaveDetails,
    updateStatus,
    handleDeleteRecordById,
    handleOptimisticLeadPatch,
  };
}
