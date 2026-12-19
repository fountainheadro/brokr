import {
  MATCHING_ROUNDS,
  type MatchingAttributeEvaluation,
  type MatchingPropertyEvaluation,
  type MatchingScope,
} from "./typ_matching";

export interface PropertyDetailsMatchingSectionSpec {
  id: string;
  label: string;
  attributeIds: readonly string[];
}

export interface GroupedPropertyDetailsMatchingSection {
  id: string;
  label: string;
  attributes: MatchingAttributeEvaluation[];
  matchedCount: number;
  totalCount: number;
  score: number | null;
}

/**
 * Exact section & field order used on the internal Property Details page
 * (`PropertyDetailView` -> `CriteriaDetailSections` with `isOwnerVariant === true`).
 * Non-matching sections (Agent, Intermediere, Proprietar, Situație acte, Introducere,
 * Alte informații, Publicare, Galerie media) have no matching attributes.
 */
export const PROPERTY_DETAIL_MATCHING_SECTIONS: Record<
  MatchingScope,
  readonly PropertyDetailsMatchingSectionSpec[]
> = {
  rent: [
    {
      id: "profil_chirias",
      label: "Profil chiriaș",
      attributeIds: [
        "rent_attr_chirias_categorie",
        "rent_attr_chirias_animale",
        "rent_attr_chirias_fumatori",
      ],
    },
    {
      id: "pret_conditii",
      label: "Preț și condiții",
      attributeIds: [
        "rent_attr_pret_maxim",
        "rent_attr_disponibilitate",
        "rent_attr_avans",
        "rent_attr_garantie",
        "rent_attr_durata_minima",
      ],
    },
    {
      id: "imobil",
      label: "Apartament",
      attributeIds: [
        "rent_attr_categorie",
        "rent_attr_compartimentare",
        "rent_attr_numar_camere",
        "rent_attr_numar_bai",
        "rent_attr_etaj",
        "rent_attr_etaje_bloc",
        "rent_attr_mobilare",
        "rent_attr_utilare",
        "rent_attr_tip_parcare",
        "rent_attr_locuri_parcare",
        "rent_attr_an_constructie",
        "rent_attr_suprafata_utila",
        "rent_attr_suprafata_construita",
        "rent_attr_sursa_incalzire",
        "rent_attr_metoda_incalzire",
        "rent_attr_sursa_racire",
        "rent_attr_metoda_racire",
      ],
    },
    {
      id: "bloc",
      label: "Bloc",
      attributeIds: [
        "rent_attr_lift",
        "rent_attr_rampe_dizabilitati",
        "rent_attr_bloc_spatii",
        "rent_attr_bloc_dotari",
        "rent_attr_bloc_servicii",
      ],
    },
    {
      id: "cartier",
      label: "Cartier",
      attributeIds: [
        "rent_attr_imprejurimi_educatie",
        "rent_attr_imprejurimi_comert",
        "rent_attr_imprejurimi_benzinarii",
        "rent_attr_imprejurimi_sanatate",
        "rent_attr_imprejurimi_relaxare",
        "rent_attr_imprejurimi_divertisment",
        "rent_attr_imprejurimi_obiective",
      ],
    },
    {
      id: "transport",
      label: "Transport",
      attributeIds: [
        "rent_attr_transport_tramvaie",
        "rent_attr_transport_autobuze",
        "rent_attr_transport_troleibuze",
        "rent_attr_transport_metrou",
      ],
    },
    {
      id: "localizare",
      label: "Localizare",
      attributeIds: ["rent_attr_oras", "rent_attr_zone"],
    },
  ],
  sale: [
    {
      id: "profil_cumparator",
      label: "Profil cumpărător",
      attributeIds: [
        "sale_attr_tip_finantare",
        "sale_attr_stadiu_finantare",
        "sale_attr_modalitate_achizitie",
      ],
    },
    {
      id: "pret_conditii",
      label: "Preț și condiții",
      attributeIds: [
        "sale_attr_pret_maxim",
        "sale_attr_tva",
        "sale_attr_disponibilitate",
      ],
    },
    {
      id: "imobil",
      label: "Apartament",
      attributeIds: [
        "sale_attr_categorie",
        "sale_attr_compartimentare",
        "sale_attr_numar_camere",
        "sale_attr_numar_bai",
        "sale_attr_etaj",
        "sale_attr_etaje_bloc",
        "sale_attr_mobilare",
        "sale_attr_utilare",
        "sale_attr_tip_parcare",
        "sale_attr_locuri_parcare",
        "sale_attr_an_constructie",
        "sale_attr_suprafata_utila",
        "sale_attr_suprafata_construita",
        "sale_attr_sursa_incalzire",
        "sale_attr_metoda_incalzire",
        "sale_attr_sursa_racire",
        "sale_attr_metoda_racire",
      ],
    },
    {
      id: "bloc",
      label: "Bloc",
      attributeIds: [
        "sale_attr_lift",
        "sale_attr_rampe_dizabilitati",
        "sale_attr_bloc_spatii",
        "sale_attr_bloc_dotari",
        "sale_attr_bloc_servicii",
      ],
    },
    {
      id: "cartier",
      label: "Cartier",
      attributeIds: [
        "sale_attr_imprejurimi_educatie",
        "sale_attr_imprejurimi_comert",
        "sale_attr_imprejurimi_benzinarii",
        "sale_attr_imprejurimi_sanatate",
        "sale_attr_imprejurimi_relaxare",
        "sale_attr_imprejurimi_divertisment",
        "sale_attr_imprejurimi_obiective",
      ],
    },
    {
      id: "transport",
      label: "Transport",
      attributeIds: [
        "sale_attr_transport_tramvaie",
        "sale_attr_transport_autobuze",
        "sale_attr_transport_troleibuze",
        "sale_attr_transport_metrou",
      ],
    },
    {
      id: "localizare",
      label: "Localizare",
      attributeIds: ["sale_attr_oras", "sale_attr_zone"],
    },
  ],
};

function buildOrderIndexMap(scope: MatchingScope): Map<string, number> {
  const indexMap = new Map<string, number>();
  let idx = 0;
  for (const section of PROPERTY_DETAIL_MATCHING_SECTIONS[scope]) {
    for (const attributeId of section.attributeIds) {
      indexMap.set(attributeId, idx);
      idx += 1;
    }
  }
  return indexMap;
}

const ORDER_INDEX_MAPS: Record<MatchingScope, Map<string, number>> = {
  rent: buildOrderIndexMap("rent"),
  sale: buildOrderIndexMap("sale"),
};

/**
 * Sorts matching attributes in the exact vertical field order of the Property Details page.
 */
export function sortMatchingAttributesByPropertyDetailsOrder(
  scope: MatchingScope,
  attributes: readonly MatchingAttributeEvaluation[]
): MatchingAttributeEvaluation[] {
  const indexMap = ORDER_INDEX_MAPS[scope];
  return attributes
    .map((attr, originalIdx) => ({
      attr,
      orderIdx: indexMap.get(attr.attributeId) ?? Number.MAX_SAFE_INTEGER,
      originalIdx,
    }))
    .sort((a, b) => {
      if (a.orderIdx !== b.orderIdx) return a.orderIdx - b.orderIdx;
      return a.originalIdx - b.originalIdx;
    })
    .map((item) => item.attr);
}

/**
 * Collects all evaluated (`matched` / `mismatched`) attributes from a property evaluation
 * and groups them into the exact Property Details sections & intra-section field order.
 */
export function groupMatchingEvaluationByPropertyDetailsOrder(
  evaluation: MatchingPropertyEvaluation
): GroupedPropertyDetailsMatchingSection[] {
  const rawAttrs =
    evaluation.attributeDetails && evaluation.attributeDetails.length > 0
      ? evaluation.attributeDetails
      : MATCHING_ROUNDS.flatMap((round) => evaluation.rounds[round]?.attributeDetails || []);

  const evaluatedById = new Map<string, MatchingAttributeEvaluation>();
  for (const attr of rawAttrs) {
    if (attr.outcome !== "matched" && attr.outcome !== "mismatched") continue;
    if (!evaluatedById.has(attr.attributeId)) {
      evaluatedById.set(attr.attributeId, attr);
    }
  }

  const sections: GroupedPropertyDetailsMatchingSection[] = [];
  const consumedIds = new Set<string>();
  const specs = PROPERTY_DETAIL_MATCHING_SECTIONS[evaluation.scope] || PROPERTY_DETAIL_MATCHING_SECTIONS.rent;

  for (const spec of specs) {
    const attrs: MatchingAttributeEvaluation[] = [];
    for (const attrId of spec.attributeIds) {
      const found = evaluatedById.get(attrId);
      if (found) {
        attrs.push(found);
        consumedIds.add(attrId);
      }
    }
    if (attrs.length === 0) continue;

    const matchedCount = attrs.filter((a) => a.outcome === "matched").length;
    const totalCount = attrs.length;
    sections.push({
      id: spec.id,
      label: spec.label,
      attributes: attrs,
      matchedCount,
      totalCount,
      score: totalCount > 0 ? (matchedCount / totalCount) * 100 : null,
    });
  }

  const leftoverAttrs: MatchingAttributeEvaluation[] = [];
  for (const [attrId, attr] of evaluatedById.entries()) {
    if (!consumedIds.has(attrId)) {
      leftoverAttrs.push(attr);
    }
  }
  if (leftoverAttrs.length > 0) {
    const matchedCount = leftoverAttrs.filter((a) => a.outcome === "matched").length;
    const totalCount = leftoverAttrs.length;
    sections.push({
      id: "alte_criterii",
      label: "Alte criterii",
      attributes: leftoverAttrs,
      matchedCount,
      totalCount,
      score: totalCount > 0 ? (matchedCount / totalCount) * 100 : null,
    });
  }

  return sections;
}
