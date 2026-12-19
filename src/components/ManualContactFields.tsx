import React from "react";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import {
  getDefaultContactStatus,
  type Contact,
  type ContactLegalRepresentative,
  type ContactPersonType,
  type ContactType,
} from "../services/contactsService";
import { DashedAccordionDivider } from "./EntityTagPickers";
import { ALL_COUNTRIES_RO, ROMANIAN_COUNTIES } from "../data/geoRegions";

export const MAX_REPRESENTATIVES = 5;
export const MAX_MANUAL_OWNERS = 5;

export const CONTACT_PERSON_TYPE_OPTIONS: Array<{
  value: ContactPersonType;
  label: string;
}> = [
  { value: "fizica", label: "Persoană fizică" },
  { value: "juridica", label: "Persoană juridică" },
];

export const CONTACT_DOCUMENT_TYPE_OPTIONS: string[] = [
  "Carte de identitate (CI)",
  "Pașaport",
  "Permis de ședere",
];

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

export function splitFullNameToLastAndFirst(fullName: string): {
  lastName: string;
  firstName: string;
} {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return { lastName: "", firstName: "" };
  if (parts.length === 1) return { lastName: parts[0], firstName: "" };
  return {
    lastName: parts[0],
    firstName: parts.slice(1).join(" "),
  };
}

export function formatManualContactFullName(data: ManualContactFormData): string {
  if (data.personType === "juridica") {
    return data.denumire.trim();
  }
  return [data.lastName.trim(), data.firstName.trim()].filter(Boolean).join(" ");
}

const getTodayIso = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

function hasRepresentativeValues(rep: ManualRepresentativeFormData): boolean {
  return Boolean(
    rep.nume.trim() ||
      rep.prenume.trim() ||
      rep.telefon.trim() ||
      rep.email.trim() ||
      rep.cnp.trim() ||
      rep.tipDocument.trim() ||
      rep.serie.trim() ||
      rep.numarDocument.trim() ||
      rep.dataEmiterii.trim() ||
      rep.dataExpirarii.trim() ||
      rep.emitent.trim() ||
      rep.cetatenie.trim() ||
      rep.dataNasterii.trim() ||
      rep.loculNasterii.trim()
  );
}

function mapRepresentativeToPayload(
  rep: ManualRepresentativeFormData
): ContactLegalRepresentative {
  const serie = rep.serie.trim();
  const numar = rep.numarDocument.trim();
  return {
    nume: rep.nume.trim(),
    prenume: rep.prenume.trim(),
    functie: "",
    calitate: "",
    tipDocumentIdentitate: rep.tipDocument.trim(),
    serieDocument: serie,
    numarDocument: numar,
    serieNumarDocument: [serie, numar].filter(Boolean).join(" "),
    dataEmiterii: rep.dataEmiterii.trim(),
    dataExpirarii: rep.dataExpirarii.trim(),
    emitent: rep.emitent.trim(),
    cetatenie: rep.cetatenie.trim(),
    dataNasterii: rep.dataNasterii.trim(),
    loculNasterii: rep.loculNasterii.trim(),
    cnp: rep.cnp.trim(),
    telefon: rep.telefon.trim(),
    email: rep.email.trim(),
  };
}

export function buildContactPayloadFromManualData(
  data: ManualContactFormData,
  options: {
    type: ContactType;
    propertyId?: string;
    responsible?: string;
  }
): Omit<Contact, "id" | "createdAt" | "updatedAt"> {
  const phone = data.phone.trim();
  const email = data.email.trim();

  if (data.personType === "juridica") {
    const denumire = data.denumire.trim();
    const cif = data.cif.trim();
    const nrRegCom = data.nrRegCom.trim();
    const euid = data.euid.trim();
    const iban = data.iban.trim();

    const mappedReps = (data.representatives || [])
      .filter(hasRepresentativeValues)
      .map(mapRepresentativeToPayload);

    const payload: Omit<Contact, "id" | "createdAt" | "updatedAt"> = {
      personType: "juridica",
      firstName: "",
      lastName: denumire,
      company: denumire,
      type: options.type,
      phone,
      ...(email ? { email } : {}),
      ...(options.responsible ? { responsible: options.responsible } : {}),
      status: getDefaultContactStatus(options.type),
      addedDate: getTodayIso(),
      propertyId: options.propertyId || "",
      companyDetails: {
        denumireSocietate: denumire,
        cuiCif: cif,
        nrRegCom,
        ...(euid ? { euid } : {}),
        tipSocietate: "",
        taraInregistrare: "România",
        telefonCompanie: phone,
        emailCompanie: email,
        website: "",
        dataInfiintarii: "",
        codCaenPrincipal: "",
      },
    };

    if (iban) {
      payload.fiscalBanking = {
        platitorTva: "",
        codTva: "",
        banca: "",
        iban,
      };
    }

    if (mappedReps.length > 0) {
      payload.legalRepresentatives = mappedReps;
      payload.legalRepresentative = mappedReps[0];
    }

    return payload;
  }

  const lastName = data.lastName.trim();
  const firstName = data.firstName.trim();
  const tipDocument = data.tipDocument.trim();

  const hasIdentityValues = Boolean(
    data.cnp.trim() ||
      tipDocument ||
      data.serie.trim() ||
      data.numarDocument.trim() ||
      data.dataEmiterii.trim() ||
      data.dataExpirarii.trim() ||
      data.emitent.trim() ||
      data.cetatenie.trim() ||
      data.dataNasterii.trim() ||
      data.loculNasterii.trim()
  );

  const hasPassportValues = Boolean(
    tipDocument === "Pașaport" ||
      data.cetatenie.trim() ||
      data.dataNasterii.trim() ||
      data.loculNasterii.trim()
  );

  const hasAddressValues = Boolean(
    data.tara.trim() ||
      data.judet.trim() ||
      data.localitate.trim() ||
      data.codPostal.trim() ||
      data.strada.trim() ||
      data.numarStrada.trim() ||
      data.bloc.trim() ||
      data.scara.trim() ||
      data.etaj.trim() ||
      data.apartament.trim()
  );

  const payload: Omit<Contact, "id" | "createdAt" | "updatedAt"> = {
    personType: data.personType,
    firstName,
    lastName,
    type: options.type,
    phone,
    ...(email ? { email } : {}),
    ...(options.responsible ? { responsible: options.responsible } : {}),
    status: getDefaultContactStatus(options.type),
    addedDate: getTodayIso(),
    propertyId: options.propertyId || "",
  };

  if (hasIdentityValues) {
    payload.identityCard = {
      nume: lastName,
      prenume: firstName,
      cnp: data.cnp.trim(),
      tipDocument,
      serieCi: data.serie.trim(),
      numarCi: data.numarDocument.trim(),
      dataEmiterii: data.dataEmiterii.trim(),
      dataExpirarii: data.dataExpirarii.trim(),
      emitent: data.emitent.trim(),
      cetatenie: data.cetatenie.trim(),
      dataNasterii: data.dataNasterii.trim(),
      loculNasterii: data.loculNasterii.trim(),
    };
  }

  if (hasPassportValues) {
    payload.passport = {
      nume: lastName,
      prenume: firstName,
      cetatenie: data.cetatenie.trim(),
      taraEmitenta: data.tara.trim(),
      numarPasaport: tipDocument === "Pașaport" ? data.numarDocument.trim() : "",
      dataEmiterii: data.dataEmiterii.trim(),
      dataExpirarii: data.dataExpirarii.trim(),
      autoritateEmitenta: data.emitent.trim(),
      dataNasterii: data.dataNasterii.trim(),
      loculNasterii: data.loculNasterii.trim(),
    };
  }

  if (hasAddressValues) {
    payload.address = {
      tara: data.tara.trim(),
      judetSector: data.judet.trim(),
      localitate: data.localitate.trim(),
      codPostal: data.codPostal.trim(),
      strada: data.strada.trim(),
      numar: data.numarStrada.trim(),
      bloc: data.bloc.trim(),
      scara: data.scara.trim(),
      etaj: data.etaj.trim(),
      apartament: data.apartament.trim(),
    };
  }

  return payload;
}

const INPUT_CLASS =
  "w-full h-8 px-2.5 text-xs font-normal text-gray-900 bg-white border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold transition-colors disabled:opacity-60";

const SELECT_CLASS =
  "w-full h-8 pl-2.5 pr-7 text-xs font-normal text-gray-900 bg-white border border-gray-200 rounded-md appearance-none cursor-pointer focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold transition-colors disabled:opacity-60 disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed";

const LABEL_CLASS = "block text-[11px] font-semibold text-gray-700 mb-1";

export const PersonTypeSelectField: React.FC<{
  value: ContactPersonType;
  onChange: (next: ContactPersonType) => void;
  disabled?: boolean;
}> = ({ value, onChange, disabled = false }) => (
  <div>
    <label className={LABEL_CLASS}>Tip persoană</label>
    <div className="relative">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as ContactPersonType)}
        disabled={disabled}
        className={SELECT_CLASS}
      >
        {CONTACT_PERSON_TYPE_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <ChevronDown
        size={13}
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400"
      />
    </div>
  </div>
);

interface ManualContactBasicFieldsProps {
  data: ManualContactFormData;
  onChange: (updater: (prev: ManualContactFormData) => ManualContactFormData) => void;
  disabled?: boolean;
  firstInputRef?: React.RefObject<HTMLInputElement | null>;
  hidePersonType?: boolean;
  singleColumn?: boolean;
  phoneWarning?: React.ReactNode;
}

export const ManualContactBasicFields: React.FC<ManualContactBasicFieldsProps> = ({
  data,
  onChange,
  disabled = false,
  firstInputRef,
  hidePersonType = false,
  singleColumn = false,
  phoneWarning,
}) => {
  const rowGridClass = singleColumn ? "grid grid-cols-1 gap-3" : "grid grid-cols-2 gap-3";
  const setField = <K extends keyof ManualContactFormData>(
    key: K,
    value: ManualContactFormData[K]
  ) => {
    onChange((prev) => ({ ...prev, [key]: value }));
  };

  const isJuridica = data.personType === "juridica";

  return (
    <div className="space-y-3">
      {/* Row 1: Tip persoană */}
      {!hidePersonType && (
        <PersonTypeSelectField
          value={data.personType}
          onChange={(nextType) => setField("personType", nextType)}
          disabled={disabled}
        />
      )}

      {isJuridica ? (
        <>
          {/* PJ Row 2: Denumire | CIF */}
          <div className={rowGridClass}>
            <div>
              <label className={LABEL_CLASS}>Denumire *</label>
              <input
                ref={firstInputRef}
                type="text"
                required
                disabled={disabled}
                value={data.denumire}
                onChange={(e) => setField("denumire", e.target.value)}
                placeholder="ex. SC Exemplu SRL"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>CIF</label>
              <input
                type="text"
                disabled={disabled}
                value={data.cif}
                onChange={(e) => setField("cif", e.target.value)}
                placeholder="ex. RO12345678"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          {/* PJ Row 3: Telefon | Email */}
          <div className={rowGridClass}>
            <div>
              <label className={LABEL_CLASS}>Telefon *</label>
              <input
                type="tel"
                required
                disabled={disabled}
                value={data.phone}
                onChange={(e) => setField("phone", e.target.value)}
                placeholder="07xx xxx xxx"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Email</label>
              <input
                type="email"
                disabled={disabled}
                value={data.email}
                onChange={(e) => setField("email", e.target.value)}
                placeholder="ex. office@companie.ro"
                className={INPUT_CLASS}
              />
            </div>
          </div>
        </>
      ) : (
        <>
          {/* PF Row 2: Nume | Prenume */}
          <div className={rowGridClass}>
            <div>
              <label className={LABEL_CLASS}>Nume *</label>
              <input
                ref={firstInputRef}
                type="text"
                required
                disabled={disabled}
                value={data.lastName}
                onChange={(e) => setField("lastName", e.target.value)}
                placeholder="ex. Popescu"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Prenume *</label>
              <input
                type="text"
                required
                disabled={disabled}
                value={data.firstName}
                onChange={(e) => setField("firstName", e.target.value)}
                placeholder="ex. Andrei"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          {/* PF Row 3: Telefon | Email */}
          <div className={rowGridClass}>
            <div>
              <label className={LABEL_CLASS}>Telefon *</label>
              <input
                type="tel"
                required
                disabled={disabled}
                value={data.phone}
                onChange={(e) => setField("phone", e.target.value)}
                placeholder="07xx xxx xxx"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Email</label>
              <input
                type="email"
                disabled={disabled}
                value={data.email}
                onChange={(e) => setField("email", e.target.value)}
                placeholder="ex. nume@exemplu.ro"
                className={INPUT_CLASS}
              />
            </div>
          </div>
        </>
      )}

      {phoneWarning}
    </div>
  );
};

interface ManualContactPJAdvancedFieldsProps {
  data: ManualContactFormData;
  onChange: (updater: (prev: ManualContactFormData) => ManualContactFormData) => void;
  disabled?: boolean;
}

export const ManualContactPJAdvancedFields: React.FC<ManualContactPJAdvancedFieldsProps> = ({
  data,
  onChange,
  disabled = false,
}) => {
  const setField = <K extends keyof ManualContactFormData>(
    key: K,
    value: ManualContactFormData[K]
  ) => {
    onChange((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div className="space-y-3">
      {/* Row 1: Nr.reg com. | EUID */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className={LABEL_CLASS}>Nr.reg com.</label>
          <input
            type="text"
            disabled={disabled}
            value={data.nrRegCom}
            onChange={(e) => setField("nrRegCom", e.target.value)}
            placeholder="ex. J40/1234/2020"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS}>EUID</label>
          <input
            type="text"
            disabled={disabled}
            value={data.euid}
            onChange={(e) => setField("euid", e.target.value)}
            placeholder="ex. ROONRC.J40/1234/2020"
            className={INPUT_CLASS}
          />
        </div>
      </div>

      {/* Row 2: IBAN */}
      <div>
        <label className={LABEL_CLASS}>IBAN</label>
        <input
          type="text"
          disabled={disabled}
          value={data.iban}
          onChange={(e) => setField("iban", e.target.value)}
          placeholder="ex. RO49 AAAA 1B31 0075 9384 0000"
          className={INPUT_CLASS}
        />
      </div>
    </div>
  );
};

interface ManualContactRepresentativesFieldsProps {
  data: ManualContactFormData;
  onChange: (updater: (prev: ManualContactFormData) => ManualContactFormData) => void;
  disabled?: boolean;
}

export const ManualContactRepresentativesFields: React.FC<
  ManualContactRepresentativesFieldsProps
> = ({ data, onChange, disabled = false }) => {
  const reps =
    data.representatives && data.representatives.length > 0
      ? data.representatives
      : [createInitialManualRepresentativeData()];

  const updateRepField = <K extends keyof ManualRepresentativeFormData>(
    index: number,
    key: K,
    value: ManualRepresentativeFormData[K]
  ) => {
    onChange((prev) => {
      const current =
        prev.representatives && prev.representatives.length > 0
          ? [...prev.representatives]
          : [createInitialManualRepresentativeData()];
      current[index] = { ...current[index], [key]: value };
      return { ...prev, representatives: current };
    });
  };

  const handleAddRepresentative = () => {
    onChange((prev) => {
      const current =
        prev.representatives && prev.representatives.length > 0
          ? [...prev.representatives]
          : [createInitialManualRepresentativeData()];
      if (current.length >= MAX_REPRESENTATIVES) return prev;
      return {
        ...prev,
        representatives: [...current, createInitialManualRepresentativeData()],
      };
    });
  };

  const handleRemoveRepresentative = (index: number) => {
    onChange((prev) => {
      const current =
        prev.representatives && prev.representatives.length > 0
          ? [...prev.representatives]
          : [createInitialManualRepresentativeData()];
      if (current.length <= 1) return prev;
      return {
        ...prev,
        representatives: current.filter((_, idx) => idx !== index),
      };
    });
  };

  const renderRepFields = (rep: ManualRepresentativeFormData, idx: number) => (
    <div className="space-y-3">
      {/* Row 1: Nume | Prenume */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className={LABEL_CLASS}>Nume</label>
          <input
            type="text"
            disabled={disabled}
            value={rep.nume}
            onChange={(e) => updateRepField(idx, "nume", e.target.value)}
            placeholder="ex. Popescu"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS}>Prenume</label>
          <input
            type="text"
            disabled={disabled}
            value={rep.prenume}
            onChange={(e) => updateRepField(idx, "prenume", e.target.value)}
            placeholder="ex. Andrei"
            className={INPUT_CLASS}
          />
        </div>
      </div>

      {/* Row 2: Telefon | Email */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className={LABEL_CLASS}>Telefon</label>
          <input
            type="tel"
            disabled={disabled}
            value={rep.telefon}
            onChange={(e) => updateRepField(idx, "telefon", e.target.value)}
            placeholder="07xx xxx xxx"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS}>Email</label>
          <input
            type="email"
            disabled={disabled}
            value={rep.email}
            onChange={(e) => updateRepField(idx, "email", e.target.value)}
            placeholder="ex. nume@exemplu.ro"
            className={INPUT_CLASS}
          />
        </div>
      </div>

      {/* Dashed horizontal divider */}
      <DashedAccordionDivider />

      {/* Row 3: CNP | Tip document */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className={LABEL_CLASS}>CNP</label>
          <input
            type="text"
            disabled={disabled}
            value={rep.cnp}
            onChange={(e) => updateRepField(idx, "cnp", e.target.value)}
            placeholder="13 cifre"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS}>Tip document</label>
          <div className="relative">
            <select
              value={rep.tipDocument}
              onChange={(e) => updateRepField(idx, "tipDocument", e.target.value)}
              disabled={disabled}
              className={SELECT_CLASS}
            >
              <option value="">Selectează...</option>
              {CONTACT_DOCUMENT_TYPE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            <ChevronDown
              size={13}
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
          </div>
        </div>
      </div>

      {/* Row 4: Serie | Număr */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className={LABEL_CLASS}>Serie</label>
          <input
            type="text"
            disabled={disabled}
            value={rep.serie}
            onChange={(e) => updateRepField(idx, "serie", e.target.value)}
            placeholder="ex. RX"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS}>Număr</label>
          <input
            type="text"
            disabled={disabled}
            value={rep.numarDocument}
            onChange={(e) => updateRepField(idx, "numarDocument", e.target.value)}
            placeholder="ex. 123456"
            className={INPUT_CLASS}
          />
        </div>
      </div>

      {/* Row 5: Data emiterii | Data expirării */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className={LABEL_CLASS}>Data emiterii</label>
          <input
            type="date"
            disabled={disabled}
            value={rep.dataEmiterii}
            onChange={(e) => updateRepField(idx, "dataEmiterii", e.target.value)}
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS}>Data expirării</label>
          <input
            type="date"
            disabled={disabled}
            value={rep.dataExpirarii}
            onChange={(e) => updateRepField(idx, "dataExpirarii", e.target.value)}
            className={INPUT_CLASS}
          />
        </div>
      </div>

      {/* Row 6: Emitent | Cetățenie */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className={LABEL_CLASS}>Emitent</label>
          <input
            type="text"
            disabled={disabled}
            value={rep.emitent}
            onChange={(e) => updateRepField(idx, "emitent", e.target.value)}
            placeholder="ex. SPCEP Sector 1"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS}>Cetățenie</label>
          <div className="relative">
            <select
              value={rep.cetatenie}
              onChange={(e) => updateRepField(idx, "cetatenie", e.target.value)}
              disabled={disabled}
              className={SELECT_CLASS}
            >
              <option value="">Selectează...</option>
              {ALL_COUNTRIES_RO.map((country) => (
                <option key={country} value={country}>
                  {country}
                </option>
              ))}
            </select>
            <ChevronDown
              size={13}
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
          </div>
        </div>
      </div>

      {/* Row 7: Data naștere | Locul nașterii */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className={LABEL_CLASS}>Data naștere</label>
          <input
            type="date"
            disabled={disabled}
            value={rep.dataNasterii}
            onChange={(e) => updateRepField(idx, "dataNasterii", e.target.value)}
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS}>Locul nașterii</label>
          <input
            type="text"
            disabled={disabled}
            value={rep.loculNasterii}
            onChange={(e) => updateRepField(idx, "loculNasterii", e.target.value)}
            placeholder="ex. București"
            className={INPUT_CLASS}
          />
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      {reps.length === 1 ? (
        renderRepFields(reps[0], 0)
      ) : (
        <div className="space-y-3">
          {reps.map((rep, idx) => {
            const namePreview = [rep.nume.trim(), rep.prenume.trim()]
              .filter(Boolean)
              .join(" ");
            return (
              <div
                key={`rep-${idx}`}
                className="rounded-lg border border-gray-200 bg-gray-50/40 p-3 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-gray-200/80">
                  <span className="text-[11px] font-semibold text-brand-navy truncate">
                    Reprezentant {idx + 1}
                    {namePreview ? ` — ${namePreview}` : ""}
                  </span>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleRemoveRepresentative(idx)}
                    title="Șterge reprezentant"
                    aria-label={`Șterge reprezentant ${idx + 1}`}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-gray-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 size={12} />
                    <span>Șterge</span>
                  </button>
                </div>
                {renderRepFields(rep, idx)}
              </div>
            );
          })}
        </div>
      )}

      <button
        type="button"
        disabled={disabled || reps.length >= MAX_REPRESENTATIVES}
        onClick={handleAddRepresentative}
        className="w-full h-8 px-3 rounded-md border border-dashed border-gray-300 hover:border-brand-gold bg-gray-50/60 hover:bg-brand-gold/5 text-[11px] font-semibold text-brand-navy flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-300 disabled:hover:bg-gray-50/60"
      >
        <Plus size={13} className="text-brand-gold" />
        <span>
          Adaugă reprezentant ({reps.length}/{MAX_REPRESENTATIVES})
        </span>
      </button>
    </div>
  );
};

interface ManualContactAdvancedFieldsProps {
  data: ManualContactFormData;
  onChange: (updater: (prev: ManualContactFormData) => ManualContactFormData) => void;
  disabled?: boolean;
}

export const ManualContactAdvancedFields: React.FC<ManualContactAdvancedFieldsProps> = ({
  data,
  onChange,
  disabled = false,
}) => {
  const setField = <K extends keyof ManualContactFormData>(
    key: K,
    value: ManualContactFormData[K]
  ) => {
    onChange((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div className="space-y-3">
      {/* Row 1: CNP | Tip document */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className={LABEL_CLASS}>CNP</label>
          <input
            type="text"
            disabled={disabled}
            value={data.cnp}
            onChange={(e) => setField("cnp", e.target.value)}
            placeholder="13 cifre"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS}>Tip document</label>
          <div className="relative">
            <select
              value={data.tipDocument}
              onChange={(e) => setField("tipDocument", e.target.value)}
              disabled={disabled}
              className={SELECT_CLASS}
            >
              <option value="">Selectează...</option>
              {CONTACT_DOCUMENT_TYPE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            <ChevronDown
              size={13}
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
          </div>
        </div>
      </div>

      {/* Row 2: Serie | Număr */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className={LABEL_CLASS}>Serie</label>
          <input
            type="text"
            disabled={disabled}
            value={data.serie}
            onChange={(e) => setField("serie", e.target.value)}
            placeholder="ex. RX"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS}>Număr</label>
          <input
            type="text"
            disabled={disabled}
            value={data.numarDocument}
            onChange={(e) => setField("numarDocument", e.target.value)}
            placeholder="ex. 123456"
            className={INPUT_CLASS}
          />
        </div>
      </div>

      {/* Row 3: Data emiterii | Data expirării */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className={LABEL_CLASS}>Data emiterii</label>
          <input
            type="date"
            disabled={disabled}
            value={data.dataEmiterii}
            onChange={(e) => setField("dataEmiterii", e.target.value)}
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS}>Data expirării</label>
          <input
            type="date"
            disabled={disabled}
            value={data.dataExpirarii}
            onChange={(e) => setField("dataExpirarii", e.target.value)}
            className={INPUT_CLASS}
          />
        </div>
      </div>

      {/* Row 4: Emitent | Cetățenie */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className={LABEL_CLASS}>Emitent</label>
          <input
            type="text"
            disabled={disabled}
            value={data.emitent}
            onChange={(e) => setField("emitent", e.target.value)}
            placeholder="ex. SPCEP Sector 1"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS}>Cetățenie</label>
          <div className="relative">
            <select
              value={data.cetatenie}
              onChange={(e) => setField("cetatenie", e.target.value)}
              disabled={disabled}
              className={SELECT_CLASS}
            >
              <option value="">Selectează...</option>
              {ALL_COUNTRIES_RO.map((country) => (
                <option key={country} value={country}>
                  {country}
                </option>
              ))}
            </select>
            <ChevronDown
              size={13}
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
          </div>
        </div>
      </div>

      {/* Row 5: Data naștere | Locul nașterii */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className={LABEL_CLASS}>Data naștere</label>
          <input
            type="date"
            disabled={disabled}
            value={data.dataNasterii}
            onChange={(e) => setField("dataNasterii", e.target.value)}
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS}>Locul nașterii</label>
          <input
            type="text"
            disabled={disabled}
            value={data.loculNasterii}
            onChange={(e) => setField("loculNasterii", e.target.value)}
            placeholder="ex. București"
            className={INPUT_CLASS}
          />
        </div>
      </div>

      {/* Dashed horizontal divider between identity & address */}
      <DashedAccordionDivider />

      {/* Row 6: Țară | Județ */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className={LABEL_CLASS}>Țară</label>
          <div className="relative">
            <select
              value={data.tara}
              onChange={(e) => {
                const nextCountry = e.target.value;
                onChange((prev) => ({
                  ...prev,
                  tara: nextCountry,
                  judet: nextCountry === "România" ? prev.judet : "",
                }));
              }}
              disabled={disabled}
              className={SELECT_CLASS}
            >
              <option value="">Selectează...</option>
              {ALL_COUNTRIES_RO.map((country) => (
                <option key={country} value={country}>
                  {country}
                </option>
              ))}
            </select>
            <ChevronDown
              size={13}
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
          </div>
        </div>
        <div>
          <label className={LABEL_CLASS}>Județ</label>
          <div className="relative">
            <select
              value={data.tara === "România" ? data.judet : ""}
              onChange={(e) => setField("judet", e.target.value)}
              disabled={disabled || data.tara !== "România"}
              className={SELECT_CLASS}
            >
              <option value="">
                {data.tara === "România"
                  ? "Selectează..."
                  : "Disponibil doar pentru România"}
              </option>
              {ROMANIAN_COUNTIES.map((county) => (
                <option key={county} value={county}>
                  {county}
                </option>
              ))}
            </select>
            <ChevronDown
              size={13}
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
          </div>
        </div>
      </div>

      {/* Row 7: Localitate | Cod poștal */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className={LABEL_CLASS}>Localitate</label>
          <input
            type="text"
            disabled={disabled}
            value={data.localitate}
            onChange={(e) => setField("localitate", e.target.value)}
            placeholder="ex. Sector 1"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS}>Cod poștal</label>
          <input
            type="text"
            disabled={disabled}
            value={data.codPostal}
            onChange={(e) => setField("codPostal", e.target.value)}
            placeholder="ex. 010101"
            className={INPUT_CLASS}
          />
        </div>
      </div>

      {/* Row 8: Stradă | Număr */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className={LABEL_CLASS}>Stradă</label>
          <input
            type="text"
            disabled={disabled}
            value={data.strada}
            onChange={(e) => setField("strada", e.target.value)}
            placeholder="ex. Calea Victoriei"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS}>Număr</label>
          <input
            type="text"
            disabled={disabled}
            value={data.numarStrada}
            onChange={(e) => setField("numarStrada", e.target.value)}
            placeholder="ex. 12"
            className={INPUT_CLASS}
          />
        </div>
      </div>

      {/* Row 9: Bloc / Scară | Etaj / Apartament */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className={LABEL_CLASS}>Bloc / Scară</label>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
            <input
              type="text"
              disabled={disabled}
              value={data.bloc}
              onChange={(e) => setField("bloc", e.target.value)}
              placeholder="Bloc"
              aria-label="Bloc"
              className={INPUT_CLASS}
            />
            <span className="text-gray-400 text-xs font-medium select-none">/</span>
            <input
              type="text"
              disabled={disabled}
              value={data.scara}
              onChange={(e) => setField("scara", e.target.value)}
              placeholder="Scară"
              aria-label="Scară"
              className={INPUT_CLASS}
            />
          </div>
        </div>
        <div>
          <label className={LABEL_CLASS}>Etaj / Apartament</label>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
            <input
              type="text"
              disabled={disabled}
              value={data.etaj}
              onChange={(e) => setField("etaj", e.target.value)}
              placeholder="Etaj"
              aria-label="Etaj"
              className={INPUT_CLASS}
            />
            <span className="text-gray-400 text-xs font-medium select-none">/</span>
            <input
              type="text"
              disabled={disabled}
              value={data.apartament}
              onChange={(e) => setField("apartament", e.target.value)}
              placeholder="Ap."
              aria-label="Apartament"
              className={INPUT_CLASS}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
