import { useEffect, useState } from "react";
import {
  OTHER_SOURCE_OPTIONS,
  type ActivePortalSourceOption,
  type SocialMediaPlatformDefinition,
} from "../core/agency/cfg_social-media-platforms";
import { fetchCallCenterAvailableSources } from "../core/agency/svc_social-media-config";

export interface CallCenterSourcesState {
  portals: ActivePortalSourceOption[];
  socialMedia: SocialMediaPlatformDefinition[];
  otherSources: typeof OTHER_SOURCE_OPTIONS;
  isLoading: boolean;
}

/**
 * Loads the agency's active Call Center sources (enabled publishing portals,
 * enabled social media platforms from `Administrativ -> Configurare -> Social media`,
 * and canonical `Alte surse`) and automatically refreshes when Social Media settings change.
 */
export function useCallCenterSources(enabled = true): CallCenterSourcesState {
  const [portals, setPortals] = useState<ActivePortalSourceOption[]>([]);
  const [socialMedia, setSocialMedia] = useState<SocialMediaPlatformDefinition[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let active = true;

    const load = async () => {
      setIsLoading(true);
      try {
        const res = await fetchCallCenterAvailableSources();
        if (!active) return;
        setPortals(res.portals);
        setSocialMedia(res.socialMedia);
      } catch {
        // Fallback to Alte surse if tenant config is unavailable
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void load();
    const handleUpdated = () => {
      void load();
    };
    window.addEventListener("brokr:social-media-updated", handleUpdated);
    return () => {
      active = false;
      window.removeEventListener("brokr:social-media-updated", handleUpdated);
    };
  }, [enabled]);

  return {
    portals,
    socialMedia,
    otherSources: OTHER_SOURCE_OPTIONS,
    isLoading,
  };
}
