// Delete a node (and its subtree). Frees storage objects for every file in the
// subtree before deleting the rows (DB cascade handles descendant rows).
// POST { id: uuid }

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST,DELETE,OPTIONS",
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

  const { id } = await req.json();
  if (!id) return json({ error: "id required" }, 400);

  const own = await ctx.db.query(
    "SELECT 1 FROM nodes WHERE id = $1 AND owner_id = $2",
    [id, ctx.user.id]
  );
  if (own.rows.length === 0) return json({ error: "not found" }, 404);

  const subtree = await ctx.db.query(
    `WITH RECURSIVE descendants AS (
       SELECT id, storage_object_id FROM nodes WHERE id = $1
       UNION ALL
       SELECT n.id, n.storage_object_id
         FROM nodes n JOIN descendants d ON n.parent_id = d.id
     )
     SELECT id, storage_object_id FROM descendants`,
    [id]
  );

  const appId = ctx.env.APP_ID;
  const key = ctx.env.SERVICE_KEY;
  for (const row of subtree.rows) {
    if (!row.storage_object_id) continue;
    try {
      await fetch(
        `https://api.butterbase.ai/storage/${appId}/${row.storage_object_id}`,
        { method: "DELETE", headers: { Authorization: `Bearer ${key}` } }
      );
    } catch (_) {
      // Swallow storage cleanup errors so the DB delete proceeds. Orphaned
      // storage objects can be reaped by a periodic sweeper if it becomes
      // a problem in practice.
    }
  }

  await ctx.db.query("DELETE FROM nodes WHERE id = $1 AND owner_id = $2", [
    id,
    ctx.user.id,
  ]);
  return json({ ok: true, removed: subtree.rows.length });
}
