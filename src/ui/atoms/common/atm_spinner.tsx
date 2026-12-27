import React from "react";

export interface AtmSpinnerProps {
  size?: "sm" | "md" | "lg";
  variant?: "brand" | "accent" | "brandAccent" | "white" | "gray";
  className?: string;
}

/**
 * Animated circular loading indicator atom aligned with Brokr design tokens.
 */
export const AtmSpinner: React.FC<AtmSpinnerProps> = ({
  size = "md",
  variant = "brand",
  className = "",
}) => {
  const sizeStyles = {
    sm: "w-4 h-4 border-2",
    md: "w-5 h-5 border-2",
    lg: "w-[44px] sm:w-8 h-[44px] sm:h-8 border-3",
  };

  const variantStyles = {
    brand: "border-brand-navy/20 border-t-brand-navy",
    accent: "border-brand-gold/20 border-t-brand-gold",
    brandAccent: "border-brand-navy/15 border-t-brand-gold",
    white: "border-white/30 border-t-white",
    gray: "border-gray-200 border-t-gray-600",
  };

  return (
    <div
      role="status"
      aria-label="Se încarcă"
      className={`inline-block rounded-full animate-spin ${sizeStyles[size]} ${variantStyles[variant]} ${className}`}
    />
  );
};
