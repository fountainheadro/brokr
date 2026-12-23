import type { PortalValidationIssue } from "./typ_portal-provider";

export type PortalFieldKey =
  | "title"
  | "description"
  | "price"
  | "city"
  | "zone"
  | "locationPublishMode"
  | "usefulAreaSqm"
  | "roomsCount"
  | "floorNumber"
  | "constructionYear"
  | "partitioning"
  | "heating"
  | "contactPhone"
  | "pictures";

export interface PortalFieldTarget {
  fieldKey: PortalFieldKey;
  label: string;
  domId: string;
  sectionId: string;
  editorKind: "presentation" | "criteria" | "photos";
  editorSection: string;
}

const TARGETS: Record<PortalFieldKey, PortalFieldTarget> = {
  title: {
    fieldKey: "title",
    label: "Titlu proprietate",
    domId: "prop-field-title",
    sectionId: "sec-introducere",
    editorKind: "presentation",
    editorSection: "introducere",
  },
  description: {
    fieldKey: "description",
    label: "Descriere",
    domId: "prop-field-description",
    sectionId: "sec-introducere",
    editorKind: "presentation",
    editorSection: "introducere",
  },
  price: {
    fieldKey: "price",
    label: "Preț",
    domId: "prop-field-price",
    sectionId: "sec-pret-conditii",
    editorKind: "presentation",
    editorSection: "pret_conditii",
  },
  city: {
    fieldKey: "city",
    label: "Oraș",
    domId: "prop-field-city",
    sectionId: "sec-localizare",
    editorKind: "criteria",
    editorSection: "localizare",
  },
  zone: {
    fieldKey: "zone",
    label: "Zonă",
    domId: "prop-field-zone",
    sectionId: "sec-localizare",
    editorKind: "criteria",
    editorSection: "localizare",
  },
  locationPublishMode: {
    fieldKey: "locationPublishMode",
    label: "Publicare localizare",
    domId: "prop-field-locationPublishMode",
    sectionId: "sec-localizare",
    editorKind: "criteria",
    editorSection: "localizare",
  },
  usefulAreaSqm: {
    fieldKey: "usefulAreaSqm",
    label: "Suprafață utilă (mp)",
    domId: "prop-field-usefulAreaSqm",
    sectionId: "sec-imobil",
    editorKind: "criteria",
    editorSection: "imobil",
  },
  roomsCount: {
    fieldKey: "roomsCount",
    label: "Camere",
    domId: "prop-field-roomsCount",
    sectionId: "sec-imobil",
    editorKind: "criteria",
    editorSection: "imobil",
  },
  floorNumber: {
    fieldKey: "floorNumber",
    label: "Etaj",
    domId: "prop-field-floorNumber",
    sectionId: "sec-imobil",
    editorKind: "criteria",
    editorSection: "imobil",
  },
  constructionYear: {
    fieldKey: "constructionYear",
    label: "Anul construcției",
    domId: "prop-field-constructionYear",
    sectionId: "sec-imobil",
    editorKind: "criteria",
    editorSection: "imobil",
  },
  partitioning: {
    fieldKey: "partitioning",
    label: "Compartimentare",
    domId: "sec-imobil",
    sectionId: "sec-imobil",
    editorKind: "criteria",
    editorSection: "imobil",
  },
  heating: {
    fieldKey: "heating",
    label: "Sistem încălzire",
    domId: "sec-imobil",
    sectionId: "sec-imobil",
    editorKind: "criteria",
    editorSection: "imobil",
  },
  contactPhone: {
    fieldKey: "contactPhone",
    label: "Agent / Telefon contact",
    domId: "sec-agent",
    sectionId: "sec-agent",
    editorKind: "criteria",
    editorSection: "agent",
  },
  pictures: {
    fieldKey: "pictures",
    label: "Galerie media",
    domId: "sec-imagini",
    sectionId: "sec-imagini",
    editorKind: "photos",
    editorSection: "imagini",
  },
};

const RAW_FIELD_ALIASES: Record<string, PortalFieldKey> = {
  title: "title",
  "ad.title": "title",
  description: "description",
  "ad.text": "description",
  price: "price",
  pricenumeric: "price",
  currency: "price",
  price_currency: "price",
  "ad.price": "price",
  "ad.currency": "price",
  city: "city",
  "geo.city": "city",
  county: "city",
  "geo.county": "city",
  location: "city",
  location_id: "city",
  "location.cityname": "city",
  "location.countyname": "city",
  zone: "zone",
  "geo.zone": "zone",
  "location.areaname": "zone",
  locationpublishmode: "locationPublishMode",
  "geo.publishmode": "locationPublishMode",
  "location.coordinates": "locationPublishMode",
  map_marker_type: "locationPublishMode",
  usefulareasqm: "usefulAreaSqm",
  landareasqm: "usefulAreaSqm",
  livingspace: "usefulAreaSqm",
  propertyspace: "usefulAreaSqm",
  "data_properties.usable_surface": "usefulAreaSqm",
  "data_properties.land_area": "usefulAreaSqm",
  roomscount: "roomsCount",
  rooms: "roomsCount",
  roomno: "roomsCount",
  "data_properties.bedroom_count": "roomsCount",
  floornumber: "floorNumber",
  floor: "floorNumber",
  storey: "floorNumber",
  "data_properties.floor_number": "floorNumber",
  constructionyear: "constructionYear",
  yearofbuilding: "constructionYear",
  "data_properties.year_built": "constructionYear",
  partitioning: "partitioning",
  compartimentare: "partitioning",
  resfeatures: "partitioning",
  "data_properties.compartmentalization_type": "partitioning",
  heating: "heating",
  heatingsystem: "heating",
  "data_properties.amenities_heating": "heating",
  contactphone: "contactPhone",
  contactemail: "contactPhone",
  contactname: "contactPhone",
  agents: "contactPhone",
  "contact.contactphone": "contactPhone",
  "contact.contactemail": "contactPhone",
  "contact.contactname": "contactPhone",
  pictures: "pictures",
  orderedmedia: "pictures",
  photos: "pictures",
  images: "pictures",
};

export function resolvePortalFieldKey(rawField?: string | null): PortalFieldKey | null {
  const norm = String(rawField || "").trim().toLowerCase();
  if (!norm) return null;
  if (RAW_FIELD_ALIASES[norm]) return RAW_FIELD_ALIASES[norm];
  if (norm.includes("title")) return "title";
  if (norm.includes("desc") || norm.includes("text")) return "description";
  if (norm.includes("price") || norm.includes("currency")) return "price";
  if (norm.includes("city") || norm.includes("county") || norm.includes("location")) return "city";
  if (norm.includes("zone") || norm.includes("area_name") || norm.includes("district")) return "zone";
  if (norm.includes("area") || norm.includes("space")) return "usefulAreaSqm";
  if (norm.includes("room")) return "roomsCount";
  if (norm.includes("floor") || norm.includes("storey")) return "floorNumber";
  if (norm.includes("year") || norm.includes("build")) return "constructionYear";
  if (norm.includes("partition") || norm.includes("compart") || norm.includes("resfeatures")) {
    return "partitioning";
  }
  if (norm.includes("heat") || norm.includes("incalz")) return "heating";
  if (norm.includes("contact") || norm.includes("phone") || norm.includes("agent")) {
    return "contactPhone";
  }
  if (norm.includes("pic") || norm.includes("photo") || norm.includes("media") || norm.includes("image")) {
    return "pictures";
  }
  return null;
}

export function resolvePortalFieldTarget(rawField?: string | null): PortalFieldTarget | null {
  const key = resolvePortalFieldKey(rawField);
  return key ? TARGETS[key] : null;
}

export type PortalFieldIssuesMap = Partial<Record<PortalFieldKey, PortalValidationIssue[]>>;

export function groupPortalIssuesByField(
  issues: PortalValidationIssue[]
): PortalFieldIssuesMap {
  const grouped: PortalFieldIssuesMap = {};
  const seen = new Set<string>();
  for (const issue of issues) {
    const key = resolvePortalFieldKey(issue.field);
    if (!key) continue;
    const dedupeKey = `${key}:${issue.severity}:${issue.code}:${issue.message}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    if (!grouped[key]) grouped[key] = [];
    grouped[key]!.push(issue);
  }
  return grouped;
}
