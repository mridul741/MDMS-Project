import type { AxiosResponse } from "axios";
import API from "../../../services/http";

export type SortOrder = "asc" | "desc";

export interface EnterpriseListQuery {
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
  query: EnterpriseListQuery,
  searchFields: readonly string[] = [],
): Record<string, string | number> {
  const where: WhereClause = {};
  const search = query.search?.trim();

  if (search && searchFields.length > 0) {
    where.or = searchFields.map((field) => ({
      [field]: { contains: search },
    }));
  }

  for (const [field, value] of Object.entries(query.filters ?? {})) {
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
  query: EnterpriseListQuery,
  searchFields: readonly string[] = [],
): Promise<AxiosResponse<JsonServerPage<Row>>> {
  return API.get<JsonServerPage<Row>>(resource, {
    params: createListParams(query, searchFields),
  });
}

export async function getResourceCount<Row>(
  resource: string,
  filters: Record<string, string> = {},
): Promise<number> {
  const response = await API.get<JsonServerPage<Row>>(resource, {
    params: createListParams(
      { page: 1, perPage: 1, filters, sort: "id", order: "asc" },
    ),
  });
  return response.data.items;
}
