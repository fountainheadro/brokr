import React, { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "react-hot-toast";
import { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import {
  Lead,
  getLeadRole,
  getRecordTransactionSection,
} from "../services/leadsService";
import { CriteriaDetailSections } from "./CriteriaDetailSections";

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
  onBack: () => void;
  onUpdateLead: (updatedData: Partial<Lead>) => void;
  onContactClick: (contact: Contact) => void;
  onSelectProperty?: (property: Lead) => void;
  onAddContactClick: () => void;
  onDeleteLead?: (leadId: string) => Promise<void>;
}

export const LeadDetailPage: React.FC<LeadDetailPageProps> = ({
  lead,
  contacts,
  allContacts,
  staffMembers = [],
  allProperties = [],
  onBack,
  onUpdateLead,
  onContactClick,
  onSelectProperty,
  onDeleteLead,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const leadRole = getLeadRole(lead);
  const isPropertyLead = leadRole === "Proprietar";
  const txSection = getRecordTransactionSection(lead);
  const criteriaRole: "Chirias" | "Cumparator" =
    txSection === "Inchiriere" ? "Chirias" : "Cumparator";

  useEffect(() => {
    setConfirmDelete(false);
  }, [lead.id]);

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50 custom-scrollbar">
      <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-4 text-xs">
        <CriteriaDetailSections
          lead={lead}
          role={criteriaRole}
          mode="lead"
          detailVariant={isPropertyLead ? "ownerLead" : "client"}
          isClientLeadLayout={!isPropertyLead}
          showAdditionalSections
          onUpdateLead={onUpdateLead}
          contacts={allContacts || contacts}
          staffMembers={staffMembers}
          properties={allProperties}
          onContactClick={onContactClick}
          onSelectProperty={onSelectProperty}
        />

        {/* Footer Actions */}
        {onDeleteLead && lead.id && (
          <div className="px-4 py-3 bg-white border border-gray-200 rounded-xl flex flex-wrap items-center justify-end gap-2 shadow-2xs">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="h-8 px-3 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs"
              >
                <Trash2 size={12} />
                <span>Șterge</span>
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
                      toast.success("Înregistrare ștearsă!");
                      onBack();
                    } finally {
                      setDeleting(false);
                    }
                  }}
                  className="h-8 px-3 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  {deleting ? "Se șterge..." : "Confirmă ștergerea"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="h-8 px-3 rounded-md border border-gray-200 bg-white text-gray-600 text-xs font-semibold hover:bg-gray-50 cursor-pointer"
                >
                  Anulează
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
