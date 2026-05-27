// Rename a node owned by the caller.
// POST { id: uuid, name: string }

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

  const { id, name } = await req.json();
  if (!id || !name) return json({ error: "id and name required" }, 400);
  if (String(name).length > 255) return json({ error: "name too long" }, 400);

  const r = await ctx.db.query(
    `UPDATE nodes
        SET name = $1, updated_at = now()
      WHERE id = $2 AND owner_id = $3
      RETURNING id, name, is_folder, parent_id, updated_at`,
    [String(name).trim(), id, ctx.user.id]
  );
  if (r.rows.length === 0) return json({ error: "not found" }, 404);
  return json({ node: r.rows[0] });
}
