import { Validator, rules } from "../validation/validator";
import {
  UserRole,
  TenantMembershipStatus,
  TenantMemberContractRef,
} from "./typ_tenant-context";

export interface UpdateMembershipRoleInput {
  targetUserId: string;
  newRole: UserRole;
}

export interface UpdateMembershipStatusInput {
  targetUserId: string;
  newStatus: TenantMembershipStatus;
}

export interface InviteTenantMemberInput {
  email: string;
  name: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  startDate?: string;
  endDate?: string;
  role: UserRole;
}

export interface UpdateMembershipProfileInput {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  photoURL?: string;
  role: UserRole;
  status?: TenantMembershipStatus;
  startDate?: string;
  endDate?: string;
  contractType?: string;
  contractFileUrl?: string;
  contractFileKey?: string;
  contractFileName?: string;
  contractIds?: TenantMemberContractRef[];
  commissionType?: string;
  commissionValue?: string;
  commissionNotes?: string;
}

const ALLOWED_ROLES: UserRole[] = [
  "administrator",
  "manager",
  "agent",
  "call_center",
  "back_office",
];
const ALLOWED_STATUSES: TenantMembershipStatus[] = ["invited", "active", "suspended", "revoked"];
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function validateOptionalDate(label: string) {
  return (val: unknown): string | null => {
    if (val === undefined || val === null || val === "") return null;
    if (typeof val !== "string" || !ISO_DATE_RE.test(val.trim())) {
      return `${label} trebuie să fie în formatul AAAA-LL-ZZ.`;
    }
    const parsed = Date.parse(`${val.trim()}T00:00:00Z`);
    if (Number.isNaN(parsed)) {
      return `${label} nu este o dată calendaristică validă.`;
    }
    return null;
  };
}

export function updateMembershipRoleValidator() {
  return new Validator<UpdateMembershipRoleInput>()
    .addRule("targetUserId", rules.required("Identificatorul utilizatorului este obligatoriu"))
    .addRule("newRole", rules.required("Rolul nou este obligatoriu"))
    .addRule("newRole", (val: unknown) => {
      if (typeof val !== "string" || !ALLOWED_ROLES.includes(val as UserRole)) {
        return "Rol invalid. Rolurile permise sunt: " + ALLOWED_ROLES.join(", ");
      }
      return null;
    });
}

export function updateMembershipStatusValidator() {
  return new Validator<UpdateMembershipStatusInput>()
    .addRule("targetUserId", rules.required("Identificatorul utilizatorului este obligatoriu"))
    .addRule("newStatus", rules.required("Statusul nou este obligatoriu"))
    .addRule("newStatus", (val: unknown) => {
      if (typeof val !== "string" || !ALLOWED_STATUSES.includes(val as TenantMembershipStatus)) {
        return "Status invalid. Statusurile permise sunt: " + ALLOWED_STATUSES.join(", ");
      }
      return null;
    });
}

export function inviteTenantMemberValidator() {
  return new Validator<InviteTenantMemberInput>()
    .addRule("email", rules.required("Emailul este obligatoriu"))
    .addRule("email", rules.email())
    .addRule("name", rules.required("Numele este obligatoriu"))
    .addRule("role", rules.required("Rolul este obligatoriu"))
    .addRule("role", (val: unknown) => {
      if (typeof val !== "string" || !ALLOWED_ROLES.includes(val as UserRole)) {
        return "Rol invalid.";
      }
      return null;
    })
    .addRule("startDate", validateOptionalDate("Data de început"))
    .addRule("endDate", validateOptionalDate("Data de încetare"));
}

export function updateMembershipProfileValidator() {
  return new Validator<UpdateMembershipProfileInput>()
    .addRule("firstName", rules.required("Prenumele este obligatoriu"))
    .addRule("firstName", (val: unknown) => {
      if (typeof val === "string" && val.trim().length > 100) {
        return "Prenumele poate avea maxim 100 de caractere.";
      }
      return null;
    })
    .addRule("lastName", (val: unknown) => {
      if (typeof val === "string" && val.trim().length > 100) {
        return "Numele poate avea maxim 100 de caractere.";
      }
      return null;
    })
    .addRule("email", rules.required("Emailul este obligatoriu"))
    .addRule("email", rules.email())
    .addRule("phone", (val: unknown) => {
      if (typeof val === "string" && val.trim().length > 40) {
        return "Numărul de telefon poate avea maxim 40 de caractere.";
      }
      return null;
    })
    .addRule("role", rules.required("Rolul este obligatoriu"))
    .addRule("role", (val: unknown) => {
      if (typeof val !== "string" || !ALLOWED_ROLES.includes(val as UserRole)) {
        return "Rol invalid. Rolurile permise sunt: " + ALLOWED_ROLES.join(", ");
      }
      return null;
    })
    .addRule("status", (val: unknown) => {
      if (val === undefined || val === null || val === "") return null;
      if (typeof val !== "string" || !ALLOWED_STATUSES.includes(val as TenantMembershipStatus)) {
        return "Status invalid.";
      }
      return null;
    })
    .addRule("startDate", validateOptionalDate("Data de început"))
    .addRule("endDate", validateOptionalDate("Data de încetare"));
}
