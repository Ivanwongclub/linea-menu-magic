import { Shortlist, useShortlist } from "@/components/products/Shortlist";
import { Heart, Search } from "lucide-react";
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { SlidersHorizontal, X, LayoutGrid, List, PackageOpen } from 'lucide-react';
import PageBreadcrumb from '@/components/ui/PageBreadcrumb';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import ProductsSidebar from '@/components/products/ProductsSidebar';
import ProductCard from '@/components/products/ProductCard';
import type { ViewMode } from '@/components/products/ProductCard';
import type { Product, ProductFilters } from '@/features/products/types';
import { useProducts } from '@/features/products/hooks/useProducts';
import { useProductTaxonomy } from '@/features/products/hooks/useProductTaxonomy';
import { useCatalogueTaxonomy } from '@/features/products/hooks/useCatalogueTaxonomy';
import { useProductFinishFacets } from '@/features/products/hooks/useProductFinishFacets';
import { FINISH_AXES, type FinishAxisKey } from '@/features/admin/hooks/useFinishes';
import { useI18n } from '@/features/i18n/I18nProvider';
import { localizedName } from '@/features/admin/lib/localize';
import { useProductFiltersFromURL } from '@/features/products/hooks/useProductFiltersFromURL';

// ─── Curated Browse Data (seeded, CMS-ready) ────────────

const FEATURED_OPTIONS = [
  { value: 'all', label: 'All Products' },
  { value: 'new-arrivals', label: 'New Arrivals' },
  { value: 'best-sellers', label: 'Best Sellers' },
  { value: 'sustainable-picks', label: 'Sustainable Picks' },
  { value: 'logo-ready', label: 'Logo-Ready' },
];

const DEFAULT_PAGE_SIZE = 24;
const FEATURED_MODE_FETCH_SIZE = 200;

// ─── Featured filtering logic (temporary front-end mapping) ─
function matchesFeatured(product: Product, featured: string): boolean {
  switch (featured) {
    case 'all':
      return true;
    case 'new-arrivals':
      return product.tags?.some((t) => t.slug === 'new-item') ?? false;
    case 'best-sellers':
      return product.tags?.some((t) => t.slug === 'best-seller') ?? false;
    case 'sustainable-picks':
      return product.materials?.some((m) => m.is_sustainable) ?? false;
    case 'logo-ready':
      return product.is_customizable === true;
    default:
      return true;
  }
}

// ─── Page ───────────────────────────────────────────────

export default function Products() {
  const list = useShortlist();
  const [searchOpen, openSearch] = useState(false);
  const taxonomy = useProductTaxonomy();
  const catalogue = useCatalogueTaxonomy();
  const { t, language } = useI18n();
  const { filters, setFilters, clearFilters } = useProductFiltersFromURL();
  const finishFacets = useProductFinishFacets(filters, setFilters, language);
  const activeFeatured = filters.featured ?? 'all';
  const isAllProductsMode = activeFeatured === 'all';
  const currentPage = Math.max(1, filters.page ?? 1);
  const queryPage = isAllProductsMode ? currentPage : 1;
  const queryPageSize = isAllProductsMode ? DEFAULT_PAGE_SIZE : FEATURED_MODE_FETCH_SIZE;

  const {
    products: allProducts,
    loading,
    totalCount: queriedTotalCount,
  } = useProducts({
    ...filters,
    finishIds: finishFacets.finishIds,
    page: queryPage,
    pageSize: queryPageSize,
  });
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const copy = (en:string, tw:string, cn:string) => language === 'en' ? en : language === 'zh-Hant' ? tw : cn;
  const categories = catalogue.familiesWithProducts.flatMap(f => f.categories);
  const searchLabel = copy('Name, code or description','搜尋名稱、編號或描述','搜索名称、编号或描述');

  const setActiveFeatured = (value: string) => {
    setFilters({ featured: value === 'all' ? undefined : value });
  };

  // Apply featured filtering on top of backend/sidebar results
  const products = useMemo(() => {
    let result = allProducts;
    if (activeFeatured !== 'all') {
      result = result.filter((p) => matchesFeatured(p, activeFeatured));
    }
    return result;
  }, [allProducts, activeFeatured]);

  const totalCount = isAllProductsMode ? queriedTotalCount : products.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / DEFAULT_PAGE_SIZE));

  // Collect all active filter/browse labels for chip display
  const activeChips = useMemo(() => {
    const chips: { key: string; filterKey: string; label: string; value: string }[] = [];

    // Browse controls as chips
    if (activeFeatured !== 'all') {
      const opt = FEATURED_OPTIONS.find((o) => o.value === activeFeatured);
      chips.push({
        key: `featured-${activeFeatured}`,
        filterKey: 'featured',
        label: opt?.label ?? activeFeatured,
        value: activeFeatured,
      });
    }

    // Sidebar filters as chips
    if (filters.family) {
      const fam = catalogue.familyBySlug(filters.family);
      chips.push({
        key: `fam-${filters.family}`,
        filterKey: 'family',
        label: fam ? localizedName(fam, language) : filters.family,
        value: filters.family,
      });
    }

    filters.categories?.forEach((slug) => {
      const cat = catalogue.categoryBySlug(slug);
      chips.push({
        key: `cat-${slug}`,
        filterKey: 'categories',
        label: cat ? localizedName(cat, language) : slug,
        value: slug,
      });
    });

    filters.segments?.forEach((slug) => {
      chips.push({
        key: `seg-${slug}`,
        filterKey: 'segments',
        label: t(`catalogue.segment.${slug}`),
        value: slug,
      });
    });

    filters.tags?.forEach((slug) => {
      const tag = taxonomy.tags.find((t) => t.slug === slug);
      chips.push({
        key: `tag-${slug}`,
        filterKey: 'tags',
        label: tag?.name ?? slug,
        value: slug,
      });
    });

    filters.materials?.forEach((slug) => {
      const mat = taxonomy.materials.find((m) => m.slug === slug);
      chips.push({
        key: `mat-${slug}`,
        filterKey: 'materials',
        label: mat?.name ?? slug,
        value: slug,
      });
    });

    filters.industries?.forEach((slug) => {
      const ind = taxonomy.industries.find((i) => i.slug === slug);
      chips.push({
        key: `ind-${slug}`,
        filterKey: 'industries',
        label: ind?.name ?? slug,
        value: slug,
      });
    });

    filters.certifications?.forEach((abbr) => {
      const cert = taxonomy.certifications.find(
        (c) => c.abbreviation.toLowerCase() === abbr
      );
      chips.push({
        key: `cert-${abbr}`,
        filterKey: 'certifications',
        label: cert?.abbreviation ?? abbr,
        value: abbr,
      });
    });

    FINISH_AXES.forEach((axis) => {
      (filters.finishes?.[axis.key] ?? []).forEach((code) => {
        chips.push({
          key: `finish-${axis.key}-${code}`,
          filterKey: 'finishes',
          label: `${t(`admin.axis.${axis.key}`)}: ${finishFacets.labelFor(axis.key, code)}`,
          value: `${axis.key}:${code}`,
        });
      });
    });

    if (filters.search) {
      chips.push({
        key: 'search',
        filterKey: 'search',
        label: `"${filters.search}"`,
        value: filters.search,
      });
    }

    return chips;
  }, [filters, taxonomy, catalogue, finishFacets, language, t, activeFeatured]);

  const activeFilterCount = activeChips.length;

  const removeChip = (chip: (typeof activeChips)[0]) => {
    if (chip.filterKey === 'featured') {
      setActiveFeatured('all');
      return;
    }
    if (chip.filterKey === 'search' || chip.filterKey === 'family') {
      setFilters({ [chip.filterKey]: undefined });
      return;
    }
    if (chip.filterKey === 'finishes') {
      const [axis, code] = chip.value.split(':');
      finishFacets.toggleByCode(axis as FinishAxisKey, code);
      return;
    }
    const key = chip.filterKey as keyof typeof filters;
    const current = (filters[key] as string[] | undefined) ?? [];
    const next = current.filter((v) => v !== chip.value);
    setFilters({ [key]: next.length > 0 ? next : undefined });
  };

  const sidebarProps = {
    filters,
    setFilters,
    taxonomy,
    productCount: totalCount,
    finishFacets,
  };

  return (
    <>
        {/* Breadcrumb */}
        <PageBreadcrumb
          segments={[
            { label: copy('Home','首頁','首页'), href: '/' },
            { label: copy('Products','產品','产品') },
          ]}
        />




        <section className="max-w-7xl mx-auto px-4 lg:px-8 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <button className="sm:hidden h-10 px-2 border" aria-label={searchLabel} aria-expanded={searchOpen}
              onClick={()=>{openSearch(v=>!v); if(!searchOpen)requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('input[name="term"]')?.focus())}}><Search size={18}/></button>
              {/* Mobile filter trigger */}
              <div className="lg:hidden">
                <Sheet>
                  <SheetTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-10 border-border text-xs gap-1 px-2"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      {copy('Filters','篩選','筛选')}
                      {activeFilterCount > 0 && (
                        <span className="ml-1 bg-foreground text-background text-[10px] h-4 w-4 rounded-full inline-flex items-center justify-center">
                          {activeFilterCount}
                        </span>
                      )}
                    </Button>
                  </SheetTrigger>
                  <SheetContent side="bottom" className="max-h-[80dvh] rounded-t-xl bg-background p-0 flex flex-col">
                    <SheetTitle className="sr-only">{copy('Filters','篩選','筛选')}</SheetTitle>
                    <div className="flex-1 overflow-y-auto overscroll-contain p-6 pb-24">
                      <ProductsSidebar {...sidebarProps} />
                    </div>
                  </SheetContent>
                </Sheet>
              </div>

            <span className="ml-auto sm:hidden text-xs">{totalCount} {copy("products","款產品","款产品")}</span>
            <div className="sm:ml-auto order-2"><Shortlist list={list}/></div>
          <form onKeyDown={e=>{if(e.key==="Escape")openSearch(false)}} role="search" className={(searchOpen?"flex":"hidden")+" order-3 basis-full sm:order-1 sm:basis-0 sm:flex sm:flex-1 border border-foreground/30 focus-within:border-foreground"}
            onSubmit={event => {
              event.preventDefault();
              const term = String(new FormData(event.currentTarget).get('term')).trim();
              setFilters({ search: term || undefined }); openSearch(false);
            }}>
            <input type="search" name="term" maxLength={120} key={filters.search} defaultValue={filters.search}
              placeholder={searchLabel} aria-label={searchLabel} className="min-w-0 flex-1 bg-transparent px-2 text-sm"
              onChange={event => { if (!event.target.value && filters.search) setFilters({ search: undefined }); }} />
            <button className="bg-foreground text-background px-4 py-3 text-sm">{copy('Search','搜尋','搜索')}</button>
          </form>
          </div>
          <div className="flex gap-2 mt-2 overflow-x-auto whitespace-nowrap pb-1 lg:flex-wrap">
            {[null,...categories].map(cat => (
              <button key={cat?.slug ?? 'all'} aria-pressed={cat ? filters.categories?.includes(cat.slug) ?? false : !filters.categories?.length && !filters.family}
                className="border rounded-full px-3 py-2 text-xs hover:border-foreground aria-pressed:bg-foreground aria-pressed:text-background"
                onClick={() => setFilters({family:undefined,categories:cat ? [cat.slug] : undefined})}>
                {cat ? localizedName(cat,language) : copy('All categories','全部分類','全部分类')}
              </button>
            ))}
          </div>
        </section>
        {/* Active chips */}
        <div className="px-6 lg:px-8 flex items-center">
          <div className="max-w-7xl mx-auto w-full">
            {activeChips.length > 0 ? (
              <div className="flex flex-wrap gap-2 items-center py-2">
                {activeChips.map((chip) => (
                  <span
                    key={chip.key}
                    className="inline-flex items-center gap-1.5 bg-secondary border border-border text-xs font-medium px-3 py-1 rounded-[var(--radius)] animate-fade-in"
                  >
                    {chip.label}
                    <button onClick={() => removeChip(chip)}>
                      <X className="h-3 w-3 text-muted-foreground hover:text-foreground" />
                    </button>
                  </span>
                ))}
                {activeChips.length >= 2 && (
                  <button
                    onClick={clearFilters}
                    className="text-xs text-muted-foreground hover:text-foreground transition-colors ml-1"
                  >
                    {copy('Clear all','全部清除','全部清除')}
                  </button>
                )}
              </div>
            ) : (
              null
            )}
          </div>
        </div>

        {/* Body: Sidebar + Grid */}
        <section className="px-4 lg:px-8 pb-24 sm:pb-12">
          <div className="max-w-7xl mx-auto flex items-start gap-10">
            {/* Desktop Sidebar */}
            {/* Sticky column bounded to the viewport with its own scroll, so the
                finish rail at the bottom is reachable without scrolling the page
                past the whole category list (same fix as the CMS finish picker). */}
            <aside
              data-testid="products-sidebar"
              className="hidden lg:block w-[240px] flex-shrink-0 sticky top-[80px] self-start max-h-[calc(100vh-80px)] overflow-y-auto overscroll-contain pb-8 pr-2"
            >
              <ProductsSidebar {...sidebarProps} />
            </aside>

            {/* Main Content */}
            <div className="flex-1 min-w-0">
              {/* Results header */}
              <div className="flex flex-wrap gap-2 items-center justify-between mb-2">
                <div className="flex items-center gap-3">
                  <span className="hidden sm:inline text-sm text-muted-foreground whitespace-nowrap">
                    {loading ? '…' : language !== 'en' ? totalCount + copy('', ' 款產品',' 款产品') : `${totalCount} product${totalCount !== 1 ? 's' : ''}`}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setViewMode('grid')}
                      className={`p-1 transition-colors ${viewMode === 'grid' ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                      aria-label={copy('Grid view','網格檢視','网格视图')}
                    >
                      <LayoutGrid className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => setViewMode('list')}
                      className={`p-1 transition-colors ${viewMode === 'list' ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                      aria-label={copy('List view','清單檢視','列表视图')}
                    >
                      <List className="h-4 w-4" />
                    </button>
                  </div>
                  <span className="text-border">|</span>
                  <Select
                    value={filters.sort ?? ''}
                    onValueChange={(v) => setFilters({ sort: (v || undefined) as ProductFilters['sort'] })}
                  >
                    <SelectTrigger className="h-7 text-xs w-[120px] border-border">
                      <SelectValue placeholder={copy('Sort','排序','排序')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="name_asc">{copy('Name A–Z','名稱升序','名称升序')}</SelectItem>
                      <SelectItem value="name_desc">{copy('Name Z–A','名稱降序','名称降序')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Product Grid / List */}
              {loading ? (
                <ProductGridSkeleton viewMode={viewMode} />
              ) : products.length > 0 ? (
                <div>
                  <div
                    aria-label={copy('Product catalog','產品目錄','产品目录')}
                    className={
                      viewMode === 'grid'
                        ? 'grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2 md:gap-4 auto-rows-[1fr]'
                        : 'flex flex-col gap-3'
                    }
                  >
                    {products.map((product, idx) => (
                      <div key={product.id} className="flex flex-col justify-between">
                        <Link to={`/products/${product.slug}`}>
                          <ProductCard
                            product={product}
                            viewMode={viewMode}
                            index={idx}
                            isHeroLayout={false}

                          />
                        </Link>
                        <div className="flex">
                          <button className="p-2 border" aria-label={copy("Save","收藏","收藏")+" "+product.item_code}
                            aria-pressed={product.id in list.values}
                            onClick={()=>list.update(product.id,product.id in list.values?undefined:"1")}>
                            <Heart size={16} fill={product.id in list.values?"currentColor":"none"}/>
                          </button>
                        <Link className="flex-1 border text-xs px-1 py-2.5 text-center hover:bg-foreground hover:text-background"
                          to={'/contact?product=' + encodeURIComponent(product.slug)}>
                          {copy('Request a quote','索取報價','索取报价')} <span aria-hidden>↗</span>
                        </Link>
                        </div>
                      </div>
                    ))}
                  </div>

                  {isAllProductsMode && totalPages > 1 && (
                    <div className="mt-8 flex items-center justify-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={currentPage <= 1}
                        onClick={() => setFilters({ page: currentPage - 1 })}
                      >
                        {copy('Previous','上一頁','上一页')}
                      </Button>
                      <span className="text-xs text-muted-foreground min-w-[92px] text-center">
                        {currentPage} / {totalPages}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={currentPage >= totalPages}
                        onClick={() => setFilters({ page: currentPage + 1 })}
                      >
                        {copy('Next','下一頁','下一页')}
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <div role="status" className="flex flex-col items-center justify-center py-24 text-center">
                  <PackageOpen className="h-12 w-12 text-muted-foreground mb-4" />
                  <p className="text-sm font-medium text-foreground mb-1">{copy('No products found','找不到產品','找不到产品')}</p>
                  <p className="text-sm text-muted-foreground mb-4">{copy('Try adjusting your filters or browse selection.','請更改關鍵字或清除篩選條件。','请更改关键词或清除筛选条件。')}</p>
                  <div className="flex gap-2">
                    {activeFeatured !== 'all' && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setActiveFeatured('all');
                        }}
                      >
                        {copy('Reset browse','重新瀏覽','重新浏览')}
                      </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={clearFilters}>{copy('Clear filters','清除篩選','清除筛选')}</Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
    </>
  );
}

// ─── Loading Skeleton ─────────────────────────────────────

function ProductGridSkeleton({ viewMode = 'grid' }: { viewMode?: ViewMode }) {
  if (viewMode === 'list') {
    return (
      <div className="flex flex-col gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-20 w-full" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2 md:gap-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i}>
          <div className="space-y-3">
            <Skeleton className="w-full aspect-square" />
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}
