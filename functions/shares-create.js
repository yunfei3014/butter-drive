// Create a public read-only share link for one of the caller's nodes.
// POST { node_id: uuid, expires_in?: number-of-seconds }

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

const mkToken = () => {
  const a = crypto.randomUUID().replace(/-/g, "");
  const b = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  return a + b;
};

export async function handler(req, ctx) {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (!ctx.user) return json({ error: "unauthorized" }, 401);

  const { node_id, expires_in } = await req.json();
  if (!node_id) return json({ error: "node_id required" }, 400);

  const own = await ctx.db.query(
    "SELECT id, name, is_folder FROM nodes WHERE id = $1 AND owner_id = $2",
    [node_id, ctx.user.id]
  );
  if (own.rows.length === 0) return json({ error: "not found" }, 404);

  const expiresAt =
    typeof expires_in === "number" && expires_in > 0
      ? new Date(Date.now() + expires_in * 1000).toISOString()
      : null;
  const token = mkToken();

  const r = await ctx.db.query(
    `INSERT INTO shares (node_id, token, permission, expires_at, created_by)
     VALUES ($1, $2, 'read', $3, $4)
     RETURNING id, token, expires_at, created_at`,
    [node_id, token, expiresAt, ctx.user.id]
  );
  return json({ share: r.rows[0], node: own.rows[0] });
}
