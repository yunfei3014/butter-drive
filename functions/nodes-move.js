// Move a node to a new parent. parent_id null = root.
// POST { id: uuid, parent_id: uuid | null }
// Rejects moves into self or any descendant to prevent cycles.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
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

  const body = await req.json();
  const { id } = body;
  const parentId = body.parent_id || null;
  if (!id) return json({ error: "id required" }, 400);
  if (id === parentId) return json({ error: "cannot move into self" }, 400);

  // Ownership of the node being moved.
  const own = await ctx.db.query(
    "SELECT is_folder FROM nodes WHERE id = $1 AND owner_id = $2",
    [id, ctx.user.id]
  );
  if (own.rows.length === 0) return json({ error: "not found" }, 404);

  if (parentId) {
    // Parent must exist, be ours, and be a folder.
    const p = await ctx.db.query(
      "SELECT 1 FROM nodes WHERE id = $1 AND owner_id = $2 AND is_folder = true",
      [parentId, ctx.user.id]
    );
    if (p.rows.length === 0)
      return json({ error: "destination folder not found" }, 404);

    // If moving a folder, target must not be a descendant.
    if (own.rows[0].is_folder) {
      const cycle = await ctx.db.query(
        `WITH RECURSIVE descendants AS (
           SELECT id FROM nodes WHERE id = $1
           UNION ALL
           SELECT n.id FROM nodes n JOIN descendants d ON n.parent_id = d.id
         )
         SELECT 1 FROM descendants WHERE id = $2`,
        [id, parentId]
      );
      if (cycle.rows.length > 0)
        return json({ error: "cannot move folder into its descendant" }, 400);
    }
  }

  const r = await ctx.db.query(
    `UPDATE nodes
        SET parent_id = $1, updated_at = now()
      WHERE id = $2 AND owner_id = $3
      RETURNING id, name, parent_id, updated_at`,
    [parentId, id, ctx.user.id]
  );
  return json({ node: r.rows[0] });
}
