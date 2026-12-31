export function parsePagination(query = {}, { defaultLimit = 20, maxLimit = 100, allowedSortFields = ["createdAt"], defaultSort = "-createdAt" } = {}) {
  const rawPage = parseInt(query.page, 10);
  const rawLimit = parseInt(query.limit, 10);

  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, maxLimit) : defaultLimit;
  const skip = (page - 1) * limit;

  let sort = defaultSort;
  if (typeof query.sort === "string" && query.sort.trim()) {
    const raw = query.sort.trim();
    const desc = raw.startsWith("-");
    const field = desc ? raw.slice(1) : raw;
    if (allowedSortFields.includes(field)) {
      sort = desc ? `-${field}` : field;
    }
  }

  return { page, limit, skip, sort };
}

export function buildPaginationMeta({ total, page, limit }) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    total,
    page,
    limit,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1
  };
}
