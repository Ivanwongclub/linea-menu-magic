import {useQuery} from "@tanstack/react-query";
import { lazy, Suspense, useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useParams, Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/features/auth/AuthProvider';
import { useI18n } from '@/features/i18n/I18nProvider';
import { localizedName, localizedDescription } from '@/features/admin/lib/localize';
import { resolveProductMaterials } from '@/features/products/utils/productMaterial';
import { buildSpecRows, formatLeadTime, formatMoq } from '@/features/products/utils/productSpecs';
import { supabase } from '@/integrations/supabase/client';
import {
  FileDown, Box, Send, Palette, BookmarkPlus, Download,
  ShieldCheck, ArrowRight, Layers, ClipboardList,
  Package, Cpu, Globe, ChevronRight,
} from 'lucide-react';
import PageBreadcrumb from '@/components/ui/PageBreadcrumb';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Badge } from '@/components/ui/badge';
import ProductCard from '@/components/products/ProductCard';
import ProductGallery from '@/components/product/ProductGallery';
import SizeSelector from '@/components/product/SizeSelector';
import ProductColourFinish from '@/components/product/ProductColourFinish';
import { ProductPreviewControls } from '@/components/product/ProductPreviewControls';
import { PREVIEW_FINISHES, useProductPreview } from '@/components/product/useProductPreview';
import { ThreeDBadge } from '@/components/products/ThreeDBadge';
import { canPreview3D, editorUrlForProduct, is3DReady } from '@/features/products/utils/model3d';
import { useProduct } from '@/features/products/hooks/useProduct';
import { useProducts } from '@/features/products/hooks/useProducts';
import { getProductImageUrl } from '@/lib/productImage';
import type { Product, ProductImage } from '@/features/products/types';

const ProductModelStage = lazy(() => import('@/components/product/ProductModelStage'));

/* ─── Section nav items ─────────────────────────────── */

const SECTION_IDS = {
  overview: 'pdp-overview',
  specs: 'pdp-specs',
  applications: 'pdp-applications',
  downloads: 'pdp-downloads',
  related: 'pdp-related',
} as const;

/* ─── Compact spec tile ──────────────────────────────── */

function SpecTile({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="py-2">
      <p className="text-[10px] text-muted-foreground uppercase tracking-[0.1em] mb-0.5">{label}</p>
      <p className="text-[13px] font-medium text-foreground leading-snug">{value}</p>
    </div>
  );
}

/* ─── Section heading ────────────────────────────────── */

function SectionHeading({ id, title, icon: Icon }: { id: string; title: string; icon: React.ElementType }) {
  return (
    <div id={id} className="pt-2 mb-6 scroll-mt-24">
      <div className="w-8 h-8 bg-foreground flex items-center justify-center mb-3">
        <Icon className="h-4 w-4 text-background" />
      </div>
      <h2 className="text-sm font-bold uppercase tracking-[0.1em] text-foreground">{title}</h2>
    </div>
  );
}

/* ─── Section nav bar ────────────────────────────────── */

function SectionNav({ sections, embedded }: { embedded?:boolean; sections: { id: string; label: string }[] }) {
  const [active, setActive] = useState(0);
  const scrollTo = (id: string, idx: number) => {
    setActive(idx);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <nav className={`border-y border-border bg-background sticky z-20 ${embedded?"top-0":"top-[72px]"}`}>
      <div className="section-inner">
        <div className="flex gap-1 overflow-x-auto scrollbar-hide py-2">
          {sections.map((s, i) => (
            <button
              key={s.id}
              onClick={() => scrollTo(s.id, i)}
              className={`px-4 py-2 text-[11px] font-bold uppercase tracking-[0.12em] whitespace-nowrap transition-all duration-200
                ${i === active
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:text-foreground hover:bg-secondary'
                }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
    </nav>
  );
}

/* ─── Related products ───────────────────────────────── */

function RelatedProducts({ product }: { product: Product }) {
  const { t,language } = useI18n();
  const categorySlug = product.primary_category?.slug ?? product.categories?.[0]?.slug;
  const { products } = useProducts({ categories: categorySlug ? [categorySlug] : undefined });
  const related = useMemo(() => {
    const score = (item:Product) =>
      (product.material_content && product.material_content === item.material_content ? 3 : 0) +
      (product.materials?.some(m => item.materials?.some(n => n.id === m.id)) ? 2 : 0) +
      (product.size_text && product.size_text === item.size_text ? 1 : 0);
    return products.filter(p => p.id !== product.id && (p.primary_category?.slug === categorySlug || p.categories?.some(c => c.slug === categorySlug)))
      .sort((a,b) => score(b) - score(a)).slice(0,6);
  }, [products, product, categorySlug]);
  if (!related.length) return null;

  return (
    <section id={SECTION_IDS.related} className="scroll-mt-24 py-6 md:py-16 bg-secondary/30">
      <div className="section-inner">
        <div className="flex items-end justify-between mb-3 md:mb-8 gap-4">
            <div>
              <div className="w-8 h-8 bg-foreground hidden md:flex items-center justify-center mb-3">
                <Layers className="h-4 w-4 text-background" />
              </div>
              <h2 className="text-sm font-bold uppercase tracking-[0.1em] text-foreground">{t('product.section.related')}</h2>
              {product.primary_category && <p className="mt-2 text-sm text-muted-foreground">{localizedName(product.primary_category,language)}</p>}
            </div>
          {categorySlug && (
            <Link
              to={`/products?category=${categorySlug}`}
              className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors"
            >
              {language==="en"?"View all":language==="zh-Hant"?"查看全部":"查看全部"} <ChevronRight className="h-3 w-3" />
            </Link>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {related.map((p) => (
            <Link key={p.id} to={`/products/${p.slug}`}>
              <ProductCard product={p} viewMode="grid" />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ─── Loading skeleton ───────────────────────────────── */

function DetailSkeleton() {
  return (
    <div className="section-inner py-16">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
        <Skeleton className="aspect-[4/5]" />
        <div className="space-y-6">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-px w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   MAIN PAGE
   ═══════════════════════════════════════════════════════ */

export default function ProductDetail({draftProduct}:{draftProduct?:import("@/features/products/types").Product}={}) {
  const { slug } = useParams<{ slug: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { session, primaryBrand } = useAuth();
  const { t, language } = useI18n();
  const isStudioContext = location.pathname.startsWith('/designer-studio');
  const { product:published, loading, error } = useProduct(draftProduct?'':slug ?? '');
  const {data:options}=useQuery({
    queryKey:["product-option-labels"],enabled:language!=="en",staleTime:300000,
    queryFn:async()=>{
      const {data,error}=await supabase.from("catalogue_options").select("kind,name,name_zh_hant,name_zh_hans");
      if(error)throw error;
      return data;
    }
  });
  const base=draftProduct??published;
  const product=useMemo(()=>{
    if(!base||language==="en")return base;
    function translate(kind:string,value?:string|null){
      const match=options?.find(o=>o.kind===kind&&o.name===value);
      return match?localizedName(match,language):value;
    }
    const mat=resolveProductMaterials(base).find(m=>m.name.toLowerCase()===base.material_content?.trim().toLowerCase());
    return {...base,origin:translate("origin",base.origin)??undefined,moq_unit:translate("unit",base.moq_unit)??undefined,
      material_content:mat?localizedName(mat,language):base.material_content};
  },[base,language,options]);
  const [media, setMedia] = useState<{ path: string; model: boolean }>();
  const [mobileCustomExpanded, setMobileCustomExpanded] = useState(false);
  const galleryRef = useRef<HTMLDivElement>(null);
  const hasModel = canPreview3D(product);
  const show3D = hasModel && (media?.path === location.pathname ? media.model : isStudioContext);
  const preview = useProductPreview(hasModel ? slug ?? null : null, product?.model_url ?? null, product?.model_storage_path);
  const showModel = () => setMedia({ path: location.pathname, model: true });
  useEffect(() => setMobileCustomExpanded(false), [slug]);
  const onMobileCustomExpandedChange = useCallback((open: boolean) => {
    const wasOpen = mobileCustomExpanded;
    setMobileCustomExpanded(open);
    if (wasOpen && !open) requestAnimationFrame(() => galleryRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  }, [mobileCustomExpanded]);
  const openModel = () => {
    showModel();
    galleryRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  const [sizeId, setSizeId] = useState<string | null>(null);
  // `name` is the English base; the zh columns carry the translations.
  const displayName = product ? localizedName(product, language) : '';

  const galleryImages = useMemo<ProductImage[]>(
    () => !product?.images?.length && product?.thumbnail_url
      ? [{id: product.id, url: product.thumbnail_url, sort_order: 0, is_primary: true}]
      : [...(product?.images ?? [])].sort((a, b) => Number(b.is_primary)-Number(a.is_primary)||a.sort_order-b.sort_order),
    [product],
  );

  const addToLibrary = useCallback(async () => {
    if (draftProduct || !product) return;
    if (!session || !primaryBrand) {
      const next = encodeURIComponent(`${location.pathname}?intent=add-library`);
      navigate(`/designer-studio/login?next=${next}`);
      return;
    }
    const { data: existing } = await supabase
      .from('user_library_items')
      .select('id')
      .eq('team_id', primaryBrand.id)
      .eq('product_id', product.id)
      .maybeSingle();
    if (existing) {
      toast.info(t('product.toast.alreadyInLibrary'));
      return;
    }
    const { error: insertError } = await supabase
      .from('user_library_items')
      .insert({ team_id: primaryBrand.id, product_id: product.id });
    if (insertError) {
      toast.error(t('product.toast.couldNotAdd'));
      return;
    }
    toast.success(t('product.toast.added', { name: localizedName(product, language) }));
  }, [product, session, primaryBrand, navigate, location.pathname, t, language]);

  // Complete a pending add-library intent after login
  useEffect(() => {
    if (draftProduct || searchParams.get('intent') !== 'add-library') return;
    if (!product || !session || !primaryBrand) return;
    addToLibrary();
    const params = new URLSearchParams(searchParams);
    params.delete('intent');
    setSearchParams(params, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id, session, primaryBrand]);

  if (loading) {
    return (
      <DetailSkeleton />
    );
  }

  if (error || !product) {
    return (
      <div className="section-inner py-24 text-center">
        <h1 className="text-xl font-semibold mb-2">{t('product.notFound.title')}</h1>
        <p className="text-sm text-muted-foreground mb-6">{t('product.notFound.body')}</p>
        <Button variant="outline" asChild>
          <Link to={isStudioContext ? '/designer-studio/trim-library' : '/products'}>
            {t('product.notFound.back', {
              place: isStudioContext ? t('header.nav.designerStudio') : t('product.breadcrumb.trimLibrary'),
            })}
          </Link>
        </Button>
      </div>
    );
  }

  /* ── data extraction — the typed columns, nothing else ──
     The JSON `specifications` / `production` blobs are no longer read.
     Their contents were exported to reports/M5-legacy-spec-blobs.csv
     before item 3; re-entering them through the CMS is a content task. */
  const tags = product.tags ?? [];
  const primaryCat = product.primary_category ?? product.categories?.[0];

  const materials = resolveProductMaterials(product);
  const materialNames = materials.length ? materials.map((m) => localizedName(m, language)).join(', ') : null;
  const attachmentName = product.attachment ? localizedName(product.attachment, language) : null;
  const moq = formatMoq(product);
  const leadTime = formatLeadTime(product, t);

  const specRows = buildSpecRows(product, language, t);
  const standards = product.compliance_standards ?? [];
  const certs = product.certifications ?? [];
  const hasCompliance = standards.length > 0 || certs.length > 0;
  const industries = product.industries ?? [];

  const description = localizedDescription(product, language) || product.description_en || null;
  const isCustomizable = product.is_customizable;

  // Derived, not stored in an effect: the chosen size, else the default the
  // CMS flagged, else the first. Weight and thickness follow this variant.
  const sizeVariants = product.size_variants ?? [];
  const selectedSize =
    sizeVariants.find((v) => v.id === sizeId) ??
    sizeVariants.find((v) => v.is_default) ??
    sizeVariants[0] ??
    null;

  const libraryHref = isStudioContext ? '/designer-studio/trim-library' : '/products';
  const libraryLabel = isStudioContext ? t('header.nav.designerStudio') : t('product.breadcrumb.trimLibrary');

  const breadcrumbSegments = [
    { label: t('footer.nav.home'), href: '/' },
    { label: libraryLabel, href: libraryHref },
    ...(primaryCat ? [{ label: localizedName(primaryCat,language), href: `${libraryHref}${isStudioContext ? '' : `?category=${primaryCat.slug}`}` }] : []),
    { label: displayName },
  ];

  const hasDownloads = !!product.model_url;
  const ready3D = is3DReady(product);

  const navSections = [
    { id: SECTION_IDS.overview, label: t('product.nav.overview') },
    ...(specRows.length > 0 || hasCompliance ? [{ id: SECTION_IDS.specs, label: t('product.nav.specifications') }] : []),
    ...(industries.length > 0 ? [{ id: SECTION_IDS.applications, label: t('product.nav.applications') }] : []),
    ...(hasDownloads ? [{ id: SECTION_IDS.downloads, label: t('product.nav.downloads') }] : []),
    { id: SECTION_IDS.related, label: t('product.nav.related') },
  ];

  return (
    <>
        <PageBreadcrumb segments={breadcrumbSegments} />

        {/* ════════════════════════════════════════════════
            HERO — Above the fold (compact & balanced)
           ════════════════════════════════════════════════ */}
        <section className="section-inner py-3 lg:py-12">
          <div className="grid grid-cols-1 lg:grid-cols-[1.06fr_1fr] gap-8 lg:gap-16 items-start">

            {/* LEFT — Media */}
            <div ref={galleryRef} className="min-w-0 scroll-mt-24">
            <ProductGallery key={product.id}
              images={galleryImages}
              productName={displayName}
              itemCode={product.item_code}
              categoryName={primaryCat?localizedName(primaryCat,language):undefined}
              has3D={hasModel}
              onOpen3D={showModel}
              onOpenPhoto={() => setMedia({ path: location.pathname, model: false })}
              modelPreview={show3D && preview.url ? (
                <div className={`space-y-3 ${mobileCustomExpanded ? "min-h-[calc(100dvh_-_var(--site-header-height)_+_14rem)]" : ""} lg:contents`}>
                  <Suspense fallback={<Skeleton className="aspect-square" />}>
                    <ProductModelStage compactMobile url={preview.url} finish={preview.finish} hex={preview.custom?.hex ?? preview.selectedColour?.hex}
                      roughness={preview.surface ? PREVIEW_FINISHES[preview.surface] : null} />
                  </Suspense>
                  <ProductPreviewControls preview={preview} placement="mobile" onCustomExpandedChange={onMobileCustomExpandedChange} />
                </div>
              ) : undefined}
            />
            </div>

            {/* RIGHT — Compact decision panel */}
            <div className="flex flex-col">

              {/* Identity */}
              <div className="mb-4">
                <div className="flex items-center gap-2 mb-2">
                  {primaryCat && (
                    <Link
                      to={`/products?category=${primaryCat.slug}`}
                      className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {localizedName(primaryCat,language)}
                    </Link>
                  )}
                  {product.item_code && (
                    <>
                      <span className="text-muted-foreground/40">·</span>
                      <span className="text-[11px] font-mono text-muted-foreground">{product.item_code}</span>
                    </>
                  )}
                  {ready3D && <ThreeDBadge />}
                </div>
                <h1 className="text-3xl lg:text-4xl font-medium tracking-tight text-foreground leading-tight mb-3">
                  {displayName}
                </h1>
                <div className="flex items-center gap-2 flex-wrap">
                  {tags.map((t) => (
                    <Badge key={t.id} variant="default" className="text-[10px] uppercase tracking-[0.06em]">
                      {t.name}
                    </Badge>
                  ))}
                  {isCustomizable && (
                    <Badge variant="secondary" className="text-[10px] uppercase tracking-[0.06em] gap-1">
                      <Palette className="h-3 w-3" /> {t('product.badge.customizable')}
                    </Badge>
                  )}
                </div>
              </div>

              {/* Brief description */}
              {description && (
                <div className="mb-5 text-sm">
                  <p className="text-foreground/75 text-base leading-relaxed break-words line-clamp-4">{description.split(/\n\s*\n/)[0]}</p>
                  <a href={`#${SECTION_IDS.overview}`} className="mt-2 inline-flex border-b border-teal-800 pb-0.5 text-xs font-medium text-teal-800">
                    {language === "en" ? "Full description" : language === "zh-Hant" ? "完整產品描述" : "完整产品描述"}
                  </a>
                </div>
              )}

              {show3D && preview.url && <ProductPreviewControls preview={preview} placement="desktop" />}

              {/* Compact key specs — 2-column grid tiles */}
              {/* Above-fold scan. Size and finish are omitted: they get their
                  own controls in items 5 and 6, where a value belongs to a
                  chosen variant rather than to the product. */}
              <div className="grid grid-cols-2 gap-x-6 gap-y-0 border-t border-border/50 mb-4">
                {product.size_text && <SpecTile label={language==="en"?"Size":"尺寸"} value={product.size_text}/>}
                <SpecTile label={t('product.spec.material')} value={materialNames||product.material_content} />
                <SpecTile label={t('product.spec.attachment')} value={attachmentName} />
                <SpecTile label={t('product.spec.moq')} value={moq} />
                <SpecTile label={t('product.spec.leadTime')} value={leadTime} />
              </div>

              {/* Compliance inline */}
              {certs.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap mb-5 pb-4 border-b border-border/50">
                  <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  {certs.map((c) => (
                    <Tooltip key={c.id}>
                      <TooltipTrigger asChild>
                        <span className="text-[10px] font-medium uppercase tracking-[0.06em] text-muted-foreground border border-border px-2 py-0.5 cursor-default hover:text-foreground hover:border-foreground transition-colors">
                          {c.abbreviation || c.name}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent><p className="text-xs">{c.name}</p></TooltipContent>
                    </Tooltip>
                  ))}
                </div>
              )}

              <SizeSelector variants={sizeVariants} selected={selectedSize} onSelect={setSizeId} />

              {!(show3D && preview.url) && <ProductColourFinish product={product} />}

              {/* CTAs */}
              <div className="space-y-3 mt-auto max-sm:pb-20">
                <Button
                  variant="default"
                  size="lg"
                  data-mobile-bar="" className="w-full gap-2 h-12 text-sm font-semibold tracking-wide max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-30 max-sm:h-[calc(48px+env(safe-area-inset-bottom))] max-sm:pb-[env(safe-area-inset-bottom)]"
                  asChild
                >
                  <Link to={`/contact?product=${encodeURIComponent(product.slug)}`}>
                    <Send className="h-4 w-4" />
                    {t('product.cta.requestQuote')}
                  </Link>
                </Button>

                {/* 5b R1: the editor entry is offered only where it will open. */}
                {ready3D && (
                  <Button variant="outline" size="lg" className="w-full gap-2 h-11 text-sm" asChild data-testid="product-design-3d">
                    <Link to={product.artwork_key?"/designer-studio/editor/new?artwork="+product.artwork_key:editorUrlForProduct(product.slug)}>
                      <Palette className="h-4 w-4" />
                      {t('product.cta.designIn3D')}
                    </Link>
                  </Button>
                )}

                <div className="grid gap-2 grid-cols-2">
                  <Button variant="ghost" size="sm" className="gap-1.5 text-[11px] h-9" disabled={!!draftProduct} onClick={addToLibrary}>
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    {t('product.cta.addToLibrary')}
                  </Button>
                  {hasModel ? (
                    <Button variant="ghost" size="sm" className="gap-1.5 text-[11px] h-9" onClick={openModel}>
                      <Box className="h-3.5 w-3.5" />
                      {t('product.cta.view3D')}
                    </Button>
                  ) : (
                    <Button variant="ghost" size="sm" className="gap-1.5 text-[11px] h-9" asChild>
                      <Link to={`/contact?product=${encodeURIComponent(product.slug)}`}>
                        <Send className="h-3.5 w-3.5" />
                        {t('product.cta.enquire')}
                      </Link>
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ════════════════════════════════════════════════
            SECTION NAVIGATION
           ════════════════════════════════════════════════ */}
        <SectionNav embedded={!!draftProduct} sections={draftProduct?navSections.filter(s=>s.id!==SECTION_IDS.related):navSections} />

        {/* ════════════════════════════════════════════════
            BELOW THE FOLD — Detailed sections
           ════════════════════════════════════════════════ */}
        <div className="section-inner py-12 lg:py-16">

          {/* ── Overview ── */}
          <section id={SECTION_IDS.overview} className="scroll-mt-24 mb-16">
            <SectionHeading id="" title={t('product.section.overview')} icon={ClipboardList} />
            <div className="grid gap-8 md:grid-cols-[1.3fr_1fr] md:gap-16">
              <div className="min-w-0">
                <h3 className="mb-4 text-2xl font-light tracking-tight">{localizedName(product,language)}</h3>
                {description?.split(/\n\s*\n/).map((paragraph,i)=>{
                  const [title,...body]=paragraph.split(/\r?\n/);
                  const heading=body.length>0 && title.length<=48 && !/[.。!?！？]$/.test(title);
                  return <div key={i} className="mb-6 max-w-prose break-words">
                    {heading&&<h4 className="mb-2 font-medium text-teal-900">{title}</h4>}
                    <p className="whitespace-pre-line text-base leading-7 text-foreground/80">{heading?body.join("\n"):paragraph}</p>
                  </div>;
                })}
              </div>
              <dl className="self-start rounded-sm border-t-2 border-teal-900 bg-stone-50 px-6 py-3 text-sm">
                {[
                  [t('product.spec.itemCode'),product.item_code],
                  [language==="en"?"Size":"尺寸",product.size_text],
                  [t('product.spec.material'),materialNames],
                  [language==="en"?"Material content":"物料成分",product.material_content],
                  [language==="en"?"Origin":language==="zh-Hant"?"原產地":"原产地",product.origin],
                  [language==="en"?"Recycled content":"含再生材料",product.recycled==null?null:product.recycled?[language==="en"?"Yes":"是",product.recycled_material,product.recycled_percent!=null?product.recycled_percent+"%":null].filter(Boolean).join(" · "):language==="en"?"No":"否"],
                  [t('product.spec.moq'),moq],[t('product.spec.leadTime'),leadTime]
                ].map(([label,value])=>value?<div key={label} className="flex justify-between gap-3 border-b border-stone-200 py-3 last:border-0">
                  <dt className="text-muted-foreground">{label}</dt><dd className="max-w-[60%] break-words text-right font-medium">{value}</dd>
                </div>:null)}
              </dl>
            </div>
          </section>

          {/* ── Technical Specifications ── */}
          {(specRows.length > 0 || hasCompliance) && (
            <section id={SECTION_IDS.specs} className="scroll-mt-24 mb-16">
              <SectionHeading id="" title={t('product.section.specifications')} icon={Cpu} />
              {specRows.length > 0 && (
                <dl data-testid="spec-table" className="border-2 border-foreground grid grid-cols-1 sm:grid-cols-2">
                  {specRows.map((row, idx) => (
                    <div
                      key={row.key}
                      data-testid={`spec-row-${row.key}`}
                      className={`flex justify-between items-baseline gap-4 px-4 py-3.5 ${
                        idx < specRows.length - (specRows.length % 2 === 0 ? 2 : 1) ? 'border-b border-foreground/15' : ''
                      } ${idx % 2 === 0 && specRows.length > 1 ? 'sm:border-r sm:border-foreground/15' : ''}`}
                    >
                      <dt className="text-[11px] text-foreground/60 font-medium uppercase tracking-[0.08em]">{row.label}</dt>
                      <dd className="text-[13px] font-medium text-foreground text-right">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              )}

              {/* Two systems, labelled apart: M1 compliance standards, and the
                  older certifications six products still carry (ruling 3). */}
              {hasCompliance && (
                <div className={`space-y-3 ${specRows.length > 0 ? 'mt-6' : ''}`}>
                  {standards.length > 0 && (
                    <div className="flex items-start gap-3 flex-wrap">
                      <span className="text-[11px] uppercase tracking-[0.08em] text-muted-foreground pt-1 shrink-0">
                        {t('product.spec.standards')}
                      </span>
                      <div data-testid="spec-standards" className="flex gap-2 flex-wrap">
                        {standards.map((std) => (
                          <Badge key={std.id} variant="outline" className="text-[10px] uppercase tracking-[0.06em]">
                            {localizedName(std, language)}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                  {certs.length > 0 && (
                    <div className="flex items-start gap-3 flex-wrap">
                      <span className="text-[11px] uppercase tracking-[0.08em] text-muted-foreground pt-1 shrink-0">
                        {t('product.spec.certifications')}
                      </span>
                      <div data-testid="spec-certifications" className="flex gap-2 flex-wrap">
                        {certs.map((c) => (
                          <Tooltip key={c.id}>
                            <TooltipTrigger asChild>
                              <span className="text-[10px] font-medium uppercase tracking-[0.06em] text-muted-foreground border border-border px-2 py-1 cursor-default hover:text-foreground hover:border-foreground transition-colors">
                                {c.abbreviation || c.name}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent><p className="text-xs">{c.name}</p></TooltipContent>
                          </Tooltip>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* ── Applications & Segments ── */}
          {industries.length > 0 && (
            <section id={SECTION_IDS.applications} className="scroll-mt-24 mb-16">
              <SectionHeading id="" title={t('product.section.applications')} icon={Layers} />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {industries.map((ind) => (
                  <Link
                    key={ind.id}
                    to={`/products?segment=${ind.slug}`}
                    className="group flex items-center justify-between border border-border p-4 hover:border-foreground hover:bg-secondary/30 transition-all duration-200"
                  >
                    <span className="text-sm font-medium text-foreground">{ind.name}</span>
                    <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* ── Downloads & Resources ── */}
          {hasDownloads && (
            <section id={SECTION_IDS.downloads} className="scroll-mt-24 mb-16">
              <SectionHeading id="" title={t('product.section.downloads')} icon={Download} />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <button className="border border-border p-5 text-left hover:border-foreground hover:bg-secondary/30 transition-all duration-200 group">
                  <FileDown className="h-5 w-5 text-muted-foreground group-hover:text-foreground mb-3 transition-colors" />
                  <p className="text-sm font-medium text-foreground">{t('product.downloads.specSheet')}</p>
                  <p className="text-xs text-muted-foreground mt-1">{t('product.downloads.specSheetHint')}</p>
                </button>
                {product.model_url && (
                  <button
                    onClick={openModel}
                    className="border border-border p-5 text-left hover:border-foreground hover:bg-secondary/30 transition-all duration-200 group"
                  >
                    <Box className="h-5 w-5 text-muted-foreground group-hover:text-foreground mb-3 transition-colors" />
                    <p className="text-sm font-medium text-foreground">{t('product.downloads.model3d')}</p>
                    <p className="text-xs text-muted-foreground mt-1">{t('product.downloads.model3dHint')}</p>
                  </button>
                )}
              </div>
            </section>
          )}
        </div>

        {/* ── Related Trims ── */}
        {!draftProduct&&<RelatedProducts product={product} />}
    </>
  );
}
