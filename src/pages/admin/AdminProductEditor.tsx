import {lazy,Suspense} from "react";
import {transformProduct} from "@/features/products/hooks/useProduct";
import {useProductImages} from "@/features/admin/hooks/useProductImages";
import {supabase} from "@/integrations/supabase/client";
import {useQuery} from "@tanstack/react-query";
import { useModels, useLabels } from "./Library";
import AdminTaxonomy from "./AdminTaxonomy";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { SurfaceImage } from "@/features/editor/components/SurfaceImage";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Globe, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/features/i18n/I18nProvider";
import { localizedName } from "@/features/admin/lib/localize";
import { describeSupabaseError } from "@/components/admin/shared/supabaseError";
import { SELECT_NONE_VALUE } from "@/components/admin/shared/flatCrudFields";
import { useFlatCrudTable } from "@/features/admin/hooks/useFlatCrudTable";
import {
  useAdminProduct,
  type AdminProductDetail,
  type SaveProductInput,
} from "@/features/admin/hooks/useAdminProduct";
import { StatusBadge } from "@/pages/admin/AdminProducts";
import { ProductImagesEditor } from "@/components/admin/product-editor/ProductImagesEditor";
import type { Database } from "@/integrations/supabase/types";

type ProductUpdate = Database["public"]["Tables"]["products"]["Update"];
type SupabaseError = { message: string; code?: string };
type Translate = (key: string, vars?: Record<string, string | number>) => string;

const NONE = SELECT_NONE_VALUE;

/**
 * Content-language tabs. Deliberately independent of the interface language:
 * the header switcher changes what the UI says, never which field is being
 * edited. Labels are autonyms, so they read the same in every UI language.
 */
type ContentLang = "en" | "zh-Hant" | "zh-Hans";
const CONTENT_TABS: {
  value: ContentLang;
  label: string;
  nameKey: "name" | "name_zh_hant" | "name_zh_hans";
  descKey: "description" | "description_zh_hant" | "description_zh_hans";
}[] = [
  { value: "en", label: "English", nameKey: "name", descKey: "description" },
  { value: "zh-Hant", label: "繁體", nameKey: "name_zh_hant", descKey: "description_zh_hant" },
  { value: "zh-Hans", label: "简体", nameKey: "name_zh_hans", descKey: "description_zh_hans" },
];

/* ------------------------------------------------------------------ */
/*  Form state — strings for everything typed, parsed on save           */
/* ------------------------------------------------------------------ */

interface FormValues {
  brand_id: string;
  artwork_key: string;
  size_text: string;
  material_content: string;
  recycled: string;
  recycled_material: string;
  recycled_percent: string;

  name: string;
  name_zh_hant: string;
  name_zh_hans: string;
  slug: string;
  item_code: string;
  description: string;
  description_zh_hant: string;
  description_zh_hans: string;
  is_public: boolean;
  category_id: string;
  material_id: string;
  attachment_id: string;
  face_style: string;
  hole_count: string;
  logo_customisable: boolean;
  moq_qty: string;
  moq_unit: string;
  lead_time_min_days: string;
  lead_time_max_days: string;
  sample_time_days: string;
  origin: string;
  tensile_strength: string;
  wash_resistance: string;
  nickel_release_compliant: "unknown" | "yes" | "no";
  compliance_standard_ids: string[];
}

const EMPTY: FormValues = {
  brand_id: "",
  artwork_key: "",
  size_text: "",
  material_content: "",
  recycled: "",
  recycled_material: "",
  recycled_percent: "",

  name: "",
  name_zh_hant: "",
  name_zh_hans: "",
  slug: "",
  item_code: "",
  description: "",
  description_zh_hant: "",
  description_zh_hans: "",
  is_public: false,
  category_id: NONE,
  material_id: NONE,
  attachment_id: NONE,
  face_style: "",
  hole_count: "",
  logo_customisable: false,
  moq_qty: "",
  moq_unit: "pcs",
  lead_time_min_days: "",
  lead_time_max_days: "",
  sample_time_days: "",
  origin: "",
  tensile_strength: "",
  wash_resistance: "",
  nickel_release_compliant: "unknown",
  compliance_standard_ids: [],
};

const StorefrontPreview=lazy(()=>import("@/pages/ProductDetail"));

function fromDetail(p: AdminProductDetail): FormValues {
  const num = (v: number | null) => (v === null || v === undefined ? "" : String(v));
  return {
    brand_id: String(p.brand_id ?? ""),
    artwork_key: String(p.artwork_key ?? ""),
    size_text: String(p.size_text ?? ""),
    material_content: String(p.material_content ?? ""),
    recycled: String(p.recycled ?? ""),
    recycled_material: String(p.recycled_material ?? ""),
    recycled_percent: String(p.recycled_percent ?? ""),
    name: p.name ?? "",
    name_zh_hant: p.name_zh_hant ?? "",
    name_zh_hans: p.name_zh_hans ?? "",
    slug: p.slug ?? "",
    item_code: p.item_code ?? "",
    description: p.description || p.description_en || "",
    description_zh_hant: p.description_zh_hant ?? "",
    description_zh_hans: p.description_zh_hans ?? "",
    is_public: p.is_public,
    category_id: p.primary_category_id ?? NONE,
    material_id: p.material_id ?? NONE,
    attachment_id: p.attachment_id ?? NONE,
    face_style: p.face_style ?? "",
    hole_count: num(p.hole_count),
    logo_customisable: p.logo_customisable,
    moq_qty: num(p.moq_qty),
    moq_unit: p.moq_unit ?? "pcs",
    lead_time_min_days: num(p.lead_time_min_days),
    lead_time_max_days: num(p.lead_time_max_days),
    sample_time_days: num(p.sample_time_days),
    origin: p.origin ?? "",
    tensile_strength: p.tensile_strength ?? "",
    wash_resistance: p.wash_resistance ?? "",
    nickel_release_compliant:
      p.nickel_release_compliant === null ? "unknown" : p.nickel_release_compliant ? "yes" : "no",
    compliance_standard_ids: p.compliance_standard_ids,
  };
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

function validate(v: FormValues, { forPublish }: { forPublish: boolean }, t: Translate) {
  const errors: Partial<Record<keyof FormValues, string>> = {};
  if (!v.name.trim()) errors.name = t("admin.validation.required");
  if (!v.slug.trim()) errors.slug = t("admin.validation.required");
  // published_needs_item_code: check here, in words, before the constraint does.
  if (forPublish && !v.item_code.trim()) errors.item_code = t("admin.validation.itemCodeBeforePublish");
  const int = (s: string) => (s.trim() === "" ? null : Number(s));
  for (const k of ["hole_count", "moq_qty", "lead_time_min_days", "lead_time_max_days", "sample_time_days"] as const) {
    const n = int(v[k]);
    if (n !== null && (!Number.isInteger(n) || n < 0)) errors[k] = t("admin.validation.wholeNumber");
  }
  const min = int(v.lead_time_min_days);
  const max = int(v.lead_time_max_days);
  if (min !== null && max !== null && min > max) errors.lead_time_max_days = t("admin.validation.maxAtLeastMin");
  return errors;
}

function toPayload(v: FormValues): ProductUpdate {
  const int = (s: string) => (s.trim() === "" ? null : Number(s));
  const text = (s: string) => (s.trim() === "" ? null : s.trim());
  const ref = (s: string) => (s === NONE || s === "" ? null : s);
  return {
    name: v.name.trim(),
    name_zh_hant: text(v.name_zh_hant),
    name_zh_hans: text(v.name_zh_hans),
    slug: v.slug.trim(),
    item_code: text(v.item_code),
    description: text(v.description),
    description_zh_hant: text(v.description_zh_hant),
    description_zh_hans: text(v.description_zh_hans),
    // M5 Step 2 retired the legacy overrides: the storefront reads
    // `name`/`name_zh_hant`/`name_zh_hans` through `localizedName`. The
    // columns stay (dropping them is a separate decision) but are cleared
    // on save, so nothing downstream can read a stale duplicate of a name
    // that has since changed. Verified before the change: `name_en` matched
    // `name` on all 48 rows that had it, and `description_en` was empty.
    name_en: null,
    description_en: null,
    is_public: v.is_public,
    material_id: ref(v.material_id),
    attachment_id: ref(v.attachment_id),
    face_style: text(v.face_style),
    hole_count: int(v.hole_count),
    logo_customisable: v.logo_customisable,
    moq_qty: int(v.moq_qty),
    moq_unit: text(v.moq_unit) ?? "pcs",
    lead_time_min_days: int(v.lead_time_min_days),
    lead_time_max_days: int(v.lead_time_max_days),
    sample_time_days: int(v.sample_time_days),
    origin: text(v.origin),
    brand_id: text(v.brand_id),
    artwork_key: text(v.artwork_key),
    size_text: text(v.size_text),
    material_content: text(v.material_content),
    recycled: v.recycled === "" ? null : v.recycled === "true",
    recycled_material: v.recycled === "true" ? text(v.recycled_material) : null,
    recycled_percent: v.recycled === "true" ? int(v.recycled_percent) : null,
    tensile_strength: text(v.tensile_strength),
    wash_resistance: text(v.wash_resistance),
    nickel_release_compliant: v.nickel_release_compliant === "unknown" ? null : v.nickel_release_compliant === "yes",
  };
}

/* ------------------------------------------------------------------ */
/*  Small layout helpers                                                */
/* ------------------------------------------------------------------ */

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="border border-border p-6 space-y-4">
      <div>
        <h2 className="text-sm font-medium tracking-wide text-foreground">{title}</h2>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{children}</div>
    </section>
  );
}

function Field({
  label,
  error,
  hint,
  className,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className ?? "space-y-2"}>
      <Label className="text-xs uppercase tracking-wider text-muted-foreground">{label}</Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Page                                                                */
/* ------------------------------------------------------------------ */

export default function AdminProductEditor() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id;
  const navigate = useNavigate();
  const { t, language } = useI18n();

  const { query, save, create } = useAdminProduct(id);
  const { query: familiesQuery } = useFlatCrudTable("product_families", { orderBy: "sort_order" });
  const { query: categoriesQuery } = useFlatCrudTable("product_categories", { orderBy: "sort_order" });
  const { query: materialsQuery } = useFlatCrudTable("product_materials");
  const { query: attachmentsQuery } = useFlatCrudTable("product_attachments", { orderBy: "sort_order" });
  const { query: standardsQuery } = useFlatCrudTable("compliance_standards", { orderBy: "sort_order" });

  const product = query.data;
  const previewImages=useProductImages(id??"").query.data;

  const [values, setValues] = useState<FormValues>(() => ({
    ...EMPTY,
    artwork_key: new URLSearchParams(location.search).get("model") ?? "",
  }));
  const [tab, show] = useState("basic"),
    [manage, open] = useState("");
  const l = useLabels();
  const models = useModels(),
    chosen = models.data?.find((m) => m.key === values.artwork_key);
  const brands = useFlatCrudTable("brands").query.data ?? [];
  const options = useFlatCrudTable("catalogue_options", { orderBy: "sort_order" }).query.data ?? [];
  const shortcut = (key: string, label: string) => (
    <button type="button" className="underline text-xs" onClick={() => open(key)}>
      ⚙ {label}
    </button>
  );
  const optionField = (key: "origin" | "moq_unit", kind: string) => (
    <select className="border w-full h-10 bg-background" value={values[key]} onChange={(e) => set(key, e.target.value)}>
      <option value="">—</option>
      {values[key] && !options.some((o) => o.kind === kind && o.name === values[key]) && <option>{values[key]}</option>}
      {options
        .filter((o) => o.kind === kind && (o.is_active || o.name === values[key]))
        .map((o) => (
          <option key={o.id} value={o.name}>
            {localizedName(o, language)}
          </option>
        ))}
    </select>
  );
  const [errors, setErrors] = useState<Partial<Record<keyof FormValues, string>>>({});
  const [slugTouched, setSlugTouched] = useState(false);
  const [confirmSeedPublish, setConfirmSeedPublish] = useState(false);
  // Which language's name/description is being edited. Not derived from the
  // UI language on purpose — switching the interface must not move the cursor.
  const [contentLang, setContentLang] = useState<ContentLang>(language);

  useEffect(() => {
    if (product) setValues(fromDetail(product));
  }, [product?.id]);

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  // New products get a slug from the name until the slug is edited by hand.
  useEffect(() => {
    if (isNew && !slugTouched) setValues((prev) => ({ ...prev, slug: slugify(prev.name) }));
  }, [values.name, isNew, slugTouched]);

  /* ---------- option lists: active rows, plus whatever is currently set ---------- */

  const archivedSuffix = t("admin.common.archivedSuffix");
  const families = useMemo(() => familiesQuery.data ?? [], [familiesQuery.data]);
  const categoryGroups = useMemo(() => {
    const cats = (categoriesQuery.data ?? []).filter((c) => c.is_active || c.id === values.category_id);
    const groups = families
      .filter((f) => f.is_active || cats.some((c) => c.family_id === f.id))
      .map((f) => ({ label: localizedName(f, language), items: cats.filter((c) => c.family_id === f.id) }))
      .filter((g) => g.items.length > 0);
    const orphans = cats.filter((c) => !c.family_id || !families.some((f) => f.id === c.family_id));
    if (orphans.length > 0) groups.push({ label: t("admin.field.noFamilyGroup"), items: orphans });
    return groups;
  }, [categoriesQuery.data, families, values.category_id, language, t]);

  const materials = useMemo(
    () =>
      [...(materialsQuery.data ?? [])]
        .filter((m) => m.is_active || m.id === values.material_id)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [materialsQuery.data, values.material_id],
  );
  const attachments = useMemo(
    () => (attachmentsQuery.data ?? []).filter((a) => a.is_active || a.id === values.attachment_id),
    [attachmentsQuery.data, values.attachment_id],
  );
  const standards = useMemo(
    () => (standardsQuery.data ?? []).filter((s) => s.is_active || values.compliance_standard_ids.includes(s.id)),
    [standardsQuery.data, values.compliance_standard_ids],
  );
  const selectedMaterial = materials.find((m) => m.id === values.material_id);

  /* ---------- save + status actions ---------- */

  const [preview,previewOpen]=useState(false);
  const [savingDraft,setSavingDraft]=useState(false);
  const draft=useQuery({
    queryKey:["product-draft",id],enabled:!!id&&product?.status==="active",
    queryFn:async()=>{
      const {data,error}=await supabase.from("product_editor_drafts").select("fields").eq("product_id",id!).maybeSingle();
      if(error)throw error;
      return data?.fields as unknown as FormValues|null;
    }
  });
  const busy = savingDraft||save.isPending || create.isPending;
  async function storeDraft(){
    if(!id)return;
    setSavingDraft(true);
    try{
      const {error}=await supabase.from("product_editor_drafts").upsert({product_id:id,fields:{...values}},{onConflict:"product_id,editor"});
      if(error)throw error;
      await draft.refetch();
      toast.success(l("Draft saved. The published product is unchanged.","已儲存草稿，網站內容維持不變。","已保存草稿，网站内容维持不变。"));
    }catch{toast.error(l("Draft not saved","未能儲存草稿","未能保存草稿"))}
    finally{setSavingDraft(false)}
  }
  const onError = (error: unknown) => toast.error(describeSupabaseError(error as SupabaseError, t));

  /**
   * Every action saves the whole form in one write, so the status change and
   * the field edits can't drift apart (and the triggers see one consistent row).
   */
  const commit = (
    statusChange: { status?: string; is_public?: boolean } | null,
    { forPublish = false, successMessage }: { forPublish?: boolean; successMessage: string },
  ) => {
    if (values.brand_id === "choose") {
      show("basic");
      toast.error(l("Select a brand", "請選擇品牌", "请选择品牌"));
      return;
    }
    if (
      values.recycled === "true" &&
      values.recycled_percent &&
      !(+values.recycled_percent >= 0 && +values.recycled_percent <= 100)
    ) {
      show("spec");
      toast.error(l("Enter 0–100%", "請輸入百分之零至一百", "请输入百分之零至一百"));
      return;
    }
    const nextErrors = validate(values, { forPublish }, t);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      // The only required content field is the English name — bring its tab forward.
      show(nextErrors.name || nextErrors.slug || nextErrors.item_code ? "basic" : "sales");
      if (nextErrors.name) setContentLang("en");
      toast.error(forPublish && nextErrors.item_code ? nextErrors.item_code : t("admin.validation.fixFields"));
      return;
    }
    const input: SaveProductInput = {
      product: { ...toPayload(values), ...(statusChange ?? {}) },
      primaryCategoryId: values.category_id === NONE ? null : values.category_id,
      complianceStandardIds: values.compliance_standard_ids,
    };
    if (isNew) {
      create.mutate(
        { ...input, product: { ...input.product, name: values.name.trim(), slug: values.slug.trim() } },
        {
          onSuccess: (newId) => {
            toast.success(successMessage);
            navigate(`/admin/products/${newId}`, { replace: true });
          },
          onError,
        },
      );
    } else {
      save.mutate(input, { onSuccess: async () => {
        toast.success(successMessage);
        if(id&&forPublish&&draft.data){
          const {error}=await supabase.from("product_editor_drafts").delete().eq("product_id",id);
          if(error)toast.error(l("Published. Draft still exists.","已發布，草稿仍保留。","已发布，草稿仍保留。"));
          await draft.refetch();
        }
      }, onError });
    }
  };

  // The 25 M2 seed products are placeholders so every category has a sample
  // in the CMS. They stay draft — never published from here.
  const isSeed = (product?.slug ?? values.slug).startsWith("sample-");

  const handleSave = () => commit(null, { successMessage: t(isNew ? "admin.editor.created" : "admin.editor.saved") });
  const publishNow = () =>
    commit({ status: "active", is_public: true }, { forPublish: true, successMessage: t("admin.editor.published") });
  // Seeds are placeholders, but five now carry real item codes and are being
  // published deliberately: warn and confirm rather than block. Bulk actions
  // in the list still skip them.
  const handlePublish = () => (isSeed ? setConfirmSeedPublish(true) : publishNow());
  const handleUnpublish = () =>
    commit({ status: "draft", is_public: false }, { successMessage: t("admin.editor.movedToDraft") });
  const handleRestore = () => commit({ status: "draft" }, { successMessage: t("admin.editor.restored") });
  /* ---------- render ---------- */

  if (!isNew && query.isLoading) {
    return (
      <div className="min-h-[40vh] flex items-center justify-center">
        <div className="h-3 w-40 bg-secondary animate-pulse rounded" />
      </div>
    );
  }
  if (!isNew && query.isError) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-destructive">{describeSupabaseError(query.error as SupabaseError, t)}</p>
        <Button asChild variant="outline" className="rounded-none">
          <Link to="/admin/products">{t("admin.editor.backToProducts")}</Link>
        </Button>
      </div>
    );
  }

  const status = product?.status ?? "draft";
  const isBrandOwned = !!product?.brand_id;
  const numberField = (key: keyof FormValues & string, label: string) => (
    <Field label={label} error={errors[key]}>
      <Input
        className="rounded-none"
        type="number"
        min={0}
        step={1}
        value={String(values[key])}
        onChange={(e) => set(key, e.target.value as never)}
      />
    </Field>
  );
  const textField = (key: keyof FormValues & string, label: string, extra?: { hint?: string; mono?: boolean }) => (
    <Field label={label} error={errors[key]} hint={extra?.hint}>
      <Input
        className={extra?.mono ? "rounded-none font-mono" : "rounded-none"}
        value={String(values[key])}
        onChange={(e) => set(key, e.target.value as never)}
      />
    </Field>
  );

  return (
    <div className="space-y-6">
      {/* Header + actions */}
      <div className="sticky top-0 z-20 bg-background py-2 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <Link
            to="/admin/products"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="w-3 h-3" /> {t("admin.nav.products")}
          </Link>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-light tracking-wide text-foreground">
              {isNew ? t("admin.editor.new") : product && localizedName(product, language)}
            </h1>
            {!isNew && <StatusBadge status={status} isPublic={!isBrandOwned && !!product?.is_public} />}
            {isBrandOwned && <span className="text-xs text-muted-foreground">{t("admin.editor.brandOwned")}</span>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="rounded-none" disabled={busy} onClick={status==="active"?storeDraft:handleSave}>
            {busy ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
            {status !== "archived" ? l("Save draft", "儲存草稿", "保存草稿") : t("admin.common.save")}
          </Button>
          <Button variant="outline" onClick={()=>previewOpen(true)}>{l("Preview","預覽","预览")}</Button>
          {status==="active"&&draft.data&&<Button disabled={busy} variant="outline" onClick={()=>{if(confirm(l("Replace unsaved edits with your draft?","以草稿取代未儲存的修改？","以草稿替换未保存的修改？")))setValues({...EMPTY,...draft.data})}}>{l("Load draft","載入草稿","加载草稿")}</Button>}
          {!isNew && status !== "archived" && (
            <Button className="rounded-none" disabled={busy} onClick={handlePublish}>
              <Globe className="w-3.5 h-3.5 mr-2" />
              {t("admin.editor.publish")}
            </Button>
          )}
          {!isNew && status === "active" && (
            <Button variant="outline" className="rounded-none" disabled={busy} onClick={handleUnpublish}>
              {l("Unpublish", "下架")}
            </Button>
          )}
          {!isNew && status === "archived" && (
            <Button variant="outline" className="rounded-none" disabled={busy} onClick={handleRestore}>
              {t("admin.editor.restore")}
            </Button>
          )}
        </div>
      </div>

      {!isNew && status === "draft" && <p className="text-xs text-muted-foreground">{t("admin.editor.publishHint")}</p>}
      {!isNew && isSeed && (
        <p className="text-xs text-muted-foreground" data-testid="seed-hint">
          {t("admin.editor.seedHint")}
        </p>
      )}

      <Dialog
        open={!!manage}
        onOpenChange={(v) => {
          if (!v) open("");
        }}
      >
        <DialogContent className="max-w-5xl max-h-[88vh] overflow-auto">
          <DialogTitle>{l("Manage options", "管理選項", "管理选项")}</DialogTitle>
          {manage && <AdminTaxonomy initial={manage} />}
        </DialogContent>
      </Dialog>
      <Tabs value={tab} onValueChange={show}>
        <TabsList className="flex flex-wrap h-auto w-fit">
          {Object.entries({
            basic: l("Product", "產品", "产品"),
            spec: l("Specifications", "規格", "规格"),
            media: l("Images & 3D", "圖片及立體素材", "图片及立体素材"),
            sales: l("Commercial", "商務", "商务"),
            quality: l("Quality", "品質", "质量"),
          }).map(([key, label]) => (
            <TabsTrigger value={key} key={key}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="basic" className="space-y-3">
          <div className="flex items-center gap-3 text-sm">
            <span>{l("Product type", "產品類型", "产品类型")}</span>
            <select
              className="border p-2"
              value={values.brand_id ? "brand" : "house"}
              onChange={(e) => set("brand_id", e.target.value === "brand" ? "choose" : "")}
            >
              <option value="house">{l("House", "自家")}</option>
              <option value="brand">{l("Brand", "品牌")}</option>
            </select>
            {!!values.brand_id && (
              <select className="border p-2" value={values.brand_id} onChange={(e) => set("brand_id", e.target.value)}>
                <option value="choose">{l("Choose brand", "選擇品牌", "选择品牌")}</option>
                {brands
                  .filter((b) => b.is_active || b.id === values.brand_id)
                  .map((b) => (
                    <option value={b.id} key={b.id}>
                      {b.name}
                    </option>
                  ))}
              </select>
            )}
          </div>
          {/* Content — name and description per language, under tabs */}
          <section className="border border-border p-6 space-y-4" data-testid="content-section">
            <div>
              <h2 className="text-sm font-medium tracking-wide text-foreground">{t("admin.editor.section.content")}</h2>
              <p className="text-xs text-muted-foreground">{t("admin.editor.section.contentHint")}</p>
            </div>
            <Tabs value={contentLang} onValueChange={(v) => setContentLang(v as ContentLang)}>
              <TabsList>
                {CONTENT_TABS.map((tab) => (
                  <TabsTrigger key={tab.value} value={tab.value} data-testid={`content-tab-${tab.value}`}>
                    {tab.value === "en" ? l("English", "英文") : tab.label}
                    {!values[tab.nameKey].trim() && (
                      <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">
                        ({t("admin.editor.tab.empty")})
                      </span>
                    )}
                  </TabsTrigger>
                ))}
              </TabsList>
              {CONTENT_TABS.map((tab) => (
                <TabsContent key={tab.value} value={tab.value} className="pt-4 space-y-4">
                  <Field label={t("admin.field.name")} error={tab.value === "en" ? errors.name : undefined}>
                    <Input
                      data-testid={`content-name-${tab.value}`}
                      className="rounded-none"
                      value={values[tab.nameKey]}
                      onChange={(e) => set(tab.nameKey, e.target.value)}
                    />
                  </Field>
                  <Field label={t("admin.field.description")}>
                    <Textarea
                      data-testid={`content-description-${tab.value}`}
                      className="rounded-none min-h-[100px]"
                      value={values[tab.descKey]}
                      onChange={(e) => set(tab.descKey, e.target.value)}
                    />
                  </Field>
                </TabsContent>
              ))}
            </Tabs>
          </section>

          {/* Identity — always visible, outside the language tabs */}
          <Section title={t("admin.editor.section.identity")}>
            <Field
              label={t("admin.field.slug")}
              error={errors.slug}
              hint={t(isNew ? "admin.field.slugHintNew" : "admin.field.slugHintExisting")}
            >
              <Input
                className="rounded-none font-mono"
                value={values.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  set("slug", e.target.value);
                }}
              />
            </Field>
            {textField("item_code", t("admin.field.itemCode"), { hint: t("admin.field.itemCodeHint"), mono: true })}
          </Section>
        </TabsContent>
        <TabsContent value="media">
          <div className="flex items-center gap-4 p-4 border text-sm">
            <label>
              {l("Linked artwork", "關聯素材", "关联素材")}{" "}
              <select
                className="p-2 border"
                value={values.artwork_key}
                disabled={models.isLoading || models.isError}
                onChange={(e) => set("artwork_key", e.target.value)}
              >
                <option value="">{l("No artwork", "沒有素材", "没有素材")}</option>
                {values.artwork_key && !chosen && (
                  <option value={values.artwork_key}>{l("Unavailable", "暫未提供", "暂未提供")}</option>
                )}
                {models.data
                  ?.filter((m) => !m.product || m.product === id)
                  .map((m) => (
                    <option key={m.key} value={m.key}>
                      #{m.id} {l(m.category.replace(/^[^ ]+ /, ""), m.category.split(" ")[0])}
                    </option>
                  ))}
              </select>
            </label>
            {chosen && <SurfaceImage id={chosen.id} code="01" className="w-28 h-28 object-contain" />}
          </div>
          {/* Images — need a saved product to attach to */}
          <section className="border border-border p-6 space-y-4">
            <div>
              <h2 className="text-sm font-medium tracking-wide text-foreground">{t("admin.images.title")}</h2>
              <p className="text-xs text-muted-foreground">{t("admin.images.hint")}</p>
            </div>
            {isNew || !id ? (
              <p className="text-xs text-muted-foreground">{t("admin.images.createFirst")}</p>
            ) : (
              <ProductImagesEditor productId={id} productName={product?.name ?? values.name} />
            )}
          </section>
        </TabsContent>
        <TabsContent value="spec" className="space-y-3">
          <div className="flex gap-4">
            {shortcut("categories", t("admin.tax.tab.categories"))}
            {shortcut("materials", t("admin.tax.tab.materials"))}
            {shortcut("attachments", t("admin.tax.tab.attachments"))}
            {shortcut("options", t("admin.field.origin"))}
          </div>
          {/* Classification */}
          <Section title={t("admin.editor.section.classification")}>
            <Field label={t("admin.field.category")} hint={t("admin.field.categoryHint")}>
              <Select value={values.category_id} onValueChange={(v) => set("category_id", v)}>
                <SelectTrigger className="rounded-none">
                  <SelectValue placeholder={t("admin.field.selectCategory")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t("admin.field.noCategory")}</SelectItem>
                  {categoryGroups.map((g) => (
                    <SelectGroup key={g.label}>
                      <SelectLabel>{g.label}</SelectLabel>
                      {g.items.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {localizedName(c, language)}
                          {!c.is_active ? archivedSuffix : ""}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field
              label={t("admin.field.material")}
              hint={t(
                selectedMaterial
                  ? selectedMaterial.is_metal
                    ? "admin.field.materialHintMetal"
                    : "admin.field.materialHintNonMetal"
                  : "admin.field.materialHintNone",
              )}
            >
              <Select value={values.material_id} onValueChange={(v) => set("material_id", v)}>
                <SelectTrigger className="rounded-none" data-testid="material-select">
                  <SelectValue placeholder={t("admin.field.selectMaterial")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t("admin.field.noMaterial")}</SelectItem>
                  {materials.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {localizedName(m, language)}
                      {m.is_metal ? t("admin.field.metalSuffix") : ""}
                      {!m.is_active ? archivedSuffix : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label={t("admin.field.attachment")}>
              <Select value={values.attachment_id} onValueChange={(v) => set("attachment_id", v)}>
                <SelectTrigger className="rounded-none">
                  <SelectValue placeholder={t("admin.field.selectAttachment")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t("admin.field.none")}</SelectItem>
                  {attachments.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {localizedName(a, language)}
                      {!a.is_active ? archivedSuffix : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </Section>

          <Section title={l("Product details", "產品資料", "产品资料")}>
            {textField("size_text", l("Size", "尺寸"))}
            {textField("material_content", l("Material content", "物料成分"))}
            <Field label={t("admin.field.origin")}>{optionField("origin", "origin")}</Field>
            <Field label={l("Contains recycled material", "含再生物料")}>
              <select
                className="border p-2 w-full"
                value={values.recycled}
                onChange={(e) => set("recycled", e.target.value)}
              >
                <option value="">{l("Unconfirmed", "未確認", "未确认")}</option>
                <option value="true">{l("Yes", "是")}</option>
                <option value="false">{l("No", "否")}</option>
              </select>
            </Field>
            {values.recycled === "true" && (
              <>
                {textField("recycled_material", l("Recycled material", "再生物料"))}
                {numberField("recycled_percent", l("Recycled content (%)", "再生成分比例（％）"))}
              </>
            )}
          </Section>
        </TabsContent>
        <TabsContent value="sales">
          {shortcut("options", t("admin.field.unit"))}
          {/* Commercial */}
          <Section title={t("admin.editor.section.commercial")}>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              {numberField("moq_qty", t("admin.field.moq"))}
              <Field label={t("admin.field.unit")}>{optionField("moq_unit", "unit")}</Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {numberField("lead_time_min_days", t("admin.field.leadMin"))}
              {numberField("lead_time_max_days", t("admin.field.leadMax"))}
            </div>
            {numberField("sample_time_days", t("admin.field.sampleTime"))}
          </Section>
        </TabsContent>
        <TabsContent value="quality">
          {shortcut("compliance", t("admin.tax.tab.compliance"))}
          {textField("face_style", t("admin.field.faceStyle"))}
          {numberField("hole_count", t("admin.field.holeCount"))}
          <Section title={t("admin.editor.section.technical")}>
            {textField("tensile_strength", t("admin.field.tensile"))}
            {textField("wash_resistance", t("admin.field.wash"))}
            <Field label={t("admin.field.nickel")}>
              <Select
                value={values.nickel_release_compliant}
                onValueChange={(v) => set("nickel_release_compliant", v as FormValues["nickel_release_compliant"])}
              >
                <SelectTrigger className="rounded-none">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unknown">{t("admin.field.nickel.unknown")}</SelectItem>
                  <SelectItem value="yes">{t("admin.field.nickel.yes")}</SelectItem>
                  <SelectItem value="no">{t("admin.field.nickel.no")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label={t("admin.field.compliance")} className="space-y-2 md:col-span-2">
              {standards.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("admin.field.complianceEmpty")}</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {standards.map((s) => {
                    const checked = values.compliance_standard_ids.includes(s.id);
                    return (
                      <label key={s.id} className="flex items-center gap-2 text-sm cursor-pointer">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(next) =>
                            set(
                              "compliance_standard_ids",
                              next
                                ? [...values.compliance_standard_ids, s.id]
                                : values.compliance_standard_ids.filter((x) => x !== s.id),
                            )
                          }
                        />
                        <span className="font-mono text-xs text-muted-foreground w-20">{s.code}</span>
                        <span>{localizedName(s, language)}</span>
                        {!s.is_active && <span className="text-xs text-muted-foreground">{archivedSuffix}</span>}
                      </label>
                    );
                  })}
                </div>
              )}
            </Field>
          </Section>
        </TabsContent>
      </Tabs>
      <Dialog open={preview} onOpenChange={previewOpen}>
        <DialogContent className="flex h-[92vh] w-[96vw] max-w-[1500px] flex-col overflow-hidden p-0">
          <DialogTitle className="flex flex-wrap justify-between gap-2 border-b py-4 pl-6 pr-14 text-sm">
            {l("Private preview · not published","私人預覽 · 未發布","私人预览 · 未发布")}
            {product?.status==="active"&&<a className="underline" href={"/products/"+product.slug} target="_blank" rel="noopener noreferrer">{l("Open published product","查看已發布產品","查看已发布产品")}</a>}
          </DialogTitle>
          <div className="min-h-0 flex-1 overflow-auto" onClickCapture={e=>{
            const anchor=(e.target as HTMLElement).closest("a");
            if(anchor){
              e.preventDefault();e.stopPropagation();
              if(anchor.hash)e.currentTarget.querySelector(anchor.hash)?.scrollIntoView();
            }
          }}>
           <Suspense fallback={<p>…</p>}>
            {preview&&<StorefrontPreview draftProduct={transformProduct({
              ...product,...toPayload(values),id:id||"preview",
              thumbnail_url:product?.thumbnail_url,product_images:previewImages??[],
              material:selectedMaterial,attachment:attachmentsQuery.data?.find(x=>x.id===values.attachment_id),
              product_category_map:[{is_primary:true,product_categories:categoriesQuery.data?.find(x=>x.id===values.category_id)}],
              product_compliance_map:standardsQuery.data?.filter(x=>values.compliance_standard_ids.includes(x.id)).map(compliance_standards=>({compliance_standards}))
            },null)}/>}
           </Suspense>
          </div>
        </DialogContent>
      </Dialog>
      <AlertDialog open={confirmSeedPublish} onOpenChange={setConfirmSeedPublish}>
        <AlertDialogContent data-testid="seed-publish-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("admin.editor.seedPublishTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("admin.editor.seedPublishBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("admin.common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmSeedPublish(false);
                publishNow();
              }}
            >
              {t("admin.editor.seedPublishConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}
