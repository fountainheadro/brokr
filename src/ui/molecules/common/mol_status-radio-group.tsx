import { useId } from "react";
import { ChevronDown } from "lucide-react";
import { AtmStatusRadio } from "../../atoms/common/atm_status-radio";

export interface StatusRadioOption<T extends string = string> {
  /** Machine value stored on the entity */
  value: T;
  /** User-facing display label */
  label: string;
  /** Optional tooltip override for this radio item */
  title?: string;
}

export interface MolStatusRadioGroupProps<T extends string = string> {
  /** Accessible radiogroup label */
  ariaLabel: string;
  /** Available status options */
  options: ReadonlyArray<StatusRadioOption<T>>;
  /** Currently selected status value (null when entity is in a non-listed state such as Sterse) */
  value: T | null;
  /** Called only when the user selects a different status */
  onChange: (nextValue: T, option: StatusRadioOption<T>) => void;
  /** Optional container classes (defaults to horizontal scrollable row) */
  className?: string;
  /** Explanatory label shown before the mobile dropdown (defaults to "Status curent:") */
  mobileLabel?: string;
}

function toDesktopHiddenFlexClass(className: string): string {
  if (/(?:^|\s)flex(?:\s|$)/.test(className)) {
    return className.replace(/(^|\s)flex(?=\s|$)/, "$1hidden sm:flex");
  }
  return `hidden sm:flex ${className}`;
}

/**
 * Horizontal single-select status radio group molecule composed strictly of `AtmStatusRadio` atoms.
 * Renders as a compact dropdown on mobile viewports (`< sm`).
 * Shared across Lead details and Property details page submenu bars.
 */
export function MolStatusRadioGroup<T extends string = string>({
  ariaLabel,
  options,
  value,
  onChange,
  className = "flex items-center gap-5 flex-1 w-full h-full min-w-0 overflow-x-auto no-scrollbar",
  mobileLabel = "Status curent:",
}: MolStatusRadioGroupProps<T>) {
  const selectId = useId();
  const hasMatchingOption = value !== null && options.some((opt) => opt.value === value);
  const desktopClassName = toDesktopHiddenFlexClass(className);

  return (
    <>
      <div className="flex items-center gap-2 flex-1 min-w-0 max-w-[340px] h-[32px] sm:hidden">
        {mobileLabel && (
          <label
            htmlFor={selectId}
            className="text-[13px] font-medium text-gray-500 whitespace-nowrap shrink-0 select-none"
          >
            {mobileLabel}
          </label>
        )}
        <div className="relative flex-1 min-w-0 h-full">
          <select
            id={selectId}
            aria-label={ariaLabel}
            value={hasMatchingOption ? (value as string) : ""}
            onChange={(e) => {
              const selected = options.find((opt) => opt.value === e.target.value);
              if (selected && selected.value !== value) {
                onChange(selected.value, selected);
              }
            }}
            className="w-full h-full pl-2.5 pr-8 rounded-md border border-gray-200 bg-white text-[13px] font-semibold text-brand-navy appearance-none cursor-pointer focus:outline-none focus:border-brand-gold truncate shadow-2xs"
          >
            {!hasMatchingOption && (
              <option value="" disabled>
                Selectează status...
              </option>
            )}
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown
            size={14}
            className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-500"
          />
        </div>
      </div>

      <div role="radiogroup" aria-label={ariaLabel} className={desktopClassName}>
        {options.map((option) => {
          const isCurrent = value === option.value;
          return (
            <AtmStatusRadio
              key={option.value}
              label={option.label}
              checked={isCurrent}
              title={option.title}
              onSelect={() => {
                if (!isCurrent) {
                  onChange(option.value, option);
                }
              }}
            />
          );
        })}
      </div>
    </>
  );
}
