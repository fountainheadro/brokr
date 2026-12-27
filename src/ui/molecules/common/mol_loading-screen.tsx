import React from "react";
import { AtmSpinner } from "../../atoms/common/atm_spinner";

export interface MolLoadingScreenProps {
  /** Loading status message displayed below the spinner */
  message: string;
  /** Optional background surface class (defaults to `bg-gray-50`) */
  backgroundClassName?: string;
}

/**
 * Full-viewport loading fallback molecule composing `AtmSpinner`.
 * Reused across authenticated CRM routes and public shared property links.
 */
export const MolLoadingScreen: React.FC<MolLoadingScreenProps> = React.memo(
  ({ message, backgroundClassName = "bg-gray-50" }) => (
    <div
      className={`w-screen h-screen flex flex-col items-center justify-center ${backgroundClassName} select-none`}
    >
      <AtmSpinner size="lg" variant="brandAccent" className={message ? "mb-3" : ""} />
      {message && (
        <span className="text-[13px] sm:text-xs font-semibold text-gray-500 tracking-wide font-sans">
          {message}
        </span>
      )}
    </div>
  )
);

MolLoadingScreen.displayName = "MolLoadingScreen";
