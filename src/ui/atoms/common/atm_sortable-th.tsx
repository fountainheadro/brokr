import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

export type TableSortDirection = "asc" | "desc";

export interface TableSortState<K extends string = string> {
  key: K;
  direction: TableSortDirection;
}

/** Toggles sort direction on the active column, or activates ascending sort on a new column. */
export function toggleTableSort<K extends string>(
  prev: TableSortState<K> | null,
  key: K
): TableSortState<K> {
  if (prev && prev.key === key) {
    return {
      key,
      direction: prev.direction === "asc" ? "desc" : "asc",
    };
  }
  return { key, direction: "asc" };
}

/** Locale-aware comparator (Romanian + natural numeric sorting) that pushes empty values last. */
export function compareTableValues(
  a: string | number | null | undefined,
  b: string | number | null | undefined,
  direction: TableSortDirection
): number {
  const aEmpty = a === null || a === undefined || a === "";
  const bEmpty = b === null || b === undefined || b === "";

  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;

  let cmp = 0;
  if (typeof a === "number" && typeof b === "number") {
    cmp = a - b;
  } else {
    cmp = String(a).localeCompare(String(b), "ro", {
      numeric: true,
      sensitivity: "base",
    });
  }

  return direction === "asc" ? cmp : -cmp;
}

export interface AtmSortableThProps<K extends string = string> {
  label: string;
  sortKey: K;
  activeSort: TableSortState<K> | null;
  onSort: (key: K) => void;
  align?: "left" | "center" | "right";
  compact?: boolean;
  className?: string;
}

export function AtmSortableTh<K extends string = string>({
  label,
  sortKey,
  activeSort,
  onSort,
  align = "left",
  compact = false,
  className = "",
}: AtmSortableThProps<K>) {
  const isActive = activeSort?.key === sortKey;
  const direction = isActive ? activeSort.direction : null;

  return (
    <th
      aria-sort={
        isActive
          ? direction === "asc"
            ? "ascending"
            : "descending"
          : "none"
      }
      className={`py-3 px-4 whitespace-nowrap select-none cursor-pointer transition-colors group/th ${
        compact ? "w-[1%]" : ""
      } ${
        align === "right"
          ? "text-right"
          : align === "center"
          ? "text-center"
          : "text-left"
      } ${isActive ? "text-brand-navy" : "hover:text-gray-800"} ${className}`}
      onClick={() => onSort(sortKey)}
    >
      <span
        className={`inline-flex items-center gap-1.5 ${
          align === "right"
            ? "justify-end"
            : align === "center"
            ? "justify-center"
            : "justify-start"
        }`}
      >
        <span>{label}</span>
        <span
          className={`inline-flex items-center shrink-0 transition-opacity ${
            isActive
              ? "text-brand-navy opacity-100"
              : "text-gray-400 opacity-35 group-hover/th:opacity-80"
          }`}
        >
          {direction === "asc" ? (
            <ArrowUp size={12} />
          ) : direction === "desc" ? (
            <ArrowDown size={12} />
          ) : (
            <ArrowUpDown size={11} />
          )}
        </span>
      </span>
    </th>
  );
}
