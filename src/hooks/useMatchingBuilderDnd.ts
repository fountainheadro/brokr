import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MatchingRound, MatchingScope } from "../core/matching/typ_matching";
import type { MatchingSectionRowView } from "./useMatchingBuilderState";
import type { MatchingCellDropState } from "../ui/organisms/matching/org_matching-builder-board";

const DRAG_THRESHOLD_PX = 5;

export interface MatchingActiveDragState {
  attributeId: string;
  attributeLabel: string;
  sectionId: string;
  sectionLabel: string;
  fromRound: MatchingRound;
  isEliminatory: boolean;
  clientX: number;
  clientY: number;
  hoveredSectionId: string | null;
  hoveredRound: MatchingRound | null;
  isOverValidSection: boolean;
}

interface PendingDragState {
  attributeId: string;
  attributeLabel: string;
  sectionId: string;
  sectionLabel: string;
  fromRound: MatchingRound;
  isEliminatory: boolean;
  startX: number;
  startY: number;
  started: boolean;
}

export interface UseMatchingBuilderDndParams {
  activeScope: MatchingScope;
  sectionRows: readonly MatchingSectionRowView[];
  onMoveAttributeToRound: (
    attributeId: string,
    targetSectionId: string,
    targetRound: MatchingRound
  ) => boolean;
  disabled?: boolean;
}

function findDropCellAtPoint(
  clientX: number,
  clientY: number
): { sectionId: string; round: MatchingRound } | null {
  if (typeof document === "undefined" || typeof document.elementsFromPoint !== "function") {
    return null;
  }

  const elements = document.elementsFromPoint(clientX, clientY);
  for (const el of elements) {
    if (!(el instanceof HTMLElement)) continue;
    const cell = el.closest<HTMLElement>("[data-matching-drop-cell]");
    if (!cell) continue;
    const sectionId = cell.dataset.matchingSectionId || "";
    const roundRaw = Number(cell.dataset.matchingRound);
    if (sectionId && (roundRaw === 1 || roundRaw === 2 || roundRaw === 3 || roundRaw === 4)) {
      return { sectionId, round: roundRaw };
    }
  }
  return null;
}

/**
 * Pointer-based drag-and-drop controller for the Super Admin Matching Builder.
 * Enforces strict same-section round movement, supports empty target cells,
 * ignores checkbox/control clicks, and cancels cleanly on Escape or invalid drop.
 */
export function useMatchingBuilderDnd({
  activeScope,
  sectionRows,
  onMoveAttributeToRound,
  disabled = false,
}: UseMatchingBuilderDndParams) {
  const [activeDrag, setActiveDrag] = useState<MatchingActiveDragState | null>(null);
  const pendingRef = useRef<PendingDragState | null>(null);
  const activeDragRef = useRef<MatchingActiveDragState | null>(null);
  const unlockSelectionRef = useRef<(() => void) | null>(null);

  const sectionRowsRef = useRef(sectionRows);
  sectionRowsRef.current = sectionRows;

  const moveCallbackRef = useRef(onMoveAttributeToRound);
  moveCallbackRef.current = onMoveAttributeToRound;

  const unlockDocumentSelection = useCallback(() => {
    if (unlockSelectionRef.current) {
      unlockSelectionRef.current();
      unlockSelectionRef.current = null;
    }
  }, []);

  const lockDocumentSelection = useCallback(() => {
    if (typeof document === "undefined" || unlockSelectionRef.current) return;

    const htmlStyle = document.documentElement.style;
    const bodyStyle = document.body.style;
    const prevHtmlUserSelect = htmlStyle.userSelect;
    const prevHtmlWebkitUserSelect = htmlStyle.webkitUserSelect;
    const prevBodyUserSelect = bodyStyle.userSelect;
    const prevBodyWebkitUserSelect = bodyStyle.webkitUserSelect;

    htmlStyle.userSelect = "none";
    htmlStyle.webkitUserSelect = "none";
    bodyStyle.userSelect = "none";
    bodyStyle.webkitUserSelect = "none";

    try {
      window.getSelection?.()?.removeAllRanges();
    } catch {
      // Ignore selection API errors in restricted environments
    }

    const blockSelection = (ev: Event) => {
      ev.preventDefault();
    };
    document.addEventListener("selectstart", blockSelection, true);
    document.addEventListener("dragstart", blockSelection, true);

    unlockSelectionRef.current = () => {
      htmlStyle.userSelect = prevHtmlUserSelect;
      htmlStyle.webkitUserSelect = prevHtmlWebkitUserSelect;
      bodyStyle.userSelect = prevBodyUserSelect;
      bodyStyle.webkitUserSelect = prevBodyWebkitUserSelect;
      document.removeEventListener("selectstart", blockSelection, true);
      document.removeEventListener("dragstart", blockSelection, true);
    };
  }, []);

  const clearDrag = useCallback(() => {
    pendingRef.current = null;
    activeDragRef.current = null;
    setActiveDrag(null);
    unlockDocumentSelection();
  }, [unlockDocumentSelection]);

  // Cancel active drag when switching scope (Închirieri ↔ Vânzări) or when disabled
  useEffect(() => {
    clearDrag();
  }, [activeScope, disabled, clearDrag]);

  // Ensure selection lock is always cleaned up on unmount
  useEffect(() => {
    return () => {
      unlockDocumentSelection();
    };
  }, [unlockDocumentSelection]);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const pending = pendingRef.current;
      if (!pending) return;

      if (!pending.started) {
        const dist = Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY);
        if (dist < DRAG_THRESHOLD_PX) return;
        pending.started = true;
        try {
          window.getSelection?.()?.removeAllRanges();
        } catch {
          // Ignore selection clear error
        }
      }

      const targetCell = findDropCellAtPoint(e.clientX, e.clientY);
      const hoveredSectionId = targetCell?.sectionId ?? null;
      const hoveredRound = targetCell?.round ?? null;
      const isOverValidSection =
        hoveredSectionId !== null && hoveredSectionId === pending.sectionId && hoveredRound !== null;

      const nextState: MatchingActiveDragState = {
        attributeId: pending.attributeId,
        attributeLabel: pending.attributeLabel,
        sectionId: pending.sectionId,
        sectionLabel: pending.sectionLabel,
        fromRound: pending.fromRound,
        isEliminatory: pending.isEliminatory,
        clientX: e.clientX,
        clientY: e.clientY,
        hoveredSectionId,
        hoveredRound,
        isOverValidSection,
      };
      activeDragRef.current = nextState;
      setActiveDrag(nextState);
    };

    const handlePointerUp = (e: PointerEvent) => {
      const pending = pendingRef.current;
      if (!pending) return;

      if (pending.started) {
        const finalTarget = findDropCellAtPoint(e.clientX, e.clientY);
        if (
          finalTarget &&
          finalTarget.sectionId === pending.sectionId &&
          finalTarget.round !== pending.fromRound
        ) {
          moveCallbackRef.current(pending.attributeId, finalTarget.sectionId, finalTarget.round);
        }
      }

      clearDrag();
    };

    const handlePointerCancel = () => {
      if (pendingRef.current || activeDragRef.current) {
        clearDrag();
      }
    };

    const handleWindowBlur = () => {
      if (pendingRef.current || activeDragRef.current) {
        clearDrag();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && (pendingRef.current || activeDragRef.current)) {
        e.preventDefault();
        clearDrag();
      }
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [clearDrag]);

  const handleAttributePointerDragStart = useCallback(
    (
      event: React.PointerEvent<HTMLDivElement>,
      attributeId: string,
      sectionId: string,
      round: MatchingRound
    ) => {
      if (disabled || event.button !== 0) return;

      const row = sectionRowsRef.current.find((r) => r.section.id === sectionId);
      const item = row?.cells[round].find((entry) => entry.definition.id === attributeId);
      if (!row || !item) return;

      event.preventDefault();
      lockDocumentSelection();

      pendingRef.current = {
        attributeId: item.definition.id,
        attributeLabel: item.definition.label,
        sectionId: row.section.id,
        sectionLabel: row.section.label,
        fromRound: round,
        isEliminatory: item.rule.isEliminatory,
        startX: event.clientX,
        startY: event.clientY,
        started: false,
      };
    },
    [disabled, lockDocumentSelection]
  );

  const getCellDropState = useCallback(
    (sectionId: string, round: MatchingRound): MatchingCellDropState => {
      if (!activeDrag) return "idle";

      if (sectionId === activeDrag.sectionId) {
        if (round === activeDrag.fromRound) {
          return "idle";
        }
        if (activeDrag.hoveredSectionId === sectionId && activeDrag.hoveredRound === round) {
          return "hover";
        }
        return "valid";
      }

      if (activeDrag.hoveredSectionId === sectionId && activeDrag.hoveredRound === round) {
        return "invalid-hover";
      }
      return "invalid";
    },
    [activeDrag]
  );

  return {
    activeDrag,
    draggingAttributeId: activeDrag?.attributeId ?? null,
    handleAttributePointerDragStart,
    getCellDropState,
    cancelDrag: clearDrag,
  };
}
