import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Product, ProductFilters } from '../types';
import { useCatalogueTaxonomy } from './useCatalogueTaxonomy';

/**
 * Sentinel category slug that can never match: used when a family or
 * segment filter resolves to nothing (unknown slug, or a family with no
 * categories) so the result is "no products", not "all products".
 */
export const NO_MATCH = '__no-match__';

/**
 * Segment → family → category narrow in turn (intersection across levels);
 * several values at one level are alternatives (union within the level),
 * the same rule as the finish facets. Returns undefined for "no category
 * restriction", or [NO_MATCH] when the restriction resolves to nothing.
 */
export function resolveCategoryScope(
  filters: Pick<ProductFilters, 'family' | 'categories' | 'segments'>,
  categorySlugsForFamily: (slug: string) => string[],
  categorySlugsForSegment: (segment: string) => string[],
): string[] | undefined {
  const explicit = normalizeList(filters.categories) ?? [];
  const family = filters.family || undefined;
  const segments = normalizeList(filters.segments) ?? [];
  if (!family && segments.length === 0) return explicit.length > 0 ? explicit : undefined;
  let pool: string[] | null = null; // null = unrestricted so far
  if (segments.length > 0) pool = segments.flatMap((s) => categorySlugsForSegment(s));
  if (family) {
    const inFamily = categorySlugsForFamily(family);
    pool = pool ? pool.filter((slug) => inFamily.includes(slug)) : inFamily;
  }
  if (explicit.length > 0) pool = pool ? explicit.filter((slug) => pool!.includes(slug)) : explicit;
  const resolved = [...new Set(pool ?? [])];
  return resolved.length > 0 ? resolved : [NO_MATCH];
}

interface UseProductsResult {
  products: Product[];
  loading: boolean;
  error: string | null;
  totalCount: number;
  isPlaceholderData: boolean;
}

interface QueryPayload {
  products: Product[];
  totalCount: number;
}

interface FilterScope {
  values?: string[];
  dimensionTable:
    | 'product_categories'
    | 'product_materials'
    | 'product_tags'
    | 'product_industries'
    | 'product_certifications'
    | 'finishes';
  dimensionIdColumn: 'id';
  dimensionFilterColumn: 'slug' | 'abbreviation' | 'id';
  mapTable:
    | 'product_category_map'
    | 'product_material_map'
    | 'product_tag_map'
    | 'product_industry_map'
    | 'product_certification_map'
    | 'product_finishes';
  mapDimensionColumn:
    | 'category_id'
    | 'material_id'
    | 'tag_id'
    | 'industry_id'
    | 'certification_id'
    | 'finish_id';
  caseInsensitive?: boolean;
}

/**
 * Transforms raw Supabase row with nested junction data
 * into a clean Product shape.
 */
function transformProduct(row: Record<string, unknown>): Product {
  const categoryMaps = (row.product_category_map as Record<string, unknown>[] | null) ?? [];
  const materialMaps = (row.product_material_map as Record<string, unknown>[] | null) ?? [];
  const tagMaps = (row.product_tag_map as Record<string, unknown>[] | null) ?? [];
  const industryMaps = (row.product_industry_map as Record<string, unknown>[] | null) ?? [];
  const certificationMaps = (row.product_certification_map as Record<string, unknown>[] | null) ?? [];

  const categories = categoryMaps
    .map((m) => m.product_categories as Record<string, unknown> | null)
    .filter(Boolean)
    .map((c) => ({
      id: c!.id as string,
      name: c!.name as string,
      name_zh_hant: (c!.name_zh_hant as string | null) ?? null,
      name_zh_hans: (c!.name_zh_hans as string | null) ?? null,
      slug: c!.slug as string,
      family_id: (c!.family_id as string | null) ?? null,
      sort_order: (c!.sort_order as number) ?? 0,
      icon_url: c!.icon_url as string | undefined,
    }));

  const primaryMap = categoryMaps.find((m) => m.is_primary === true);
  const primaryCategory = primaryMap
    ? categories.find(
        (c) =>
          c.id ===
          ((primaryMap.product_categories as Record<string, unknown> | null)?.id as string)
      )
    : categories[0];

  const materials = materialMaps
    .map((m) => m.product_materials as Record<string, unknown> | null)
    .filter(Boolean)
    .map((m) => ({
      id: m!.id as string,
      name: m!.name as string,
      slug: m!.slug as string,
      is_sustainable: (m!.is_sustainable as boolean) ?? false,
    }));

  const tags = tagMaps
    .map((m) => m.product_tags as Record<string, unknown> | null)
    .filter(Boolean)
    .map((t) => ({
      id: t!.id as string,
      name: t!.name as string,
      slug: t!.slug as string,
      color: (t!.color as 'black' | 'gray' | 'white') ?? 'black',
    }));

  return {
    id: row.id as string,
    artwork_key:row.artwork_key as string|null, size_text:row.size_text as string|null, material_content:row.material_content as string|null,
    item_code: row.item_code as string,
    name: row.name as string,
    name_zh_hant: row.name_zh_hant as string | null,
    name_zh_hans: row.name_zh_hans as string | null,
    name_en: row.name_en as string | undefined,
    slug: row.slug as string,
    description: row.description as string | undefined,
    description_zh_hant: row.description_zh_hant as string | null,
    description_zh_hans: row.description_zh_hans as string | null,
    description_en: row.description_en as string | undefined,
    status: row.status as Product['status'],
    is_public: row.is_public as boolean,
    is_customizable: row.is_customizable as boolean,
    specifications: row.specifications as Record<string, unknown> | undefined,
    production: row.production as Record<string, unknown> | undefined,
    thumbnail_url: row.thumbnail_url as string | undefined,
    model_url: row.model_url as string | undefined,
    model_storage_path: (row.model_storage_path as string | null) ?? null,
    model_scale_status: (row.model_scale_status as string | null) ?? null,
    sort_order: row.sort_order as number,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    categories,
    primary_category: primaryCategory,
    materials,
    tags,
    industries: industryMaps
      .map((m) => m.product_industries as Record<string, unknown> | null)
      .filter(Boolean)
      .map((i) => ({
        id: i!.id as string,
        name: i!.name as string,
        slug: i!.slug as string,
        sort_order: (i!.sort_order as number) ?? 0,
      })),
    certifications: certificationMaps
      .map((m) => m.product_certifications as Record<string, unknown> | null)
      .filter(Boolean)
      .map((c) => ({
        id: c!.id as string,
        name: c!.name as string,
        abbreviation: (c!.abbreviation as string) ?? '',
        logo_url: c!.logo_url as string | undefined,
      })),
  };
}

function normalizeList(values?: string[]): string[] | undefined {
  if (!values?.length) return undefined;
  const normalized = [...new Set(values.map((v) => v.trim()).filter(Boolean))];
  return normalized.length > 0 ? normalized : undefined;
}

function intersectSets(sets: Set<string>[]): string[] {
  if (sets.length === 0) return [];
  const [first, ...rest] = sets;
  const intersection = new Set(first);

  rest.forEach((set) => {
    for (const value of [...intersection]) {
      if (!set.has(value)) {
        intersection.delete(value);
      }
    }
  });

  return [...intersection];
}

async function resolveProductSetByDimension(scope: FilterScope): Promise<Set<string>> {
  const values = normalizeList(scope.values);
  if (!values?.length) return new Set();

  const isCaseInsensitive = scope.caseInsensitive === true;

  let dimensionRows: Record<string, unknown>[] = [];

  if (isCaseInsensitive) {
    const { data, error } = await supabase
      .from(scope.dimensionTable)
      .select(`${scope.dimensionIdColumn}, ${scope.dimensionFilterColumn}`);

    if (error) throw new Error(error.message);

    const wanted = new Set(values.map((value) => value.toLowerCase()));
    dimensionRows = ((data ?? []) as unknown as Record<string, unknown>[]).filter((row) => {
      const raw = row[scope.dimensionFilterColumn];
      return typeof raw === 'string' && wanted.has(raw.toLowerCase());
    });
  } else {
    const { data, error } = await (supabase
      .from(scope.dimensionTable) as any)
      .select(scope.dimensionIdColumn)
      .in(scope.dimensionFilterColumn, values);

    if (error) throw new Error(error.message);
    dimensionRows = (data ?? []) as unknown as Record<string, unknown>[];
  }

  const dimensionIds = dimensionRows
    .map((row) => row[scope.dimensionIdColumn] as string | undefined)
    .filter((value): value is string => Boolean(value));

  if (dimensionIds.length === 0) return new Set();

  const { data: mapRows, error: mapError } = await (supabase
    .from(scope.mapTable) as any)
    .select('product_id')
    .in(scope.mapDimensionColumn, dimensionIds);

  if (mapError) throw new Error(mapError.message);

  return new Set(
    ((mapRows ?? []) as Record<string, unknown>[])
      .map((row) => row.product_id as string | undefined)
      .filter((value): value is string => Boolean(value))
  );
}

async function fetchProducts(filters: ProductFilters): Promise<QueryPayload> {
  if (filters.ids && filters.ids.length === 0) {
    return { products: [], totalCount: 0 };
  }

  const brandScoped = filters.visibility === 'brand';

  const filterScopes: FilterScope[] = [
    {
      // Already resolved by useProducts from the database taxonomy:
      // explicit categories + the chosen family's + the chosen segments'.
      values: normalizeList(filters.categories),
      dimensionTable: 'product_categories',
      dimensionIdColumn: 'id',
      dimensionFilterColumn: 'slug',
      mapTable: 'product_category_map',
      mapDimensionColumn: 'category_id',
    },
    {
      values: normalizeList(filters.materials),
      dimensionTable: 'product_materials',
      dimensionIdColumn: 'id',
      dimensionFilterColumn: 'slug',
      mapTable: 'product_material_map',
      mapDimensionColumn: 'material_id',
    },
    {
      values: normalizeList(filters.tags),
      dimensionTable: 'product_tags',
      dimensionIdColumn: 'id',
      dimensionFilterColumn: 'slug',
      mapTable: 'product_tag_map',
      mapDimensionColumn: 'tag_id',
    },
    {
      values: normalizeList(filters.industries),
      dimensionTable: 'product_industries',
      dimensionIdColumn: 'id',
      dimensionFilterColumn: 'slug',
      mapTable: 'product_industry_map',
      mapDimensionColumn: 'industry_id',
    },
    {
      // Resolved by useProductFinishFacets: a product matches if ANY attached finish is in the list.
      values: normalizeList(filters.finishIds),
      dimensionTable: 'finishes',
      dimensionIdColumn: 'id',
      dimensionFilterColumn: 'id',
      mapTable: 'product_finishes',
      mapDimensionColumn: 'finish_id',
    },
    {
      values: normalizeList(filters.certifications),
      dimensionTable: 'product_certifications',
      dimensionIdColumn: 'id',
      dimensionFilterColumn: 'abbreviation',
      mapTable: 'product_certification_map',
      mapDimensionColumn: 'certification_id',
      caseInsensitive: true,
    },
  ];

  const activeScopes = filterScopes.filter((scope) => scope.values?.length);

  // Run all dimension queries in parallel instead of sequentially
  const sets = activeScopes.length > 0
    ? await Promise.all(activeScopes.map((scope) => resolveProductSetByDimension(scope)))
    : [];

  // Early exit if any dimension returned zero matches
  if (sets.some((set) => set.size === 0)) {
    return { products: [], totalCount: 0 };
  }

  const intersectedIds = sets.length > 0 ? intersectSets(sets) : null;
  let idScope = intersectedIds;
  if (filters.ids && filters.ids.length > 0) {
    if (idScope) {
      const allow = new Set(filters.ids);
      idScope = idScope.filter((id) => allow.has(id));
    } else {
      idScope = filters.ids;
    }
  }
  if (idScope && idScope.length === 0) {
    return { products: [], totalCount: 0 };
  }

  let query = supabase
    .from('products')
    .select(
      `
      *,
      product_category_map(
        is_primary,
        product_categories(id, name, name_zh_hant, name_zh_hans, slug, family_id, sort_order, icon_url)
      ),
      product_material_map(
        product_materials(id, name, slug, is_sustainable)
      ),
      product_tag_map(
        product_tags(id, name, slug, color)
      ),
      product_industry_map(
        product_industries(id, name, slug, sort_order)
      ),
      product_certification_map(
        product_certifications(id, name, abbreviation, logo_url)
      )
    `,
      { count: 'exact' }
    )
    .eq('status', 'active');

  if (!brandScoped) {
    query = query.eq('is_public', true);
  }

  if (idScope && idScope.length > 0) {
    query = query.in('id', idScope);
  }

  if (filters.search) {
    const input = filters.search.trim();
    const code = input.match(/^(?:winc[ -]*|#)(\d+)$/i);
    // Quoted PostgREST values keep punctuation inside the search literal.
    const literal = (code ? 'WINC-' + code[1].padStart(3, '0') : input)
      .replace(/[\\%_]/g, '\\$&').replace(/\*/g, '＊');
    const term = JSON.stringify('%' + literal + '%');
    query = query.or([
      'name', 'name_zh_hant', 'name_zh_hans', 'item_code',
      'description', 'description_zh_hant', 'description_zh_hans',
    ].map(column => column + '.ilike.' + term).join(','));
  }

  if (filters.is_customizable !== undefined) {
    query = query.eq('is_customizable', filters.is_customizable);
  }

  switch (filters.sort) {
    case 'name_asc':
      query = query.order('name', { ascending: true });
      break;
    case 'name_desc':
      query = query.order('name', { ascending: false });
      break;
    case 'item_code_asc':
      query = query.order('item_code', { ascending: true });
      break;
    case 'item_code_desc':
      query = query.order('item_code', { ascending: false });
      break;
    case 'created_at_asc':
      query = query.order('created_at', { ascending: true });
      break;
    case 'created_at_desc':
      query = query.order('created_at', { ascending: false });
      break;
    default:
      query = query.order('sort_order', { ascending: true });
      break;
  }

  query = query.order("id", { ascending: true });
  const hasPagination =
    typeof filters.page === 'number' &&
    typeof filters.pageSize === 'number' &&
    filters.page > 0 &&
    filters.pageSize > 0;

  if (hasPagination) {
    const from = (filters.page! - 1) * filters.pageSize!;
    const to = from + filters.pageSize! - 1;
    query = query.range(from, to);
  }

  const { data, error, count } = await query;

  if (error) {
    throw new Error(error.message);
  }

  const transformed = (data ?? []).map((row) =>
    transformProduct(row as unknown as Record<string, unknown>)
  );

  return {
    products: transformed,
    totalCount: count ?? transformed.length,
  };
}

export function useProducts(
  filters: ProductFilters,
  options?: { enabled?: boolean },
): UseProductsResult {
  const { loading: taxonomyLoading, error: taxonomyError, categorySlugsForFamily, categorySlugsForSegment } =
    useCatalogueTaxonomy();
  const family = filters.family || undefined;
  const categoriesKey = normalizeList(filters.categories)?.join(',') ?? '';
  const segmentsKey = normalizeList(filters.segments)?.join(',') ?? '';
  const needsTaxonomy = Boolean(family || segmentsKey);

  const resolvedCategories = useMemo<string[] | undefined>(() => {
    if (needsTaxonomy && taxonomyLoading) return undefined;
    return resolveCategoryScope(
      { family, categories: categoriesKey ? categoriesKey.split(',') : undefined, segments: segmentsKey ? segmentsKey.split(',') : undefined },
      categorySlugsForFamily,
      categorySlugsForSegment,
    );
  }, [family, categoriesKey, segmentsKey, needsTaxonomy, taxonomyLoading, categorySlugsForFamily, categorySlugsForSegment]);

  const normalizedFilters = useMemo<ProductFilters>(
    () => ({
      visibility: filters.visibility,
      is_customizable: filters.is_customizable,
      sort: filters.sort,
      search: filters.search?.trim() || undefined,
      categories: resolvedCategories,
      materials: normalizeList(filters.materials),
      industries: normalizeList(filters.industries),
      certifications: normalizeList(filters.certifications),
      tags: normalizeList(filters.tags),
      finishIds: normalizeList(filters.finishIds),
      ids: Array.isArray(filters.ids)
        ? [...new Set(filters.ids.map((id) => id.trim()).filter(Boolean))].sort()
        : undefined,
      page:
        typeof filters.page === 'number' && Number.isFinite(filters.page)
          ? Math.max(1, Math.trunc(filters.page))
          : undefined,
      pageSize:
        typeof filters.pageSize === 'number' && Number.isFinite(filters.pageSize)
          ? Math.max(1, Math.trunc(filters.pageSize))
          : undefined,
    }),
    [
      filters.visibility,
      filters.search,
      resolvedCategories?.join(','),
      filters.materials?.join(','),
      filters.industries?.join(','),
      filters.certifications?.join(','),
      filters.tags?.join(','),
      filters.finishIds?.join(','),
      Array.isArray(filters.ids) ? [...filters.ids].sort().join(',') : '',
      filters.is_customizable,
      filters.sort,
      filters.page,
      filters.pageSize,
    ]
  );

  const ready = !needsTaxonomy || !taxonomyLoading;
  const enabled = ready && (options?.enabled ?? true);
  const query = useQuery<QueryPayload, Error>({
    queryKey: ['products', normalizedFilters],
    queryFn: () => fetchProducts(normalizedFilters),
    placeholderData: (previous) => previous,
    enabled,
  });

  return {
    products: query.data?.products ?? [],
    loading: (query.isLoading || !ready) && (options?.enabled ?? true),
    error: query.error?.message ?? taxonomyError,
    totalCount: query.data?.totalCount ?? 0,
    isPlaceholderData: query.isPlaceholderData,
  };
}
