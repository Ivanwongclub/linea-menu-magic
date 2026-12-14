import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import { boundsFromGroup, parseObjFileRawBounds, type ModelRawBounds } from "@/features/admin/lib/objBounds";
import { prepareModelImport } from "@/features/editor/lib/modelImport";
import { randomUUID } from "@/lib/uuid";
import type { BrandingMark, BrandingReference } from "@/features/admin/lib/brandingRecovery";
import { parseStoredCatalogueModel, prepareCatalogueUpload } from "@/features/editor/lib/catalogueModel";
import { disposePreviewScene } from "@/features/editor/lib/localModelPreview";

const BUCKET = "product-models";
type ProductModelScaleUpdate = Database["public"]["Tables"]["products"]["Update"];

/** Discard only a newly uploaded, uncommitted object after its product update fails. */
async function discardUncommittedModelFiles(path: string) {
  if (!/^models\/[^/]+\/[0-9a-f-]{36}\/model\.(obj|stl)$/i.test(path)) {
    await supabase.storage.from(BUCKET).remove([path]);
    return;
  }
  const folder = path.slice(0, path.lastIndexOf("/"));
  const { data, error } = await supabase.storage.from(BUCKET).list(folder, { limit: 1000 });
  if (error) throw error;
  if (data?.length) {
    const removed = await supabase.storage.from(BUCKET).remove(data.filter((item) => item.id).map((item) => `${folder}/${item.name}`));
    if (removed.error) throw removed.error;
  }
}

export type ScaleMethod = "unit_mm" | "known_dimension" | "two_point";

export interface ProductModelScale {
  model_raw_bounds: ModelRawBounds | null;
  model_scale_status: "confirmed" | "unconfirmed";
  model_scale_factor: number | null;
  model_scale_method: ScaleMethod | null;
  model_scale_reference_variant_id: string | null;
  model_scale_confirmed_at: string | null;
  model_scale_confirmed_by: string | null;
}

export interface ProductSizeVariantOption {
  id: string;
  size_label: string | null;
  size_primary_mm: number;
  is_default: boolean;
}

function scaleQueryKey(productId: string) {
  return ["admin-product-model-scale", productId];
}
function variantsQueryKey(productId: string) {
  return ["admin-product-model-scale-variants", productId];
}

function invalidate(queryClient: ReturnType<typeof useQueryClient>, productId: string) {
  queryClient.invalidateQueries({ queryKey: ["admin-product", productId] });
  queryClient.invalidateQueries({ queryKey: ["admin-products"] });
  queryClient.invalidateQueries({ queryKey: scaleQueryKey(productId) });
  queryClient.invalidateQueries({ queryKey: ["editor-product-id", productId] });
  queryClient.invalidateQueries({ queryKey: ["editor-product-slug"] });
}

async function preparePrimaryModel(files: File[], productId: string) {
  const key = `models/${productId}/${randomUUID()}`;
  if (files.length > 1 && files.some(file => /\.obj$/i.test(file.name))) {
    const bundle = await prepareModelImport(files);
    try {
      const rawBounds = await parseObjFileRawBounds(bundle.model);
      return {
        path: `${key}/model.obj`, rawBounds, warnings: bundle.warnings,
        entries: bundle.uploads.map(entry => ({ ...entry, path: `${key}/${entry.name}` })),
      };
    } finally {
      bundle.resourceUrls.forEach(url => URL.revokeObjectURL(url));
    }
  }
  const { scene, file, extension, contentType } = await prepareCatalogueUpload(files);
  try {
    const path = key + extension;
    return { path, rawBounds: boundsFromGroup(scene), warnings: [], entries: [{ path, body: file, contentType }] };
  } finally {
    disposePreviewScene(scene);
  }
}

/**
 * Validate geometry first, then publish the storage object and its raw bounds
 * together through the product row. The scale trigger resets calibration on replacement.
 */
export function useProductModel(productId: string) {
  const queryClient = useQueryClient();

  const upload = useMutation({
    mutationFn: async ({ files, previousPath }: { files: File[]; previousPath: string | null }) => {
      const { path, rawBounds, entries, warnings } = await preparePrimaryModel(files, productId);
      const storage = supabase.storage.from(BUCKET);
      const uploaded: string[] = [];
      try {
        for (const entry of entries) {
          const { error } = await storage.upload(entry.path, entry.body, { contentType: entry.contentType, upsert: false });
          if (error) throw error;
          uploaded.push(entry.path);
        }
      } catch (error) {
        if (uploaded.length) await discardUncommittedModelFiles(path);
        throw error;
      }

      const update = supabase
        .from("products")
        .update({ model_storage_path: path, model_raw_bounds: rawBounds as unknown as Json })
        .eq("id", productId);
      const { data, error: updateError } = await (previousPath ? update.eq("model_storage_path", previousPath) : update.is("model_storage_path", null))
        .select("id").maybeSingle();
      if (updateError) {
        const current = await supabase.from("products").select("model_storage_path").eq("id", productId).single();
        if (current.error) throw updateError;
        if (current.data.model_storage_path !== path) {
          await discardUncommittedModelFiles(path);
          throw updateError;
        }
      } else if (!data) {
        await discardUncommittedModelFiles(path);
        throw new Error("The product model changed. Reload the product and try again.");
      }

      // Keep the previous model bytes: saved design versions may still refer
      // to this path. Safe historical cleanup needs a revision/reference ledger.
      return { path, warnings };
    },
    onSuccess: () => invalidate(queryClient, productId),
  });

  const remove = useMutation({
    mutationFn: async (path: string) => {
      const { data, error: updateError } = await supabase.from("products").update({ model_storage_path: null })
        .eq("id", productId).eq("model_storage_path", path).select("id").maybeSingle();
      if (updateError) throw updateError;
      if (!data) throw new Error("The product model changed. Reload the product and try again.");
      // Removing the product's current binding must not delete bytes that an
      // existing design version may still need to replay.
    },
    onSuccess: () => invalidate(queryClient, productId),
  });

  return { upload, remove };
}

/**
 * Phase 4a scale confirmation: the product's raw bounds/confirmation state,
 * its size variants (for the reference-variant picker, Q2: defaults to the
 * default variant), and the two write paths — confirm the proposed unit
 * interpretation, or calibrate against a typed known dimension (spec §7/§16).
 * Two-point calibration is Phase 4c.
 */
export function useProductModelScale(productId: string, modelPath: string | null) {
  const queryClient = useQueryClient();

  const scale = useQuery({
    queryKey: scaleQueryKey(productId),
    queryFn: async (): Promise<ProductModelScale> => {
      const { data, error } = await supabase
        .from("products")
        .select(
          "model_raw_bounds, model_scale_status, model_scale_factor, model_scale_method, model_scale_reference_variant_id, model_scale_confirmed_at, model_scale_confirmed_by",
        )
        .eq("id", productId)
        .single();
      if (error) throw error;
      return data as unknown as ProductModelScale;
    },
  });

  const variants = useQuery({
    queryKey: variantsQueryKey(productId),
    queryFn: async (): Promise<ProductSizeVariantOption[]> => {
      const { data, error } = await supabase
        .from("product_size_variants")
        .select("id, size_label, size_primary_mm, is_default")
        .eq("product_id", productId)
        .order("sort_order");
      if (error) throw error;
      return data;
    },
  });

  async function confirmedByFields() {
    const { data } = await supabase.auth.getUser();
    return {
      model_scale_confirmed_at: new Date().toISOString(),
      model_scale_confirmed_by: data.user?.id ?? null,
    };
  }

  async function updateScale(fields: ProductModelScaleUpdate, path = modelPath) {
    if (!path) throw new Error("Upload a model before calibrating it.");
    const { data, error } = await supabase.from("products").update(fields)
      .eq("id", productId).eq("model_storage_path", path).select("id").maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("The product model changed. Reload the product and try again.");
  }

  const confirmUnitScale = useMutation({
    mutationFn: async ({ factor, referenceVariantId }: { factor: number; referenceVariantId: string }) => {
      await updateScale({
        model_scale_factor: factor,
        model_scale_status: "confirmed",
        model_scale_method: "unit_mm",
        model_scale_reference_variant_id: referenceVariantId,
        ...(await confirmedByFields()),
      });
    },
    onSuccess: () => invalidate(queryClient, productId),
  });

  const calibrateKnownDimension = useMutation({
    mutationFn: async ({ knownMm, primaryRawUnits, referenceVariantId }: { knownMm: number; primaryRawUnits: number; referenceVariantId: string }) => {
      const factor = knownMm / primaryRawUnits;
      await updateScale({
        model_scale_factor: factor,
        model_scale_status: "confirmed",
        model_scale_method: "known_dimension",
        model_scale_reference_variant_id: referenceVariantId,
        ...(await confirmedByFields()),
      });
      return factor;
    },
    onSuccess: () => invalidate(queryClient, productId),
  });

  /**
   * Phase 4c two-point calibration (spec §17): `measuredRaw` is the raycast
   * distance between the two picked points, in raw model units. Never rounds
   * the stored factor (C2/C3).
   */
  const calibrateTwoPoint = useMutation({
    mutationFn: async ({ knownMm, measuredRaw, referenceVariantId }: { knownMm: number; measuredRaw: number; referenceVariantId: string }) => {
      const factor = knownMm / measuredRaw;
      await updateScale({
        model_scale_factor: factor,
        model_scale_status: "confirmed",
        model_scale_method: "two_point",
        model_scale_reference_variant_id: referenceVariantId,
        ...(await confirmedByFields()),
      });
      return factor;
    },
    onSuccess: () => invalidate(queryClient, productId),
  });

  /** The re-calibration path (4a Q2): back to `unconfirmed` without touching the file. */
  const markUnconfirmed = useMutation({
    mutationFn: async () => {
      await updateScale({ model_scale_status: "unconfirmed", model_scale_confirmed_at: null, model_scale_confirmed_by: null });
    },
    onSuccess: () => invalidate(queryClient, productId),
  });

  /**
   * Phase 4e R3: a product uploaded before 4a has `model_storage_path` but
   * no `model_raw_bounds` (never parsed). Downloads the already-stored file
   * and parses it in place — no re-upload, so it never touches
   * `model_storage_path` and never trips `products_reset_model_scale`.
   */
  const measureExistingFile = useMutation({
    mutationFn: async (path: string) => {
      const { data, error: downloadError } = await supabase.storage.from(BUCKET).download(path);
      if (downloadError) throw downloadError;
      const scene = await parseStoredCatalogueModel(data, path);
      let rawBounds: ModelRawBounds;
      try {
        rawBounds = boundsFromGroup(scene);
      } finally {
        disposePreviewScene(scene);
      }
      await updateScale({ model_raw_bounds: rawBounds as unknown as Json }, path);
      return rawBounds;
    },
    onSuccess: () => invalidate(queryClient, productId),
  });

  return { scale, variants, confirmUnitScale, calibrateKnownDimension, calibrateTwoPoint, markUnconfirmed, measureExistingFile };
}

export interface ProductBranding {
  model_branding_groups: BrandingMark[];
  model_branding_reference: BrandingReference | null;
}

function brandingQueryKey(productId: string) {
  return ["admin-product-model-branding", productId];
}

/**
 * Phase 4d branding marks (E1 §3.1/§3.2): `model_branding_groups` as
 * `[{index, name}]` and the recovered `model_branding_reference` (raw units),
 * written together — a reference is only ever the analysis of the marks
 * saved beside it, and stays null on low confidence (C9).
 */
export function useProductBranding(productId: string, modelUrl: string) {
  const queryClient = useQueryClient();

  const branding = useQuery({
    queryKey: [...brandingQueryKey(productId), modelUrl],
    queryFn: async (): Promise<ProductBranding> => {
      const { data, error } = await supabase
        .from("products")
        .select("model_branding_groups, model_branding_reference")
        .eq("id", productId)
        .single();
      if (error) throw error;
      return data as unknown as ProductBranding;
    },
  });

  const saveBranding = useMutation({
    mutationFn: async ({ marks, reference }: { marks: BrandingMark[]; reference: BrandingReference | null }) => {
      const { error } = await supabase
        .from("products")
        .update({
          model_branding_groups: marks as unknown as Json,
          model_branding_reference: reference as unknown as Json,
        })
        .eq("id", productId);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidate(queryClient, productId);
      queryClient.invalidateQueries({ queryKey: brandingQueryKey(productId) });
    },
  });

  return { branding, saveBranding };
}
