import { useCallback, useEffect, useState } from "react";
import type { AxiosResponse } from "axios";
import type { EnterpriseListQuery, JsonServerPage } from "../services/listQuery";

export type EnterprisePageLoader<Row> = (
  query: EnterpriseListQuery,
) => Promise<AxiosResponse<JsonServerPage<Row>>>;

export function useEnterprisePage<Row>(
  loader: EnterprisePageLoader<Row>,
  query: EnterpriseListQuery,
  errorMessage: string,
) {
  const [refreshTick, setRefreshTick] = useState(0);
  const [loadedPage, setLoadedPage] = useState<{
    query: EnterpriseListQuery;
    tick: number;
    page: JsonServerPage<Row>;
  } | null>(null);
  const [failedQuery, setFailedQuery] = useState<{
    query: EnterpriseListQuery;
    tick: number;
    message: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    loader(query)
      .then((response) => {
        if (active) {
          setLoadedPage({ query, tick: refreshTick, page: response.data });
          setFailedQuery(null);
        }
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setFailedQuery({ query, tick: refreshTick, message: errorMessage });
      });

    return () => {
      active = false;
    };
  }, [loader, query, refreshTick, errorMessage]);

  const reload = useCallback(() => setRefreshTick((t) => t + 1), []);
  const currentPage =
    loadedPage?.query === query && loadedPage?.tick === refreshTick
      ? loadedPage.page
      : null;
  const currentError =
    failedQuery?.query === query && failedQuery?.tick === refreshTick
      ? failedQuery.message
      : "";

  return {
    items: currentPage?.data ?? [],
    result: currentPage,
    loading: currentPage === null && !currentError,
    error: currentError,
    reload,
  };
}
