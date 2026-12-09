import { useEffect, useMemo, useState } from "react";
import { getActiveCrmTenantId } from "../core/crm/svc_crm-client";
import {
  isPropertyRecord,
  leadsService,
  type Lead,
} from "../services/leadsService";
import { normalizeRoText } from "../utils/olxFilterUtils";
import { normalizeSequentialEntityCode } from "../utils/entityIdFormat";

export type SelectablePropertyTx = "Închiriere" | "Vânzare";

const propertyPageCache = new Map<string, { items: Lead[]; fetchedAt: number }>();
const CACHE_TTL_MS = 60_000;

function matchesTransactionType(
  prop: Partial<Lead> | null | undefined,
  transactionType?: SelectablePropertyTx
): boolean {
  if (!prop) return false;
  if (!transactionType) return true;
  const target = normalizeRoText(transactionType);
  const actual = normalizeRoText(prop.transactionType || "");
  if (actual) {
    if (target.includes("inchir")) return actual.includes("inchir");
    if (target.includes("vanz")) return actual.includes("vanz") || actual.includes("cump");
  }
  const code = String(prop.propertyId || "").trim().toUpperCase();
  if (target.includes("inchir")) {
    return !code.startsWith("SP");
  }
  return !code.startsWith("RP");
}

function mergeDedupProperties(lists: Lead[][]): Lead[] {
  const seen = new Set<string>();
  const merged: Lead[] = [];
  for (const list of lists) {
    for (const item of list) {
      if (!item || item.status === "Sterse" || item.deletedAt) continue;
      const key =
        (item.id && `id:${item.id}`) ||
        (item.propertyId && `code:${normalizeSequentialEntityCode(item.propertyId)}`) ||
        "";
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
  }
  return merged;
}

export interface UseSelectablePropertiesOptions {
  initialProperties: Lead[];
  transactionType?: SelectablePropertyTx;
  enabled: boolean;
  query: string;
}

/**
 * Lazily loads bounded agency properties (max 40) when a property picker opens
 * and runs debounced server/Firestore search when typing >= 2 chars, so
 * Lead-uri / Cereri screens (whose main list only loads leads/cereri) can
 * always select from real existing agency properties.
 */
export function useSelectableProperties({
  initialProperties,
  transactionType,
  enabled,
  query,
}: UseSelectablePropertiesOptions): {
  properties: Lead[];
  isLoading: boolean;
} {
  const tenantId = getActiveCrmTenantId() || "__default__";
  const cacheKey = `${tenantId}:${transactionType || "all"}`;
  const [baseItems, setBaseItems] = useState<Lead[]>(() => {
    const cached = propertyPageCache.get(cacheKey);
    return cached ? cached.items : [];
  });
  const [searchItems, setSearchItems] = useState<Lead[]>([]);
  const [isLoadingBase, setIsLoadingBase] = useState(false);
  const [isSearching, setIsSearching] = useState(false);

  // Lazy initial bounded page fetch when picker is opened
  useEffect(() => {
    if (!enabled) return;
    const cached = propertyPageCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      setBaseItems(cached.items);
      return;
    }

    let cancelled = false;
    setIsLoadingBase(true);
    leadsService
      .fetchLeadsPage({
        entityKind: "property",
        transactionType,
        excludeDeleted: true,
        pageSize: 40,
      })
      .then((res) => {
        if (cancelled) return;
        const valid = res.items.filter(
          (item) => isPropertyRecord(item) && matchesTransactionType(item, transactionType)
        );
        propertyPageCache.set(cacheKey, { items: valid, fetchedAt: Date.now() });
        setBaseItems(valid);
      })
      .catch((err) => {
        console.warn("[useSelectableProperties] Failed to fetch property page:", err);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingBase(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, cacheKey, transactionType]);

  // Debounced remote search when user types >= 2 characters
  useEffect(() => {
    if (!enabled) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSearchItems([]);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const timer = window.setTimeout(() => {
      leadsService
        .searchLeads(trimmed, { limit: 15 })
        .then((results) => {
          if (cancelled) return;
          const filtered = results.filter(
            (item) => isPropertyRecord(item) && matchesTransactionType(item, transactionType)
          );
          setSearchItems(filtered);
        })
        .catch((err) => {
          console.warn("[useSelectableProperties] Remote search failed:", err);
        })
        .finally(() => {
          if (!cancelled) setIsSearching(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, query, transactionType]);

  const properties = useMemo(() => {
    const filteredInitial = initialProperties.filter(
      (item) => isPropertyRecord(item) && matchesTransactionType(item, transactionType)
    );
    return mergeDedupProperties([filteredInitial, searchItems, baseItems]);
  }, [initialProperties, searchItems, baseItems, transactionType]);

  return {
    properties,
    isLoading: isLoadingBase || isSearching,
  };
}

/**
 * Resolves a clicked interested-property reference (`id` / `code`) to a full `Lead`
 * record, checking already loaded properties first before falling back to a
 * single-doc `getLead` or bounded `searchLeads` lookup.
 */
export async function resolvePropertyRecordForNavigation(
  item: { id?: string; code?: string },
  loadedProperties: Lead[] = []
): Promise<Lead | null> {
  const cleanId = String(item.id || "").trim();
  const cleanCode = normalizeSequentialEntityCode(String(item.code || "").replace(/^#/, "").trim());

  const localMatch = loadedProperties.find((p) => {
    if (cleanId && p.id === cleanId) return true;
    if (cleanCode && p.propertyId) {
      return normalizeSequentialEntityCode(p.propertyId) === cleanCode;
    }
    return false;
  });
  if (localMatch) return localMatch;

  if (cleanId) {
    try {
      const byId = await leadsService.getLead(cleanId);
      if (byId && byId.status !== "Sterse") return byId;
    } catch (err) {
      console.warn("[resolvePropertyRecordForNavigation] getLead failed:", err);
    }
  }

  if (cleanCode) {
    try {
      const candidates = await leadsService.searchLeads(cleanCode, { limit: 6 });
      const exact = candidates.find(
        (c) =>
          isPropertyRecord(c) &&
          c.propertyId &&
          normalizeSequentialEntityCode(c.propertyId) === cleanCode
      );
      if (exact) return exact;
      const firstProp = candidates.find((c) => isPropertyRecord(c));
      if (firstProp) return firstProp;
    } catch (err) {
      console.warn("[resolvePropertyRecordForNavigation] searchLeads failed:", err);
    }
  }

  return null;
}
