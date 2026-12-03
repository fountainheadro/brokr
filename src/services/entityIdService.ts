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
  | 'generated_contract';

export const entityIdService = {
  /**
   * Generates the next permanent sequential ID starting at 1 and incrementing +1:
   * - Închirieri: Lead-uri `RL1`, Cereri `RR1`, Proprietăți `RP1`
   * - Vânzări:    Lead-uri `SL1`, Cereri `SR1`, Proprietăți `SP1`
   * - Contacte: `C1`, `C2`, ...
   * - Personal: `S1`, `S2`, ...
   * - Activități calendar (vizionări, întâlniri, etc.): `A1`, `A2`, ...
   * Isolated strictly per verified agency tenant via `/api/crm/counters/next-id` ->
   * sharded atomic Cloud Firestore counters `/tenants/{tenantId}/counters/{entityKey}`.
   */
  getNextId: async (type: EntityType): Promise<string> => {
    return crmApiClient.getNextId(type);
  },
};
