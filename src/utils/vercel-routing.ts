const VERCEL_PATH_QUERY_PARAM = "__vercel_path";
const VERCEL_ROUTE_QUERY_PARAM = "apiPath";

type VercelRequestLike = {
  url: string;
  query: Record<string, unknown>;
};

export const restoreVercelApiPath = (
  request: VercelRequestLike
): boolean => {
  const capturedPath = request.query[VERCEL_PATH_QUERY_PARAM];
  const routePath = request.query[VERCEL_ROUTE_QUERY_PARAM];

  if (capturedPath === undefined && routePath === undefined) {
    return true;
  }

  if (
    typeof capturedPath !== "string" ||
    typeof routePath !== "string" ||
    capturedPath !== routePath
  ) {
    return false;
  }

  delete request.query[VERCEL_PATH_QUERY_PARAM];
  delete request.query[VERCEL_ROUTE_QUERY_PARAM];

  const encodedPath = capturedPath
    .split("/")
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("/");

  const rewrittenUrl = new URL(request.url, "http://vercel.local");
  rewrittenUrl.searchParams.delete(VERCEL_PATH_QUERY_PARAM);

  request.url = `${encodedPath ? `/api/${encodedPath}` : "/api"}${rewrittenUrl.search}`;
  return true;
};
