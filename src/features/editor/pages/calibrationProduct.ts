import { artworkHome } from "../lib/artworkInspection";
import type { CameraPose } from "./calibrationCamera";
import { displayGroup } from "../lib/displayProduct";
import { displayBatches } from "../lib/displayBatch";
import { useEffect, useState } from "react";
import { Box3, Matrix4, Mesh, Vector3, type BufferGeometry } from "three";
import { supabase } from "@/integrations/supabase/client";
import type { EditorProduct } from "../hooks/useEditorProduct";
import { loadCatalogueModel } from "../lib/catalogueModel";
import { disposePreviewScene } from "../lib/localModelPreview";
import { decoratedFaceRotation } from "../lib/prepareModel";

interface ProductSample {
  home?: CameraPose;
  parts: BufferGeometry[];
  sizeMm: number;
}

export function useCalibrationProduct(enabled: boolean, product?: EditorProduct, angle = 0): { sample?: ProductSample; error?: string } {
  const storagePath = product?.model_storage_path;
  const scale = product?.model_scale_status === "confirmed" ? product.model_scale_factor : null;
  const [loaded, setLoaded] = useState<{ productId: string; path: string; scale: number; sample?: ProductSample; error?: string }>();
  useEffect(() => {
    if (!enabled || !product?.id || !storagePath || !scale || scale <= 0) return;
    const controller = new AbortController();
    const parts: BufferGeometry[] = [];
    const load = async () => {
      if (storagePath.startsWith("display:")) {
        const group = await displayGroup(storagePath.slice(8), controller.signal, angle);
        if (controller.signal.aborted) return;
        // The display loader already oriented and scaled the model. Reuse
        // its contiguous arrays rather than duplicating them for the Lab.
        const meshes = group.children as Mesh[];
        const { direction, distance } = artworkHome(meshes, storagePath.slice(8));
        const home: CameraPose = { position: direction.multiplyScalar(distance).toArray(), target: [0, 0, 0], zoom: 1 };
        const batches = displayBatches(meshes);
        for (const batch of batches) parts.push(batch.geometry);
        setLoaded({productId:product.id,path:storagePath,scale,sample:{parts,sizeMm:24,home}});
        return;
      }
      const { publicUrl } = supabase.storage.from("product-models").getPublicUrl(storagePath).data;
      const root = await loadCatalogueModel(publicUrl, controller.signal);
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
        setLoaded({ productId: product.id, path: storagePath, scale, sample: { parts, sizeMm: Math.max(size.x, size.y, size.z) } });
      } finally {
        disposePreviewScene(root);
      }
    };
    void load().catch((error: unknown) => {
      if (!controller.signal.aborted) setLoaded({ productId: product.id, path: storagePath, scale, error: error instanceof Error ? error.message : "Product model could not load." });
    });
    return () => {
      controller.abort();
      parts.forEach((geometry) => geometry.dispose());
      setLoaded((current) => current?.productId === product.id && current.path === storagePath && current.scale === scale ? undefined : current);
    };
  }, [enabled, product?.id, storagePath, scale, angle]);

  const current = enabled && product && loaded && loaded.productId === product.id && loaded.path === storagePath && loaded.scale === scale ? loaded : undefined;
  if (!enabled) return {};
  if (!product) return { error: "Choose an active public catalogue product with a stored 3D model." };
  if (!storagePath) return { error: `${product.name} has no stored 3D model.` };
  if (!scale || !Number.isFinite(scale) || scale <= 0) return { error: `${product.name} requires confirmed physical scale before it can render here.` };
  return current ?? {};
}
