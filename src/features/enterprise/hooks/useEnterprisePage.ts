import { useEffect, useState } from "react";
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
  const [loadedPage, setLoadedPage] = useState<{
    query: EnterpriseListQuery;
    page: JsonServerPage<Row>;
  } | null>(null);
  const [failedQuery, setFailedQuery] = useState<{
    query: EnterpriseListQuery;
    message: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    loader(query)
      .then((response) => {
        if (active) {
          setLoadedPage({ query, page: response.data });
          setFailedQuery(null);
        }
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setFailedQuery({ query, message: errorMessage });
      });

    return () => {
      active = false;
    };
  }, [loader, query, errorMessage]);

  const currentPage = loadedPage?.query === query ? loadedPage.page : null;
  const currentError = failedQuery?.query === query ? failedQuery.message : "";

  return {
    items: currentPage?.data ?? [],
    result: currentPage,
    loading: currentPage === null && !currentError,
    error: currentError,
  };
}
