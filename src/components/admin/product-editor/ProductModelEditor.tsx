import { useEffect, useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import { Box, CheckCircle2, Loader2, Trash2, UploadCloud } from "lucide-react";
import * as THREE from "three";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { describeSupabaseError } from "@/components/admin/shared/supabaseError";
import { supabase } from "@/integrations/supabase/client";
import { useProductModel, useProductModelScale, type ScaleMethod } from "@/features/admin/hooks/useProductModel";
import { proposeScaleFactor } from "@/features/admin/lib/objBounds";
import { useI18n } from "@/features/i18n/I18nProvider";
import { ProductBrandingMarks } from "./ProductBrandingMarks";
import { ProductModelPreviewSlot, preloadProductModelPreview } from "./ProductModelPreviewSlot";
import { modelFilesFromDrop } from "@/features/editor/lib/modelImport";
import type { BrandingReference } from "@/features/admin/lib/brandingRecovery";
import { MODEL_FILE_ACCEPT, PreviewFileError, selectModelFile } from "@/features/editor/lib/localModelPreview";
import { modelUnitLabel } from "@/features/editor/lib/catalogueModel";
import { ProductModelFormats } from "./ProductModelFormats";


const METHOD_KEY: Record<ScaleMethod, string> = {
  unit_mm: "admin.model.scale.methodUnitMm",
  known_dimension: "admin.model.scale.methodKnownDimension",
  two_point: "admin.model.scale.methodTwoPoint",
};

/**
 * Catalogue model upload — with a confirmation step for the
 * first import and an immediate replacement path (storage object first, then
 * the row).
 * The editor (src/features/editor/**) loads from `model_storage_path`; a
 * product with none shows an empty state there, never a demo mesh.
 *
 * Phase 4a adds the scale confirmation panel (units rulings §1.1): raw
 * dimensions parsed at upload, a reference-variant picker (Q2: defaults to
 * the default variant), the proposed interpretation (spec §7/§16, C2), and
 * two write paths — Confirm or Calibrate by known dimension. Leaving it
 * unconfirmed is simply not doing either; the buyer editor refuses an
 * unconfirmed product (Phase 4b).
 */
export function ProductModelEditor({ productId, modelStoragePath }: { productId: string; modelStoragePath: string | null }) {
  const { t } = useI18n();
  const { upload, remove } = useProductModel(productId);
  const { scale, variants, confirmUnitScale, calibrateKnownDimension, calibrateTwoPoint, markUnconfirmed, measureExistingFile } = useProductModelScale(productId, modelStoragePath);
  const inputRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const busy = upload.isPending || remove.isPending;

  const [referenceVariantId, setReferenceVariantId] = useState<string | null>(null);
  const [calibrating, setCalibrating] = useState(false);
  const [knownMm, setKnownMm] = useState("");

  const [previewOpen, setPreviewOpen] = useState(false);
  const [twoPointMode, setTwoPointMode] = useState(false);
  const [pointA, setPointA] = useState<THREE.Vector3 | null>(null);
  const [pointB, setPointB] = useState<THREE.Vector3 | null>(null);
  const [twoPointMm, setTwoPointMm] = useState("");
  const [brandingMarked, setBrandingMarked] = useState<number[]>([]);
  const [brandingResult, setBrandingResult] = useState<BrandingReference | null>(null);
  const [previewAsBuyer, setPreviewAsBuyer] = useState(false);
  const [pendingImport, setPendingImport] = useState<{ files: File[]; name: string } | null>(null);
  const measuredRaw = pointA && pointB ? pointA.distanceTo(pointB) : null;

  const variantOptions = variants.data ?? [];
  const defaultVariantId = variantOptions.find((v) => v.is_default)?.id ?? variantOptions[0]?.id ?? null;

  useEffect(() => {
    if (referenceVariantId) return;
    setReferenceVariantId(scale.data?.model_scale_reference_variant_id ?? defaultVariantId);
    // Only seed once the data we default from has arrived.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scale.data?.model_scale_reference_variant_id, defaultVariantId]);

  // A new or removed file resets confirmation (the `products_reset_model_scale`
  // trigger) — the preview's local picking state has to follow it, or a stale
  // pair of points would measure the wrong geometry.
  useEffect(() => {
    setTwoPointMode(false);
    setPointA(null);
    setPointB(null);
    setTwoPointMm("");
    setCalibrating(false);
    setBrandingMarked([]);
    setBrandingResult(null);
  }, [modelStoragePath]);

  const onError = (error: unknown) => toast.error(error instanceof PreviewFileError
    ? t(error.key, { file: error.file ?? "" })
    : describeSupabaseError(error as { message: string; code?: string }));

  const uploadFiles = (files: File[]) => {
    upload.mutate(
      { files, previousPath: modelStoragePath },
      {
        onSuccess: (result) => { toast.success("3D model uploaded"); if (result.warnings.length) toast.warning(result.warnings.join(" · ")); },
        onError,
      },
    );
  };

  const handleFiles = (files: File[]) => {
    if (!files.length || busy) return;
    let model: File;
    try {
      const geometry = files.filter(file => /\.(?:obj|stl|glb)$/i.test(file.name));
      model = geometry.length === 1 && /\.obj$/i.test(geometry[0].name) ? geometry[0] : selectModelFile(files);
    } catch (error) {
      onError(error);
      return;
    }
    if (!modelStoragePath) {
      setPendingImport({ files, name: model.name });
      return;
    }
    uploadFiles(files);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    void modelFilesFromDrop(e.dataTransfer).then(handleFiles).catch(onError);
  };

  const rawBounds = scale.data?.model_raw_bounds ?? null;
  const referenceVariant = variantOptions.find((v) => v.id === referenceVariantId) ?? null;
  const primaryRaw = rawBounds?.primary_raw ?? null;
  const proposal = primaryRaw != null && referenceVariant ? proposeScaleFactor(primaryRaw, referenceVariant.size_primary_mm) : null;

  const confirmed = scale.data?.model_scale_status === "confirmed";
  const unit = modelUnitLabel(modelStoragePath);
  const modelUrl = modelStoragePath ? supabase.storage.from("product-models").getPublicUrl(modelStoragePath).data.publicUrl : null;
  useEffect(() => {
    if (modelUrl) preloadProductModelPreview();
  }, [modelUrl]);

  return (
    <div className="space-y-4" data-testid="model-section">
      {modelStoragePath ? (
        <div className="flex items-center justify-between border border-border p-3" data-testid="model-current">
          <div className="flex items-center gap-2 min-w-0">
            <Box className="w-4 h-4 text-muted-foreground shrink-0" strokeWidth={1.5} />
            <span className="text-sm text-foreground truncate font-mono">{modelStoragePath.split("/").pop()}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {!scale.isLoading && !rawBounds && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                disabled={measureExistingFile.isPending}
                data-testid="model-measure-file"
                onClick={() =>
                  measureExistingFile.mutate(modelStoragePath, {
                    onSuccess: () => toast.success(t("admin.model.scale.measured")),
                    onError,
                  })
                }
              >
                {measureExistingFile.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {t("admin.model.scale.measureFile")}
              </Button>
            )}
            <Button variant="ghost" size="sm" className="h-7 text-xs" disabled={busy} onClick={() => inputRef.current?.click()}>
              Replace
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
              aria-label="Remove 3D model"
              disabled={busy}
              onClick={() =>
                remove.mutate(modelStoragePath, {
                  onSuccess: () => toast.success("3D model removed"),
                  onError,
                })
              }
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          data-testid="model-dropzone"
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop}
          className={cn("border border-dashed p-6 text-center cursor-pointer transition-colors border-border hover:border-foreground/50")}
        >
          {upload.isPending ? (
            <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> Uploading…
            </div>
          ) : (
            <div className="space-y-1">
              <UploadCloud className="w-5 h-5 mx-auto text-muted-foreground" strokeWidth={1.5} />
              <p className="text-sm text-foreground">{t("admin.model.import.drop")}</p>
            </div>
          )}
        </div>
      )}
      <input
        ref={inputRef}
        data-testid="model-input"
        type="file"
        accept={MODEL_FILE_ACCEPT}
        multiple
        className="hidden"
        onChange={(e) => {
          handleFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => folderRef.current?.click()} data-testid="model-folder-upload">
        {t("editor.viewport.openFolder")}
      </Button>
      <input ref={folderRef} type="file" multiple {...{ webkitdirectory: "" }} className="hidden" data-testid="model-folder-input" onChange={(e) => {
        handleFiles(Array.from(e.target.files ?? [])); e.target.value = "";
      }} />

      <Dialog open={!!pendingImport} onOpenChange={(open) => !open && setPendingImport(null)}>
        <DialogContent data-testid="model-import-dialog">
          <DialogHeader>
            <DialogTitle>{t("admin.model.import.title")}</DialogTitle>
            <DialogDescription>
              {t("admin.model.import.description", { file: pendingImport?.name ?? "" })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              data-testid="model-import-cancel"
              onClick={() => setPendingImport(null)}
              disabled={upload.isPending}
            >
              {t("admin.model.import.cancel")}
            </Button>
            <Button
              type="button"
              data-testid="model-import-confirm"
              disabled={upload.isPending || !pendingImport}
              onClick={() => {
                if (!pendingImport) return;
                const { files } = pendingImport;
                setPendingImport(null);
                uploadFiles(files);
              }}
            >
              {t("admin.model.import.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {modelStoragePath && rawBounds && (
        <div className="space-y-3 border border-border p-3" data-testid="model-scale-panel">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-foreground">{t("admin.model.scale.title")}</span>
            <span
              className={cn(
                "inline-flex items-center gap-1 text-xs font-medium",
                confirmed ? "text-emerald-600" : "text-amber-600",
              )}
              data-testid="model-scale-status"
              data-status={scale.data?.model_scale_status ?? "unconfirmed"}
            >
              {confirmed && <CheckCircle2 className="w-3.5 h-3.5" />}
              {t(confirmed ? "admin.model.scale.statusConfirmed" : "admin.model.scale.statusUnconfirmed")}
            </span>
          </div>

          <p className="text-xs text-muted-foreground font-mono" data-testid="model-scale-raw-dimensions">
            {t("admin.model.scale.rawDimensionsLine", {
              unit,
              x: (rawBounds.max[0] - rawBounds.min[0]).toFixed(3),
              y: (rawBounds.max[1] - rawBounds.min[1]).toFixed(3),
              z: (rawBounds.max[2] - rawBounds.min[2]).toFixed(3),
            })}
          </p>

          <Button
            variant="outline"
            size="sm"
            className="h-7 text-xs"
            data-testid="model-scale-preview-toggle"
            onClick={() => setPreviewOpen((v) => !v)}
          >
            {t(previewOpen ? "admin.model.scale.hidePreview" : "admin.model.scale.showPreview")}
          </Button>

          {previewOpen && modelUrl && (
            <ProductModelPreviewSlot
              key={modelUrl}
              url={modelUrl}
              picking={twoPointMode}
              highlightIndices={brandingMarked}
              hideHighlighted={previewAsBuyer}
              reference={brandingResult}
              pointA={pointA}
              pointB={pointB}
              onPick={(point) => {
                if (!pointA) setPointA(point);
                else if (!pointB) setPointB(point);
              }}
            />
          )}

          {confirmed ? (
            <div className="text-sm text-foreground space-y-1">
              <div data-testid="model-scale-factor">{t("admin.model.scale.factorLine", { unit, factor: scale.data!.model_scale_factor!.toFixed(6) })}</div>
              <div className="text-xs text-muted-foreground">
                {scale.data?.model_scale_method ? t(METHOD_KEY[scale.data.model_scale_method]) : null}
                {scale.data?.model_scale_method === "two_point" ? ` · ${t("admin.model.scale.twoPointPrecision")}` : null}
                {referenceVariant ? ` · ${referenceVariant.size_label ?? `${referenceVariant.size_primary_mm} mm`}` : null}
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                disabled={markUnconfirmed.isPending}
                data-testid="model-scale-mark-unconfirmed"
                onClick={() =>
                  markUnconfirmed.mutate(undefined, {
                    onSuccess: () => toast.success(t("admin.model.scale.markedUnconfirmed")),
                    onError,
                  })
                }
              >
                {t("admin.model.scale.markUnconfirmed")}
              </Button>
            </div>
          ) : variantOptions.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t("admin.model.scale.noVariants")}</p>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs">{t("admin.model.scale.referenceVariant")}</Label>
                <Select value={referenceVariantId ?? undefined} onValueChange={setReferenceVariantId}>
                  <SelectTrigger className="h-9 text-sm" data-testid="model-scale-reference-variant">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {variantOptions.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.size_label ?? `${v.size_primary_mm} mm`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {proposal && referenceVariant && (
                <p className="text-xs text-muted-foreground" data-testid="model-scale-proposal">
                  {proposal.withinBand
                    ? t("admin.model.scale.residualWithinBand", {
                        unit,
                        measured: primaryRaw!.toFixed(3),
                        reference: referenceVariant.size_primary_mm.toFixed(2),
                        residual: `${proposal.residual >= 0 ? "+" : ""}${(proposal.residual * 100).toFixed(2)}%`,
                      })
                    : t("admin.model.scale.proposalOutsideBand", {
                        unit,
                        factor: proposal.factor.toFixed(6),
                        reference: referenceVariant.size_primary_mm.toFixed(2),
                        raw: primaryRaw!.toFixed(3),
                      })}
                </p>
              )}

              {!calibrating && !twoPointMode ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    className="h-8 text-xs"
                    disabled={!proposal || !referenceVariantId || confirmUnitScale.isPending}
                    data-testid="model-scale-confirm-button"
                    onClick={() =>
                      proposal &&
                      referenceVariantId &&
                      confirmUnitScale.mutate(
                        { factor: proposal.factor, referenceVariantId },
                        { onSuccess: () => toast.success(t("admin.model.scale.confirmed")), onError },
                      )
                    }
                  >
                    {t("admin.model.scale.confirm")}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    data-testid="model-scale-calibrate-toggle"
                    onClick={() => setCalibrating(true)}
                  >
                    {t("admin.model.scale.calibrate")}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    data-testid="model-scale-two-point-toggle"
                    onClick={() => {
                      setTwoPointMode(true);
                      setPreviewOpen(true);
                    }}
                  >
                    {t("admin.model.scale.calibrateTwoPoint")}
                  </Button>
                </div>
              ) : twoPointMode ? (
                <div className="space-y-2 border-t border-border pt-2" data-testid="model-scale-two-point-panel">
                  <p className="text-xs text-muted-foreground" data-testid="two-point-a-status">
                    {t("admin.model.scale.twoPointPointA")}:{" "}
                    {t(pointA ? "admin.model.scale.twoPointSelected" : "admin.model.scale.twoPointNotSelected")}
                  </p>
                  <p className="text-xs text-muted-foreground" data-testid="two-point-b-status">
                    {t("admin.model.scale.twoPointPointB")}:{" "}
                    {t(pointB ? "admin.model.scale.twoPointSelected" : "admin.model.scale.twoPointNotSelected")}
                  </p>
                  {measuredRaw != null && (
                    <p className="text-sm text-foreground" data-testid="two-point-measured">
                      {t("admin.model.scale.twoPointMeasuredLine", { unit, measured: measuredRaw.toFixed(3) })} · {t("admin.model.scale.twoPointPrecision")}
                    </p>
                  )}
                  <Label className="text-xs">{t("admin.model.scale.twoPointDistanceLabel")}</Label>
                  <Input
                    type="number"
                    step="0.001"
                    min="0"
                    value={twoPointMm}
                    onChange={(e) => setTwoPointMm(e.target.value)}
                    className="h-8 text-sm"
                    data-testid="model-scale-two-point-input"
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs"
                      data-testid="model-scale-two-point-clear"
                      onClick={() => {
                        setPointA(null);
                        setPointB(null);
                      }}
                    >
                      {t("admin.model.scale.twoPointClear")}
                    </Button>
                    <Button
                      size="sm"
                      className="h-8 text-xs"
                      disabled={calibrateTwoPoint.isPending}
                      data-testid="model-scale-two-point-apply"
                      onClick={() => {
                        const known = Number(twoPointMm);
                        if (!Number.isFinite(known) || known <= 0 || !referenceVariantId || measuredRaw == null) {
                          toast.error(t("admin.model.scale.twoPointRequired"));
                          return;
                        }
                        calibrateTwoPoint.mutate(
                          { knownMm: known, measuredRaw, referenceVariantId },
                          {
                            onSuccess: () => {
                              toast.success(t("admin.model.scale.calibrated"));
                              setTwoPointMode(false);
                              setPointA(null);
                              setPointB(null);
                              setTwoPointMm("");
                            },
                            onError,
                          },
                        );
                      }}
                    >
                      {t("admin.model.scale.twoPointApply")}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 text-xs"
                      data-testid="model-scale-two-point-leave-unconfirmed"
                      onClick={() => {
                        setTwoPointMode(false);
                        setPointA(null);
                        setPointB(null);
                        setTwoPointMm("");
                      }}
                    >
                      {t("admin.model.scale.leaveUnconfirmed")}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 border-t border-border pt-2">
                  <Label className="text-xs">{t("admin.model.scale.knownDimensionLabel")}</Label>
                  <Input
                    type="number"
                    step="0.001"
                    min="0"
                    value={knownMm}
                    onChange={(e) => setKnownMm(e.target.value)}
                    className="h-8 text-sm"
                    data-testid="model-scale-known-dimension-input"
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      className="h-8 text-xs"
                      disabled={calibrateKnownDimension.isPending}
                      data-testid="model-scale-apply-calibration"
                      onClick={() => {
                        const known = Number(knownMm);
                        if (!Number.isFinite(known) || known <= 0 || !referenceVariantId || primaryRaw == null) {
                          toast.error(t("admin.model.scale.knownDimensionRequired"));
                          return;
                        }
                        calibrateKnownDimension.mutate(
                          { knownMm: known, primaryRawUnits: primaryRaw, referenceVariantId },
                          {
                            onSuccess: () => {
                              toast.success(t("admin.model.scale.calibrated"));
                              setCalibrating(false);
                              setKnownMm("");
                            },
                            onError,
                          },
                        );
                      }}
                    >
                      {t("admin.model.scale.applyCalibration")}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 text-xs"
                      data-testid="model-scale-leave-unconfirmed"
                      onClick={() => {
                        setCalibrating(false);
                        setKnownMm("");
                      }}
                    >
                      {t("admin.model.scale.leaveUnconfirmed")}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {modelStoragePath && (
        <ProductModelFormats productId={productId} primaryPath={modelStoragePath}
          primaryMm={confirmed && primaryRaw && scale.data?.model_scale_factor ? primaryRaw * scale.data.model_scale_factor : null} />
      )}

      {modelStoragePath && rawBounds && modelUrl && (
        <ProductBrandingMarks
          key={modelUrl}
          productId={productId}
          modelUrl={modelUrl}
          confirmedFactor={confirmed ? scale.data?.model_scale_factor ?? null : null}
          marked={brandingMarked}
          onMarkedChange={setBrandingMarked}
          onOpen={() => setPreviewOpen(true)}
          onResultChange={setBrandingResult}
          previewAsBuyer={previewAsBuyer}
          onPreviewAsBuyerChange={(on) => {
            setPreviewAsBuyer(on);
            if (on) setPreviewOpen(true);
          }}
        />
      )}
    </div>
  );
}
