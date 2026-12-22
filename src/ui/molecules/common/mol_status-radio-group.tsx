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
}

/**
 * Horizontal single-select status radio group molecule composed strictly of `AtmStatusRadio` atoms.
 * Shared across Lead details and Property details page submenu bars.
 */
export function MolStatusRadioGroup<T extends string = string>({
  ariaLabel,
  options,
  value,
  onChange,
  className = "flex items-center gap-5 flex-1 w-full min-w-0 overflow-x-auto no-scrollbar",
}: MolStatusRadioGroupProps<T>) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={className}>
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
  );
}
