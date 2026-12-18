export function appendPage<T extends {id:string}>(existing:T[], incoming:T[]):T[] {
  const seen = new Set(existing.map(row=>row.id))
  const added:T[] = []
  for (const row of incoming) {
    if (!row || typeof row.id !== 'string' || !row.id || seen.has(row.id)) continue
    seen.add(row.id)
    added.push(row)
  }
  return added.length ? existing.concat(added) : existing
}

// Only consume cursors after successful responses so failed pages can be retried.
export function advanceCursor(seen:Set<string>, cursor:unknown):string|null {
  if(typeof cursor !== 'string' || !cursor.trim() || seen.has(cursor)) return null
  seen.add(cursor)
  return cursor
}
