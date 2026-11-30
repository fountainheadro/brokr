export * from './leadsService';
import { leadsService } from './leadsService';

export const leadService = {
  addLead: leadsService.addLead,
  updateLeadStatus: leadsService.updateLeadStatus,
  updateLeadData: leadsService.updateLeadData,
  updateNestedField: leadsService.updateNestedField,
  deleteLead: leadsService.deleteLead,
  getLead: leadsService.getLead,
  subscribeToLeads: leadsService.subscribeToLeads
};

export const propertyService = {
  addProperty: leadsService.addLead,
  updatePropertyStatus: leadsService.updateLeadStatus,
  updatePropertyData: leadsService.updateLeadData,
  deleteProperty: leadsService.deleteLead,
  getProperty: leadsService.getLead,
  subscribeToProperties: leadsService.subscribeToLeads
};
