import React from "react";
import { MolEmptyState } from "./mol_empty-state";

export interface MolEmptyStateBlockProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
  className?: string;
}

export const MolEmptyStateBlock: React.FC<MolEmptyStateBlockProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  compact = false,
  className = "",
}) => {
  return (
    <MolEmptyState
      icon={icon}
      title={title}
      description={description}
      actionLabel={actionLabel}
      onAction={onAction}
      compact={compact}
      className={className}
    />
  );
};
