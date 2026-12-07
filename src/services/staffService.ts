import { entityIdService } from './entityIdService';
import { crmApiClient } from '../core/crm/svc_crm-client';

export type StaffStatus = 'Activ' | 'Inactiv';

export interface StaffMember {
  id?: string;
  staffId?: string; // ST1, ST2, ST18...
  personalId?: string; // Legacy alias
  userId?: string; // Linked Firebase UID when bound to agency membership
  name: string;
  firstName?: string;
  lastName?: string;
  role: string;
  phone: string;
  email?: string;
  status: StaffStatus;
  startDate?: string;
  endDate?: string;
  zone?: string;
  notes?: string;
  createdAt?: any;
  updatedAt?: any;
}

const STAFF_COLLECTION = 'staff';

export const staffService = {
  addStaffMember: async (data: Omit<StaffMember, 'id' | 'createdAt' | 'updatedAt'>) => {
    const staffId = data.staffId || data.personalId || (await entityIdService.getNextId('staff'));
    return crmApiClient.create<StaffMember>(STAFF_COLLECTION, {
      ...data,
      staffId,
      personalId: staffId,
    });
  },

  updateStaffMember: async (id: string, data: Partial<StaffMember>) => {
    await crmApiClient.update<StaffMember>(STAFF_COLLECTION, id, data);
  },

  deleteStaffMember: async (id: string) => {
    await crmApiClient.remove(STAFF_COLLECTION, id);
  },

  getStaffMember: async (id: string) => {
    return crmApiClient.getById<StaffMember>(STAFF_COLLECTION, id);
  },

  subscribeToStaff: (
    callback: (members: StaffMember[]) => void,
    options?: {
      limit?: number;
      onPageMeta?: (meta: {
        tailCursor: unknown | null;
        hasMore: boolean;
        fromCache: boolean;
        isSlimProjection: boolean;
      }) => void;
    }
  ) => {
    return crmApiClient.subscribe<StaffMember>(STAFF_COLLECTION, callback, {
      limit: options?.limit ?? 50,
      onPageMeta: options?.onPageMeta,
    });
  },
};
