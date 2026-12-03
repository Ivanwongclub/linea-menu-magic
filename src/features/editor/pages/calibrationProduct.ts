import { useEffect, useState } from "react";
import { Box3, Matrix4, Mesh, Vector3, type BufferGeometry } from "three";
import { supabase } from "@/integrations/supabase/client";
import { useEditorProductBySlug } from "../hooks/useEditorProduct";
import { parseStoredCatalogueModel } from "../lib/catalogueModel";
import { disposePreviewScene } from "../lib/localModelPreview";
import { decoratedFaceRotation } from "../lib/prepareModel";

interface ProductSample {
  parts: BufferGeometry[];
  sizeMm: number;
}

export function useCalibrationProduct(enabled: boolean): { sample?: ProductSample; error?: string } {
  const query = useEditorProductBySlug(enabled ? "20mm-shank-button-stl" : null);
  const storagePath = query.data?.model_storage_path;
  const scale = query.data?.model_scale_status === "confirmed" ? query.data.model_scale_factor : null;
  const [loaded, setLoaded] = useState<{ path: string; scale: number; sample?: ProductSample; error?: string }>();
  useEffect(() => {
    if (!enabled || !storagePath || !scale || scale <= 0) return;
    const controller = new AbortController();
    const parts: BufferGeometry[] = [];
    const load = async () => {
      const { publicUrl } = supabase.storage.from("product-models").getPublicUrl(storagePath).data;
      const response = await fetch(publicUrl, { signal: controller.signal });
      if (!response.ok) throw new Error(`Product model request failed (${response.status}).`);
      const root = await parseStoredCatalogueModel(await response.blob(), storagePath);
      try {
        if (controller.signal.aborted) return;
        root.quaternion.copy(decoratedFaceRotation(root));
        root.scale.setScalar(scale);
        const bounds = new Box3().setFromObject(root, true);
        const centre = bounds.getCenter(new Vector3()).negate();
        const translate = new Matrix4().makeTranslation(centre.x, centre.y, centre.z);
        root.traverse((child) => {
          if (child instanceof Mesh) parts.push(child.geometry.clone().applyMatrix4(translate.clone().multiply(child.matrixWorld)));
        });
        if (!parts.length) throw new Error("The product model has no renderable meshes.");
        const size = bounds.getSize(new Vector3());
        setLoaded({ path: storagePath, scale, sample: { parts, sizeMm: Math.max(size.x, size.y, size.z) } });
      } finally {
        disposePreviewScene(root);
      }
    };
    void load().catch((error: unknown) => {
      if (!controller.signal.aborted) setLoaded({ path: storagePath, scale, error: error instanceof Error ? error.message : "Product model could not load." });
    });
    return () => {
      controller.abort();
      parts.forEach((geometry) => geometry.dispose());
      setLoaded((current) => current?.path === storagePath && current.scale === scale ? undefined : current);
    };
  }, [enabled, storagePath, scale]);

  const current = enabled && loaded && loaded.path === storagePath && loaded.scale === scale ? loaded : undefined;
  if (!enabled) return {};
  if (query.error) return { error: "The 20 mm Shank Button catalogue record could not load." };
  if (!query.isPending && (!storagePath || !scale)) return { error: "The 20 mm Shank Button requires a model with confirmed scale." };
  return current ?? {};
}
