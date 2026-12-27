import React from "react";
import {
  Building2,
  Calendar,
  ClipboardList,
  Clock,
  Compass,
  CornerDownLeft,
  FileSignature,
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
import {
  getContractSigningProgress,
  type ContractTemplate,
  type GeneratedContract,
} from "../../../types/contracts";
import { resolveContactDisplayCode, resolveStaffDisplayCode } from "../../../utils/entityIdFormat";
import {
  getContactTypeDisplayLabel,
  getRoleTagClasses,
  resolveContactTransactionSection,
  resolveEffectiveContactType,
} from "../../../utils/leadPresentationUtils";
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
  matchedGeneratedContracts: GeneratedContract[];
  matchedContractTemplates: ContractTemplate[];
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
  onSelectGeneratedContract: (contract: GeneratedContract) => void;
  onSelectContractTemplate: (template: ContractTemplate) => void;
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
    case "generated_contract":
      return "Document";
    case "contract_template":
      return "Model document";
    case "activity":
      return "Activitate";
    default:
      return "Căutare";
  }
};

const getRecentBadgeIcon = (kind: RecentSearchEntry["kind"]): React.ReactNode => {
  switch (kind) {
    case "lead":
      return <Inbox size={10} className="text-gray-400 shrink-0" />;
    case "cerere":
      return <ClipboardList size={10} className="text-gray-400 shrink-0" />;
    case "property":
      return <Building2 size={10} className="text-gray-400 shrink-0" />;
    case "contact":
      return <Users size={10} className="text-gray-400 shrink-0" />;
    case "personal":
      return <UserCheck size={10} className="text-gray-400 shrink-0" />;
    case "document":
    case "generated_contract":
    case "contract_template":
      return <FileSignature size={10} className="text-gray-400 shrink-0" />;
    case "activity":
      return <Calendar size={10} className="text-gray-400 shrink-0" />;
    default:
      return null;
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
    matchedGeneratedContracts,
    matchedContractTemplates,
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
    onSelectGeneratedContract,
    onSelectContractTemplate,
    onSelectDocument,
    onSelectActivity,
  }) => {
    const trimmedQuery = localQuery.trim();
    const totalDocumentMatches =
      matchedGeneratedContracts.length +
      matchedContractTemplates.length +
      matchedDocuments.length;

    return (
      <div className="absolute left-0 right-0 top-full mt-0 w-full bg-white border-b border-x-0 md:border md:border-t-0 border-gray-200 shadow-2xl z-50 max-h-[calc(100dvh-3.5rem)] md:max-h-[480px] overflow-y-auto divide-y divide-gray-100">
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
                className="text-[11px] sm:text-[10px] font-medium normal-case tracking-normal text-gray-400 hover:text-gray-700 cursor-pointer"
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
                codeBadgeIcon={entry.badge ? getRecentBadgeIcon(entry.kind) : undefined}
                subtitle={entry.subtitle ? <span>{entry.subtitle}</span> : undefined}
                trailing={
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] sm:text-[10px] font-normal px-2 py-0.5 rounded border border-gray-200 bg-gray-50 text-gray-600">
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
              <div className="py-6 px-4 text-center flex items-center justify-center gap-2 text-[12px] sm:text-xs text-gray-500">
                <Loader2 size={14} className="animate-spin text-gray-400" />
                <span>Se caută în baza de date...</span>
              </div>
            ) : (
              <div className="py-6 px-4 text-center space-y-2">
                <div className="text-[12px] sm:text-xs text-gray-500">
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
                    className="inline-flex items-center gap-1.5 text-[12px] sm:text-[11px] font-medium text-brand-navy bg-gray-100 hover:bg-gray-200 px-3 py-1 rounded-md cursor-pointer transition-colors"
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
                      iconBoxClassName="bg-brand-gold/10 border-brand-gold/20 text-brand-gold"
                      icon={<Building2 size={14} />}
                      title={lead.title || "Proprietate fără titlu"}
                      codeBadge={lead.propertyId || undefined}
                      codeBadgeIcon={<Building2 size={10} className="text-gray-400 shrink-0" />}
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
                        <span className="text-[11px] sm:text-[10px] font-normal px-2 py-1 rounded border border-gray-200 bg-gray-50 text-gray-600 shrink-0">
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
                      codeBadge={lead.propertyId || undefined}
                      codeBadgeIcon={<Inbox size={10} className="text-emerald-600 shrink-0" />}
                      codeBadgeClassName="bg-emerald-100 text-emerald-800 border-emerald-200"
                      subtitle={
                        <>
                          <span>{lead.zone || "Zonă nespecificată"}</span>
                          <span>•</span>
                          <span>{lead.price}</span>
                        </>
                      }
                      trailing={
                        <span
                          className={`text-[11px] sm:text-[10px] font-normal px-2 py-1 rounded border shrink-0 ${getRoleTagClasses(
                            getLeadRole(lead),
                            getRecordTransactionSection(lead)
                          )}`}
                        >
                          {getRecordTransactionSection(lead) === "Inchiriere" ? "Închirieri" : "Vânzări"}
                          {getLeadRole(lead) === "Proprietar"
                            ? getRecordTransactionSection(lead) === "Inchiriere"
                              ? " · Locator"
                              : " · Proprietar"
                            : ""}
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
                      codeBadge={cerere.propertyId || undefined}
                      codeBadgeIcon={<ClipboardList size={10} className="text-emerald-600 shrink-0" />}
                      codeBadgeClassName="bg-emerald-100 text-emerald-800 border-emerald-200"
                      subtitle={
                        <>
                          <span>{cerere.zone || "Zonă nespecificată"}</span>
                          <span>•</span>
                          <span>{cerere.price}</span>
                        </>
                      }
                      trailing={
                        <span
                          className={`text-[11px] sm:text-[10px] font-normal px-2 py-1 rounded border shrink-0 ${getRoleTagClasses(
                            getLeadRole(cerere),
                            getRecordTransactionSection(cerere)
                          )}`}
                        >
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
                        codeBadge={contactCode || undefined}
                        codeBadgeIcon={<Users size={10} className="text-emerald-600 shrink-0" />}
                        codeBadgeClassName="bg-emerald-100 text-emerald-800 border-emerald-200"
                        subtitle={<span className="font-sans tabular-nums">{contact.phone}</span>}
                        trailing={
                          <span
                            className={`text-[11px] sm:text-[10px] font-normal px-2 py-1 rounded border shrink-0 ${
                              contact.type === "Agent"
                                ? "bg-amber-50 text-[#364153] border-amber-200 font-normal"
                                : getRoleTagClasses(
                                    resolveEffectiveContactType(contact),
                                    resolveContactTransactionSection(contact)
                                  )
                            }`}
                          >
                            {getContactTypeDisplayLabel(contact)}
                          </span>
                        }
                      />
                    );
                  })}
                </MolSearchResultSection>
              )}

              {matchedPersonal.length > 0 && (
                <MolSearchResultSection
                  headerClassName="bg-brand-gold/10 text-brand-navy border-brand-gold/20"
                  icon={<UserCheck size={12} className="text-brand-gold" />}
                  title={`Personal & Echipă (${matchedPersonal.length})`}
                >
                  {matchedPersonal.map((member, idx) => {
                    const staffCode = resolveStaffDisplayCode(member.staffId, member.personalId);
                    return (
                      <MolSearchResultRow
                        key={member.id || idx}
                        onClick={() => onSelectPersonal(member)}
                        rowHoverClassName="hover:bg-brand-gold/5"
                        iconBoxClassName="bg-brand-gold/15 border-brand-gold/30 text-brand-gold"
                        icon={<UserCheck size={14} />}
                        title={member.name}
                        codeBadge={staffCode || undefined}
                        codeBadgeIcon={<UserCheck size={10} className="text-brand-gold shrink-0" />}
                        codeBadgeClassName="bg-brand-gold/15 text-brand-navy border-brand-gold/30"
                        subtitle={
                          <>
                            <span className="font-normal text-gray-700">{member.role}</span>
                            <span>•</span>
                            <span className="font-sans tabular-nums">{member.phone}</span>
                          </>
                        }
                        trailing={
                          <span className="text-[11px] sm:text-[10px] font-normal px-2 py-1 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 shrink-0">
                            {member.status}
                          </span>
                        }
                      />
                    );
                  })}
                </MolSearchResultSection>
              )}

              {totalDocumentMatches > 0 && (
                <MolSearchResultSection
                  headerClassName="bg-blue-50/50 text-blue-800 border-blue-100/60"
                  icon={<FileText size={12} className="text-blue-600" />}
                  title={`Documente (${totalDocumentMatches})`}
                >
                  {matchedGeneratedContracts.map((contract, idx) => {
                    const progress = getContractSigningProgress(contract);
                    const signerNames = (contract.signers || [])
                      .map((s) => s.fullName || `${s.firstName || ""} ${s.lastName || ""}`.trim())
                      .filter(Boolean)
                      .slice(0, 2)
                      .join(", ");
                    return (
                      <MolSearchResultRow
                        key={`gc-${contract.id || contract.contractCode || idx}`}
                        onClick={() => onSelectGeneratedContract(contract)}
                        rowHoverClassName="hover:bg-blue-50/30"
                        iconBoxClassName="bg-blue-100/60 border-blue-200 text-blue-700"
                        icon={<FileText size={14} />}
                        title={contract.templateName || contract.documentType || "Document generat"}
                        codeBadge={contract.contractCode || undefined}
                        codeBadgeIcon={<FileSignature size={10} className="text-blue-600 shrink-0" />}
                        codeBadgeClassName="bg-blue-100 text-blue-800 border-blue-200"
                        subtitle={
                          <>
                            <span className="font-normal text-gray-700">
                              {contract.documentType || "Contract"}
                            </span>
                            {signerNames && (
                              <>
                                <span>•</span>
                                <span className="truncate">{signerNames}</span>
                              </>
                            )}
                          </>
                        }
                        trailing={
                          <span className="text-[11px] sm:text-[10px] font-normal px-2 py-1 rounded border border-blue-200 bg-blue-50 text-blue-700 shrink-0">
                            {progress.displayLabel}
                          </span>
                        }
                      />
                    );
                  })}

                  {matchedContractTemplates.map((tpl, idx) => (
                    <MolSearchResultRow
                      key={`ct-${tpl.id || tpl.templateCode || idx}`}
                      onClick={() => onSelectContractTemplate(tpl)}
                      rowHoverClassName="hover:bg-blue-50/30"
                      iconBoxClassName="bg-blue-100/60 border-blue-200 text-blue-700"
                      icon={<FileText size={14} />}
                      title={tpl.name || "Model document"}
                      codeBadge={tpl.templateCode || undefined}
                      codeBadgeIcon={<FileSignature size={10} className="text-blue-600 shrink-0" />}
                      codeBadgeClassName="bg-blue-100 text-blue-800 border-blue-200"
                      subtitle={
                        <>
                          <span className="font-normal text-gray-700">
                            {tpl.documentType || "Model"}
                          </span>
                          {tpl.fileName && (
                            <>
                              <span>•</span>
                              <span className="truncate">{tpl.fileName}</span>
                            </>
                          )}
                        </>
                      }
                      trailing={
                        <span className="text-[11px] sm:text-[10px] font-normal px-2 py-1 rounded border border-blue-200 bg-blue-50 text-blue-700 shrink-0">
                          Model
                        </span>
                      }
                    />
                  ))}

                  {matchedDocuments.map((doc, idx) => (
                    <MolSearchResultRow
                      key={`doc-${doc.id || idx}`}
                      onClick={() => onSelectDocument(doc)}
                      rowHoverClassName="hover:bg-blue-50/30"
                      iconBoxClassName="bg-blue-100/60 border-blue-200 text-blue-700"
                      icon={<FileText size={14} />}
                      title={doc.title}
                      codeBadge={doc.documentId || undefined}
                      codeBadgeIcon={<FileSignature size={10} className="text-blue-600 shrink-0" />}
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
                        <span className="text-[11px] sm:text-[10px] font-normal px-2 py-1 rounded border border-blue-200 bg-blue-50 text-blue-700 shrink-0">
                          Document
                        </span>
                      }
                    />
                  ))}
                </MolSearchResultSection>
              )}

              {matchedActivities.length > 0 && (
                <MolSearchResultSection
                  headerClassName="bg-brand-navy/5 text-brand-navy border-gray-100"
                  icon={<Compass size={12} className="text-brand-gold" />}
                  title={`Activități (${matchedActivities.length})`}
                >
                  {matchedActivities.map((act, idx) => {
                    const displayId = act.activityId || (act as any).tourId;
                    return (
                      <MolSearchResultRow
                        key={act.id || idx}
                        onClick={() => onSelectActivity(act)}
                        rowHoverClassName="hover:bg-brand-navy/5"
                        iconBoxClassName="bg-brand-gold/15 border-brand-gold/30 text-brand-gold"
                        icon={<Compass size={14} />}
                        title={act.clientName}
                        codeBadge={displayId || undefined}
                        codeBadgeIcon={<Calendar size={10} className="text-brand-gold shrink-0" />}
                        codeBadgeClassName="bg-brand-gold/15 text-brand-navy border-brand-gold/30"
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
                          <span className="text-[11px] sm:text-[10px] font-normal px-2 py-1 rounded border border-brand-gold/30 bg-brand-gold/10 text-brand-navy shrink-0">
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
                  className="px-4 py-2 bg-gray-50/70 hover:bg-gray-100/80 transition-colors cursor-pointer flex items-center justify-between gap-2 text-[12px] sm:text-[11px] text-brand-navy"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Search size={12} className="text-brand-gold shrink-0" />
                    <span className="truncate">
                      Caută text liber:{" "}
                      <strong className="font-semibold">„{trimmedQuery}”</strong>
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] sm:text-[10px] text-gray-400 shrink-0">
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
