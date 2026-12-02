import React, { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { 
  Building2, 
  Calendar,
  ChevronDown,
  ClipboardList,
  FileSignature,
  Inbox, 
  PanelLeftClose, 
  Users,
} from "lucide-react";
import {
  Lead,
  PropertyCategory,
  CerereCategory,
  isClientLeadRecord,
  isCerereRecord,
  isPropertyRecord,
  getLeadCategory,
  getCerereCategory,
  getPropertyCategory,
} from "../services/leadsService";
import { Contact } from "../services/contactsService";
import { StaffMember } from "../services/staffService";
import { getCurrentVersion } from "../utils/versionService";

export type NavSubItem = 'Lead-uri' | 'Cereri' | 'Proprietati' | 'Imobile' | 'Proprietăți' | 'Calendar' | 'Contacte' | 'Clienți' | 'Personal' | 'Contracte';
export type NavTransactionType = 'Închiriere' | 'Vânzare';
export type LeadSubTab = 'Toate' | 'Inchiriere' | 'Cumparare';
export type CerereSubTab = 'Toate' | CerereCategory;
export type PropertySubTab = 'Toate' | PropertyCategory;
export type ContractSubTab = 'Toate' | 'Modele' | 'Documente generate';

interface SidebarProps {
  activeType?: NavTransactionType | 'Toate';
  activeSubItem?: NavSubItem;
  activeLeadSubTab?: LeadSubTab;
  activeCerereSubTab?: CerereSubTab;
  activePropertySubTab?: PropertySubTab;
  activeContractSubTab?: ContractSubTab;
  onSelectItem?: (subItem: NavSubItem) => void;
  onSelectLeadSubTab?: (subTab: LeadSubTab) => void;
  onSelectCerereSubTab?: (subTab: CerereSubTab) => void;
  onSelectPropertySubTab?: (subTab: PropertySubTab) => void;
  onSelectContractSubTab?: (subTab: ContractSubTab) => void;
  onSelectNav?: (type: any, subItem: NavSubItem) => void;
  leads?: Lead[];
  contacts?: Contact[];
  personal?: StaffMember[];
  contractTemplatesCount?: number;
  generatedContractsCount?: number;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeSubItem,
  activeLeadSubTab = 'Toate',
  activeCerereSubTab = 'Toate',
  activePropertySubTab = 'Toate',
  activeContractSubTab = 'Toate',
  onSelectItem,
  onSelectLeadSubTab,
  onSelectCerereSubTab,
  onSelectPropertySubTab,
  onSelectContractSubTab,
  onSelectNav,
  leads = [],
  contacts = [],
  contractTemplatesCount = 0,
  generatedContractsCount = 0,
  isCollapsed: controlledCollapsed,
  onToggleCollapse: controlledToggle
}) => {
  const navigate = useNavigate();
  const location = useLocation();

  // Collapsed state: support controlled or local persistence
  const [internalCollapsed, setInternalCollapsed] = useState(() => {
    return localStorage.getItem('brokr_sidebar_collapsed') === 'true';
  });
  const [collapsedGroups, setCollapsedGroups] = useState<{
    leads: boolean;
    cereri: boolean;
    proprietati: boolean;
    contracte: boolean;
  }>({
    leads: false,
    cereri: false,
    proprietati: false,
    contracte: false,
  });

  const isCollapsed = controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed;

  const handleToggleCollapse = () => {
    if (controlledToggle) {
      controlledToggle();
    } else {
      const next = !internalCollapsed;
      setInternalCollapsed(next);
      localStorage.setItem('brokr_sidebar_collapsed', String(next));
    }
  };

  const handleItemClick = (subItem: NavSubItem) => {
    if (location.pathname !== '/') {
      navigate('/');
    }
    const normalizedItem = subItem === 'Imobile' ? 'Proprietati' : (subItem === 'Clienți' ? 'Contacte' : subItem);
    if (onSelectItem) {
      onSelectItem(normalizedItem);
    } else if (onSelectNav) {
      onSelectNav(undefined, normalizedItem);
    }
  };

  const handleLeadSubTabClick = (subTab: LeadSubTab) => {
    if (location.pathname !== '/') {
      navigate('/');
    }
    if (onSelectLeadSubTab) {
      onSelectLeadSubTab(subTab);
    } else {
      handleItemClick('Lead-uri');
    }
  };

  const handleCerereSubTabClick = (subTab: CerereSubTab) => {
    if (location.pathname !== '/') {
      navigate('/');
    }
    if (onSelectCerereSubTab) {
      onSelectCerereSubTab(subTab);
    } else {
      handleItemClick('Cereri');
    }
  };

  const handlePropertySubTabClick = (subTab: PropertySubTab) => {
    if (location.pathname !== '/') {
      navigate('/');
    }
    if (onSelectPropertySubTab) {
      onSelectPropertySubTab(subTab);
    } else {
      handleItemClick('Proprietati');
    }
  };

  const handleContractSubTabClick = (subTab: ContractSubTab) => {
    if (location.pathname !== '/') {
      navigate('/');
    }
    if (onSelectContractSubTab) {
      onSelectContractSubTab(subTab);
    } else {
      handleItemClick('Contracte');
    }
  };

  // Compute live item counts based on leads, cereri, properties, contacts, and personal
  const counts = React.useMemo(() => {
    const clientLeads = leads.filter(isClientLeadRecord);
    const cereri = leads.filter(isCerereRecord);
    const properties = leads.filter(isPropertyRecord);

    let leadsInchiriere = 0;
    let leadsCumparare = 0;
    for (const l of clientLeads) {
      if (getLeadCategory(l) === 'Inchiriere') leadsInchiriere++;
      else leadsCumparare++;
    }

    let cereriInchiriere = 0;
    let cereriVanzare = 0;
    for (const c of cereri) {
      if (getCerereCategory(c) === 'Inchiriere') cereriInchiriere++;
      else cereriVanzare++;
    }

    let propInchiriere = 0;
    let propVanzare = 0;
    for (const p of properties) {
      if (getPropertyCategory(p) === 'Inchiriere') propInchiriere++;
      else propVanzare++;
    }

    return {
      leads: clientLeads.length,
      leadsInchiriere,
      leadsCumparare,
      cereri: cereri.length,
      cereriInchiriere,
      cereriVanzare,
      proprietati: properties.length,
      propInchiriere,
      propVanzare,
      clienti: contacts.length,
    };
  }, [leads, contacts]);

  const isLeadsActive = activeSubItem === 'Lead-uri' && location.pathname !== '/calendar';
  const isLeadsParentSelected = isLeadsActive && activeLeadSubTab === 'Toate';
  const isCereriActive = activeSubItem === 'Cereri' && location.pathname !== '/calendar';
  const isCereriParentSelected = isCereriActive && activeCerereSubTab === 'Toate';
  const isImobileActive = (activeSubItem === 'Proprietati' || activeSubItem === 'Imobile' || activeSubItem === 'Proprietăți') && location.pathname !== '/calendar';
  const isImobileParentSelected = isImobileActive && activePropertySubTab === 'Toate';
  const isContacteActive = (activeSubItem === 'Contacte' || activeSubItem === 'Clienți') && location.pathname !== '/calendar';
  const isContracteActive = activeSubItem === 'Contracte' && location.pathname !== '/calendar';
  const isContracteParentSelected = isContracteActive && activeContractSubTab === 'Toate';
  const versionInfo = getCurrentVersion();

  const leadSubItems: Array<{ key: LeadSubTab; label: string; count: number }> = [
    { key: 'Inchiriere', label: 'Închiriere', count: counts.leadsInchiriere },
    { key: 'Cumparare', label: 'Cumpărare', count: counts.leadsCumparare },
  ];

  const cerereSubItems: Array<{ key: CerereSubTab; label: string; count: number }> = [
    { key: 'Inchiriere', label: 'Închiriere', count: counts.cereriInchiriere },
    { key: 'Vanzare', label: 'Vânzare', count: counts.cereriVanzare },
  ];

  const propertySubItems: Array<{ key: PropertySubTab; label: string; count: number }> = [
    { key: 'Inchiriere', label: 'Închiriere', count: counts.propInchiriere },
    { key: 'Vanzare', label: 'Vânzare', count: counts.propVanzare },
  ];

  const contractSubItems: Array<{ key: ContractSubTab; label: string; count: number }> = [
    { key: 'Modele', label: 'Modele', count: contractTemplatesCount },
    { key: 'Documente generate', label: 'Documente generate', count: generatedContractsCount },
  ];

  return (
    <aside 
      className={`shrink-0 h-full bg-white border-r border-gray-200 flex flex-col select-none transition-[width] duration-200 ease-in-out relative z-30 ${
        isCollapsed ? 'w-[56px]' : 'w-[230px]'
      }`}
    >
      {/* Top Header Box (Height matches the main top header: exact h-12) */}
      <div className="h-12 shrink-0 border-b border-gray-200 bg-white flex items-center justify-between px-4">
        {!isCollapsed ? (
          <>
            <div 
              onClick={() => navigate('/')}
              className="flex items-center cursor-pointer select-none group"
              title="Acasă - brokr"
            >
              <span className="font-title text-[22px] font-semibold tracking-tight text-[#051D35] leading-none flex items-center">
                brokr<span className="text-[#BE9662]">.</span>
              </span>
            </div>

            <button 
              type="button"
              onClick={handleToggleCollapse}
              className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer focus:outline-none"
              title="Restrânge meniul"
            >
              <PanelLeftClose size={15} />
            </button>
          </>
        ) : (
          <div className="w-full flex items-center justify-center">
            <button 
              type="button"
              onClick={handleToggleCollapse}
              className="w-9 h-9 rounded-md flex items-center justify-center bg-white hover:bg-gray-100 transition-all cursor-pointer focus:outline-none"
              title="Extinde meniul (brokr)"
            >
              <span className="font-title text-[20px] font-semibold tracking-tight text-[#051D35] leading-none">
                b<span className="text-[#BE9662]">.</span>
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Main navigation container: Lead-uri (with sub-items), Proprietati (with sub-items), Calendar, Contacte */}
      <div className="flex-1 overflow-y-auto no-scrollbar p-0 divide-y divide-gray-100 font-sans">
        {!isCollapsed ? (
          <>
            {/* Lead-uri (selectable = Toate, collapsible group) + sub-items (Închiriere, Cumpărare) */}
            <div>
              <div
                className={`w-full h-12 rounded-none flex items-center transition-colors select-none font-sans ${
                  isLeadsParentSelected
                    ? 'bg-gray-100 text-gray-900 font-semibold border-l-4 border-l-[#BE9662]'
                    : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleLeadSubTabClick('Toate')}
                  className="flex-1 h-full pl-5 pr-1 flex items-center justify-between gap-2 min-w-0 cursor-pointer text-left focus:outline-none"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Inbox size={18} className={isLeadsParentSelected ? 'text-[#BE9662]' : 'text-gray-500'} />
                    <span className="text-[13px] font-sans font-medium truncate">Lead-uri</span>
                  </div>
                  {counts.leads > 0 && (
                    <span className={`text-[11px] font-sans tabular-nums px-2 py-1 rounded font-normal shrink-0 ${
                      isLeadsParentSelected ? 'bg-white border border-gray-200 text-[#051D35]' : 'bg-gray-100 text-gray-600'
                    }`}>
                      {counts.leads}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedGroups((prev) => ({ ...prev, leads: !prev.leads }))
                  }
                  className="w-6 h-6 mr-3 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 transition-colors cursor-pointer shrink-0 focus:outline-none"
                  title={collapsedGroups.leads ? 'Extinde Lead-uri' : 'Restrânge Lead-uri'}
                  aria-label={collapsedGroups.leads ? 'Extinde Lead-uri' : 'Restrânge Lead-uri'}
                  aria-expanded={!collapsedGroups.leads}
                >
                  <ChevronDown
                    size={14}
                    className={`transition-transform duration-150 ${collapsedGroups.leads ? '-rotate-90' : ''}`}
                  />
                </button>
              </div>

              {!collapsedGroups.leads && (
                <div className="bg-gray-50/40 border-t border-gray-100/80">
                  {leadSubItems.map((sub) => {
                    const isSubActive = isLeadsActive && activeLeadSubTab === sub.key;
                    return (
                      <button
                        key={sub.key}
                        type="button"
                        onClick={() => handleLeadSubTabClick(sub.key)}
                        className={`w-full h-9 pl-11 pr-[40px] flex items-center justify-between transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                          isSubActive
                            ? 'bg-white text-[#051D35] font-semibold border-l-4 border-l-[#BE9662]'
                            : 'text-gray-600 hover:bg-gray-100/70 hover:text-[#051D35] border-l-4 border-l-transparent font-normal'
                        }`}
                      >
                        <span className="text-[12px] truncate">{sub.label}</span>
                        <span className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                          isSubActive ? 'bg-[#051D35]/10 text-[#051D35] font-semibold' : 'text-gray-400'
                        }`}>
                          {sub.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Cereri (selectable = Toate, collapsible group) + sub-items (Închiriere, Vânzare) */}
            <div>
              <div
                className={`w-full h-12 rounded-none flex items-center transition-colors select-none font-sans ${
                  isCereriParentSelected
                    ? 'bg-gray-100 text-gray-900 font-semibold border-l-4 border-l-[#BE9662]'
                    : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleCerereSubTabClick('Toate')}
                  className="flex-1 h-full pl-5 pr-1 flex items-center justify-between gap-2 min-w-0 cursor-pointer text-left focus:outline-none"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <ClipboardList size={18} className={isCereriParentSelected ? 'text-[#BE9662]' : 'text-gray-500'} />
                    <span className="text-[13px] font-sans font-medium truncate">Cereri</span>
                  </div>
                  {counts.cereri > 0 && (
                    <span className={`text-[11px] font-sans tabular-nums px-2 py-1 rounded font-normal shrink-0 ${
                      isCereriParentSelected ? 'bg-white border border-gray-200 text-[#051D35]' : 'bg-gray-100 text-gray-600'
                    }`}>
                      {counts.cereri}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedGroups((prev) => ({ ...prev, cereri: !prev.cereri }))
                  }
                  className="w-6 h-6 mr-3 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 transition-colors cursor-pointer shrink-0 focus:outline-none"
                  title={collapsedGroups.cereri ? 'Extinde Cereri' : 'Restrânge Cereri'}
                  aria-label={collapsedGroups.cereri ? 'Extinde Cereri' : 'Restrânge Cereri'}
                  aria-expanded={!collapsedGroups.cereri}
                >
                  <ChevronDown
                    size={14}
                    className={`transition-transform duration-150 ${collapsedGroups.cereri ? '-rotate-90' : ''}`}
                  />
                </button>
              </div>

              {!collapsedGroups.cereri && (
                <div className="bg-gray-50/40 border-t border-gray-100/80">
                  {cerereSubItems.map((sub) => {
                    const isSubActive = isCereriActive && activeCerereSubTab === sub.key;
                    return (
                      <button
                        key={sub.key}
                        type="button"
                        onClick={() => handleCerereSubTabClick(sub.key)}
                        className={`w-full h-9 pl-11 pr-[40px] flex items-center justify-between transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                          isSubActive
                            ? 'bg-white text-[#051D35] font-semibold border-l-4 border-l-[#BE9662]'
                            : 'text-gray-600 hover:bg-gray-100/70 hover:text-[#051D35] border-l-4 border-l-transparent font-normal'
                        }`}
                      >
                        <span className="text-[12px] truncate">{sub.label}</span>
                        <span className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                          isSubActive ? 'bg-[#051D35]/10 text-[#051D35] font-semibold' : 'text-gray-400'
                        }`}>
                          {sub.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Proprietati (selectable = Toate, collapsible group) + sub-items (Închiriere, Vânzare) */}
            <div>
              <div
                className={`w-full h-12 rounded-none flex items-center transition-colors select-none font-sans ${
                  isImobileParentSelected
                    ? 'bg-gray-100 text-gray-900 font-semibold border-l-4 border-l-[#BE9662]'
                    : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handlePropertySubTabClick('Toate')}
                  className="flex-1 h-full pl-5 pr-1 flex items-center justify-between gap-2 min-w-0 cursor-pointer text-left focus:outline-none"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Building2 size={18} className={isImobileParentSelected ? 'text-[#BE9662]' : 'text-gray-500'} />
                    <span className="text-[13px] font-sans font-medium truncate">Proprietati</span>
                  </div>
                  {counts.proprietati > 0 && (
                    <span className={`text-[11px] font-sans tabular-nums px-2 py-1 rounded font-normal shrink-0 ${
                      isImobileParentSelected ? 'bg-white border border-gray-200 text-[#051D35]' : 'bg-gray-100 text-gray-600'
                    }`}>
                      {counts.proprietati}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedGroups((prev) => ({ ...prev, proprietati: !prev.proprietati }))
                  }
                  className="w-6 h-6 mr-3 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 transition-colors cursor-pointer shrink-0 focus:outline-none"
                  title={collapsedGroups.proprietati ? 'Extinde Proprietăți' : 'Restrânge Proprietăți'}
                  aria-label={collapsedGroups.proprietati ? 'Extinde Proprietăți' : 'Restrânge Proprietăți'}
                  aria-expanded={!collapsedGroups.proprietati}
                >
                  <ChevronDown
                    size={14}
                    className={`transition-transform duration-150 ${collapsedGroups.proprietati ? '-rotate-90' : ''}`}
                  />
                </button>
              </div>

              {!collapsedGroups.proprietati && (
                <div className="bg-gray-50/40 border-t border-gray-100/80">
                  {propertySubItems.map((sub) => {
                    const isSubActive = isImobileActive && activePropertySubTab === sub.key;
                    return (
                      <button
                        key={sub.key}
                        type="button"
                        onClick={() => handlePropertySubTabClick(sub.key)}
                        className={`w-full h-9 pl-11 pr-[40px] flex items-center justify-between transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                          isSubActive
                            ? 'bg-white text-[#051D35] font-semibold border-l-4 border-l-[#BE9662]'
                            : 'text-gray-600 hover:bg-gray-100/70 hover:text-[#051D35] border-l-4 border-l-transparent font-normal'
                        }`}
                      >
                        <span className="text-[12px] truncate">{sub.label}</span>
                        <span className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                          isSubActive ? 'bg-[#051D35]/10 text-[#051D35] font-semibold' : 'text-gray-400'
                        }`}>
                          {sub.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Calendar */}
            <button
              type="button"
              onClick={() => handleItemClick('Calendar')}
              className={`w-full h-12 pl-5 pr-[40px] rounded-none flex items-center justify-between transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                activeSubItem === 'Calendar' || location.pathname === '/calendar'
                  ? 'bg-gray-100 text-gray-900 font-semibold border-l-4 border-l-[#BE9662]'
                  : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Calendar size={18} className={activeSubItem === 'Calendar' || location.pathname === '/calendar' ? 'text-[#BE9662]' : 'text-gray-500'} />
                <span className="text-[13px] font-sans font-medium truncate">Calendar</span>
              </div>
            </button>

            {/* Documente (selectable = Toate, collapsible group) + sub-items (Modele, Documente generate) */}
            <div>
              <div
                className={`w-full h-12 rounded-none flex items-center transition-colors select-none font-sans ${
                  isContracteParentSelected
                    ? 'bg-gray-100 text-gray-900 font-semibold border-l-4 border-l-[#BE9662]'
                    : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleContractSubTabClick('Toate')}
                  className="flex-1 h-full pl-5 pr-1 flex items-center justify-between gap-2 min-w-0 cursor-pointer text-left focus:outline-none"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <FileSignature size={18} className={isContracteParentSelected ? 'text-[#BE9662]' : 'text-gray-500'} />
                    <span className="text-[13px] font-sans font-medium truncate">Documente</span>
                  </div>
                  {(contractTemplatesCount + generatedContractsCount) > 0 && (
                    <span className={`text-[11px] font-sans tabular-nums px-2 py-1 rounded font-normal shrink-0 ${
                      isContracteParentSelected ? 'bg-white border border-gray-200 text-[#051D35]' : 'bg-gray-100 text-gray-600'
                    }`}>
                      {generatedContractsCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedGroups((prev) => ({ ...prev, contracte: !prev.contracte }))
                  }
                  className="w-6 h-6 mr-3 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 transition-colors cursor-pointer shrink-0 focus:outline-none"
                  title={collapsedGroups.contracte ? 'Extinde Documente' : 'Restrânge Documente'}
                  aria-label={collapsedGroups.contracte ? 'Extinde Documente' : 'Restrânge Documente'}
                  aria-expanded={!collapsedGroups.contracte}
                >
                  <ChevronDown
                    size={14}
                    className={`transition-transform duration-150 ${collapsedGroups.contracte ? '-rotate-90' : ''}`}
                  />
                </button>
              </div>

              {!collapsedGroups.contracte && (
                <div className="bg-gray-50/40 border-t border-gray-100/80">
                  {contractSubItems.map((sub) => {
                    const isSubActive = isContracteActive && activeContractSubTab === sub.key;
                    return (
                      <button
                        key={sub.key}
                        type="button"
                        onClick={() => handleContractSubTabClick(sub.key)}
                        className={`w-full h-9 pl-11 pr-[40px] flex items-center justify-between transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                          isSubActive
                            ? 'bg-white text-[#051D35] font-semibold border-l-4 border-l-[#BE9662]'
                            : 'text-gray-600 hover:bg-gray-100/70 hover:text-[#051D35] border-l-4 border-l-transparent font-normal'
                        }`}
                      >
                        <span className="text-[12px] truncate">{sub.label}</span>
                        <span className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                          isSubActive ? 'bg-[#051D35]/10 text-[#051D35] font-semibold' : 'text-gray-400'
                        }`}>
                          {sub.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Contacte */}
            <button
              type="button"
              onClick={() => handleItemClick('Contacte')}
              className={`w-full h-12 pl-5 pr-[40px] rounded-none flex items-center justify-between transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                isContacteActive
                  ? 'bg-gray-100 text-gray-900 font-semibold border-l-4 border-l-[#BE9662]'
                  : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Users size={18} className={isContacteActive ? 'text-[#BE9662]' : 'text-gray-500'} />
                <span className="text-[13px] font-sans font-medium truncate">Contacte</span>
              </div>
              {counts.clienti > 0 && (
                <span className={`text-[11px] font-sans tabular-nums px-2 py-1 rounded font-normal shrink-0 ${
                  isContacteActive ? 'bg-white border border-gray-200 text-[#051D35]' : 'bg-gray-100 text-gray-600'
                }`}>
                  {counts.clienti}
                </span>
              )}
            </button>
          </>
        ) : (
          /* Collapsed View: icon buttons */
          <div className="flex flex-col w-full divide-y divide-gray-100 font-sans">
            <button
              type="button"
              onClick={() => handleLeadSubTabClick('Toate')}
              className={`w-full h-12 flex items-center justify-center transition-colors cursor-pointer select-none ${
                isLeadsActive
                  ? 'bg-gray-100 text-[#051D35] border-l-4 border-l-[#BE9662]'
                  : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent'
              }`}
              title={`Lead-uri (${counts.leads})`}
            >
              <Inbox size={18} />
            </button>
            <button
              type="button"
              onClick={() => handleCerereSubTabClick('Toate')}
              className={`w-full h-12 flex items-center justify-center transition-colors cursor-pointer select-none ${
                isCereriActive
                  ? 'bg-gray-100 text-[#051D35] border-l-4 border-l-[#BE9662]'
                  : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent'
              }`}
              title={`Cereri (${counts.cereri})`}
            >
              <ClipboardList size={18} />
            </button>
            <button
              type="button"
              onClick={() => handlePropertySubTabClick('Toate')}
              className={`w-full h-12 flex items-center justify-center transition-colors cursor-pointer select-none ${
                isImobileActive
                  ? 'bg-gray-100 text-[#051D35] border-l-4 border-l-[#BE9662]'
                  : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent'
              }`}
              title={`Proprietati (${counts.proprietati})`}
            >
              <Building2 size={18} />
            </button>
            <button
              type="button"
              onClick={() => handleItemClick('Calendar')}
              className={`w-full h-12 flex items-center justify-center transition-colors cursor-pointer select-none ${
                activeSubItem === 'Calendar' || location.pathname === '/calendar'
                  ? 'bg-gray-100 text-[#051D35] border-l-4 border-l-[#BE9662]'
                  : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent'
              }`}
              title="Calendar"
            >
              <Calendar size={18} />
            </button>
            <button
              type="button"
              onClick={() => handleContractSubTabClick('Toate')}
              className={`w-full h-12 flex items-center justify-center transition-colors cursor-pointer select-none ${
                isContracteActive
                  ? 'bg-gray-100 text-[#051D35] border-l-4 border-l-[#BE9662]'
                  : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent'
              }`}
              title={`Documente (${contractTemplatesCount} modele / ${generatedContractsCount} generate)`}
            >
              <FileSignature size={18} />
            </button>
            <button
              type="button"
              onClick={() => handleItemClick('Contacte')}
              className={`w-full h-12 flex items-center justify-center transition-colors cursor-pointer select-none ${
                isContacteActive
                  ? 'bg-gray-100 text-[#051D35] border-l-4 border-l-[#BE9662]'
                  : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent'
              }`}
              title={`Contacte (${counts.clienti})`}
            >
              <Users size={18} />
            </button>
          </div>
        )}
      </div>

      {/* Bottom Footer: Automated Version & Update Info (replaces collapse button) */}
      <div className="shrink-0 border-t border-gray-200 bg-gray-50/80 select-none">
        {!isCollapsed ? (
          <div className="h-[48px] px-5 flex items-center justify-between gap-2 font-sans">
            <span className="text-[12px] font-sans font-semibold text-gray-800 tracking-tight shrink-0">
              {versionInfo.versionCode} / {versionInfo.aiInputsCount}
            </span>
            <span className="text-[11px] text-gray-500 font-sans truncate">
              {versionInfo.dateFormatted}
            </span>
          </div>
        ) : (
          <div 
            className="h-[48px] px-1 flex flex-col items-center justify-center cursor-default font-sans text-center"
            title={`${versionInfo.versionCode} / ${versionInfo.aiInputsCount} ${versionInfo.dateFormatted}`}
          >
            <span className="text-[10px] font-sans font-semibold text-gray-700 leading-tight">
              v{versionInfo.major}.{versionInfo.minor}
            </span>
            <span className="text-[9px] font-sans text-gray-400 leading-tight mt-1">
              /{versionInfo.aiInputsCount}
            </span>
          </div>
        )}
      </div>
    </aside>
  );
};
