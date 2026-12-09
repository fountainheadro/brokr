import React from "react";
import { AtmJumpNavItem } from "../../atoms/common/atm_jump-nav-item";

export interface SectionJumpNavEntry {
  /** DOM section element id */
  id: string;
  /** Display title of the section */
  label: string;
  /** Field completion percentage (0-100) */
  completion: number;
}

export interface MolSectionJumpNavProps {
  /** Accessible label for the `<nav>` landmark */
  ariaLabel: string;
  /** Ordered section entries to render */
  sections: ReadonlyArray<SectionJumpNavEntry>;
  /** Currently active section id */
  activeSectionId: string;
  /** Handler invoked when the user clicks a section jump link */
  onSelectSection: (sectionId: string) => void;
  /** Optional suffix for the completion label (defaults to "completat") */
  completionSuffix?: string;
}

/**
 * Vertical right-column jump-link navigation molecule composed of `AtmJumpNavItem` atoms.
 * Renders transparent background with per-section completion percentage and active indicator circle.
 */
export const MolSectionJumpNav: React.FC<MolSectionJumpNavProps> = React.memo(
  ({
    ariaLabel,
    sections,
    activeSectionId,
    onSelectSection,
    completionSuffix = "completat",
  }) => (
    <nav aria-label={ariaLabel} className="flex flex-col bg-transparent">
      {sections.map((section, index) => (
        <AtmJumpNavItem
          key={section.id}
          label={section.label}
          sublabel={`${section.completion}% ${completionSuffix}`}
          active={activeSectionId === section.id}
          showConnector={index < sections.length - 1}
          onClick={() => onSelectSection(section.id)}
        />
      ))}
    </nav>
  )
);

MolSectionJumpNav.displayName = "MolSectionJumpNav";
