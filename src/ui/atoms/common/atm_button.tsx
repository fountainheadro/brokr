import React from "react";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "tertiary"
  | "accent"
  | "ghost"
  | "danger"
  | "icon";

export type ButtonSize = "sm" | "md" | "lg";

export interface AtmButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary: "bg-brand-navy hover:bg-brand-navy-hover text-white border-transparent shadow-xs focus:ring-brand-navy/30",
  secondary: "bg-white hover:bg-gray-50 text-gray-700 hover:text-brand-navy border-gray-200 shadow-2xs focus:ring-gray-200",
  tertiary: "bg-gray-50 hover:bg-gray-100 text-gray-700 border-gray-200 focus:ring-gray-200",
  accent: "bg-brand-gold hover:bg-brand-gold-hover text-white border-transparent shadow-xs focus:ring-brand-gold/30",
  ghost: "bg-transparent hover:bg-gray-100 text-gray-600 hover:text-brand-navy border-transparent focus:ring-gray-200",
  danger: "bg-rose-600 hover:bg-rose-700 text-white border-transparent shadow-xs focus:ring-rose-200",
  icon: "bg-transparent hover:bg-gray-100 text-gray-400 hover:text-brand-gold border-transparent p-0 aspect-square justify-center",
};

const SIZE_STYLES: Record<ButtonSize, string> = {
  sm: "h-[40px] sm:h-7 px-3 text-[13px] sm:text-[11px] gap-1.5",
  md: "h-[44px] sm:h-8 px-3.5 text-[13px] sm:text-xs gap-2",
  lg: "h-[48px] sm:h-9 px-4 text-[13px] sm:text-xs gap-2",
};

const ICON_SIZE_STYLES: Record<ButtonSize, string> = {
  sm: "h-[40px] sm:h-7 w-[40px] sm:w-7 text-[13px] sm:text-xs",
  md: "h-[44px] sm:h-8 w-[44px] sm:w-8 text-[13px] sm:text-xs",
  lg: "h-[44px] sm:h-9 w-[44px] sm:w-9 text-[14px] sm:text-sm",
};

/**
 * Standard Atomic Button supporting brand variants, icon-only mode, and inline loading spinner.
 */
export const AtmButton = React.memo(
  React.forwardRef<HTMLButtonElement, AtmButtonProps>(
    (
      {
        children,
        variant = "primary",
        size = "md",
        isLoading = false,
        leftIcon,
        rightIcon,
        className = "",
        disabled,
        ...props
      },
      ref
    ) => {
      const sizeClass = variant === "icon" ? ICON_SIZE_STYLES[size] : SIZE_STYLES[size];

      return (
        <button
          ref={ref}
          {...props}
          disabled={disabled || isLoading}
          className={`inline-flex items-center justify-center font-semibold rounded-md border transition-colors cursor-pointer select-none focus:outline-none focus:ring-2 disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT_STYLES[variant]} ${sizeClass} ${className}`}
        >
          {isLoading ? (
            <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
          ) : (
            leftIcon && <span className={`shrink-0 ${variant === "primary" ? "text-brand-gold" : ""}`}>{leftIcon}</span>
          )}
          {children && <span>{children}</span>}
          {!isLoading && rightIcon && <span className="shrink-0">{rightIcon}</span>}
        </button>
      );
    }
  )
);

AtmButton.displayName = "AtmButton";
export const AtoButton = AtmButton; // Backward compatibility alias
