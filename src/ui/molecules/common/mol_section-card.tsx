import React from "react";

export interface MolSectionCardProps {
  id: string;
  title: string;
  children: React.ReactNode;
}

export const MolSectionCard: React.FC<MolSectionCardProps> = React.memo(({ id, title, children }) => (
  <div
    id={id}
    className="bg-white rounded-md border border-gray-200 shadow-none overflow-hidden scroll-mt-16"
  >
    <div className="h-[48px] sm:h-9 flex items-center px-4 bg-gray-50/80 border-b border-gray-200">
      <span className="font-title text-[13px] sm:text-[12px] font-semibold text-brand-navy">{title}</span>
    </div>
    <div className="p-4">{children}</div>
  </div>
));

MolSectionCard.displayName = "MolSectionCard";

export interface MolInfoRowProps {
  label: string;
  value: string;
  isLink?: boolean;
}

export const MolInfoRow: React.FC<MolInfoRowProps> = React.memo(({ label, value, isLink }) => (
  <div className="flex flex-col gap-1 py-2 border-b border-gray-100 last:border-0">
    <span className="text-[13px] sm:text-[12px] font-semibold text-brand-navy">{label}</span>
    {isLink ? (
      <a
        href={value}
        target="_blank"
        rel="noreferrer"
        className="text-[13px] sm:text-[12px] text-brand-gold font-normal truncate hover:underline"
      >
        Deschide URL
      </a>
    ) : (
      <span className="text-[13px] sm:text-[12px] text-gray-800 font-normal">{value}</span>
    )}
  </div>
));

MolInfoRow.displayName = "MolInfoRow";
