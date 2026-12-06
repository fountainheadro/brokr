import { ExtractionResult } from './geminiService';
import { entityIdService } from './entityIdService';
import { crmApiClient, getActiveCrmTenantId } from '../core/crm/svc_crm-client';
import {
  toCanonicalLeadStatus,
  toDisplayLeadStatus,
  type CanonicalLeadStatus,
} from '../core/crm/svc_crm-normalizer';
import { automationSettingsService } from './automationSettingsService';
import { buildTitleFromAutomationRule } from '../utils/titleAutomationEngine';
import { platformAutoCrawlService } from './platformAutoCrawlService';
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
  | 'Convertite'
  | 'Pierdute'
  | 'Arhivate';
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
  | 'Inactiv';

export const PROPRIETATI_STATUSES: PropertyStage[] = [
  'Disponibile',
  'Prospectare',
  'Portofoliu',
  'Convertite',
  'Pierdute',
  'Arhivate',
];

export const LEAD_PIPELINE_STATUSES: Array<{ id: LeadPipelineStatus; label: string }> = [
  { id: 'Nou', label: 'Noi' },
  { id: 'InLucru', label: 'În lucru' },
  { id: 'Calificat', label: 'Calificate' },
  { id: 'Convertit', label: 'Convertite' },
  { id: 'Pierdut', label: 'Pierdute' },
  { id: 'Inactiv', label: 'Inactive' },
];

const LEAD_PIPELINE_STATUS_SET = new Set<string>(LEAD_PIPELINE_STATUSES.map((s) => s.id));

const LEGACY_PROPERTY_PORTFOLIO_STATUSES = new Set<string>([
  'Portofoliu',
  'Activa',
  'Colaborare',
  'Vizionare',
  'Ofertare',
  'Antecontract',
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
]);

const LEGACY_REMOVED_CERERE_STATUSES = new Set<string>([
  'AreInteres',
  'Calificare',
  'Matching',
]);

export const isCerereRecord = (l?: Partial<Lead> | null): boolean => {
  if (!l) return false;
  if (l.status === 'Sterse' || l.isSharedLead) return false;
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
  if (status === 'Convertite') return 'Convertite';
  if (status === 'Pierdute') return 'Pierdute';
  if (status === 'Arhivate') return 'Arhivate';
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
  if (l.status === 'Sterse' || l.isSharedLead) return false;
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
    status === 'Convertite' ||
    LEGACY_PROPERTY_PORTFOLIO_STATUSES.has(status) ||
    LEGACY_PROPERTY_AVAILABLE_STATUSES.has(status) ||
    LEGACY_PROPERTY_ARCHIVED_STATUSES.has(status)
  ) {
    return true;
  }

  if (isDailyLeadId(code)) return false;

  return getLeadRole(l) === 'Proprietar';
};

export const isClientLeadRecord = (l?: Partial<Lead> | null): boolean => {
  if (!l) return false;
  if (l.status === 'Sterse' || l.isSharedLead) return false;
  if (isCerereRecord(l)) return false;
  return !isPropertyRecord(l);
};

export const getPropertyStage = (l?: Partial<Lead> | null): PropertyStage => {
  const status = String(l?.status || '');
  if (status === 'Convertite' || status === 'Convertit') return 'Convertite';
  if (status === 'Pierdute' || status === 'Pierdut') return 'Pierdute';
  if (LEGACY_PROPERTY_ARCHIVED_STATUSES.has(status)) return 'Arhivate';
  if (status === 'Prospectare') return 'Prospectare';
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
  const status = String(l?.status || '').trim();
  if (status === 'Calificat' || status === 'Calificata' || status === 'Calificate') return 'Calificat';
  if (status === 'InLucru' || status === 'În lucru' || status === 'In lucru') return 'InLucru';
  if (status === 'Convertit' || status === 'Convertite') return 'Convertit';
  if (status === 'Pierdut' || status === 'Pierdute') return 'Pierdut';
  if (status === 'Inactiv' || status === 'Inactive' || status === 'Arhiva' || status === 'Arhivate') return 'Inactiv';
  return 'Nou';
};

export const getLeadPipelineStatusLabel = (status: LeadPipelineStatus): string => {
  return LEAD_PIPELINE_STATUSES.find((item) => item.id === status)?.label || status;
};

export const getRecordStatusDisplayLabel = (l?: Partial<Lead> | null): string => {
  if (!l) return '';
  if (isPropertyRecord(l)) {
    return getPropertyStage(l);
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
  propertyTitle?: string;
  requirements: string;
  notes?: string;
  anulConstructiei?: string;
  anulUltimeiRenovari?: string;
  anConstructieMin: string;
  anConstructieMax: string;
  suprafataUtila?: string;
  suprafataConstruita?: string;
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
  // Informații intermediere (Vânzări)
  intermediereTip?: string;
  intermediereComision?: string;
  intermediereContract?: string;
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
  zoneList?: string[];
  zona?: string;
  sector?: string;
  strada?: string;
  numar?: string;
  bloc?: string;
  scara?: string;
  adresaEtaj?: string;
  apartament?: string;
  requirements?: string;
  anulConstructiei?: string;
  anulUltimeiRenovari?: string;
  anConstructieMin?: string;
  anConstructieMax?: string;
  constructionYear?: string;
  suprafataUtila?: string;
  suprafataConstruita?: string;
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
  sourcePropertyId?: string;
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

async function updateOrForkSharedLead(leadId: string, patch: Record<string, any>): Promise<Lead> {
  try {
    return await crmApiClient.update<Lead>(LEADS_COLLECTION, leadId, patch);
  } catch (err: any) {
    // If this is a shared platform lead not yet copied into this agency's tenant store,
    // create an agency-local copy in the current agency database so other agencies stay unaffected.
    const shared = await platformAutoCrawlService.getSharedLeadById(leadId);
    if (!shared) {
      throw err;
    }
    const { isSharedLead: _ignored, ...rest } = shared;
    const forkPayload: Record<string, any> = {
      ...rest,
      id: leadId,
      sharedLeadId: shared.id || leadId,
      isSharedLead: false,
    };

    for (const [key, val] of Object.entries(patch || {})) {
      if (key.includes(".")) {
        const parts = key.split(".");
        let curr = forkPayload;
        for (let i = 0; i < parts.length - 1; i++) {
          const p = parts[i];
          curr[p] = curr[p] && typeof curr[p] === "object" ? { ...curr[p] } : {};
          curr = curr[p];
        }
        curr[parts[parts.length - 1]] = val;
      } else {
        forkPayload[key] = val;
      }
    }

    const currentPropId = String(forkPayload.propertyId || '').trim();
    if (!currentPropId || isDailyLeadId(currentPropId)) {
      if (shared.propertyId && !forkPayload.sourcePropertyId) {
        forkPayload.sourcePropertyId = shared.propertyId;
      }
      // Clear daily/global ID so the agency tenant store allocates a permanent agency P... ID.
      delete forkPayload.propertyId;
    }

    return await crmApiClient.create<Lead>(LEADS_COLLECTION, forkPayload);
  }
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
    sourcePropertyId: _origSourcePropertyId,
    ...clonedFields
  } = sourceLead as Lead & Record<string, any>;

  const resolvedTransactionType: "Vânzare" | "Închiriere" =
    getRecordTransactionSection(sourceLead) === 'Inchiriere' ? 'Închiriere' : 'Vânzare';

  return {
    ...clonedFields,
    entityKind: 'cerere',
    status: 'Nou',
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

    const created = await crmApiClient.create<Lead>(LEADS_COLLECTION, {
      ...leadData,
      status: resolvedStatus,
      title: finalTitle,
      ...(finalCriteriiFormular ? { criteriiFormular: finalCriteriiFormular } : {}),
      ...(sourcePropertyId ? { sourcePropertyId } : {}),
      extractedData: finalExtractedData,
      propertyId,
    });
    await syncLeadPublicShareAfterSave(created);
    return created;
  },

  updateLeadStatus: async (leadId: string, newStatus: LeadStatus) => {
    const persisted = await updateOrForkSharedLead(leadId, { status: newStatus });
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

  subscribeToLeads: (callback: (leads: Lead[]) => void) => {
    return crmApiClient.subscribe<Lead>(
      LEADS_COLLECTION,
      (items) => {
        const sorted = [...items].sort((a, b) => getLeadTimeMs(b) - getLeadTimeMs(a));
        callback(sorted);
      },
      {
        transform: (leads) =>
          leads.map((data) => ({
            ...data,
            status: mapStatus(data.status || ''),
          })),
      }
    );
  },

  getLead: async (leadId: string): Promise<Lead | null> => {
    try {
      const found = await crmApiClient.getById<Lead>(LEADS_COLLECTION, leadId);
      if (found) {
        return {
          ...found,
          status: mapStatus(found.status || ''),
        };
      }
      const shared = await platformAutoCrawlService.getSharedLeadById(leadId);
      if (!shared) return null;
      return {
        ...shared,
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
    try {
      await crmApiClient.remove(LEADS_COLLECTION, leadId);
      await deletePublicShareSnapshot(existingBeforeDelete || { id: leadId }, {
        tenantId: getActiveCrmTenantId(),
      }).catch(() => {});
    } catch (err) {
      // If deleting a shared platform lead from an agency view, mark it deleted locally
      // for this agency only so all other agencies keep access to the global shared lead.
      const shared = await platformAutoCrawlService.getSharedLeadById(leadId);
      if (!shared) throw err;
      const { isSharedLead: _ignored, ...rest } = shared;
      await crmApiClient.create<Lead>(LEADS_COLLECTION, {
        ...rest,
        id: leadId,
        sharedLeadId: shared.id || leadId,
        status: 'Sterse',
      });
    }
  },

  wipeAllLeads: async () => {
    await crmApiClient.clearLeads();
  },
};
