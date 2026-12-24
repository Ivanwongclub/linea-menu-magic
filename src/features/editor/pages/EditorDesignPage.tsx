import { useEffect, useLayoutEffect, useState } from "react";
import { originalArtwork } from "../lib/artworkCatalogue";
import { useDesignerStaffStatus } from "../hooks/useDesignerStaffStatus";
import { readAnonymousDraft } from "../lib/anonymousDraft";
import { Navigate, useNavigate, useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/AuthProvider";
import { useI18n } from "@/features/i18n/I18nProvider";
import { processThresholds } from "../lib/manufacturing";
import { supabase } from "@/integrations/supabase/client";
import { useDisplayProduct, useEditorProductById, type EditorSizeVariant } from "../hooks/useEditorProduct";
import { normalizeRecipe, type DraftRecipe } from "../lib/recipe";
import { fetchVersion } from "../hooks/useDesignVersions";
import { isVersionSnapshot, verifySnapshotModelBinding, type VersionSnapshot } from "../lib/versionSnapshot";
import { fingerprintStoredModel } from "../lib/modelAssetFingerprint";
import { useEditorAppearance } from "../hooks/useEditorAppearance";
import { useAutosaveDraft } from "../hooks/useAutosaveDraft";
import { useCatalogueEditorStatus } from "@/features/admin/hooks/useCatalogueEditorStatus";
import { useEditorStore } from "../store/useEditorStore";
import { LayersDock } from "../components/workspace/LayersDock";
import { WorkspaceShell } from "../components/workspace/WorkspaceShell";
import { EditorViewport } from "../components/EditorViewport";
import { EditorPanel } from "../components/EditorPanel";
import { ManufacturingStrip } from "../components/ManufacturingStrip";
import { useModelChoice } from "../hooks/useProductModelFormats";
import type { PickerFinish } from "../hooks/useFinishOptions";

interface DesignRow {
  id: string;
  /** U7: what the document bar calls this design. */
  name: string;
  product_id: string | null;
  draft_updated_at: string | null;
  /** Any stored version; `normalizeRecipe` reads a v1 row as `layers: []`, ruler off (collision 27). */
  draft_recipe: unknown;
}

async function fetchDesign(designId: string): Promise<DesignRow | null> {
  const { data, error } = await supabase.from("designs").select("id, name, product_id, draft_recipe, draft_updated_at").eq("id", designId).maybeSingle();
  if (error) throw new Error(error.message);
  return data as DesignRow | null;
}

// Supabase's JSON type requires indexable objects. Map the closed recipe
// fields recursively so incompatible fields fail at the write boundary.
type RecipeFields<T> = T extends object ? { [K in keyof T]: RecipeFields<T[K]> } : T;
function recipePayload(recipe: DraftRecipe): RecipeFields<DraftRecipe> {
  return recipe;
}

function withoutSourceVersion(recipe: DraftRecipe): DraftRecipe {
  const next = { ...recipe };
  delete next.source_version_id;
  return next;
}

function LoadingShell() {
  return (
    <div className="flex-1 flex items-center justify-center">
      <div className="h-3 w-40 bg-secondary animate-pulse" />
    </div>
  );
}

/**
 * `/designer-studio/editor/:designId`. Anon has no grant on `designs`
 * (Phase 1 R5) — send them to sign in rather than let the RLS/grant denial
 * surface as an error.
 */
export function EditorDesignPage({ designId }: { designId: string }) {
  const location = useLocation();
  const { t, language } = useI18n();
  const { session, loading: authLoading, primaryBrand, membershipLoading } = useAuth();
  const { isStaff, loading: staffLoading } = useDesignerStaffStatus();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [openingCurrentProduct, setOpeningCurrentProduct] = useState(false);
  const [fallbackError, setFallbackError] = useState<string | null>(null);

  const designQuery = useQuery({
    queryKey: ["editor-design", designId],
    queryFn: () => fetchDesign(designId),
    enabled: !!session,
  });

  const persistedRecipe = normalizeRecipe(designQuery.data?.draft_recipe);
  // CMS-linked designs retain their product reference as well as their display geometry.
  const artwork = persistedRecipe.artwork_key;
  const catalogue = useEditorProductById(artwork ? null : designQuery.data?.product_id ?? null);
  const display = useDisplayProduct(artwork ?? null);
  const { data: product, isLoading: productLoading } = artwork ? display : catalogue;
  const sourceVersionId = artwork ? null : persistedRecipe.source_version_id ?? null;
  const versionRestoreQuery = useQuery({
    queryKey: ["editor-version-context", designId, sourceVersionId],
    enabled: !!session && !!product && !!sourceVersionId,
    retry: false,
    queryFn: async (): Promise<VersionSnapshot> => {
      const { recipe: versionRecipe, snapshot } = await fetchVersion(sourceVersionId!, designId);
      if (!isVersionSnapshot(snapshot) || snapshot.product.id !== product!.id || snapshot.product.is_metal !== product!.is_metal) {
        throw new Error("The saved version context is invalid or belongs to another product.");
      }
      if ((snapshot.finish?.id ?? null) !== versionRecipe.finish_id || (snapshot.colour?.id ?? null) !== versionRecipe.colour_id ||
          (snapshot.size_variant?.id ?? null) !== versionRecipe.size_variant_id) {
        throw new Error("The saved version's product, finish, colour or size identities do not match its recipe.");
      }
      if (snapshot.model.storage_path && (snapshot.model.scale_status !== "confirmed" || snapshot.model.scale_factor == null ||
          snapshot.model.scale_reference_size_primary_mm == null || snapshot.model.scale_reference_size_primary_mm <= 0)) {
        throw new Error("The saved version's model scale is incomplete.");
      }
      const fingerprint = await fingerprintStoredModel(snapshot.model.storage_path, async (storagePath) => {
        const { data, error } = await supabase.storage.from("product-models").download(storagePath);
        if (error || !data) throw new Error(`The saved model resource is unavailable: ${storagePath}`);
        return data;
      });
      const verification = verifySnapshotModelBinding(snapshot, {
        storage_path: snapshot.model.storage_path,
        scale_factor: snapshot.model.scale_factor,
        sha256: fingerprint.sha256,
        dependencies: fingerprint.dependencies,
      });
      if (verification.ok === false) throw new Error(verification.reason);
      return snapshot;
    },
  });
  const { finishOptions, selectedFinish: liveSelectedFinish, selectedColour: liveSelectedColour, colours, onSelectColour, isMetal, localModel, appearanceMode, setAppearanceMode, onSelectFinish } = useEditorAppearance(product);
  const modelChoice = useModelChoice(product?.id, product?.model_storage_path, product?.model_scale_status === "confirmed");
  const { isEditor: isCatalogueEditor } = useCatalogueEditorStatus();

  const recipe = useEditorStore((s) => s.recipe);
  const versionContext = useEditorStore((s) => s.versionContext);
  const clearVersionContext = useEditorStore((s) => s.clearVersionContext);
  const hydratedFor = useEditorStore((s) => s.hydratedFor);
  const { size_variant_id: sizeVariantId } = recipe;
  const ruler = recipe.view.ruler;
  const setSizeVariantId = useEditorStore((s) => s.setSizeVariantId);
  const setRuler = useEditorStore((s) => s.setRuler);
  const initialize = useEditorStore((s) => s.initialize);

  useLayoutEffect(() => {
    if (!product || !designQuery.data) return;
    const stored = persistedRecipe;
    if (sourceVersionId && (!versionRestoreQuery.data || versionRestoreQuery.isError)) return;
    initialize(
      {
        ...stored,
        size_variant_id: stored.size_variant_id ?? product.size_variants.find((v) => v.is_default)?.id ?? product.size_variants[0]?.id ?? null,
        finish_id: stored.finish_id ?? product.default_finish_id,
        colour_id: stored.colour_id ?? product.colours[0]?.id ?? null,
      },
      designId,
      sourceVersionId ? versionRestoreQuery.data ?? null : null,
    );
    // Read once at load; re-running on every field change would stomp the
    // buyer's in-progress local selections.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id, designQuery.data?.id, sourceVersionId, versionRestoreQuery.data, versionRestoreQuery.isError]);

  const dragging = useEditorStore((s) => s.dragging);
  const flushSeq = useEditorStore((s) => s.flushSeq);
  const catalogueSnapshot = useEditorStore((s) => s.localCatalogueSnapshot);
  // Finish saving legitimate catalogue edits while a temporary file is open;
  // the imported model's recipe is never a persistence payload.
  const autosave = useAutosaveDraft(designQuery.data ? designId : null, catalogueSnapshot?.recipe ?? recipe, hydratedFor, {
    paused: !localModel && dragging,
    flushSeq: catalogueSnapshot?.flushSeq ?? flushSeq,
    draftUpdatedAt: designQuery.data?.draft_updated_at ?? null,
  });

  if (authLoading) {
    return <LoadingShell />;
  }

  if (!session) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/designer-studio/login?next=${next}`} replace />;
  }

  if (designQuery.isLoading || (designQuery.data && productLoading) || (!!sourceVersionId && versionRestoreQuery.isLoading)) {
    return <LoadingShell />;
  }

  if (!designQuery.data || !product) {
    return (
      <div className="flex-1 flex items-center justify-center px-6 py-20">
        <div className="max-w-sm text-center space-y-2">
          <h1 className="text-base font-light tracking-wide text-foreground">{t("editor.design.notFoundTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("editor.design.notFoundBody")}</p>
        </div>
      </div>
    );
  }

  if (sourceVersionId && versionRestoreQuery.isError) {
    const openCurrentProduct = async () => {
      setOpeningCurrentProduct(true);
      setFallbackError(null);
      const fallbackRecipe = {
        ...withoutSourceVersion(persistedRecipe),
        size_variant_id: persistedRecipe.size_variant_id ?? product.size_variants.find((v) => v.is_default)?.id ?? product.size_variants[0]?.id ?? null,
        finish_id: persistedRecipe.finish_id ?? product.default_finish_id,
        colour_id: persistedRecipe.colour_id ?? product.colours[0]?.id ?? null,
      };
      try {
        const { data, error } = await supabase.from("designs").update({ draft_recipe: recipePayload(fallbackRecipe), draft_updated_at: new Date().toISOString() }).eq("id", designId).select("id");
        if (error || !data?.length) throw new Error(error?.message ?? "The draft could not be updated.");
        queryClient.setQueryData<DesignRow | null>(["editor-design", designId], (current) => current ? { ...current, draft_recipe: fallbackRecipe } : current);
        initialize(fallbackRecipe, designId, null);
      } catch (error) {
        setFallbackError(error instanceof Error ? error.message : String(error));
      } finally {
        setOpeningCurrentProduct(false);
      }
    };
    return (
      <div className="flex-1 flex items-center justify-center px-6 py-20">
        <div className="max-w-md text-center space-y-3">
          <h1 className="text-base font-light tracking-wide text-foreground">{t("editor.design.versionUnavailableTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("editor.design.versionUnavailableBody")}</p>
          {fallbackError && <p role="alert" className="text-sm text-destructive">{language === "en" ? fallbackError : language === "zh-Hans" ? "无法载入设计，请检查版本及品牌权限。" : "無法載入設計，請檢查版本及品牌權限。"}</p>}
          <Button onClick={() => void openCurrentProduct()} disabled={openingCurrentProduct} variant="outline" className="rounded-none">
            {t("editor.design.openCurrentProduct")}
          </Button>
        </div>
      </div>
    );
  }

  const customSize = artwork && sizeVariantId && +sizeVariantId >= 1 && +sizeVariantId <= 500
    ? {...product.size_variants[0], id:sizeVariantId, size_primary_mm:+sizeVariantId} : null;
  const selectedSize = customSize ?? product.size_variants.find((v) => v.id === sizeVariantId) ?? product.size_variants[0] ?? null;
  const snapshotSize: EditorSizeVariant | null = versionContext?.size_variant && recipe.size_variant_id === versionContext.size_variant.id ? {
    ...versionContext.size_variant,
    is_default: false,
    sort_order: 0,
  } : null;
  const effectiveSize = versionContext
    ? recipe.size_variant_id === null ? null : snapshotSize ?? product.size_variants.find((variant) => variant.id === sizeVariantId) ?? null
    : selectedSize;
  const referenceVariant = product.size_variants.find((v) => v.id === product.model_scale_reference_variant_id) ?? null;
  const referenceMm = versionContext?.model.scale_reference_size_primary_mm ?? referenceVariant?.size_primary_mm ?? effectiveSize?.size_primary_mm ?? 1;
  const variantScale = effectiveSize && referenceMm > 0 ? effectiveSize.size_primary_mm / referenceMm : 1;
  const activeModelPath = versionContext ? versionContext.model.storage_path : modelChoice.alternate?.storage_path ?? product.model_storage_path;
  const activeModelScale = versionContext ? versionContext.model.scale_factor : modelChoice.alternate?.scale_factor ?? product.model_scale_factor;
  const activeScaleStatus = versionContext ? versionContext.model.scale_status : product.model_scale_status;
  const onSizeVariantChange = (id: string) => {
    if (artwork && effectiveSize) return setSizeVariantId(id, +id/effectiveSize.size_primary_mm);
    const nextSize = product.size_variants.find((variant) => variant.id === id);
    const ratio = effectiveSize && nextSize && effectiveSize.size_primary_mm > 0
      ? nextSize.size_primary_mm / effectiveSize.size_primary_mm
      : 1;
    setSizeVariantId(id, ratio);
  };
  // Snapshots predate catalogue ordering. Keep their historical name and hex.
  const snapshotColour = versionContext?.colour && recipe.colour_id === versionContext.colour.id
    ? { ...versionContext.colour, sort_order: colours.find(c => c.id === versionContext.colour.id)?.sort_order ?? 0 }
    : null;
  const editorColours = snapshotColour
    ? [snapshotColour, ...colours.filter(colour => colour.id !== snapshotColour.id)]
    : colours;
  const selectedColour = snapshotColour ?? liveSelectedColour;
  const selectedFinish: PickerFinish | null = versionContext?.finish && recipe.finish_id === versionContext.finish.id && liveSelectedFinish
    ? {
        ...liveSelectedFinish,
        cyc_code: versionContext.finish.cyc_code,
        marketing_name: versionContext.finish.marketing_name,
        ...versionContext.finish.material,
        surface: versionContext.finish.material.surface_code
          ? {
              name: liveSelectedFinish.surface?.name ?? versionContext.finish.material.surface_code,
              name_zh_hant: liveSelectedFinish.surface?.name_zh_hant ?? null,
              name_zh_hans: liveSelectedFinish.surface?.name_zh_hans ?? null,
              code: versionContext.finish.material.surface_code,
            }
          : null,
      }
    : liveSelectedFinish;

  return (
    <WorkspaceShell
      layerPanel={artwork && !localModel ? <LayersDock
        reference={product.model_branding_reference}
        scaleFactor={product.model_scale_factor}
        process={processThresholds(selectedFinish?.process, language)}
        faceDiameterMm={effectiveSize?.size_primary_mm ?? 24}
        markedGroupIndices={product.model_branding_group_indices ?? []}
      /> : undefined}
      document={{
        name: designQuery.data.name,
        saveStatus: autosave.status,
        designsLink: true,
        onLoadLatest: () => window.location.reload(),
        onOverwrite: autosave.overwriteServerDraft,
      }}
      viewport={
        <EditorViewport
          displayRules={artwork ? display.rules : undefined}
          modelStoragePath={activeModelPath}
          modelChoice={modelChoice}
          scaleStatus={activeScaleStatus}
          scaleFactor={activeModelScale}
          variantScale={variantScale}
          sizePrimaryMm={localModel ? 0 : effectiveSize?.size_primary_mm ?? 0}
          sizeLigne={localModel ? null : effectiveSize?.size_ligne ?? null}
          sizeLabel={localModel ? null : effectiveSize?.size_label ?? null}
          isMetal={isMetal}
          finish={selectedFinish}
          colour={selectedColour}
          colours={editorColours}
          onSelectColour={onSelectColour}
          productId={product.id}
          exportName={product.item_code}
          isCatalogueEditor={isCatalogueEditor}
          ruler={ruler}
          onRulerToggle={() => setRuler(!ruler)}
          layers={recipe.layers}
          markedGroupIndices={versionContext?.model.branding_group_indices ?? product.model_branding_group_indices}
          process={processThresholds(selectedFinish?.process, language)}
        />
      }
      // E2 U10: the verdict spans the workspace, so the shell renders it under
      // both columns rather than the viewport carrying it in its own.
      strip={<ManufacturingStrip layers={recipe.layers} process={processThresholds(selectedFinish?.process, language)} />}
      panel={
        <EditorPanel
          pendingSave={autosave.pending || membershipLoading || staffLoading}
          onSwitchArtwork={async target=>{
            // Let /new claim local logo uploads when an anonymous draft exists.
            if (readAnonymousDraft(target.slug)) {
              navigate("/designer-studio/editor/new?artwork="+target.id.slice(8));
              return;
            }
            const { data, error } = await supabase.from("designs").insert({
              name:target.name, product_id:null, owner_id:session.user.id, status:"draft",
              brand_id:isStaff ? null : primaryBrand?.id ?? null,
              draft_recipe: recipePayload(originalArtwork(target)),
            }).select("id, name, product_id, draft_recipe, draft_updated_at").single();
            if(error || !data) throw error ?? Error("Artwork unavailable");
            queryClient.setQueryData(["editor-design",data.id],data);
            navigate("/designer-studio/editor/"+data.id);
          }}
          artworkOptions={artwork ? display.models : undefined}
          product={product}
          localModelName={localModel?.name}
          appearanceMode={appearanceMode}
          onAppearanceModeChange={setAppearanceMode}
          alternateModel={!!modelChoice.alternate}
          modelStoragePath={activeModelPath}
          modelScaleFactor={activeModelScale}
          selectedSizeVariant={effectiveSize}
          hasPinnedVersion={!!versionContext}
          onUseCurrentBindings={clearVersionContext}
          sizeVariantId={sizeVariantId}
          onSizeVariantChange={onSizeVariantChange}
          finishOptions={finishOptions}
          selectedFinish={selectedFinish}
          onSelectFinish={onSelectFinish}
          colours={editorColours}
          onSelectColour={onSelectColour}
          selectedColour={selectedColour}
          designId={localModel ? null : designId}
        />
      }
    />
  );
}
