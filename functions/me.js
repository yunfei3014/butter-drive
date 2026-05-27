// Return the authenticated user's basic profile plus a storage usage tally.
// GET — auth required.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,OPTIONS",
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

  const usage = await ctx.db.query(
    `SELECT
       COALESCE(SUM(size_bytes), 0)::bigint AS total_bytes,
       COUNT(*) FILTER (WHERE is_folder = false) AS file_count,
       COUNT(*) FILTER (WHERE is_folder = true) AS folder_count
     FROM nodes WHERE owner_id = $1`,
    [ctx.user.id]
  );
  return json({ user: ctx.user, usage: usage.rows[0] });
}
