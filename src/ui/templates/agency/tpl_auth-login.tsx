import React from "react";

export interface TplAuthLoginProps {
  brandName?: string;
  brandTagline?: string;
  formContent: React.ReactNode;
  footerContent?: React.ReactNode;
  className?: string;
}

export const TplAuthLogin: React.FC<TplAuthLoginProps> = ({
  formContent,
  className = "",
}) => {
  return (
    <div className={`min-h-screen w-screen flex items-center justify-center bg-[#f9fafb] p-6 select-none ${className}`}>
      <div>{formContent}</div>
    </div>
  );
};
