// Presign an upload URL and insert a placeholder node row.
// POST { parent_id?: uuid, name: string, mime_type?: string, size_bytes: number }
// Response: { uploadUrl, node, objectId }
// Platform cap: 10 MB per file.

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

const MAX_BYTES = 10 * 1024 * 1024;

export async function handler(req, ctx) {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (!ctx.user) return json({ error: "unauthorized" }, 401);

  const { parent_id, name, mime_type, size_bytes } = await req.json();
  if (!name) return json({ error: "name required" }, 400);
  if (typeof size_bytes !== "number" || size_bytes <= 0)
    return json({ error: "size_bytes required" }, 400);
  if (size_bytes > MAX_BYTES)
    return json({ error: "file exceeds 10 MB platform limit" }, 413);

  if (parent_id) {
    const p = await ctx.db.query(
      "SELECT 1 FROM nodes WHERE id = $1 AND owner_id = $2 AND is_folder = true",
      [parent_id, ctx.user.id]
    );
    if (p.rows.length === 0)
      return json({ error: "parent folder not found" }, 404);
  }

  // Presign via platform storage API.
  const presign = await fetch(
    `https://api.butterbase.ai/storage/${ctx.env.APP_ID}/upload`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ctx.env.SERVICE_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        filename: name,
        contentType: mime_type || "application/octet-stream",
        sizeBytes: size_bytes,
      }),
    }
  );
  if (!presign.ok) {
    const detail = await presign.text();
    return json({ error: "presign failed", detail }, 502);
  }
  const { uploadUrl, objectId } = await presign.json();

  // Insert node row. If the client never PUTs to uploadUrl, this row points at
  // a non-existent object and download will 404 cleanly.
  const node = await ctx.db.query(
    `INSERT INTO nodes
       (owner_id, parent_id, name, is_folder, mime_type, size_bytes, storage_object_id)
     VALUES ($1, $2, $3, false, $4, $5, $6)
     RETURNING id, name, mime_type, size_bytes, parent_id, created_at`,
    [
      ctx.user.id,
      parent_id || null,
      String(name).slice(0, 255),
      mime_type || null,
      size_bytes,
      objectId,
    ]
  );

  return json({ uploadUrl, objectId, node: node.rows[0] });
}
