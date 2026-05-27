// Generate a presigned download URL for an owned file node.
// GET ?id=<uuid>
// Response: { downloadUrl, filename, mime_type }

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

  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  if (!id) return json({ error: "id required" }, 400);

  const r = await ctx.db.query(
    `SELECT name, mime_type, storage_object_id
       FROM nodes
      WHERE id = $1 AND owner_id = $2 AND is_folder = false`,
    [id, ctx.user.id]
  );
  if (r.rows.length === 0) return json({ error: "not found" }, 404);
  const node = r.rows[0];
  if (!node.storage_object_id) return json({ error: "no file" }, 404);

  const presign = await fetch(
    `https://api.butterbase.ai/storage/${ctx.env.APP_ID}/download/${node.storage_object_id}`,
    { headers: { Authorization: `Bearer ${ctx.env.SERVICE_KEY}` } }
  );
  if (!presign.ok) {
    const detail = await presign.text();
    return json({ error: "presign failed", detail }, 502);
  }
  const { downloadUrl } = await presign.json();
  return json({ downloadUrl, filename: node.name, mime_type: node.mime_type });
}
