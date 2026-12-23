import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { ExtractionResult } from './geminiService';
import { entityIdService } from './entityIdService';
import { crmApiClient, getActiveCrmTenantId, hydrateEntityTimestamps } from '../core/crm/svc_crm-client';
import { summaryToLeadRecord } from '../core/crm/svc_lead-projection';
import {
  toCanonicalLeadStatus,
  toDisplayLeadStatus,
  type CanonicalLeadStatus,
} from '../core/crm/svc_crm-normalizer';
import { automationSettingsService } from './automationSettingsService';
import { buildTitleFromAutomationRule } from '../utils/titleAutomationEngine';
import {
  extractOlxSlugId,
  normalizeCrawlUrl,
  platformAutoCrawlService,
} from './platformAutoCrawlService';
import {
  CERERE_BUY_ID_REGEX,
  CERERE_RENT_ID_REGEX,
  LEAD_BUY_ID_REGEX,
  LEAD_RENT_ID_REGEX,
  PROPERTY_RENT_ID_REGEX,
  isAgencyCerereId,
  isAgencyLeadId,
  isAgencyPropertyId,
  isDailyLeadId,
  resolveLeadOrPropertyEntityType,
} from '../utils/leadIdUtils';
import { deletePublicShareSnapshot, publishPublicShareSnapshot } from './publicShareService';
import type {
  CanonicalPropertySpecs,
  PortalExtensionsMap,
} from '../core/portals/typ_portal-provider';
import type { CoverAiEnhancementMeta } from '../utils/enhanceCoverPhotoAi';
import {
  hydrateCanonicalLead,
  isUneditedGlobalPointer,
  materializeDetachedAgencyCopy,
  normalizeCanonicalLeadForWrite,
  normalizeCanonicalSourceUrl,
  shouldDetachAgencyRecord,
  type CanonicalDetachReason,
  type CanonicalLeadOrigin,
  type GlobalPoolStatus,
} from '../core/crm/svc_canonical-lead';

export { toCanonicalLeadStatus, toDisplayLeadStatus, type CanonicalLeadStatus };

export type LeadStatus =
  | 'Disponibile'
  | 'Prospectare'
  | 'Portofoliu'
  | 'Convertite'
  | 'Pierdute'
  | 'Arhivate'
  | 'Nou'
  | 'Calificat'
  | 'InLucru'
  | 'Convertit'
  | 'Pierdut'
  | 'Inactiv'
  | 'Noi'
  | 'ListaMea'
  | 'Nevalidata'
  | 'Calificata'
  | 'Activa'
  | 'InNegociere'
  | 'Finalizata'
  | 'Arhiva'
  | 'Sterse'
  | 'Noua'
  | 'Colaborare'
  | 'Vizionare'
  | 'Ofertare'
  | 'Antecontract'
  | 'Contract';

export type PropertyStage =
  | 'Disponibile'
  | 'Prospectare'
  | 'Portofoliu'
  | 'Antecontract'
  | 'Convertite'
  | 'Pierdute'
  | 'Sterse';
export type PropertyStageTab = PropertyStage;
export type TransactionSection = 'Inchiriere' | 'Vanzare';
export type PropertyCategory = 'Inchiriere' | 'Vanzare';
export type LeadCategory = 'Proprietari' | 'Inchiriere' | 'Cumparare';
export type CerereCategory = 'Inchiriere' | 'Vanzare';
export type LeadPipelineStatus =
  | 'Nou'
  | 'InLucru'
  | 'Calificat'
  | 'Convertit'
  | 'Pierdut'
  | 'Inactiv'
  | 'Sterse';

export type CererePipelineStatus =
  | 'Nou'
  | 'InLucru'
  | 'Calificat'
  | 'Vizionare'
  | 'Convertit'
  | 'Pierdut'
  | 'Inactiv'
  | 'Sterse';

export const PROPRIETATI_STATUSES: PropertyStage[] = [
  'Disponibile',
  'Prospectare',
  'Portofoliu',
  'Antecontract',
  'Convertite',
  'Pierdute',
  'Sterse',
];

export const LEAD_PIPELINE_STATUSES: Array<{ id: LeadPipelineStatus; label: string }> = [
  { id: 'Nou', label: 'Noi' },
  { id: 'InLucru', label: 'În lucru' },
  { id: 'Calificat', label: 'Calificate' },
  { id: 'Convertit', label: 'Convertite' },
  { id: 'Pierdut', label: 'Pierdute' },
  { id: 'Inactiv', label: 'Inactive' },
  { id: 'Sterse', label: 'Șterse' },
];

export const CERERE_PIPELINE_STATUSES: Array<{ id: CererePipelineStatus; label: string }> = [
  { id: 'Nou', label: 'Noi' },
  { id: 'InLucru', label: 'În lucru' },
  { id: 'Calificat', label: 'Calificate' },
  { id: 'Vizionare', label: 'Vizionări' },
  { id: 'Convertit', label: 'Convertite' },
  { id: 'Pierdut', label: 'Pierdute' },
  { id: 'Inactiv', label: 'Inactive' },
  { id: 'Sterse', label: 'Șterse' },
];

const LEAD_PIPELINE_STATUS_SET = new Set<string>(
  LEAD_PIPELINE_STATUSES.map((s) => s.id).filter((id) => id !== 'Sterse')
);

const LEGACY_PROPERTY_PORTFOLIO_STATUSES = new Set<string>([
  'Portofoliu',
  'Activa',
  'Colaborare',
  'Vizionare',
  'Ofertare',
  'Contract',
  'InNegociere',
  'Finalizata',
]);

const LEGACY_PROPERTY_AVAILABLE_STATUSES = new Set<string>([
  'Disponibile',
  'Noua',
]);

const LEGACY_PROPERTY_ARCHIVED_STATUSES = new Set<string>([
  'Arhivate',
  'Arhiva',
  'archived_property',
]);

const LEGACY_REMOVED_CERERE_STATUSES = new Set<string>([
  'AreInteres',
  'Calificare',
  'Matching',
]);

export const isRecordInSterseStatus = (l?: Partial<Lead> | null): boolean => {
  if (!l) return false;
  const rawStatus = String(l.status || '').trim();
  return (
    rawStatus === 'Sterse' ||
    rawStatus === 'deleted' ||
    LEGACY_PROPERTY_ARCHIVED_STATUSES.has(rawStatus) ||
    Boolean(l.deletedAt)
  );
};

export const isCerereRecord = (l?: Partial<Lead> | null): boolean => {
  if (!l) return false;
  if (isRecordInSterseStatus(l) || l.isSharedLead) return false;
  if (l.entityKind === 'cerere') return true;
  const code = String(l.propertyId || '').trim().toUpperCase();
  if (isAgencyCerereId(code)) return true;
  if (l.status && LEGACY_REMOVED_CERERE_STATUSES.has(l.status)) return true;
  return false;
};

export const mapStatus = (status: string): LeadStatus => {
  if (status === 'Disponibile' || status === 'Publicare') return 'Disponibile';
  if (status === 'Prospectare') return 'Prospectare';
  if (status === 'Portofoliu') return 'Portofoliu';
  if (status === 'Antecontract') return 'Antecontract';
  if (status === 'Convertite') return 'Convertite';
  if (status === 'Pierdute') return 'Pierdute';
  if (status === 'Arhivate' || status === 'Arhiva' || status === 'archived_property' || status === 'Sterse' || status === 'deleted') {
    return 'Sterse';
  }
  if (status === 'Vizionare' || status === 'Vizionari' || status === 'Vizionări') return 'Vizionare';
  if (status === 'Nou' || status === 'Calificat' || status === 'InLucru' || status === 'Convertit' || status === 'Pierdut' || status === 'Inactiv') {
    return status;
  }
  if (status === 'Lead-uri' || status === 'Intrata' || status === 'Nevalidate' || status === 'Nevalidata' || status === 'Listate' || status === 'Lista Piata') return 'Noi';
  if (status === 'Lista Mea' || status === 'ListaMea' || status === 'Selectate') return 'ListaMea';
  return (toDisplayLeadStatus(status) || status) as LeadStatus;
};

export type LeadRole = 'Proprietar' | 'Chirias' | 'Cumparator';

export const getLeadRole = (lead: Partial<Lead> | null | undefined): LeadRole => {
  if (!lead) return 'Proprietar';

  const explicit = (lead as any).leadType || (lead as any).role || (lead as any).clientType || (lead as any).tipLead;
  if (explicit) {
    const norm = String(explicit).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (norm.includes('proprietar') || norm === 'owner') return 'Proprietar';
    if (norm.includes('chirias') || norm === 'renter') return 'Chirias';
    if (norm.includes('cumparator') || norm === 'buyer') return 'Cumparator';
  }

  // Check text hints in title or notes
  const textCombo = `${lead.title || ''} ${lead.notes || ''}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (textCombo.includes('chirias') || textCombo.includes('caut chirie') || textCombo.includes('caut apartament de inchiriat') || textCombo.includes('chirie client')) {
    return 'Chirias';
  }
  if (textCombo.includes('cumparator') || textCombo.includes('caut sa cumpar') || textCombo.includes('cumparare client') || textCombo.includes('buget cumparare')) {
    return 'Cumparator';
  }

  // Infer from permanent Lead/Cerere IDs if legacy records have no explicit leadType
  const code = String(lead.propertyId || '').trim().toUpperCase();
  if (LEAD_RENT_ID_REGEX.test(code) || CERERE_RENT_ID_REGEX.test(code)) {
    return 'Chirias';
  }
  if (LEAD_BUY_ID_REGEX.test(code) || CERERE_BUY_ID_REGEX.test(code)) {
    return 'Cumparator';
  }

  // Default for property records (scraped ads, owners)
  return 'Proprietar';
};

export const isPropertyRecord = (l?: Partial<Lead> | null): boolean => {
  if (!l) return false;
  if (isRecordInSterseStatus(l) || l.isSharedLead) return false;
  if (isCerereRecord(l)) return false;
  if (l.entityKind === 'lead') return false;
  if (l.entityKind === 'property') return true;

  const explicitType = String(l.leadType || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (explicitType.includes('chirias') || explicitType.includes('cumparator')) {
    return false;
  }

  const code = String(l.propertyId || '').trim().toUpperCase();
  if (isAgencyLeadId(code)) return false;
  if (isAgencyPropertyId(code)) return true;

  const status = String(l.status || '');
  if (LEAD_PIPELINE_STATUS_SET.has(status)) {
    return false;
  }

  if (
    status === 'Disponibile' ||
    status === 'Prospectare' ||
    status === 'Antecontract' ||
    status === 'Convertite' ||
    LEGACY_PROPERTY_PORTFOLIO_STATUSES.has(status) ||
    LEGACY_PROPERTY_AVAILABLE_STATUSES.has(status)
  ) {
    return true;
  }

  if (isDailyLeadId(code)) return false;

  return getLeadRole(l) === 'Proprietar';
};

export const isClientLeadRecord = (l?: Partial<Lead> | null): boolean => {
  if (!l) return false;
  if (isRecordInSterseStatus(l) || l.isSharedLead) return false;
  if (isCerereRecord(l)) return false;
  return !isPropertyRecord(l);
};

/**
 * Matches soft-deleted/archived cerere records (`status === 'Sterse' | 'Arhivate'` or `deletedAt != null`).
 */
export const isDeletedCerereRecord = (l?: Partial<Lead> | null): boolean => {
  if (!l || l.isSharedLead) return false;
  if (!isRecordInSterseStatus(l)) return false;
  if (l.entityKind === 'cerere') return true;
  const code = String(l.propertyId || '').trim().toUpperCase();
  return isAgencyCerereId(code);
};

/**
 * Matches soft-deleted/archived property records (`status === 'Sterse' | 'Arhivate'` or `deletedAt != null`)
 * while excluding client leads, cereri, and global shared pool items.
 */
export const isDeletedPropertyRecord = (l?: Partial<Lead> | null): boolean => {
  if (!l || l.isSharedLead) return false;
  if (!isRecordInSterseStatus(l)) return false;
  if (isDeletedCerereRecord(l)) return false;
  if (l.entityKind === 'lead') return false;

  const code = String(l.propertyId || '').trim().toUpperCase();
  if (isAgencyCerereId(code) || isAgencyLeadId(code)) return false;
  if (isAgencyPropertyId(code) || l.entityKind === 'property') return true;

  const explicitType = String(l.leadType || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (explicitType.includes('chirias') || explicitType.includes('cumparator')) {
    return false;
  }

  if (isDailyLeadId(code)) return false;
  return getLeadRole(l) === 'Proprietar';
};

/**
 * Matches soft-deleted/archived client lead records (`status === 'Sterse' | 'Arhivate'` or `deletedAt != null`).
 */
export const isDeletedLeadRecord = (l?: Partial<Lead> | null): boolean => {
  if (!l || l.isSharedLead) return false;
  if (!isRecordInSterseStatus(l)) return false;
  if (isDeletedCerereRecord(l)) return false;
  return !isDeletedPropertyRecord(l);
};

export const getPropertyStage = (l?: Partial<Lead> | null): PropertyStage => {
  if (isRecordInSterseStatus(l)) return 'Sterse';
  const status = String(l?.status || '');
  if (status === 'Convertite' || status === 'Convertit') return 'Convertite';
  if (status === 'Pierdute' || status === 'Pierdut') return 'Pierdute';
  if (status === 'Prospectare') return 'Prospectare';
  if (status === 'Antecontract') return 'Antecontract';
  if (LEGACY_PROPERTY_PORTFOLIO_STATUSES.has(status)) return 'Portofoliu';
  return 'Disponibile';
};

export const getRecordTransactionSection = (l?: Partial<Lead> | null): TransactionSection => {
  if (!l) return 'Vanzare';

  const role = getLeadRole(l);
  if (role === 'Chirias') return 'Inchiriere';
  if (role === 'Cumparator') return 'Vanzare';

  const txRaw =
    l.transactionType ||
    l.extractedData?.crmData?.detaliiGenerale?.tranzactie ||
    '';
  const txNorm = String(txRaw)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (txNorm.includes('inchir')) return 'Inchiriere';
  if (txNorm.includes('vanz') || txNorm.includes('cump')) return 'Vanzare';

  const code = String(l.propertyId || '').trim().toUpperCase();
  if (
    LEAD_RENT_ID_REGEX.test(code) ||
    CERERE_RENT_ID_REGEX.test(code) ||
    PROPERTY_RENT_ID_REGEX.test(code)
  ) {
    return 'Inchiriere';
  }
  return 'Vanzare';
};

export const getPropertyCategory = (l?: Partial<Lead> | null): PropertyCategory => {
  return getRecordTransactionSection(l);
};

export const getLeadCategory = (l?: Partial<Lead> | null): LeadCategory => {
  const role = getLeadRole(l);
  if (role === 'Proprietar') return 'Proprietari';
  if (role === 'Chirias') return 'Inchiriere';
  if (role === 'Cumparator') return 'Cumparare';
  const txNorm = String(l?.transactionType || '')
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return txNorm.includes('inchir') ? 'Inchiriere' : 'Cumparare';
};

export const getCerereCategory = (l?: Partial<Lead> | null): CerereCategory => {
  return getRecordTransactionSection(l);
};

export const getLeadPipelineStatus = (l?: Partial<Lead> | null): LeadPipelineStatus => {
  if (isRecordInSterseStatus(l)) return 'Sterse';
  const status = String(l?.status || '').trim();
  if (status === 'Calificat' || status === 'Calificata' || status === 'Calificate') return 'Calificat';
  if (status === 'InLucru' || status === 'În lucru' || status === 'In lucru') return 'InLucru';
  if (status === 'Convertit' || status === 'Convertite') return 'Convertit';
  if (status === 'Pierdut' || status === 'Pierdute') return 'Pierdut';
  if (status === 'Inactiv' || status === 'Inactive') return 'Inactiv';
  return 'Nou';
};

export const getLeadPipelineStatusLabel = (status: LeadPipelineStatus): string => {
  return LEAD_PIPELINE_STATUSES.find((item) => item.id === status)?.label || status;
};

export const getCererePipelineStatus = (l?: Partial<Lead> | null): CererePipelineStatus => {
  if (isRecordInSterseStatus(l)) return 'Sterse';
  const status = String(l?.status || '').trim();
  if (status === 'Vizionare' || status === 'Vizionari' || status === 'Vizionări') return 'Vizionare';
  return getLeadPipelineStatus(l);
};

export const getCererePipelineStatusLabel = (status: CererePipelineStatus): string => {
  return CERERE_PIPELINE_STATUSES.find((item) => item.id === status)?.label || status;
};

export const getRecordStatusDisplayLabel = (l?: Partial<Lead> | null): string => {
  if (!l) return '';
  if (isPropertyRecord(l)) {
    return getPropertyStage(l);
  }
  if (isCerereRecord(l)) {
    return getCererePipelineStatusLabel(getCererePipelineStatus(l));
  }
  return getLeadPipelineStatusLabel(getLeadPipelineStatus(l));
};

export interface PropertyCriteriaData {
  buildingType: "Apartament" | "Casa/Vila" | "Teren" | "Spatiu Comercial" | string;
  pret?: string;
  minBudget: string;
  maxBudget: string;
  modalitateAchizitie: string;
  tipAchizitieAcceptat?: string[];
  tva?: string;
  comision?: string;
  contractDurata?: string;
  avans?: string;
  garantie?: string;
  situatieJuridica?: string;
  disponibilitate?: string;
  cetatenie: string;
  cetatenieList?: string[];
  animal: string;
  animaleList?: string[];
  profil?: string[];
  copii?: string;
  terenCategorie: string;
  terenClasificare: string;
  comercialCategorie: string;
  compartimentare: string;
  selectedRooms: string[];
  selectedBaths: string[];
  selectedFloors: string[];
  totalFloors: string;
  casaSubsol: boolean;
  casaDemisol: boolean;
  casaParter: boolean;
  casaEtajePesteParter: string;
  mobilare: string;
  utilare: string;
  tipParcare: string;
  numarLocuriParcare: string;
  zoneList: string[];
  zona?: string;
  sector?: string;
  strada?: string;
  numar?: string;
  bloc?: string;
  scara?: string;
  adresaEtaj?: string;
  apartament?: string;
  latitude?: string | number;
  longitude?: string | number;
  approxLatitude?: string | number;
  approxLongitude?: string | number;
  approxRadius?: string | number;
  locationPublishMode?: "none" | "approximate" | "exact";
  propertyTitle?: string;
  requirements: string;
  notes?: string;
  anulConstructiei?: string;
  anulUltimeiRenovari?: string;
  anConstructieMin: string;
  anConstructieMax: string;
  suprafataUtila?: string;
  suprafataConstruita?: string;
  suprafataTeren?: string;
  suprafataUtilaMin: string;
  suprafataUtilaMax: string;
  suprafataConstruitaMin: string;
  suprafataConstruitaMax: string;
  suprafataCurteMin: string;
  suprafataCurteMax: string;
  suprafataTerenMin: string;
  suprafataTerenMax: string;
  frontStradal: string;
  stareInterior: string;
  sistemIncalzire: string;
  metodaIncalzire: string;
  sursaRacire?: string;
  metodaRacire?: string;
  lift: string;
  gradina: string;
  balcoaneTeraseLogii: string[];
  utilitati: string[];
  serviciiImobil: string[];
  selectedContacts?: Array<{ id: string; code: string; name: string; phone?: string }>;
  agentId?: string;
  agentCode?: string;
  agentName?: string;
  agentRole?: string;
  agentPhone?: string;
  agentEmail?: string;
  interesatiContacts?: Array<{ id: string; code: string; name: string; phone?: string }>;
  propuseContacts?: Array<{ id: string; code: string; name: string; phone?: string }>;
  interesatDeProperties?: Array<{ id: string; code: string; title: string; zone?: string; price?: string }>;
  propuseProperties?: Array<{ id: string; code: string; title: string; zone?: string; price?: string }>;
  rampeDizabilitati?: string;
  blocAcces?: string;
  blocSpatii?: string;
  blocSpatiiList?: string[];
  blocDotari?: string;
  blocDotariList?: string[];
  blocServicii?: string;
  blocServiciiList?: string[];
  imprejurimiEducatie?: string;
  imprejurimiComert?: string;
  imprejurimiBenzinarii?: string;
  imprejurimiSanatate?: string;
  imprejurimiRelaxare?: string;
  imprejurimiDivertisment?: string;
  imprejurimiObiective?: string;
  propertyCountry?: string;
  propertyCity?: string;
  transportTramvaie?: string[];
  transportAutobuze?: string[];
  transportTroleibuze?: string[];
  transportMetrou?: string[];
  // Informații intermediere (Închirieri & Vânzări)
  intermediereTip?: string;
  intermediereComision?: string;
  intermediereContract?: string;
  intermediereContractFileUrl?: string;
  intermediereContractFileKey?: string;
  intermediereContractFileName?: string;
  intermediereContractIds?: Array<{
    id: string;
    contractCode: string;
    templateName?: string;
    documentType?: string;
    status?: string;
  }>;
  intermediereObservatii?: string;
  // Profil chiriaș (Închirieri -> Proprietăți / Intern)
  chiriasDoritProfil?: string[];
  chiriasDoritCategoriiEvitat?: string[];
  chiriasDoritAnimale?: string;
  chiriasDoritFumatori?: string;
  chiriasDoritDurataMinima?: string;
  chiriasDoritObservatii?: string;
  // Profil cumpărător (Vânzări -> Proprietăți / Intern)
  cumparatorDoritTipFinantare?: string;
  cumparatorDoritSumaCash?: string;
  cumparatorDoritSumaCredit?: string;
  cumparatorDoritStadiuFinantare?: string;
  cumparatorDoritPlata?: string[];
  cumparatorDoritTip?: string;
  cumparatorDoritTermenEliberare?: string;
  cumparatorDoritObservatii?: string;
  // Situație acte (Vânzări -> Proprietăți / Intern)
  acteTipProprietate?: string;
  acteCadastruIntabulare?: string;
  acteCertificatEnergetic?: string;
  acteSarciniIpoteci?: string;
  acteObservatii?: string;
}

export interface SimilarPublicPropertySummary {
  id: string;
  propertyId?: string;
  shareCode?: string;
  title: string;
  price?: string;
  zone?: string;
  rooms?: string;
  usefulArea?: number | string;
  coverImage?: string;
  transactionType?: string;
  categoria?: string;
}

export interface Lead {
  id?: string;
  propertyId?: string;
  similarProperties?: SimilarPublicPropertySummary[];
  entityKind?: 'lead' | 'property' | 'cerere';
  sourceLeadId?: string;
  convertedCerereId?: string;
  contactId?: string;
  contactIds?: string[];
  url: string;
  title: string;
  zone: string;
  price: string;
  ownerName: string;
  ownerPhone: string;
  transactionType: "Vânzare" | "Închiriere";
  categoria: string;
  status: LeadStatus;
  leadType?: LeadRole | string;
  buildingType?: string;
  minBudget?: string;
  maxBudget?: string;
  modalitateAchizitie?: string;
  tipAchizitieAcceptat?: string[];
  cetatenie?: string;
  cetatenieList?: string[];
  animal?: string;
  animaleList?: string[];
  profil?: string[];
  copii?: string;
  terenCategorie?: string;
  terenClasificare?: string;
  comercialCategorie?: string;
  baths?: string;
  selectedRooms?: string[];
  selectedBaths?: string[];
  selectedFloors?: string[];
  totalFloors?: string;
  casaSubsol?: boolean;
  casaDemisol?: boolean;
  casaParter?: boolean;
  casaEtajePesteParter?: string;
  mobilare?: string;
  utilare?: string;
  parcare?: string;
  tipParcare?: string;
  numarLocuriParcare?: string;
  sursaIncalzire?: string;
  modIncalzire?: string;
  city?: string;
  propertyCity?: string;
  zoneList?: string[];
  zona?: string;
  sector?: string;
  strada?: string;
  numar?: string;
  bloc?: string;
  scara?: string;
  adresaEtaj?: string;
  apartament?: string;
  lat?: number | null;
  lng?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  approxLat?: number | null;
  approxLng?: number | null;
  approxRadius?: number | null;
  locationPublishMode?: "none" | "approximate" | "exact";
  requirements?: string;
  anulConstructiei?: string;
  anulUltimeiRenovari?: string;
  anConstructieMin?: string;
  anConstructieMax?: string;
  constructionYear?: string;
  suprafataUtila?: string;
  suprafataConstruita?: string;
  suprafataTeren?: string;
  suprafataUtilaMin?: string;
  suprafataUtilaMax?: string;
  suprafataConstruitaMin?: string;
  suprafataConstruitaMax?: string;
  suprafataCurteMin?: string;
  suprafataCurteMax?: string;
  suprafataTerenMin?: string;
  suprafataTerenMax?: string;
  frontStradal?: string;
  stareInterior?: string;
  lift?: string;
  rampeDizabilitati?: string;
  gradina?: string;
  balcoaneTeraseLogii?: string[];
  utilitati?: string[];
  serviciiImobil?: string[];
  interesatiContactIds?: string[];
  propuseContactIds?: string[];
  interesatDePropertyIds?: string[];
  propusePropertyIds?: string[];
  criteriiFormular?: PropertyCriteriaData;
  coverImage?: string;
  images?: string[];
  aiCoverEnhancement?: CoverAiEnhancementMeta | null;
  notes?: string;
  extractedData?: ExtractionResult;
  createdByName?: string;
  createdByEmail?: string;
  createdByUid?: string;
  author?: string;
  agent?: string;
  agentId?: string;
  agentCode?: string;
  agentEmail?: string;
  agentUid?: string;
  isSharedLead?: boolean;
  sharedLeadId?: string;
  sourceGlobalId?: string;
  sourcePropertyId?: string;
  normalizedSourceUrl?: string;
  canonicalVersion?: number;
  origin?: CanonicalLeadOrigin;
  isDetached?: boolean;
  detachedAt?: string | null;
  detachedReason?: CanonicalDetachReason | null;
  globalStatus?: GlobalPoolStatus;
  archivedAt?: string | null;
  description?: string;
  _globalHydrated?: boolean;
  source?: string;
  docVersion?: number;
  isSummary?: boolean;
  deletedAt?: string | null;
  priceNumeric?: number;
  usefulArea?: number;
  rooms?: string;
  compartimentare?: string;
  floor?: string;
  constructieBuckets?: string[];
  olxCategoryId?: number;
  coverThumbUrl?: string;
  publishedAt?: string;
  searchTokens?: string[];
  canonicalSpecs?: CanonicalPropertySpecs;
  portalExtensions?: PortalExtensionsMap;
  createdAt: any;
  updatedAt: any;
  lastMovedAt?: any;
}

const LEADS_COLLECTION = 'leads';

function getLeadTimeMs(lead: Lead): number {
  const raw = lead.updatedAt || lead.createdAt;
  if (!raw) return 0;
  if (typeof raw?.toMillis === 'function') return raw.toMillis();
  if (typeof raw === 'number') return raw;
  const parsed = Date.parse(String(raw));
  return Number.isNaN(parsed) ? 0 : parsed;
}

async function syncLeadPublicShareAfterSave(persisted: Lead | null | undefined): Promise<void> {
  if (!persisted) return;
  try {
    await publishPublicShareSnapshot(persisted, {
      tenantId: (persisted as any).tenantId || getActiveCrmTenantId(),
      force: true,
    });
  } catch {
    // Non-fatal: canonical Firestore write already succeeded
  }
}

async function hydrateLeadIfPointer(record: Lead): Promise<Lead> {
  if (!record) return record;
  if (isUneditedGlobalPointer(record)) {
    const globalId = record.sourceGlobalId || record.sharedLeadId;
    if (globalId) {
      const globalBase = await platformAutoCrawlService.getSharedLeadById(globalId).catch(() => null);
      if (globalBase) {
        return hydrateCanonicalLead<Lead>(record, globalBase);
      }
    }
  }
  return hydrateCanonicalLead<Lead>(record);
}

/**
 * Copy-on-Write (Fork-on-Edit) mutation engine:
 * - If `leadId` is an unedited 1:1 Global Pool pointer (`isDetached === false`) inside the agency
 *   and `patch` edits >= 1 property field, touches media, adds CRM links/notes, or moves stage
 *   out of `Disponibile`, automatically hydrates the Global Pool base, applies `patch`, marks
 *   `isDetached: true`, and persists a full standalone agency-private copy.
 * - If `leadId` does not yet exist in the agency (direct action from Global Pool), forks it into
 *   the current agency tenant only (`isDetached: true`), leaving Global Pool & other agencies 100% untouched.
 */
async function updateOrForkSharedLead(leadId: string, patch: Record<string, any>): Promise<Lead> {
  const currentAgencyDoc = await crmApiClient
    .getById<Lead>(LEADS_COLLECTION, leadId)
    .catch(() => null);

  if (currentAgencyDoc) {
    const detachCheck = shouldDetachAgencyRecord(currentAgencyDoc, patch);
    if (detachCheck.detach) {
      const globalId = currentAgencyDoc.sourceGlobalId || currentAgencyDoc.sharedLeadId;
      const globalBase = globalId
        ? await platformAutoCrawlService.getSharedLeadById(globalId).catch(() => null)
        : null;
      const detachedPayload = materializeDetachedAgencyCopy({
        agencyDoc: currentAgencyDoc,
        globalBase,
        patch,
        reason: detachCheck.reason || "field_edit",
      });
      // Strip immutable server-managed fields before PATCH
      delete detachedPayload.id;
      delete detachedPayload.tenantId;
      delete detachedPayload.createdAt;
      const persisted = await crmApiClient.update<Lead>(LEADS_COLLECTION, leadId, detachedPayload);
      return hydrateCanonicalLead<Lead>(persisted);
    }

    const persisted = await crmApiClient.update<Lead>(LEADS_COLLECTION, leadId, patch);
    return await hydrateLeadIfPointer(persisted);
  }

  // Fallback: if this is a shared platform lead not yet copied into this agency's tenant store,
  // fork a standalone detached agency-local copy so Global Pool & other agencies stay unaffected.
  const shared = await platformAutoCrawlService.getSharedLeadById(leadId);
  if (!shared) {
    return await crmApiClient.update<Lead>(LEADS_COLLECTION, leadId, patch);
  }

  const detachedFork = materializeDetachedAgencyCopy({
    agencyDoc: {
      ...shared,
      id: leadId,
      sourceGlobalId: shared.id || leadId,
      sharedLeadId: shared.id || leadId,
      sourcePropertyId: shared.propertyId,
      origin: "global_pool_import",
      isDetached: false,
      isSharedLead: false,
    },
    globalBase: shared,
    patch,
    reason: "manual_fork",
  });

  const currentPropId = String(detachedFork.propertyId || "").trim();
  if (!currentPropId || isDailyLeadId(currentPropId)) {
    if (shared.propertyId && !detachedFork.sourcePropertyId) {
      detachedFork.sourcePropertyId = shared.propertyId;
    }
    delete detachedFork.propertyId;
  }

  const created = await crmApiClient.create<Lead>(LEADS_COLLECTION, detachedFork);
  return hydrateCanonicalLead<Lead>(created);
}

/**
 * Builds a clean new Cerere creation payload cloning all details from a converted Lead,
 * stripping source-only identifiers/timestamps and placing the new Cerere in status `Nou`.
 */
export function buildCererePayloadFromLead(
  sourceLead: Lead
): Omit<Lead, 'id' | 'createdAt' | 'updatedAt' | 'lastMovedAt'> {
  const {
    id: sourceId,
    propertyId: _sourcePropertyId,
    createdAt: _createdAt,
    updatedAt: _updatedAt,
    lastMovedAt: _lastMovedAt,
    convertedCerereId: _convertedCerereId,
    isSummary: _isSummary,
    docVersion: _docVersion,
    deletedAt: _deletedAt,
    isSharedLead: _isSharedLead,
    sharedLeadId: _sharedLeadId,
    sourceGlobalId: _sourceGlobalId,
    sourcePropertyId: _origSourcePropertyId,
    detachedAt: _detachedAt,
    detachedReason: _detachedReason,
    _globalHydrated: _ignoredHydrated,
    ...clonedFields
  } = sourceLead as Lead & Record<string, any>;

  const resolvedTransactionType: "Vânzare" | "Închiriere" =
    getRecordTransactionSection(sourceLead) === 'Inchiriere' ? 'Închiriere' : 'Vânzare';

  return {
    ...clonedFields,
    entityKind: 'cerere',
    status: 'Nou',
    origin: 'lead_conversion',
    isDetached: true,
    transactionType: resolvedTransactionType,
    ...(sourceId ? { sourceLeadId: sourceId } : {}),
  };
}

export const leadsService = {
  addLead: async (leadData: Omit<Lead, 'id' | 'createdAt' | 'updatedAt' | 'lastMovedAt'>) => {
    const isProperty = isPropertyRecord(leadData);

    const resolvedStatus: LeadStatus = isProperty
      ? (!leadData.status || leadData.status === 'Noi' || leadData.status === 'Noua'
          ? 'Disponibile'
          : leadData.status)
      : (leadData.status || 'Nou');

    let propertyId = leadData.propertyId;
    let sourcePropertyId = leadData.sourcePropertyId;

    if (!propertyId || isDailyLeadId(propertyId)) {
      if (propertyId && isDailyLeadId(propertyId) && !sourcePropertyId) {
        sourcePropertyId = propertyId;
      }
      const entityType = resolveLeadOrPropertyEntityType({
        ...leadData,
        status: resolvedStatus,
      });
      propertyId = await entityIdService.getNextId(entityType);
    }

    let finalTitle = leadData.title;
    let finalExtractedData = leadData.extractedData;
    let finalCriteriiFormular = leadData.criteriiFormular;
    const shouldApplyTitleRule = isProperty;
    const isManualTitle = Boolean((leadData.extractedData as any)?.titleManuallyEdited);
    const automationSource = (leadData.extractedData as any)?.automationSource;

    if (shouldApplyTitleRule && !isManualTitle && automationSource) {
      let titleRule = automationSettingsService.getCachedTitleRule();
      try {
        const fetched = await automationSettingsService.fetchTitleRule();
        if (fetched?.titleRule) {
          titleRule = fetched.titleRule;
        }
      } catch {
        // Fallback to cached rule
      }
      if (titleRule?.enabled) {
        const rebuilt = buildTitleFromAutomationRule(titleRule, {
          ...automationSource,
          propertyId,
        });
        if (rebuilt) {
          const oldTitle = finalTitle;
          finalTitle = rebuilt;
          if (finalCriteriiFormular) {
            finalCriteriiFormular = {
              ...finalCriteriiFormular,
              propertyTitle: rebuilt,
            };
          }
          if (finalExtractedData) {
            const existingDesc = finalExtractedData.crmData?.descriere;
            const nextContinut =
              oldTitle && typeof existingDesc?.continut === 'string'
                ? existingDesc.continut.replace(oldTitle, rebuilt)
                : existingDesc?.continut ?? '';
            const nextCrm = finalExtractedData.crmData
              ? {
                  ...finalExtractedData.crmData,
                  ...(finalCriteriiFormular
                    ? { criteriiFormular: { ...finalCriteriiFormular } }
                    : {}),
                  descriere: {
                    disponibilitate: existingDesc?.disponibilitate ?? '',
                    video: existingDesc?.video ?? '',
                    turVirtual: existingDesc?.turVirtual ?? '',
                    ...(existingDesc || {}),
                    titlu: rebuilt,
                    continut: nextContinut,
                  },
                }
              : finalExtractedData.crmData;
            finalExtractedData = {
              ...finalExtractedData,
              originalTitle: rebuilt,
              crmData: nextCrm,
            };
          }
        }
      }
    }

    const canonicalCreatePayload = normalizeCanonicalLeadForWrite(
      {
        ...leadData,
        status: resolvedStatus,
        title: finalTitle,
        ...(finalCriteriiFormular ? { criteriiFormular: finalCriteriiFormular } : {}),
        ...(sourcePropertyId ? { sourcePropertyId } : {}),
        extractedData: finalExtractedData,
        propertyId,
        isSharedLead: false,
        isDetached: true,
        origin:
          leadData.origin ||
          (leadData.sourceLeadId
            ? 'lead_conversion'
            : leadData.url
              ? 'agency_url_import'
              : 'agency_manual'),
      },
      { isGlobalPool: false, preservePointerMode: false }
    );

    const created = await crmApiClient.create<Lead>(LEADS_COLLECTION, canonicalCreatePayload);
    const hydrated = hydrateCanonicalLead<Lead>(created);
    await syncLeadPublicShareAfterSave(hydrated);
    return hydrated;
  },

  updateLeadStatus: async (leadId: string, newStatus: LeadStatus) => {
    const patch: Partial<Lead> =
      newStatus === 'Sterse'
        ? { status: newStatus, deletedAt: new Date().toISOString() }
        : { status: newStatus, deletedAt: null };
    const persisted = await updateOrForkSharedLead(leadId, patch);
    await syncLeadPublicShareAfterSave(persisted);
    return persisted;
  },

  updateLeadData: async (leadId: string, data: Partial<Lead>) => {
    const persisted = await updateOrForkSharedLead(leadId, data);
    await syncLeadPublicShareAfterSave(persisted);
    return persisted;
  },

  updateNestedField: async (leadId: string, fieldPath: string, value: any) => {
    const persisted = await updateOrForkSharedLead(leadId, { [fieldPath]: value });
    await syncLeadPublicShareAfterSave(persisted);
    return persisted;
  },

  subscribeToLeads: (
    callback: (leads: Lead[]) => void,
    options?: {
      limit?: number;
      entityKind?: 'lead' | 'property' | 'cerere';
      transactionType?: 'Închiriere' | 'Vânzare';
      excludeDeleted?: boolean;
      onPageMeta?: (meta: {
        tailCursor: unknown | null;
        hasMore: boolean;
        fromCache: boolean;
        isSlimProjection: boolean;
      }) => void;
    }
  ) => {
    return crmApiClient.subscribe<Lead>(
      LEADS_COLLECTION,
      (items) => {
        const sorted = [...items].sort((a, b) => getLeadTimeMs(b) - getLeadTimeMs(a));
        callback(sorted);
      },
      {
        limit: options?.limit,
        entityKind: options?.entityKind,
        transactionType: options?.transactionType,
        excludeDeleted: options?.excludeDeleted,
        onPageMeta: options?.onPageMeta,
        transform: (leads) =>
          leads.map((data) => ({
            ...data,
            status: mapStatus(data.status || ''),
          })),
      }
    );
  },

  fetchLeadsPage: async (options?: {
    pageSize?: number;
    cursor?: unknown;
    entityKind?: 'lead' | 'property' | 'cerere';
    transactionType?: 'Închiriere' | 'Vânzare';
    excludeDeleted?: boolean;
  }): Promise<{
    items: Lead[];
    nextCursor: unknown | null;
    hasMore: boolean;
    fromCache: boolean;
  }> => {
    const page = await crmApiClient.listPage<Lead>(LEADS_COLLECTION, {
      pageSize: options?.pageSize ?? 50,
      cursor: options?.cursor,
      entityKind: options?.entityKind,
      transactionType: options?.transactionType,
      excludeDeleted: options?.excludeDeleted,
      orderByField: 'updatedAt',
      orderDirection: 'desc',
    });
    return {
      ...page,
      items: page.items.map((data) => ({
        ...data,
        status: mapStatus(data.status || ''),
      })),
    };
  },

  fetchDeletedRecords: async (
    section: 'Lead-uri' | 'Cereri' | 'Proprietati',
    transactionSection?: TransactionSection
  ): Promise<Lead[]> => {
    const tenantId = getActiveCrmTenantId();
    const collectedById = new Map<string, Lead>();

    const matchesSection = (mapped: Lead): boolean => {
      if (section === 'Lead-uri') return isDeletedLeadRecord(mapped);
      if (section === 'Cereri') return isDeletedCerereRecord(mapped);
      return isDeletedPropertyRecord(mapped);
    };

    const ingestRecord = (raw: Record<string, any>, isSummaryDoc: boolean) => {
      if (!raw) return;
      const base = isSummaryDoc
        ? (summaryToLeadRecord(raw as any) as Lead)
        : (raw as Lead);
      const hydrated = hydrateEntityTimestamps(base) as Lead;
      const mapped: Lead = {
        ...hydrated,
        status: mapStatus(hydrated.status || 'Sterse'),
      };
      if (!matchesSection(mapped)) return;
      if (transactionSection && getRecordTransactionSection(mapped) !== transactionSection) {
        return;
      }
      const key = String(mapped.id || mapped.propertyId || '').trim();
      if (!key) return;
      if (!collectedById.has(key)) {
        collectedById.set(key, mapped);
      }
    };

    try {
      if (tenantId && auth.currentUser) {
        const summaryRef = collection(db, 'tenants', tenantId, 'leads_summary');
        const [deletedSnap, archivedSnap] = await Promise.all([
          getDocs(query(summaryRef, where('status', '==', 'Sterse'), limit(150))).catch(() => null),
          getDocs(query(summaryRef, where('status', '==', 'Arhivate'), limit(150))).catch(
            () => null
          ),
        ]);
        deletedSnap?.docs.forEach((docSnap) => {
          ingestRecord({ id: docSnap.id, ...docSnap.data() }, true);
        });
        archivedSnap?.docs.forEach((docSnap) => {
          ingestRecord({ id: docSnap.id, ...docSnap.data() }, true);
        });

        // Also check canonical `leads` when summary projection is empty or has legacy statuses
        if (collectedById.size === 0) {
          const canonicalRef = collection(db, 'tenants', tenantId, LEADS_COLLECTION);
          const [roSnap, enSnap, archSnap] = await Promise.all([
            getDocs(query(canonicalRef, where('status', '==', 'Sterse'), limit(100))).catch(
              () => null
            ),
            getDocs(query(canonicalRef, where('status', '==', 'deleted'), limit(100))).catch(
              () => null
            ),
            getDocs(query(canonicalRef, where('status', '==', 'Arhivate'), limit(100))).catch(
              () => null
            ),
          ]);
          roSnap?.docs.forEach((docSnap) => {
            ingestRecord({ id: docSnap.id, ...docSnap.data() }, false);
          });
          enSnap?.docs.forEach((docSnap) => {
            ingestRecord({ id: docSnap.id, ...docSnap.data() }, false);
          });
          archSnap?.docs.forEach((docSnap) => {
            ingestRecord({ id: docSnap.id, ...docSnap.data() }, false);
          });
        }
      }
    } catch (directErr) {
      console.warn('[leadsService] Direct Firestore fetchDeletedRecords failed, using API:', directErr);
    }

    if (collectedById.size === 0) {
      try {
        const [apiDeleted, apiArchived] = await Promise.all([
          crmApiClient
            .list<Record<string, any>>('leads_summary', { status: 'Sterse', limit: 200 })
            .catch(() => []),
          crmApiClient
            .list<Record<string, any>>('leads_summary', { status: 'Arhivate', limit: 200 })
            .catch(() => []),
        ]);
        apiDeleted.forEach((item) => ingestRecord(item, true));
        apiArchived.forEach((item) => ingestRecord(item, true));
      } catch (apiErr) {
        console.warn('[leadsService] API fetchDeletedRecords fallback failed:', apiErr);
      }
    }

    const getDeletedSortMs = (item: Lead): number => {
      if (item.deletedAt) {
        const parsed = Date.parse(String(item.deletedAt));
        if (!Number.isNaN(parsed)) return parsed;
      }
      return getLeadTimeMs(item);
    };

    return Array.from(collectedById.values()).sort(
      (a, b) => getDeletedSortMs(b) - getDeletedSortMs(a)
    );
  },

  fetchDeletedProperties: async (
    transactionSection?: TransactionSection
  ): Promise<Lead[]> => {
    return leadsService.fetchDeletedRecords('Proprietati', transactionSection);
  },

  searchLeads: async (
    queryText: string,
    options?: { limit?: number }
  ): Promise<Lead[]> => {
    const trimmed = String(queryText || '').trim();
    if (trimmed.length < 2) return [];
    const results = await crmApiClient.searchLeads<Lead>(trimmed, {
      limit: options?.limit ?? 20,
    });
    return results
      .map((data) => ({
        ...data,
        status: mapStatus(data.status || ''),
      }))
      .sort((a, b) => getLeadTimeMs(b) - getLeadTimeMs(a));
  },

  findAgencyLeadByUrl: async (rawUrl: string): Promise<Lead | null> => {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return null;
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const normUrl = normalizeCanonicalSourceUrl(withProtocol);
    const slugId = extractOlxSlugId(withProtocol);
    const tenantId = getActiveCrmTenantId();

    const matchesTargetUrl = (candidate: Partial<Lead> | null | undefined): boolean => {
      if (!candidate || candidate.status === 'Sterse' || candidate.deletedAt || candidate.isSharedLead) {
        return false;
      }
      if (slugId && (candidate.sourceGlobalId === `shl_olx_${slugId}` || candidate.sharedLeadId === `shl_olx_${slugId}`)) {
        return true;
      }
      if (slugId && candidate.id === `shl_olx_${slugId}`) return true;
      if (normUrl && candidate.normalizedSourceUrl && candidate.normalizedSourceUrl === normUrl) {
        return true;
      }
      if (!candidate.url) return false;
      const candNorm = normalizeCanonicalSourceUrl(candidate.url);
      if (normUrl && candNorm && candNorm === normUrl) return true;
      if (slugId && extractOlxSlugId(candidate.url) === slugId) return true;
      return false;
    };

    try {
      // 1. Direct O(1) lookup if copied from Super Admin shared pool under deterministic OLX doc ID
      if (tenantId && auth.currentUser && slugId) {
        const deterministicId = `shl_olx_${slugId}`;
        const directSnap = await getDoc(doc(db, 'tenants', tenantId, LEADS_COLLECTION, deterministicId));
        if (directSnap.exists()) {
          const rec = hydrateEntityTimestamps({
            ...(directSnap.data() as Record<string, any>),
            id: directSnap.id,
          }) as Lead;
          if (matchesTargetUrl(rec)) {
            const hydrated = await hydrateLeadIfPointer(rec);
            return { ...hydrated, status: mapStatus(hydrated.status || '') };
          }
        }
      }

      // 2. Indexed O(1) equality lookup on canonical `normalizedSourceUrl` (finds forked & private URLs)
      if (tenantId && auth.currentUser && normUrl) {
        const colRef = collection(db, 'tenants', tenantId, LEADS_COLLECTION);
        const normSnap = await getDocs(
          query(colRef, where('normalizedSourceUrl', '==', normUrl), limit(3))
        );
        for (const d of normSnap.docs) {
          const rec = hydrateEntityTimestamps({
            ...(d.data() as Record<string, any>),
            id: d.id,
          }) as Lead;
          if (matchesTargetUrl(rec)) {
            const hydrated = await hydrateLeadIfPointer(rec);
            return { ...hydrated, status: mapStatus(hydrated.status || '') };
          }
        }
      }

      // 3. Indexed equality queries on legacy `url` (bounded to limit(3) — never a collection scan)
      if (tenantId && auth.currentUser) {
        const urlCandidates = Array.from(
          new Set(
            [
              withProtocol,
              trimmed,
              normUrl,
              normUrl ? `${normUrl}/` : '',
              withProtocol.replace(/\/+$/, ''),
            ].filter(Boolean)
          )
        );
        const colRef = collection(db, 'tenants', tenantId, LEADS_COLLECTION);
        for (const candidateUrl of urlCandidates) {
          const snap = await getDocs(
            query(colRef, where('url', '==', candidateUrl), limit(3))
          );
          for (const d of snap.docs) {
            const rec = hydrateEntityTimestamps({
              ...(d.data() as Record<string, any>),
              id: d.id,
            }) as Lead;
            if (matchesTargetUrl(rec)) {
              const hydrated = await hydrateLeadIfPointer(rec);
              return { ...hydrated, status: mapStatus(hydrated.status || '') };
            }
          }
        }
      }

      // 4. Indexed searchTokens lookup for OLX slug (e.g. URL query params / path slug changed)
      if (slugId && slugId.length >= 3) {
        const tokenCandidates = await leadsService.searchLeads(slugId, { limit: 5 });
        const matchedSummary = tokenCandidates.find((item) => matchesTargetUrl(item));
        if (matchedSummary?.id) {
          const full = await leadsService.getLead(matchedSummary.id);
          return full || matchedSummary;
        }
      }

      return null;
    } catch (err) {
      console.warn('[leadsService] findAgencyLeadByUrl failed:', err);
      return null;
    }
  },

  getLead: async (leadId: string): Promise<Lead | null> => {
    try {
      const found = await crmApiClient.getById<Lead>(LEADS_COLLECTION, leadId);
      if (found) {
        const hydrated = await hydrateLeadIfPointer(found);
        return {
          ...hydrated,
          status: mapStatus(hydrated.status || ''),
        };
      }
      const shared = await platformAutoCrawlService.getSharedLeadById(leadId);
      if (!shared) return null;
      return {
        ...hydrateCanonicalLead<Lead>(shared),
        status: mapStatus(shared.status || 'Noi'),
      };
    } catch (error) {
      console.warn(`[leadsService] getLead failed for ${leadId}:`, error);
      return null;
    }
  },

  deleteLead: async (leadId: string) => {
    const existingBeforeDelete = await crmApiClient
      .getById<Lead>(LEADS_COLLECTION, leadId)
      .catch(() => null);

    // If this agency record was imported from Global Pool and is NOT yet in Sterse,
    // soft-delete it first inside THIS agency ONLY (`status: "Sterse"`).
    // Once already in `Sterse` / `Arhivate`, calling `deleteLead` permanently removes the agency's copy
    // while leaving Global Pool & other agencies 100% untouched.
    if (
      existingBeforeDelete &&
      (existingBeforeDelete.sourceGlobalId || existingBeforeDelete.sharedLeadId) &&
      !isRecordInSterseStatus(existingBeforeDelete)
    ) {
      await crmApiClient.update<Lead>(LEADS_COLLECTION, leadId, {
        status: 'Sterse',
        deletedAt: new Date().toISOString(),
      });
      await deletePublicShareSnapshot(existingBeforeDelete, {
        tenantId: getActiveCrmTenantId(),
      }).catch(() => {});
      return;
    }

    try {
      await crmApiClient.remove(LEADS_COLLECTION, leadId);
      await deletePublicShareSnapshot(existingBeforeDelete || { id: leadId }, {
        tenantId: getActiveCrmTenantId(),
      }).catch(() => {});
    } catch (err) {
      // If deleting a shared platform lead from an agency view, write a lightweight agency-local
      // tombstone so all other agencies keep access to the global shared lead.
      const shared = await platformAutoCrawlService.getSharedLeadById(leadId);
      if (!shared) throw err;
      await crmApiClient.create<Lead>(LEADS_COLLECTION, {
        id: leadId,
        origin: 'global_pool_import',
        isDetached: false,
        sourceGlobalId: shared.id || leadId,
        sharedLeadId: shared.id || leadId,
        sourcePropertyId: shared.propertyId,
        url: shared.url,
        normalizedSourceUrl: normalizeCanonicalSourceUrl(shared.url) || undefined,
        title: shared.title,
        zone: shared.zone,
        price: shared.price,
        transactionType: shared.transactionType,
        categoria: shared.categoria,
        status: 'Sterse',
        deletedAt: new Date().toISOString(),
        isSharedLead: false,
      });
    }
  },

  wipeAllLeads: async () => {
    await crmApiClient.clearLeads();
  },
};
