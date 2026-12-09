import { useLayoutEffect } from "react";

let pendingPaginationScrollTop: number | null = null;
let paginationScrollTimer = 0;

export function preservePaginationScroll(updatePage: () => void) {
  pendingPaginationScrollTop = window.scrollY;
  window.clearTimeout(paginationScrollTimer);
  paginationScrollTimer = window.setTimeout(() => {
    pendingPaginationScrollTop = null;
  }, 10_000);
  updatePage();
}

export function usePaginationScrollRestoration(page: number, perPage?: number) {
  useLayoutEffect(() => {
    if (pendingPaginationScrollTop === null) return;

    const scrollTop = pendingPaginationScrollTop;
    pendingPaginationScrollTop = null;
    window.clearTimeout(paginationScrollTimer);
    window.scrollTo(0, scrollTop);
  }, [page, perPage]);
}
