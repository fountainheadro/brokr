import type { Contact } from "../services/contactsService";
import type { Lead } from "../services/leadsService";
import type { StaffMember } from "../services/staffService";
import {
  normalizeSequentialEntityCode,
  resolveStaffDisplayCode,
} from "./entityIdFormat";

export interface SelectedContactItem {
  id: string;
  code: string;
  name: string;
  phone?: string;
  email?: string;
}

export interface SelectedStaffItem {
  id: string;
  code: string;
  name: string;
  role?: string;
  phone?: string;
  email?: string;
}

export interface SelectedPropertyItem {
  id: string;
  code: string;
  title: string;
  zone?: string;
  price?: string;
}

export const getContactDisplayName = (contact: Contact): string => {
  if (contact.personType === "juridica" && contact.companyDetails?.denumireSocietate?.trim()) {
    return contact.companyDetails.denumireSocietate.trim();
  }
  const combined = `${contact.firstName || ""} ${contact.lastName || ""}`.trim();
  return combined || contact.companyDetails?.denumireSocietate?.trim() || "Contact fără nume";
};

export const getContactPhone = (contact: Contact): string => {
  return (
    contact.phone?.trim() ||
    contact.companyDetails?.telefonCompanie?.trim() ||
    contact.advancedContact?.telefon?.trim() ||
    contact.legalRepresentative?.telefon?.trim() ||
    ""
  );
};

export const getContactEmail = (contact: Contact): string => {
  return (
    contact.email?.trim() ||
    contact.companyDetails?.emailCompanie?.trim() ||
    contact.advancedContact?.email?.trim() ||
    contact.legalRepresentative?.email?.trim() ||
    ""
  );
};

export const getStaffDisplayCode = (member: StaffMember, idx?: number): string => {
  return resolveStaffDisplayCode(member.staffId, member.personalId, idx) || (member.id || "").trim();
};

export const getPropertyDisplayCode = (prop: Lead, idx?: number): string => {
  const raw = (prop.propertyId || (idx !== undefined ? `P${idx + 1}` : prop.id || "")).trim();
  return normalizeSequentialEntityCode(raw) || raw;
};
