import type { ContactPersonType } from "../services/contactsService";

export interface ManualRepresentativeFormData {
  nume: string;
  prenume: string;
  telefon: string;
  email: string;
  cnp: string;
  tipDocument: string;
  serie: string;
  numarDocument: string;
  dataEmiterii: string;
  dataExpirarii: string;
  emitent: string;
  cetatenie: string;
  dataNasterii: string;
  loculNasterii: string;
}

export function createInitialManualRepresentativeData(
  overrides: Partial<ManualRepresentativeFormData> = {}
): ManualRepresentativeFormData {
  return {
    nume: "",
    prenume: "",
    telefon: "",
    email: "",
    cnp: "",
    tipDocument: "",
    serie: "",
    numarDocument: "",
    dataEmiterii: "",
    dataExpirarii: "",
    emitent: "",
    cetatenie: "",
    dataNasterii: "",
    loculNasterii: "",
    ...overrides,
  };
}

export interface ManualContactFormData {
  // Informații de bază
  personType: ContactPersonType;
  lastName: string; // Nume (PF)
  firstName: string; // Prenume (PF)
  denumire: string; // Denumire (PJ)
  cif: string; // CIF (PJ)
  phone: string; // Telefon
  email: string; // Email
  // Informații PJ avansate
  nrRegCom: string;
  euid: string;
  iban: string;
  // Informații reprezentant (PJ, 1..5)
  representatives: ManualRepresentativeFormData[];
  // Informații avansate PF — Document identitate
  cnp: string;
  tipDocument: string;
  serie: string;
  numarDocument: string;
  dataEmiterii: string;
  dataExpirarii: string;
  emitent: string;
  cetatenie: string;
  dataNasterii: string;
  loculNasterii: string;
  // Informații avansate PF — Adresă
  tara: string;
  judet: string;
  localitate: string;
  codPostal: string;
  strada: string;
  numarStrada: string;
  bloc: string;
  scara: string;
  etaj: string;
  apartament: string;
}

export function createInitialManualContactData(
  overrides: Partial<ManualContactFormData> = {}
): ManualContactFormData {
  const reps =
    overrides.representatives && overrides.representatives.length > 0
      ? overrides.representatives
      : [createInitialManualRepresentativeData()];
  return {
    personType: "fizica",
    lastName: "",
    firstName: "",
    denumire: "",
    cif: "",
    phone: "",
    email: "",
    nrRegCom: "",
    euid: "",
    iban: "",
    cnp: "",
    tipDocument: "",
    serie: "",
    numarDocument: "",
    dataEmiterii: "",
    dataExpirarii: "",
    emitent: "",
    cetatenie: "",
    dataNasterii: "",
    loculNasterii: "",
    tara: "România",
    judet: "",
    localitate: "",
    codPostal: "",
    strada: "",
    numarStrada: "",
    bloc: "",
    scara: "",
    etaj: "",
    apartament: "",
    ...overrides,
    representatives: reps,
  };
}
