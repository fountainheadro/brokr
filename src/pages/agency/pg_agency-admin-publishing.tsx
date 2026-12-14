import React from "react";
import { CmpAgencyAdminLayout } from "../../ui/agency/cmp_agency-admin-layout";
import { OrgAgencyPortalsManager } from "../../ui/organisms/portals/org_agency-portals-manager";

export const PgAgencyAdminPublishing: React.FC = () => {
  return (
    <CmpAgencyAdminLayout title="Publicare">
      <div className="max-w-5xl mx-auto">
        <OrgAgencyPortalsManager />
      </div>
    </CmpAgencyAdminLayout>
  );
};
