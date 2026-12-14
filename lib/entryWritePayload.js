export function entryWritePayload(row) {
  // L'index de recherche est recalculé par PostgreSQL à chaque écriture.
  const { search: _search, ...writable } = row;
  return writable;
}
