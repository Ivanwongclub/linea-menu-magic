import { useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/AuthProvider";
import { useI18n } from "@/features/i18n/I18nProvider";
import { useDesignVersions, useSaveVersion, fetchVersion, type DesignVersionRow } from "../../hooks/useDesignVersions";
import { buildSnapshot, isVersionSnapshot, verifySnapshotModelBinding, type VersionSnapshot } from "../../lib/versionSnapshot";
import { fingerprintStoredModel } from "../../lib/modelAssetFingerprint";
import { useEditorStore } from "../../store/useEditorStore";
import type { PickerFinish } from "../../hooks/useFinishOptions";
import type { EditorColour, EditorProduct, EditorSizeVariant } from "../../hooks/useEditorProduct";
import { supabase } from "@/integrations/supabase/client";

interface VersionsSectionProps {
  designId: string;
  product: EditorProduct;
  finish: PickerFinish | null;
  finishOptions: PickerFinish[];
  sizeVariant: EditorSizeVariant | null;
  colour: EditorColour | null;
  modelStoragePath: string | null;
  modelScaleFactor: number | null;
}

/**
 * Named saves, inside the Output dock U8 built (E2 §5) rather than a panel of
 * their own — the dock is already the buyer's anchor for "is my work safe",
 * and versions are the answer to it.
 *
 * Saving freezes the recipe *and* a snapshot of everything it points at
 * (Phase 1 R2); reloading puts the stored recipe back as the working draft,
 * as one undoable edit. Versions are immutable — Phase 1 grants insert and
 * select only — so there is no rename and no delete here, by design.
 */
export function VersionsSection({ designId, product, finish, finishOptions, sizeVariant, colour, modelStoragePath, modelScaleFactor }: VersionsSectionProps) {
  const { t } = useI18n();
  const { session } = useAuth();
  const recipe = useEditorStore((s) => s.recipe);
  const loadVersion = useEditorStore((s) => s.loadVersion);

  const { data, isLoading } = useDesignVersions(designId);
  const saveVersion = useSaveVersion(designId, session?.user?.id ?? null);

  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  /** The version the working draft last came from — saved or reloaded. */
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [reloadingId, setReloadingId] = useState<string | null>(null);
  const [preparingVersion, setPreparingVersion] = useState(false);
  const preparingVersionRef = useRef(false);

  const versions = data?.versions ?? [];

  const onSave = async () => {
    if (preparingVersionRef.current) return;
    preparingVersionRef.current = true;
    setError(null);
    setPreparingVersion(true);
    try {
      const modelFingerprint = await fingerprintStoredModel(modelStoragePath, async (storagePath) => {
        const { data, error } = await supabase.storage.from("product-models").download(storagePath);
        if (error || !data) throw new Error(error?.message ?? `Could not verify model resource ${storagePath}.`);
        return data;
      });
      const snapshot = buildSnapshot({ product, finish, sizeVariant, colour, modelBinding: { storage_path: modelStoragePath, scale_factor: modelScaleFactor, sha256: modelFingerprint.sha256, scale_reference_size_primary_mm: product.size_variants.find((variant) => variant.id === product.model_scale_reference_variant_id)?.size_primary_mm ?? sizeVariant?.size_primary_mm ?? null, dependencies: modelFingerprint.dependencies }, baseColour: recipe.base_colour, baseColourHex: recipe.base_colour_hex, partColours: recipe.part_colours, baseGradient: recipe.base_gradient, partGradients: recipe.part_gradients, paintGroups: recipe.paint_groups, savedAt: new Date().toISOString() });
      const row = await saveVersion.mutateAsync({
        label,
        recipe,
        snapshot,
      });
      loadVersion(recipe, snapshot, row.id);
      setLabel("");
      setLoadedId(row.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      preparingVersionRef.current = false;
      setPreparingVersion(false);
    }
  };

  const onReload = async (version: DesignVersionRow) => {
    const { hydratedFor, localModel } = useEditorStore.getState();
    const localModelUrl = localModel?.url;
    const isCurrentContext = () => {
      const current = useEditorStore.getState();
      return current.hydratedFor === hydratedFor && current.localModel?.url === localModelUrl;
    };
    setError(null);
    setReloadingId(version.id);
    try {
      const { recipe: versionRecipe, snapshot } = await fetchVersion(version.id, designId);
      if (!isCurrentContext()) return;
      if (!isVersionSnapshot(snapshot) || snapshot.product.id !== product.id) {
        throw new Error("This version has an unsupported or mismatched snapshot; the editor was not changed.");
      }
      if (snapshot.product.is_metal !== product.is_metal) {
        throw new Error("The product material category differs from this version; the editor was not changed.");
      }
      if ((snapshot.finish?.id ?? null) !== versionRecipe.finish_id) {
        throw new Error("The saved finish identity is inconsistent; the editor was not changed.");
      }
      if (snapshot.finish) {
        const currentFinish = finishOptions.find((item) => item.id === snapshot.finish?.id);
        if (!currentFinish) throw new Error("The saved finish identity is no longer available; the editor was not changed.");
      }
      if ((snapshot.colour?.id ?? null) !== versionRecipe.colour_id) {
        throw new Error("The saved colour identity is inconsistent; the editor was not changed.");
      }
      if (snapshot.colour) {
        if (!snapshot.colour.hex) throw new Error("The saved colour has no renderable value; the editor was not changed.");
      }
      const savedSize = snapshot.size_variant;
      if ((savedSize?.id ?? null) !== versionRecipe.size_variant_id) {
        throw new Error("The saved size identity is inconsistent; the editor was not changed.");
      }
      if (snapshot.model.storage_path && (snapshot.model.scale_status !== "confirmed" || snapshot.model.scale_factor == null ||
          snapshot.model.scale_reference_size_primary_mm == null || snapshot.model.scale_reference_size_primary_mm <= 0)) {
        throw new Error("The saved model scale is incomplete; the editor was not changed.");
      }
      const pinnedPath = snapshot.model.storage_path;
      const currentFingerprint = await fingerprintStoredModel(pinnedPath, async (storagePath) => {
        const { data, error } = await supabase.storage.from("product-models").download(storagePath);
        if (error || !data) throw new Error(`Could not retrieve saved model resource ${storagePath}; the editor was not changed.`);
        return data;
      });
      const modelVerification = verifySnapshotModelBinding(snapshot, {
        storage_path: pinnedPath,
        scale_factor: snapshot.model.scale_factor,
        sha256: currentFingerprint.sha256,
        dependencies: currentFingerprint.dependencies,
      });
      if (modelVerification.ok === false) throw new Error(modelVerification.reason);
      loadVersion(versionRecipe, snapshot, version.id);
      setLoadedId(version.id);
    } catch (e) {
      if (isCurrentContext()) setError(e instanceof Error ? e.message : String(e));
    } finally {
      setReloadingId(null);
    }
  };

  const nameOf = (v: DesignVersionRow) => v.label || t("editor.versions.unnamed", { n: v.version_number });

  return (
    // `data-loading` so a read-back waits for the list rather than racing the
    // first fetch: an empty list and a list not yet read look the same.
    <div className="space-y-3" data-testid="versions-section" data-count={versions.length} data-loading={isLoading ? "true" : "false"}>
      <div className="flex gap-2">
        <Input
          data-testid="version-label-input"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={t("editor.versions.labelPlaceholder")}
          className="h-8 rounded-none text-xs"
        />
        <Button
          data-testid="version-save"
          variant="outline"
          size="sm"
          className="h-8 shrink-0 rounded-none text-xs tracking-[0.05em]"
          disabled={preparingVersion || saveVersion.isPending}
          onClick={onSave}
        >
          {preparingVersion || saveVersion.isPending ? t("editor.versions.saving") : t("editor.versions.save")}
        </Button>
      </div>

      {error && <p className="text-xs text-destructive" data-testid="version-error">{error}</p>}

      {isLoading ? null : versions.length === 0 ? (
        <p className="text-xs text-muted-foreground" data-testid="version-empty">
          {t("editor.versions.empty")}
        </p>
      ) : (
        <ul className="space-y-1" data-testid="version-list">
          {versions.map((v) => (
            <li
              key={v.id}
              data-testid="version-row"
              data-version-id={v.id}
              data-version-number={v.version_number}
              data-current={data?.currentVersionId === v.id ? "true" : "false"}
              data-loaded={loadedId === v.id ? "true" : "false"}
              className="flex items-center gap-2 border border-border px-2 py-1.5"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs text-foreground" data-testid="version-name">
                  {nameOf(v)}
                </p>
                <p className="text-[11px] text-muted-foreground">{new Date(v.created_at).toLocaleString()}</p>
              </div>
              <Button
                data-testid="version-reload"
                variant="ghost"
                size="sm"
                className="h-7 shrink-0 rounded-none px-2 text-[11px]"
                disabled={reloadingId === v.id}
                onClick={() => onReload(v)}
              >
                <RotateCcw className="mr-1 h-3 w-3" strokeWidth={1.5} />
                {t("editor.versions.reload")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
