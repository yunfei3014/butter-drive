// List nodes under a parent folder for the authenticated user.
// GET ?parent_id=<uuid> (omit for root).
// Returns: { nodes: [...], breadcrumbs: [...] }

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
  "Access-Control-Max-Age": "86400",
};
const json = (b, s = 200) =>
  new Response(JSON.stringify(b), {
    status: s,
    headers: { ...CORS, "Content-Type": "application/json" },
  });

export async function handler(req, ctx) {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (!ctx.user) return json({ error: "unauthorized" }, 401);

  const url = new URL(req.url);
  const parentId = url.searchParams.get("parent_id");
  const sql = parentId
    ? `SELECT id, name, is_folder, mime_type, size_bytes, parent_id, created_at, updated_at
         FROM nodes
        WHERE owner_id = $1 AND parent_id = $2
        ORDER BY is_folder DESC, name ASC`
    : `SELECT id, name, is_folder, mime_type, size_bytes, parent_id, created_at, updated_at
         FROM nodes
        WHERE owner_id = $1 AND parent_id IS NULL
        ORDER BY is_folder DESC, name ASC`;
  const params = parentId ? [ctx.user.id, parentId] : [ctx.user.id];
  const res = await ctx.db.query(sql, params);

  // Walk parent chain for breadcrumbs.
  const breadcrumbs = [];
  let cursor = parentId;
  while (cursor) {
    const r = await ctx.db.query(
      "SELECT id, name, parent_id FROM nodes WHERE id = $1 AND owner_id = $2",
      [cursor, ctx.user.id]
    );
    if (r.rows.length === 0) break;
    breadcrumbs.unshift({ id: r.rows[0].id, name: r.rows[0].name });
    cursor = r.rows[0].parent_id;
  }

  return json({ nodes: res.rows, breadcrumbs });
}
