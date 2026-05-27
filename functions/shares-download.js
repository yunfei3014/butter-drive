// Public endpoint — download a file via a share token.
// GET ?token=<token>&id=<file-uuid>
// Validates the file is inside the shared subtree before presigning.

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
  const id = url.searchParams.get("id");
  if (!token || !id)
    return json({ error: "token and id required" }, 400);

  const share = await ctx.db.query(
    "SELECT node_id, expires_at FROM shares WHERE token = $1",
    [token]
  );
  if (share.rows.length === 0) return json({ error: "invalid" }, 404);
  if (
    share.rows[0].expires_at &&
    new Date(share.rows[0].expires_at).getTime() < Date.now()
  )
    return json({ error: "expired" }, 410);
  const rootId = share.rows[0].node_id;

  // id must be the shared node itself or one of its descendants.
  if (id !== rootId) {
    const ok = await ctx.db.query(
      `WITH RECURSIVE descendants AS (
         SELECT id FROM nodes WHERE id = $1
         UNION ALL
         SELECT n.id FROM nodes n JOIN descendants d ON n.parent_id = d.id
       )
       SELECT 1 FROM descendants WHERE id = $2`,
      [rootId, id]
    );
    if (ok.rows.length === 0)
      return json({ error: "out of share scope" }, 403);
  }

  const f = await ctx.db.query(
    "SELECT name, mime_type, storage_object_id FROM nodes WHERE id = $1 AND is_folder = false",
    [id]
  );
  if (f.rows.length === 0 || !f.rows[0].storage_object_id)
    return json({ error: "not a file" }, 404);

  const presign = await fetch(
    `https://api.butterbase.ai/storage/${ctx.env.APP_ID}/download/${f.rows[0].storage_object_id}`,
    { headers: { Authorization: `Bearer ${ctx.env.SERVICE_KEY}` } }
  );
  if (!presign.ok) {
    const detail = await presign.text();
    return json({ error: "presign failed", detail }, 502);
  }
  const { downloadUrl } = await presign.json();
  return json({
    downloadUrl,
    filename: f.rows[0].name,
    mime_type: f.rows[0].mime_type,
  });
}
