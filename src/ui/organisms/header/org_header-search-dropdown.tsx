import React from "react";
import {
  Building2,
  ClipboardList,
  Clock,
  Compass,
  CornerDownLeft,
  FileText,
  Inbox,
  Loader2,
  Search,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import {
  type Lead,
  getLeadRole,
  getPropertyStage,
  getRecordTransactionSection,
} from "../../../services/leadsService";
import type { Contact } from "../../../services/contactsService";
import type { StaffMember } from "../../../services/staffService";
import type { DocumentItem } from "../../../services/documentService";
import type { Activity } from "../../../services/activityService";
import { resolveContactDisplayCode, resolveStaffDisplayCode } from "../../../utils/entityIdFormat";
import type { RecentSearchEntry } from "../../../utils/recentSearchUtils";
import {
  MolSearchResultRow,
  MolSearchResultSection,
} from "../../molecules/common/mol_search-result-group";

export interface OrgHeaderSearchDropdownProps {
  localQuery: string;
  isSearchingLeads: boolean;
  totalResults: number;
  matchingRecentSearches: RecentSearchEntry[];
  matchedProperties: Lead[];
  matchedLeads: Lead[];
  matchedCereri: Lead[];
  matchedContacts: Contact[];
  matchedPersonal: StaffMember[];
  matchedDocuments: DocumentItem[];
  matchedActivities: Activity[];
  onClose: () => void;
  onCommitFreeText: (rawText: string) => void;
  onClearRecents: () => void;
  onRemoveRecent: (entryId: string) => void;
  onSelectRecent: (entry: RecentSearchEntry) => void;
  onSelectProperty: (lead: Lead, kindOverride?: "property" | "lead" | "cerere") => void;
  onSelectContact: (contact: Contact) => void;
  onSelectPersonal: (member: StaffMember) => void;
  onSelectDocument: (doc: DocumentItem) => void;
  onSelectActivity: (activity: Activity) => void;
}

const getRecentKindLabel = (kind: RecentSearchEntry["kind"]): string => {
  switch (kind) {
    case "lead":
      return "Lead";
    case "cerere":
      return "Cerere";
    case "property":
      return "Proprietate";
    case "contact":
      return "Contact";
    case "personal":
      return "Personal";
    case "document":
      return "Document";
    case "activity":
      return "Activitate";
    default:
      return "Căutare";
  }
};

export const OrgHeaderSearchDropdown: React.FC<OrgHeaderSearchDropdownProps> = React.memo(
  ({
    localQuery,
    isSearchingLeads,
    totalResults,
    matchingRecentSearches,
    matchedProperties,
    matchedLeads,
    matchedCereri,
    matchedContacts,
    matchedPersonal,
    matchedDocuments,
    matchedActivities,
    onClose,
    onCommitFreeText,
    onClearRecents,
    onRemoveRecent,
    onSelectRecent,
    onSelectProperty,
    onSelectContact,
    onSelectPersonal,
    onSelectDocument,
    onSelectActivity,
  }) => {
    const trimmedQuery = localQuery.trim();

    return (
      <div className="absolute left-0 right-0 top-full mt-0 bg-white border border-gray-200 border-t-0 shadow-2xl z-50 max-h-[480px] overflow-y-auto divide-y divide-gray-100">
        {matchingRecentSearches.length > 0 && (
          <MolSearchResultSection
            headerClassName="bg-gray-50/90 text-gray-500 border-gray-100"
            icon={<Clock size={12} className="text-gray-400" />}
            title="Căutate recent"
            rightAction={
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClearRecents();
                }}
                className="text-[10px] font-medium normal-case tracking-normal text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                Șterge
              </button>
            }
          >
            {matchingRecentSearches.map((entry) => (
              <MolSearchResultRow
                key={entry.id}
                onClick={() => onSelectRecent(entry)}
                rowHoverClassName="hover:bg-gray-50/80 group"
                iconBoxClassName="bg-gray-100/80 border-gray-200 text-gray-500"
                icon={<Clock size={13} />}
                title={entry.label}
                codeBadge={entry.badge}
                subtitle={entry.subtitle ? <span>{entry.subtitle}</span> : undefined}
                trailing={
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] font-normal px-2 py-0.5 rounded border border-gray-200 bg-gray-50 text-gray-600">
                      {getRecentKindLabel(entry.kind)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveRecent(entry.id);
                      }}
                      className="p-1 text-gray-300 hover:text-gray-600 rounded opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                      title="Elimină din căutări recente"
                    >
                      <X size={12} />
                    </button>
                  </div>
                }
              />
            ))}
          </MolSearchResultSection>
        )}

        {trimmedQuery.length > 0 &&
          (totalResults === 0 ? (
            isSearchingLeads ? (
              <div className="py-6 px-4 text-center flex items-center justify-center gap-2 text-xs text-gray-500">
                <Loader2 size={14} className="animate-spin text-gray-400" />
                <span>Se caută în baza de date...</span>
              </div>
            ) : (
              <div className="py-6 px-4 text-center space-y-2">
                <div className="text-xs text-gray-500">
                  {trimmedQuery.length < 2 ? (
                    <>Introduceți cel puțin 2 caractere pentru căutare.</>
                  ) : (
                    <>
                      Niciun rezultat găsit pentru{" "}
                      <span className="font-semibold text-gray-800">"{localQuery}"</span>
                    </>
                  )}
                </div>
                {trimmedQuery.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => {
                      onCommitFreeText(localQuery);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#051D35] bg-gray-100 hover:bg-gray-200 px-3 py-1 rounded-md cursor-pointer transition-colors"
                  >
                    <CornerDownLeft size={11} />
                    <span>Salvează căutarea „{trimmedQuery}”</span>
                  </button>
                )}
              </div>
            )
          ) : (
            <>
              {matchedProperties.length > 0 && (
                <MolSearchResultSection
                  headerClassName="bg-gray-50/90 text-gray-500 border-gray-100"
                  icon={<Building2 size={12} className="text-gray-400" />}
                  title={`Proprietati (${matchedProperties.length})`}
                >
                  {matchedProperties.map((lead) => (
                    <MolSearchResultRow
                      key={lead.id}
                      onClick={() => onSelectProperty(lead)}
                      rowHoverClassName="hover:bg-gray-50/80"
                      iconBoxClassName="bg-[#BE9662]/10 border-[#BE9662]/20 text-[#BE9662]"
                      icon={<Building2 size={14} />}
                      title={lead.title || "Proprietate fără titlu"}
                      codeBadge={lead.propertyId ? `#${lead.propertyId}` : undefined}
                      subtitle={
                        <>
                          <span>{lead.zone || "Zonă nespecificată"}</span>
                          <span>•</span>
                          <span className="font-sans tabular-nums font-normal text-gray-700">
                            {lead.price}
                          </span>
                        </>
                      }
                      trailing={
                        <span className="text-[10px] font-normal px-2 py-1 rounded border border-gray-200 bg-gray-50 text-gray-600 shrink-0">
                          {getPropertyStage(lead)}
                        </span>
                      }
                    />
                  ))}
                </MolSearchResultSection>
              )}

              {matchedLeads.length > 0 && (
                <MolSearchResultSection
                  headerClassName="bg-emerald-50/50 text-emerald-800 border-emerald-100/60"
                  icon={<Inbox size={12} className="text-emerald-600" />}
                  title={`Lead-uri (${matchedLeads.length})`}
                >
                  {matchedLeads.map((lead) => (
                    <MolSearchResultRow
                      key={lead.id}
                      onClick={() => onSelectProperty(lead, "lead")}
                      rowHoverClassName="hover:bg-emerald-50/30"
                      iconBoxClassName="bg-emerald-100/60 border-emerald-200 text-emerald-700"
                      icon={<Inbox size={14} />}
                      title={lead.title || "Lead fără titlu"}
                      codeBadge={lead.propertyId ? `#${lead.propertyId}` : undefined}
                      codeBadgeClassName="bg-emerald-100 text-emerald-800 border-emerald-200"
                      subtitle={
                        <>
                          <span>{lead.zone || "Zonă nespecificată"}</span>
                          <span>•</span>
                          <span>{lead.price}</span>
                        </>
                      }
                      trailing={
                        <span className="text-[10px] font-normal px-2 py-1 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 shrink-0">
                          {getRecordTransactionSection(lead) === "Inchiriere" ? "Închirieri" : "Vânzări"}
                          {getLeadRole(lead) === "Proprietar" ? " · Proprietar" : ""}
                        </span>
                      }
                    />
                  ))}
                </MolSearchResultSection>
              )}

              {matchedCereri.length > 0 && (
                <MolSearchResultSection
                  headerClassName="bg-emerald-50/50 text-emerald-800 border-emerald-100/60"
                  icon={<ClipboardList size={12} className="text-emerald-600" />}
                  title={`Cereri (${matchedCereri.length})`}
                >
                  {matchedCereri.map((cerere) => (
                    <MolSearchResultRow
                      key={cerere.id}
                      onClick={() => onSelectProperty(cerere, "cerere")}
                      rowHoverClassName="hover:bg-emerald-50/30"
                      iconBoxClassName="bg-emerald-100/60 border-emerald-200 text-emerald-700"
                      icon={<ClipboardList size={14} />}
                      title={cerere.title || "Cerere fără titlu"}
                      codeBadge={cerere.propertyId ? `#${cerere.propertyId}` : undefined}
                      codeBadgeClassName="bg-emerald-100 text-emerald-800 border-emerald-200"
                      subtitle={
                        <>
                          <span>{cerere.zone || "Zonă nespecificată"}</span>
                          <span>•</span>
                          <span>{cerere.price}</span>
                        </>
                      }
                      trailing={
                        <span className="text-[10px] font-normal px-2 py-1 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 shrink-0">
                          {getRecordTransactionSection(cerere) === "Inchiriere" ? "Închirieri" : "Vânzări"}
                        </span>
                      }
                    />
                  ))}
                </MolSearchResultSection>
              )}

              {matchedContacts.length > 0 && (
                <MolSearchResultSection
                  headerClassName="bg-emerald-50/40 text-emerald-800 border-emerald-100/60"
                  icon={<Users size={12} className="text-emerald-600" />}
                  title={`Contacte (${matchedContacts.length})`}
                >
                  {matchedContacts.map((contact, idx) => {
                    const contactCode = resolveContactDisplayCode(contact.contactId);
                    return (
                      <MolSearchResultRow
                        key={contact.id || idx}
                        onClick={() => onSelectContact(contact)}
                        rowHoverClassName="hover:bg-emerald-50/30"
                        iconBoxClassName="bg-emerald-50 border-emerald-100 text-emerald-600"
                        icon={<Users size={14} />}
                        title={`${contact.firstName} ${contact.lastName}`}
                        codeBadge={contactCode ? `#${contactCode}` : undefined}
                        codeBadgeClassName="bg-emerald-100 text-emerald-800 border-emerald-200"
                        subtitle={<span className="font-sans tabular-nums">{contact.phone}</span>}
                        trailing={
                          <span className="text-[10px] font-normal px-2 py-1 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 shrink-0">
                            {contact.type}
                          </span>
                        }
                      />
                    );
                  })}
                </MolSearchResultSection>
              )}

              {matchedPersonal.length > 0 && (
                <MolSearchResultSection
                  headerClassName="bg-[#BE9662]/10 text-[#051D35] border-[#BE9662]/20"
                  icon={<UserCheck size={12} className="text-[#BE9662]" />}
                  title={`Personal & Echipă (${matchedPersonal.length})`}
                >
                  {matchedPersonal.map((member, idx) => {
                    const staffCode = resolveStaffDisplayCode(member.staffId, member.personalId);
                    return (
                      <MolSearchResultRow
                        key={member.id || idx}
                        onClick={() => onSelectPersonal(member)}
                        rowHoverClassName="hover:bg-[#BE9662]/5"
                        iconBoxClassName="bg-[#BE9662]/15 border-[#BE9662]/30 text-[#BE9662]"
                        icon={<UserCheck size={14} />}
                        title={member.name}
                        codeBadge={staffCode ? `#${staffCode}` : undefined}
                        codeBadgeClassName="bg-[#BE9662]/15 text-[#051D35] border-[#BE9662]/30"
                        subtitle={
                          <>
                            <span className="font-normal text-gray-700">{member.role}</span>
                            <span>•</span>
                            <span className="font-sans tabular-nums">{member.phone}</span>
                          </>
                        }
                        trailing={
                          <span className="text-[10px] font-normal px-2 py-1 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 shrink-0">
                            {member.status}
                          </span>
                        }
                      />
                    );
                  })}
                </MolSearchResultSection>
              )}

              {matchedDocuments.length > 0 && (
                <MolSearchResultSection
                  headerClassName="bg-blue-50/50 text-blue-800 border-blue-100/60"
                  icon={<FileText size={12} className="text-blue-600" />}
                  title={`Documente (${matchedDocuments.length})`}
                >
                  {matchedDocuments.map((doc, idx) => (
                    <MolSearchResultRow
                      key={doc.id || idx}
                      onClick={() => onSelectDocument(doc)}
                      rowHoverClassName="hover:bg-blue-50/30"
                      iconBoxClassName="bg-blue-100/60 border-blue-200 text-blue-700"
                      icon={<FileText size={14} />}
                      title={doc.title}
                      codeBadge={doc.documentId ? `#${doc.documentId}` : undefined}
                      codeBadgeClassName="bg-blue-100 text-blue-800 border-blue-200"
                      subtitle={
                        <>
                          <span className="font-normal text-gray-700">{doc.type}</span>
                          {doc.propertyId && (
                            <>
                              <span>•</span>
                              <span>Proprietate: #{doc.propertyId}</span>
                            </>
                          )}
                        </>
                      }
                      trailing={
                        <span className="text-[10px] font-normal px-2 py-1 rounded border border-blue-200 bg-blue-50 text-blue-700 shrink-0">
                          Document
                        </span>
                      }
                    />
                  ))}
                </MolSearchResultSection>
              )}

              {matchedActivities.length > 0 && (
                <MolSearchResultSection
                  headerClassName="bg-[#051D35]/5 text-[#051D35] border-gray-100"
                  icon={<Compass size={12} className="text-[#BE9662]" />}
                  title={`Activități (${matchedActivities.length})`}
                >
                  {matchedActivities.map((act, idx) => {
                    const displayId = act.activityId || (act as any).tourId;
                    return (
                      <MolSearchResultRow
                        key={act.id || idx}
                        onClick={() => onSelectActivity(act)}
                        rowHoverClassName="hover:bg-[#051D35]/5"
                        iconBoxClassName="bg-[#BE9662]/15 border-[#BE9662]/30 text-[#BE9662]"
                        icon={<Compass size={14} />}
                        title={act.clientName}
                        codeBadge={displayId ? `#${displayId}` : undefined}
                        codeBadgeClassName="bg-[#BE9662]/15 text-[#051D35] border-[#BE9662]/30"
                        subtitle={
                          <>
                            <span>
                              {act.date} {act.hour}
                            </span>
                            {act.propertyId && (
                              <>
                                <span>•</span>
                                <span>Prop: #{act.propertyId}</span>
                              </>
                            )}
                          </>
                        }
                        trailing={
                          <span className="text-[10px] font-normal px-2 py-1 rounded border border-[#BE9662]/30 bg-[#BE9662]/10 text-[#051D35] shrink-0">
                            {act.type || "Activitate"}
                          </span>
                        }
                      />
                    );
                  })}
                </MolSearchResultSection>
              )}

              {trimmedQuery.length >= 2 && (
                <div
                  onClick={() => {
                    onCommitFreeText(localQuery);
                    onClose();
                  }}
                  className="px-4 py-2 bg-gray-50/70 hover:bg-gray-100/80 transition-colors cursor-pointer flex items-center justify-between gap-2 text-[11px] text-[#051D35]"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Search size={12} className="text-[#BE9662] shrink-0" />
                    <span className="truncate">
                      Caută text liber:{" "}
                      <strong className="font-semibold">„{trimmedQuery}”</strong>
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-gray-400 shrink-0">
                    <CornerDownLeft size={10} />
                    Enter
                  </span>
                </div>
              )}
            </>
          ))}
      </div>
    );
  }
);

OrgHeaderSearchDropdown.displayName = "OrgHeaderSearchDropdown";
