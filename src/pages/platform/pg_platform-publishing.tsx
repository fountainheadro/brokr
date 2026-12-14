import React from "react";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { OrgPlatformPortalsManager } from "../../ui/organisms/portals/org_platform-portals-manager";

export const PgPlatformPublishing: React.FC = () => {
  return (
    <CmpPlatformLayout title="Publicare">
      <div className="max-w-5xl mx-auto">
        <OrgPlatformPortalsManager />
      </div>
    </CmpPlatformLayout>
  );
};
