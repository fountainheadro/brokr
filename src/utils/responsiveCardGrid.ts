/**
 * Shared responsive card-grid column rules across all card-based pages:
 * - < 768px: 1 column
 * - 768px – 1023px: 2 columns
 * - 1024px – 1439px: 3 columns
 * - 1440px – 1919px: 4 columns
 * - 1920px – 2559px: 5 columns
 * - >= 2560px: 6 columns
 */
export const RESPONSIVE_CARD_GRID_COLS =
  "grid grid-cols-1 min-[768px]:grid-cols-2 min-[1024px]:grid-cols-3 min-[1440px]:grid-cols-4 min-[1920px]:grid-cols-5 min-[2560px]:grid-cols-6";

export function getResponsiveCardColumnCount(viewportWidth?: number): number {
  const width =
    typeof viewportWidth === "number"
      ? viewportWidth
      : typeof window !== "undefined"
        ? window.innerWidth
        : 1440;

  if (width >= 2560) return 6;
  if (width >= 1920) return 5;
  if (width >= 1440) return 4;
  if (width >= 1024) return 3;
  if (width >= 768) return 2;
  return 1;
}
