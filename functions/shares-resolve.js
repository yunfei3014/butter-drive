// Public endpoint — resolve a share token to its node (and, for shared
// folders, browse one level of children at a time).
// GET ?token=<token>&parent_id=<uuid?>
// Anonymous: no auth header.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};
const json = (b, s = 200) =>
  new Response(JSON.stringify(b), {
    status: s,
    headers: { ...CORS, "Content-Type": "application/json" },
  });

export async function handler(req, ctx) {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });

  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  const browseId = url.searchParams.get("parent_id");
  if (!token) return json({ error: "token required" }, 400);

  const share = await ctx.db.query(
    `SELECT s.node_id, s.expires_at, s.permission, n.is_folder, n.name, n.mime_type, n.size_bytes
       FROM shares s
       JOIN nodes n ON n.id = s.node_id
      WHERE s.token = $1`,
    [token]
  );
  if (share.rows.length === 0) return json({ error: "invalid share" }, 404);
  const s = share.rows[0];
  if (s.expires_at && new Date(s.expires_at).getTime() < Date.now())
    return json({ error: "expired" }, 410);

  if (!s.is_folder) {
    return json({
      type: "file",
      root_id: s.node_id,
      root_name: s.name,
      file: {
        id: s.node_id,
        name: s.name,
        mime_type: s.mime_type,
        size_bytes: s.size_bytes,
      },
    });
  }

  // Folder share — browseId defaults to root of the shared subtree and must
  // be a descendant of it.
  const current = browseId || s.node_id;
  if (current !== s.node_id) {
    const ok = await ctx.db.query(
      `WITH RECURSIVE descendants AS (
         SELECT id FROM nodes WHERE id = $1
         UNION ALL
         SELECT n.id FROM nodes n JOIN descendants d ON n.parent_id = d.id
       )
       SELECT 1 FROM descendants WHERE id = $2`,
      [s.node_id, current]
    );
    if (ok.rows.length === 0)
      return json({ error: "out of share scope" }, 403);
  }

  const items = await ctx.db.query(
    `SELECT id, name, is_folder, mime_type, size_bytes
       FROM nodes
      WHERE parent_id = $1
      ORDER BY is_folder DESC, name ASC`,
    [current]
  );

  // Breadcrumbs within the shared subtree.
  const breadcrumbs = [];
  let cursor = current;
  while (cursor && cursor !== s.node_id) {
    const r = await ctx.db.query(
      "SELECT id, name, parent_id FROM nodes WHERE id = $1",
      [cursor]
    );
    if (r.rows.length === 0) break;
    breadcrumbs.unshift({ id: r.rows[0].id, name: r.rows[0].name });
    cursor = r.rows[0].parent_id;
  }

  return json({
    type: "folder",
    root_id: s.node_id,
    root_name: s.name,
    current_id: current,
    items: items.rows,
    breadcrumbs,
  });
}
