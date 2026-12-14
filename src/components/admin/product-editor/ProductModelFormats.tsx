import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/features/i18n/I18nProvider";
import { boundsFromGroup as measureModelRawBounds } from "@/features/admin/lib/objBounds";
import { formatLabel, modelFormat, prepareCatalogueUpload } from "@/features/editor/lib/catalogueModel";
import { MODEL_FILE_ACCEPT, PreviewFileError, disposePreviewScene, selectModelFile } from "@/features/editor/lib/localModelPreview";
import { modelFormatsKey, useProductModelFormats, type StoredModelFormat } from "@/features/editor/hooks/useProductModelFormats";

export function ProductModelFormats({ productId, primaryPath, primaryMm }: {
  productId: string;
  primaryPath: string;
  primaryMm: number | null;
}) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [expected, setExpected] = useState<Record<string, string>>({});
  const options = useProductModelFormats(productId);
  const storage = supabase.storage.from("product-models");
  const primaryFormat = modelFormat(primaryPath);
  const refresh = () => queryClient.invalidateQueries({ queryKey: modelFormatsKey(productId) });
  const showError = (error: unknown) => toast.error(error instanceof PreviewFileError
    ? t(error.key, { file: error.file ?? "" })
    : (error as { message?: string })?.message ?? t("editor.preview.loadError"));

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      const format = modelFormat(selectModelFile(files).name);
      if (format === primaryFormat) throw new PreviewFileError("editor.format.replacePrimary");
      const prior = options.data?.find((row) => row.format === format);
      const { scene, file, extension, contentType } = await prepareCatalogueUpload(files);
      let raw: number;
      try {
        raw = measureModelRawBounds(scene).primary_raw;
      } finally {
        disposePreviewScene(scene);
      }
      const path = `models/${productId}/${crypto.randomUUID()}${extension}`;
      const { error: uploadError } = await storage.upload(path, file, { contentType, upsert: false });
      if (uploadError) throw uploadError;
      const fields = { product_id: productId, format, storage_path: path, primary_storage_path: primaryPath, raw_primary: raw, scale_factor: null };
      const write = prior
        ? supabase.from("product_model_formats").update(fields).eq("product_id", productId).eq("format", format).eq("storage_path", prior.storage_path)
        : supabase.from("product_model_formats").insert(fields);
      const { data, error } = await write.select("storage_path").maybeSingle();
      if (error || !data) {
        const current = await supabase.from("product_model_formats").select("storage_path").eq("product_id", productId).eq("format", format).maybeSingle();
        if (current.error) throw error ?? current.error;
        if (current.data?.storage_path !== path) {
          await storage.remove([path]);
          throw error ?? new PreviewFileError("editor.format.changed");
        }
      }
      // Keep the previous object: saved design versions may still reference
      // its exact format path. Safe cleanup requires a revision/reference ledger.
    },
    onSuccess: async () => { await refresh(); toast.success(t("editor.format.uploaded")); },
    onError: showError,
  });

  const confirm = useMutation({
    mutationFn: async ({ row, mm }: { row: StoredModelFormat; mm: number }) => {
      const { data, error } = await supabase.from("product_model_formats")
        .update({ scale_factor: mm / row.raw_primary, primary_storage_path: primaryPath })
        .eq("product_id", productId).eq("format", row.format).eq("storage_path", row.storage_path)
        .select("storage_path").maybeSingle();
      if (error || !data) throw error ?? new PreviewFileError("editor.format.changed");
    },
    onSuccess: refresh,
    onError: showError,
  });

  const remove = useMutation({
    mutationFn: async (row: StoredModelFormat) => {
      const { data, error } = await supabase.from("product_model_formats").delete()
        .eq("product_id", productId).eq("format", row.format).eq("storage_path", row.storage_path)
        .select("storage_path").maybeSingle();
      if (error || !data) throw error ?? new PreviewFileError("editor.format.changed");
      // Removing the current format binding must not delete bytes that a saved
      // design version may still need to replay. See the revision-ledger gate.
    },
    onSettled: refresh,
    onError: showError,
  });

  const busy = upload.isPending || confirm.isPending || remove.isPending;
  return (
    <section className="space-y-3 border border-border p-3" data-testid="catalogue-model-formats">
      <h3 className="text-sm font-medium">{t("editor.format.alternates")}</h3>
      <p className="text-xs text-muted-foreground">{t("editor.format.uploadHelp")}</p>
      {options.isError && <p role="alert" className="text-xs text-destructive">{t("editor.format.unavailable")}</p>}
      {(options.data ?? []).map((row) => {
        const format = modelFormat(row.storage_path);
        const duplicatesPrimary = format === primaryFormat;
        const ready = row.primary_storage_path === primaryPath && row.scale_factor != null;
        const value = expected[row.storage_path] ?? (primaryMm?.toFixed(6) ?? "");
        const mm = Number(value);
        return (
          <div key={row.storage_path} className="space-y-2 border-t border-border pt-2" data-testid={`catalogue-format-${format}`}>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm">{formatLabel(format, row.storage_path)} · {t(duplicatesPrimary ? "editor.format.duplicatesPrimary" : ready ? "editor.format.ready" : "editor.format.awaiting")}</span>
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => remove.mutate(row)}>
                {t("editor.format.remove")}
              </Button>
            </div>
            {!ready && !duplicatesPrimary && (
              <div className="flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-xs">
                  {t("editor.format.dimension")}
                  <input type="number" min="0" step="any" value={value}
                    className="h-8 w-36 border border-border bg-background px-2 text-sm"
                    onChange={(event) => setExpected({ ...expected, [row.storage_path]: event.target.value })} />
                </label>
                <Button type="button" size="sm" disabled={busy || !primaryMm || !(mm > 0) || !Number.isFinite(mm)}
                  onClick={() => confirm.mutate({ row, mm })}>{t("editor.format.confirm")}</Button>
              </div>
            )}
          </div>
        );
      })}
      <input ref={input} type="file" multiple accept={MODEL_FILE_ACCEPT} className="hidden" data-testid="alternate-model-input"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length) upload.mutate(files);
        }} />
      <Button type="button" size="sm" variant="outline" disabled={busy || !options.isSuccess} onClick={() => input.current?.click()}>
        {t(upload.isPending ? "editor.preview.loading" : "editor.format.upload")}
      </Button>
    </section>
  );
}
