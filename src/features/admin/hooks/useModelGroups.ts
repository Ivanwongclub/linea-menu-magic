import { useQuery } from "@tanstack/react-query";
import type * as THREE from "three";
import type { ModelGroupInfo } from "@/features/admin/lib/brandingRecovery";

export interface LoadedModelGroups {
  /** The unrotated, unscaled model root in the raw frame expected by branding recovery. */
  root: THREE.Group;
  groups: ModelGroupInfo[];
}

/**
 * Fetches and parses the product model for the CMS branding-marks panel.
 * `brandingRecovery` (and its BVH dependency) is imported dynamically, so it
 * only loads once the panel is opened.
 */
export function useModelGroups(modelUrl: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["admin-model-groups", modelUrl],
    enabled: enabled && !!modelUrl,
    staleTime: Infinity,
    queryFn: async (): Promise<LoadedModelGroups> => {
      const [{ loadCatalogueModel }, recovery] = await Promise.all([
        import("@/features/editor/lib/catalogueModel"),
        import("@/features/admin/lib/brandingRecovery"),
      ]);
      const root = await loadCatalogueModel(modelUrl as string);
      return { root, groups: recovery.listModelGroups(root) };
    },
  });
}
