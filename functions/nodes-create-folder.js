// Create a folder under an optional parent.
// POST { parent_id?: uuid, name: string }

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

  const { parent_id, name } = await req.json();
  if (!name || !String(name).trim())
    return json({ error: "name required" }, 400);
  if (String(name).length > 255) return json({ error: "name too long" }, 400);

  if (parent_id) {
    const p = await ctx.db.query(
      "SELECT 1 FROM nodes WHERE id = $1 AND owner_id = $2 AND is_folder = true",
      [parent_id, ctx.user.id]
    );
    if (p.rows.length === 0)
      return json({ error: "parent folder not found" }, 404);
  }

  const r = await ctx.db.query(
    `INSERT INTO nodes (owner_id, parent_id, name, is_folder)
     VALUES ($1, $2, $3, true)
     RETURNING id, name, is_folder, parent_id, created_at`,
    [ctx.user.id, parent_id || null, String(name).trim()]
  );
  return json({ node: r.rows[0] });
}
