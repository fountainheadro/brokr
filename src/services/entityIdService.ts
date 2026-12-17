import { crmApiClient } from '../core/crm/svc_crm-client';

export type EntityType =
  | 'lead_rent'
  | 'lead_buy'
  | 'lead_sale'
  | 'cerere_rent'
  | 'cerere_buy'
  | 'cerere_sale'
  | 'property_rent'
  | 'property_sale'
  | 'lead'
  | 'cerere'
  | 'property'
  | 'client'
  | 'contact'
  | 'staff'
  | 'personal'
  | 'document'
  | 'activity'
  | 'activitate'
  | 'tour'
  | 'viewing'
  | 'contract_template'
  | 'generated_contract'
  | 'matching_rent'
  | 'matching_sale';

export const entityIdService = {
  /**
   * Generates the next permanent sequential ID starting at 1 and incrementing +1 (no leading zeros):
   * - Închirieri: Lead-uri `RL1`, Cereri `RR1`, Proprietăți `RP1`, Matching `RM1`
   * - Vânzări:    Lead-uri `SL1`, Cereri `SR1`, Proprietăți `SP1`, Matching `SM1`
   * - Contacte: `CO1`, `CO2`, ...
   * - Personal: `ST1`, `ST2`, ...
   * - Documente generate: `DO1`, `DO2`, ...
   * - Șabloane contracte: `CT1`, `CT2`, ...
   * - Documente atașate: `D1`, `D2`, ...
   * - Activități calendar (vizionări, întâlniri, etc.): `A1`, `A2`, ...
   * Isolated strictly per verified agency tenant via `/api/crm/counters/next-id` ->
   * sharded atomic Cloud Firestore counters `/tenants/{tenantId}/counters/{entityKey}`.
   */
  getNextId: async (type: EntityType): Promise<string> => {
    return crmApiClient.getNextId(type);
  },
};
