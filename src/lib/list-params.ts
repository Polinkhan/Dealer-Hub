/**
 * List pages keep their state in the URL (?q=&page=&sort=&dir=&…) so links
 * are shareable and the back button works. These helpers read that state.
 */

export type SearchParams = Record<string, string | string[] | undefined>;

export interface ListParams {
  q: string;
  page: number;
  pageSize: number;
  sort?: string;
  dir: "asc" | "desc";
}

export interface Paged<T> {
  rows: T[];
  total: number;
  page: number;
  pageSize: number;
}

export const PAGE_SIZES = [20, 50, 100] as const;

/** First value of a search param, or undefined. */
export function param(sp: SearchParams, key: string): string | undefined {
  const value = sp[key];
  const first = Array.isArray(value) ? value[0] : value;
  return first === undefined || first === "" ? undefined : first;
}

export function parseListParams(sp: SearchParams, defaults: Partial<ListParams> = {}): ListParams {
  const page = Math.max(1, Number.parseInt(param(sp, "page") ?? "1", 10) || 1);
  const sizeParam = Number.parseInt(param(sp, "pageSize") ?? "", 10);
  const pageSize = (PAGE_SIZES as readonly number[]).includes(sizeParam) ? sizeParam : (defaults.pageSize ?? 20);
  const dir = param(sp, "dir") === "asc" ? "asc" : param(sp, "dir") === "desc" ? "desc" : (defaults.dir ?? "desc");
  return {
    q: (param(sp, "q") ?? "").trim().slice(0, 100),
    page,
    pageSize,
    sort: param(sp, "sort") ?? defaults.sort,
    dir,
  };
}

export function skipTake(params: Pick<ListParams, "page" | "pageSize">) {
  return { skip: (params.page - 1) * params.pageSize, take: params.pageSize };
}

/** Paginate an in-memory array (used when sorting by a computed value such as balance). */
export function paginateArray<T>(rows: T[], params: Pick<ListParams, "page" | "pageSize">): Paged<T> {
  const { skip, take } = skipTake(params);
  return { rows: rows.slice(skip, skip + take), total: rows.length, page: params.page, pageSize: params.pageSize };
}
