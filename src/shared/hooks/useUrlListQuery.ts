import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import type { ListQuery, SortOrder } from "../services/listQuery";

export interface UseUrlListQueryOptions {
  defaultSort: string;
  defaultOrder?: SortOrder;
  defaultPerPage?: number;
  filterKeys?: readonly string[];
  filterOperators?: Record<string, "contains" | "startsWith">;
}

export function useUrlListQuery({
  defaultSort,
  defaultOrder = "asc",
  defaultPerPage = 10,
  filterKeys = [],
  filterOperators,
}: UseUrlListQueryOptions) {
  const [searchParams, setSearchParams] = useSearchParams();

  const query = useMemo<ListQuery>(() => {
    const rawPage = Number(searchParams.get("page") ?? "1");
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
    const rawPerPage = Number(searchParams.get("perPage") ?? defaultPerPage);
    const perPage =
      Number.isFinite(rawPerPage) && rawPerPage >= 1
        ? Math.floor(rawPerPage)
        : defaultPerPage;
    const search = searchParams.get("search") ?? "";
    const sort = searchParams.get("sort") ?? defaultSort;
    const orderParam = searchParams.get("order");
    const order: SortOrder =
      orderParam === "asc" || orderParam === "desc" ? orderParam : defaultOrder;

    const filters: Record<string, string> = {};
    for (const key of filterKeys) {
      filters[key] = searchParams.get(key) ?? "All";
    }

    return {
      page,
      perPage,
      search,
      filters,
      ...(filterOperators ? { filterOperators } : {}),
      sort,
      order,
    };
  }, [defaultOrder, defaultPerPage, defaultSort, filterKeys, filterOperators, searchParams]);

  const updateQuery = useCallback(
    (updater: Partial<ListQuery> | ((current: ListQuery) => ListQuery)) => {
      const next =
        typeof updater === "function" ? updater(query) : { ...query, ...updater };

      const params = new URLSearchParams();
      if (next.page > 1) params.set("page", String(next.page));
      if (next.perPage !== defaultPerPage) {
        params.set("perPage", String(next.perPage));
      }
      if (next.search?.trim()) params.set("search", next.search.trim());
      if (next.sort && next.sort !== defaultSort) params.set("sort", next.sort);
      if (next.order && next.order !== defaultOrder) params.set("order", next.order);

      for (const key of filterKeys) {
        const value = next.filters?.[key];
        if (value && value !== "All") {
          params.set(key, value);
        }
      }

      setSearchParams(params, { replace: true });
    },
    [defaultOrder, defaultPerPage, defaultSort, filterKeys, query, setSearchParams],
  );

  const setPage = useCallback(
    (page: number) => updateQuery({ page }),
    [updateQuery],
  );

  const setSearch = useCallback(
    (search: string) => updateQuery({ page: 1, search }),
    [updateQuery],
  );

  const setFilter = useCallback(
    (key: string, value: string) =>
      updateQuery((current) => ({
        ...current,
        page: 1,
        filters: { ...(current.filters ?? {}), [key]: value },
      })),
    [updateQuery],
  );

  const setSort = useCallback(
    (sort: string, order: SortOrder) =>
      updateQuery({ page: 1, sort, order }),
    [updateQuery],
  );

  const setPerPage = useCallback(
    (perPage: number) =>
      updateQuery({ page: 1, perPage: Math.max(1, Math.floor(perPage)) }),
    [updateQuery],
  );

  return {
    query,
    updateQuery,
    setPage,
    setSearch,
    setFilter,
    setSort,
    setPerPage,
  };
}
