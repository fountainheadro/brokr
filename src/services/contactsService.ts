import { entityIdService } from './entityIdService';
import { crmApiClient } from '../core/crm/svc_crm-client';

export type ContactType = 'Landlord' | 'Seller' | 'Owner' | 'Renter' | 'Buyer' | 'Agent';

export type ContactPersonType = 'fizica' | 'juridica';

export type ContactCategory =
  | 'Favorit'
  | 'Dezvoltator'
  | 'VIP'
  | 'Proprietar Multiplu'
  | 'Normal';

export const CONTACT_CATEGORY_OPTIONS: Array<{ value: ContactCategory; label: string }> = [
  { value: 'Favorit', label: 'Favorit' },
  { value: 'Dezvoltator', label: 'Dezvoltator' },
  { value: 'VIP', label: 'VIP' },
  { value: 'Proprietar Multiplu', label: 'Proprietar Multiplu' },
  { value: 'Normal', label: 'Normal' },
];

export function normalizeContactCategory(category?: string | null): ContactCategory {
  const raw = String(category || '').trim();
  if (!raw) return 'Normal';
  const exact = CONTACT_CATEGORY_OPTIONS.find(
    (opt) => opt.value.toLowerCase() === raw.toLowerCase()
  );
  if (exact) return exact.value;
  const normalized = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const match = CONTACT_CATEGORY_OPTIONS.find(
    (opt) =>
      opt.value
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '') === normalized
  );
  return match ? match.value : 'Normal';
}

export const OWNER_CONTACT_STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'Disponibile', label: 'Disponibile' },
  { value: 'Prospectare', label: 'Prospectare' },
  { value: 'Portofoliu', label: 'Portofoliu' },
  { value: 'Convertite', label: 'Convertite' },
  { value: 'Pierdute', label: 'Pierdute' },
  { value: 'Arhivate', label: 'Arhivate' },
];

export const LEAD_CONTACT_STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'Noi', label: 'Noi' },
  { value: 'Calificate', label: 'Calificate' },
  { value: 'În lucru', label: 'În lucru' },
  { value: 'Convertite', label: 'Convertite' },
  { value: 'Pierdute', label: 'Pierdute' },
  { value: 'Inactive', label: 'Inactive' },
];

export function isOwnerContactType(contactType?: ContactType | string): boolean {
  const normalized = String(contactType || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return (
    normalized === 'owner' ||
    normalized === 'proprietar' ||
    normalized === 'landlord' ||
    normalized === 'locator' ||
    normalized === 'seller' ||
    normalized === 'vanzator'
  );
}

export function getContactStatusOptions(
  contactType?: ContactType | string
): Array<{ value: string; label: string }> {
  return isOwnerContactType(contactType)
    ? OWNER_CONTACT_STATUS_OPTIONS
    : LEAD_CONTACT_STATUS_OPTIONS;
}

export function getDefaultContactStatus(contactType?: ContactType | string): string {
  return getContactStatusOptions(contactType)[0].value;
}

export function normalizeContactStatusForType(
  status: string | undefined,
  contactType?: ContactType | string
): string {
  const options = getContactStatusOptions(contactType);
  const raw = String(status || '').trim();
  if (!raw) return options[0].value;

  const exact = options.find((opt) => opt.value.toLowerCase() === raw.toLowerCase());
  if (exact) return exact.value;

  const lower = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (isOwnerContactType(contactType)) {
    if (lower === 'disponibil' || lower === 'disponibile' || lower === 'activ' || lower === 'nou' || lower === 'noi') {
      return 'Disponibile';
    }
    if (lower === 'prospectare') return 'Prospectare';
    if (lower === 'portofoliu') return 'Portofoliu';
    if (lower === 'convertit' || lower === 'convertite') return 'Convertite';
    if (lower === 'pierdut' || lower === 'pierdute') return 'Pierdute';
    if (lower === 'arhivat' || lower === 'arhivate' || lower === 'inactiv' || lower === 'inactive') {
      return 'Arhivate';
    }
  } else {
    if (lower === 'nou' || lower === 'noi' || lower === 'activ' || lower === 'disponibil' || lower === 'disponibile') {
      return 'Noi';
    }
    if (lower === 'calificat' || lower === 'calificate' || lower === 'calificata') return 'Calificate';
    if (lower === 'in lucru' || lower === 'inlucru') return 'În lucru';
    if (lower === 'convertit' || lower === 'convertite') return 'Convertite';
    if (lower === 'pierdut' || lower === 'pierdute') return 'Pierdute';
    if (lower === 'inactiv' || lower === 'inactive' || lower === 'arhivat' || lower === 'arhivate') {
      return 'Inactive';
    }
  }

  return options[0].value;
}

export interface ContactIdentityCard {
  nume: string;
  prenume: string;
  cnp: string;
  tipDocument?: string;
  serieCi: string;
  numarCi: string;
  dataEmiterii: string;
  dataExpirarii: string;
  emitent: string;
  cetatenie?: string;
  dataNasterii?: string;
  loculNasterii?: string;
}

export interface ContactPassport {
  nume: string;
  prenume: string;
  cetatenie: string;
  taraEmitenta: string;
  numarPasaport: string;
  dataEmiterii: string;
  dataExpirarii: string;
  autoritateEmitenta: string;
  dataNasterii: string;
  loculNasterii: string;
}

export interface ContactAddress {
  strada: string;
  numar: string;
  bloc: string;
  scara: string;
  etaj: string;
  apartament: string;
  localitate: string;
  judetSector: string;
  codPostal: string;
  tara: string;
}

export interface ContactCompanyDetails {
  denumireSocietate: string;
  cuiCif: string;
  nrRegCom: string;
  euid?: string;
  tipSocietate: string;
  taraInregistrare: string;
  telefonCompanie: string;
  emailCompanie: string;
  website: string;
  dataInfiintarii: string;
  codCaenPrincipal: string;
}

export interface ContactLegalRepresentative {
  nume: string;
  prenume: string;
  functie: string;
  calitate: string;
  tipDocumentIdentitate: string;
  serieDocument?: string;
  numarDocument?: string;
  serieNumarDocument: string;
  dataEmiterii?: string;
  dataExpirarii?: string;
  emitent?: string;
  cetatenie?: string;
  dataNasterii?: string;
  loculNasterii?: string;
  cnp: string;
  telefon: string;
  email: string;
}

export interface ContactFiscalBanking {
  platitorTva: 'Da' | 'Nu' | '';
  codTva: string;
  banca: string;
  iban: string;
}

export interface ContactAttachedDocument {
  name: string;
  size: number;
  type: string;
}

export interface Contact {
  id?: string;
  contactId?: string; // e.g. CO1, CO2, CO18
  personType?: ContactPersonType;
  firstName: string;
  lastName: string;
  type: ContactType;
  category?: ContactCategory;
  phone: string;
  email?: string;
  company?: string;
  roleTitle?: string;
  source?: string;
  responsible?: string;
  status?: string;
  addedDate?: string;
  notes?: string;
  propertyId: string;
  commissionValue?: string;
  // Advanced fields — Persoană fizică
  identityCard?: ContactIdentityCard;
  passport?: ContactPassport;
  address?: ContactAddress;
  advancedContact?: {
    telefon: string;
    email: string;
  };
  // Basic & Advanced fields — Persoană juridică
  companyDetails?: ContactCompanyDetails;
  legalRepresentative?: ContactLegalRepresentative;
  legalRepresentatives?: ContactLegalRepresentative[];
  fiscalBanking?: ContactFiscalBanking;
  attachedDocuments?: ContactAttachedDocument[];
  advancedNotes?: string;
  createdByUid?: string;
  createdAt: any;
  updatedAt: any;
}

const CONTACTS_COLLECTION = 'contacts';

export const contactsService = {
  addContact: async (contactData: Omit<Contact, 'id' | 'createdAt' | 'updatedAt'>) => {
    const contactId = contactData.contactId || (await entityIdService.getNextId('client'));
    const currentUid = typeof window !== 'undefined' ? (await import('../lib/firebase')).auth.currentUser?.uid : undefined;
    return crmApiClient.create<Contact>(CONTACTS_COLLECTION, {
      ...contactData,
      contactId,
      ...(currentUid && !contactData.createdByUid ? { createdByUid: currentUid } : {}),
    });
  },

  updateContact: async (contactId: string, data: Partial<Contact>): Promise<Contact> => {
    return crmApiClient.update<Contact>(CONTACTS_COLLECTION, contactId, data);
  },

  subscribeToContacts: (
    callback: (contacts: Contact[]) => void,
    options?: {
      limit?: number;
      onPageMeta?: (meta: {
        tailCursor: unknown | null;
        hasMore: boolean;
        fromCache: boolean;
        isSlimProjection: boolean;
      }) => void;
    }
  ) => {
    return crmApiClient.subscribe<Contact>(CONTACTS_COLLECTION, callback, {
      limit: options?.limit,
      onPageMeta: options?.onPageMeta,
    });
  },

  fetchContactsPage: async (options?: {
    pageSize?: number;
    cursor?: unknown;
  }): Promise<{
    items: Contact[];
    nextCursor: unknown | null;
    hasMore: boolean;
    fromCache: boolean;
  }> => {
    return crmApiClient.listPage<Contact>(CONTACTS_COLLECTION, {
      pageSize: options?.pageSize ?? 9,
      cursor: options?.cursor,
      orderByField: 'updatedAt',
      orderDirection: 'desc',
    });
  },

  subscribeToPropertyContacts: (propertyId: string, callback: (contacts: Contact[]) => void) => {
    return crmApiClient.subscribe<Contact>(CONTACTS_COLLECTION, callback, { propertyId, limit: 25 });
  },

  getContact: async (contactId: string) => {
    return crmApiClient.getById<Contact>(CONTACTS_COLLECTION, contactId);
  },

  deleteContact: async (contactId: string) => {
    await crmApiClient.remove(CONTACTS_COLLECTION, contactId);
  },
};
