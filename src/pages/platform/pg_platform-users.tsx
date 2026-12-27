import React, { useEffect, useState } from "react";
import { ShieldCheck, Info } from "lucide-react";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { useAuth } from "../../core/auth/ctx_auth";
import { PlatformAdminUser } from "../../core/platform/typ_platform-admin";
import { VirtualizedTbody } from "../../components/VirtualizedList";

export const PgPlatformUsers: React.FC = () => {
  const { user } = useAuth();
  const [admins, setAdmins] = useState<PlatformAdminUser[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    async function loadPlatformUsers() {
      if (!user) return;
      try {
        const token = await user.getIdToken();
        const res = await fetch("/api/platform/users", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success) setAdmins(json.data);
        }
      } catch (err) {
        console.error("Failed to load platform admins:", err);
      } finally {
        setIsLoading(false);
      }
    }

    loadPlatformUsers();
  }, [user]);

  return (
    <CmpPlatformLayout title="Administratori Platformă">
      <div className="space-y-4">
        {/* Role Separation Notice */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs text-[13px] sm:text-xs text-gray-700 flex items-start gap-3">
          <div className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-gold/15 border border-brand-gold/30 text-brand-gold flex items-center justify-center shrink-0 mt-0.5">
            <Info size={14} />
          </div>
          <div className="leading-relaxed">
            <span className="font-semibold text-brand-navy">Separare Arhitecturală a Rolurilor:</span> Această pagină gestionează exclusiv{" "}
            <strong className="font-semibold text-brand-navy">Administratorii de Platformă (Super Admin)</strong> care au autoritate globală pe infrastructură.
            Utilizatorii, brokerii și agenții independenți ai agențiilor imobiliare sunt izolați și gestionați în cadrul
            fiecărei agenții (vezi secțiunea <em>Agenții Înregistrate</em>). Rolurile de agenție nu au acces la nivel de platformă.
          </div>
        </div>

        {/* Admins Table */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-x-auto shadow-xs">
          <table className="w-full table-auto text-left text-[13px] sm:text-xs">
            <thead className="bg-gray-50/80 border-b border-gray-200 text-gray-500 font-semibold text-[13px] sm:text-[11px]">
              <tr>
                <th className="py-3 px-4 font-semibold">Administrator</th>
                <th className="py-3 px-4 font-semibold">Email</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap w-[1%]">Rol platformă</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap w-[1%]">Status</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap w-[1%]">Creat la</th>
              </tr>
            </thead>
            {isLoading ? (
              <tbody className="divide-y divide-gray-100 text-gray-700">
                <tr>
                  <td colSpan={5} className="py-8 text-center text-gray-400">
                    Se încarcă lista administratorilor...
                  </td>
                </tr>
              </tbody>
            ) : admins.length === 0 ? (
              <tbody className="divide-y divide-gray-100 text-gray-700">
                <tr>
                  <td colSpan={5} className="py-8 text-center text-gray-400">
                    Niciun administrator găsit.
                  </td>
                </tr>
              </tbody>
            ) : (
              <VirtualizedTbody
                items={admins}
                colSpan={5}
                estimateRowHeight={52}
                getItemKey={(adm) => adm.id}
                className="divide-y divide-gray-100 text-gray-700"
                renderRow={(adm, _idx, rowRef) => (
                  <tr ref={rowRef} className="hover:bg-gray-50/70 transition-colors group">
                    <td className="py-3 px-4 font-semibold text-brand-navy">
                      <div className="flex items-center gap-2.5 max-w-[240px]" title={adm.name}>
                        <div className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-navy text-brand-gold flex items-center justify-center font-semibold text-[13px] sm:text-xs shrink-0">
                          <ShieldCheck size={14} />
                        </div>
                        <span className="table-cell-clamp">{adm.name}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-sans font-normal text-[13px] sm:text-[11px] text-gray-600">
                      <div className="table-cell-clamp max-w-[220px]" title={adm.email}>
                        {adm.email}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                      <span className="px-2 py-0.5 leading-snug rounded text-[12px] sm:text-[10px] font-semibold bg-brand-gold/15 border border-brand-gold/30 text-brand-navy uppercase font-sans">
                        {adm.role.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                      <span
                        className={`px-2 py-0.5 leading-snug rounded text-[13px] sm:text-[11px] font-medium ${
                          adm.isActive
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-red-50 text-red-700 border border-red-200"
                        }`}
                      >
                        {adm.isActive ? "Activ" : "Inactiv"}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-sans font-normal tabular-nums text-[13px] sm:text-[11px] text-gray-500 whitespace-nowrap w-[1%]">
                      {new Date(adm.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                )}
              />
            )}
          </table>
        </div>
      </div>
    </CmpPlatformLayout>
  );
};
