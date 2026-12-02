import { crmApiClient } from '../core/crm/svc_crm-client';

export type EntityType =
  | 'lead_rent'
  | 'lead_buy'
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
   * - Leads Închiriere: `LR1`, `LR2`, ...
   * - Leads Cumpărare: `LB1`, `LB2`, ...
   * - Cereri Închiriere: `RR1`, `RR2`, ...
   * - Cereri Cumpărare: `RB1`, `RB2`, ...
   * - Proprietăți Închiriere: `PR1`, `PR2`, ...
   * - Proprietăți Vânzare: `PS1`, `PS2`, ...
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
