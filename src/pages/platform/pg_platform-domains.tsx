import React, { useEffect, useState } from "react";
import { Globe, CheckCircle2, Clock, Info } from "lucide-react";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { useAuth } from "../../core/auth/ctx_auth";
import { VirtualizedTbody } from "../../components/VirtualizedList";

export const PgPlatformDomains: React.FC = () => {
  const { user } = useAuth();
  const [domains, setDomains] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    async function loadDomains() {
      if (!user) return;
      try {
        const token = await user.getIdToken();
        const res = await fetch("/api/platform/domains", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success) setDomains(json.data);
        }
      } catch (err) {
        console.error("Failed to load domains:", err);
      } finally {
        setIsLoading(false);
      }
    }

    loadDomains();
  }, [user]);

  return (
    <CmpPlatformLayout title="Domenii & Mapare Infrastructură">
      <div className="space-y-4">
        {/* Domain Independence Notice */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs text-xs text-gray-700 flex items-start gap-3">
          <div className="w-7 h-7 rounded-md bg-[#BE9662]/15 border border-[#BE9662]/30 text-[#BE9662] flex items-center justify-center shrink-0 mt-0.5">
            <Info size={14} />
          </div>
          <div className="leading-relaxed">
            <span className="font-semibold text-[#051D35]">Notă Arhitecturală privind Domeniul Rădăcină:</span> Platforma este proiectată
            decuplat de orice domeniu specific. Nu există o dependență fixă față de vreun domeniu cumpărat anterior.
            Configurația domeniului de bază se setează opțional prin variabila de mediu{" "}
            <code className="table-id-badge">PLATFORM_ROOT_DOMAIN</code>.
            În medii de dezvoltare și preview (Cloud Run / Localhost), rezoluția funcționează independent.
          </div>
        </div>

        {/* Domains Table */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-x-auto shadow-xs">
          <table className="w-full table-auto text-left text-xs">
            <thead className="bg-gray-50/80 border-b border-gray-200 text-gray-500 font-semibold text-[11px]">
              <tr>
                <th className="py-3 px-4 font-semibold">Domeniu / Hostname</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap w-[1%]">Tip domeniu</th>
                <th className="py-3 px-4 font-semibold">Destinație / Agenție</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap w-[1%]">Status mapare</th>
              </tr>
            </thead>
            {isLoading ? (
              <tbody className="divide-y divide-gray-100 text-gray-700">
                <tr>
                  <td colSpan={4} className="py-8 text-center text-gray-400">
                    Se încarcă lista domeniilor...
                  </td>
                </tr>
              </tbody>
            ) : domains.length === 0 ? (
              <tbody className="divide-y divide-gray-100 text-gray-700">
                <tr>
                  <td colSpan={4} className="py-8 text-center text-gray-400">
                    Niciun domeniu mapat.
                  </td>
                </tr>
              </tbody>
            ) : (
              <VirtualizedTbody
                items={domains}
                colSpan={4}
                estimateRowHeight={48}
                getItemKey={(d, idx) => `${d.domain}-${idx}`}
                className="divide-y divide-gray-100 text-gray-700"
                renderRow={(d, _idx, rowRef) => (
                  <tr ref={rowRef} className="hover:bg-gray-50/70 transition-colors group">
                    <td className="py-3 px-4 font-sans font-semibold text-[#051D35]">
                      <div className="flex items-center gap-2 max-w-[260px]" title={d.domain}>
                        <Globe size={14} className="text-[#BE9662] shrink-0" />
                        <span className="table-cell-clamp">{d.domain}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                      <span className="px-2 py-0.5 leading-snug rounded text-[11px] font-medium bg-[#BE9662]/15 text-[#051D35] border border-[#BE9662]/30 capitalize">
                        {d.type.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-normal text-gray-800">
                      <div className="table-cell-clamp max-w-[240px]" title={d.target}>
                        {d.target}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 leading-snug rounded text-[11px] font-medium ${
                          d.status === "active" || d.status === "verified"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : d.status === "pending_configuration"
                            ? "bg-amber-50 text-amber-700 border border-amber-200"
                            : "bg-red-50 text-red-700 border border-red-200"
                        }`}
                      >
                        {d.status === "active" || d.status === "verified" ? (
                          <CheckCircle2 size={11} />
                        ) : (
                          <Clock size={11} />
                        )}
                        <span className="capitalize">{d.status.replace(/_/g, " ")}</span>
                      </span>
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
