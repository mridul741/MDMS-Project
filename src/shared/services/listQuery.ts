import type { AxiosResponse } from "axios";
import API from "../../services/http";

export type SortOrder = "asc" | "desc";

export interface ListQuery {
  page: number;
  perPage: number;
  search?: string;
  filters?: Record<string, string>;
  filterOperators?: Record<string, "contains" | "startsWith">;
  sort: string;
  order: SortOrder;
}

export interface JsonServerPage<Row> {
  first: number;
  prev: number | null;
  next: number | null;
  last: number;
  pages: number;
  items: number;
  data: Row[];
}

type WhereClause = Record<string, unknown>;

export function createListParams(
  query: ListQuery,
  searchFields: readonly string[] = [],
  lockedFilters: Record<string, string> = {},
): Record<string, string | number> {
  const where: WhereClause = {};
  const search = query.search?.trim();

  if (search && searchFields.length > 0) {
    where.or = searchFields.map((field) => ({
      [field]: { contains: search },
    }));
  }

  const mergedFilters = { ...(query.filters ?? {}), ...lockedFilters };
  for (const [field, value] of Object.entries(mergedFilters)) {
    if (!value || value === "All") continue;
    const operator = query.filterOperators?.[field] ?? "eq";
    where[field] = { [operator]: value };
  }

  return {
    _page: Math.max(1, query.page),
    _per_page: Math.max(1, query.perPage),
    _sort: query.order === "desc" ? `-${query.sort}` : query.sort,
    ...(Object.keys(where).length > 0 ? { _where: JSON.stringify(where) } : {}),
  };
}

export function getPagedResource<Row>(
  resource: string,
  query: ListQuery,
  searchFields: readonly string[] = [],
  lockedFilters: Record<string, string> = {},
): Promise<AxiosResponse<JsonServerPage<Row>>> {
  return API.get<JsonServerPage<Row>>(resource, {
    params: createListParams(query, searchFields, lockedFilters),
  });
}

export async function getFilteredResource<Row>(
  resource: string,
  query: Omit<ListQuery, "page" | "perPage">,
  searchFields: readonly string[] = [],
  lockedFilters: Record<string, string> = {},
): Promise<Row[]> {
  const params = createListParams(
    { ...query, page: 1, perPage: 10000 },
    searchFields,
    lockedFilters,
  );
  const { _page: _p, _per_page: _pp, ...rest } = params;
  void _p;
  void _pp;
  const response = await API.get<Row[] | JsonServerPage<Row>>(resource, {
    params: rest,
  });
  return Array.isArray(response.data) ? response.data : response.data.data;
}
