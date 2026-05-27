# butterDrive

An open-source Google Drive — files, folders, public share links — that runs
entirely on [Butterbase](https://butterbase.ai). One static page, eleven
serverless functions, two tables. No server to babysit.

**Live demo:** https://butter-drive.butterbase.dev

```
┌─────────────────────────────────────────────────┐
│  🧈 butterDrive                                  │
│  ┌───────────┬─────────────────────────────────┐ │
│  │ My files  │  My files                       │ │
│  │           │                                 │ │
│  │ ＋ Folder │  📁 Documents   📄 hello.txt    │ │
│  │ ↑ Upload  │   Folder         13 B           │ │
│  │           │                                 │ │
│  │ 13 B / 1G │                                 │ │
│  └───────────┴─────────────────────────────────┘ │
└─────────────────────────────────────────────────┘
```

## What it does

- **Files & folders.** Upload, rename, move, delete. Folder tree with breadcrumbs.
- **Drag-and-drop upload.** Or click Upload. Up to 10 MB per file (Butterbase
  platform limit).
- **Public share links.** Per-file or per-folder, optional expiry. Recipients
  don't need an account.
- **In-browser previews.** Images, video, audio, PDFs, text/markdown/CSV.
- **Email + password auth.** Per-user isolation enforced server-side on every
  endpoint.
- **One page.** `index.html` is the whole frontend. No build step. Vanilla JS,
  ~22 KB.

## What it deliberately does not do (yet)

- **Collaborative editing.** No live cursors. To edit `.docx`/`.xlsx`/`.pptx`
  in the browser you'd embed Collabora Online or OnlyOffice in an iframe — both
  are external services, not part of this recipe. Markdown/text files can be
  previewed and downloaded.
- **Files over 10 MB.** This is a Butterbase storage limit. Raise it on the
  platform side if you need more.
- **OS sync client.** Browser only.
- **OAuth providers.** Email/password only. Adding Google/GitHub sign-in is a
  Butterbase auth config away — see `manage_oauth` in the platform docs.

## Architecture

| Piece | Where |
|---|---|
| `index.html` | Single static page. Routes via URL hash. Vanilla JS, no build. |
| `schema.json` | Two-table schema: `nodes` (files + folders) and `shares`. |
| `functions/*.js` | One serverless function per HTTP endpoint. |
| Storage | Butterbase storage (Cloudflare R2 under the hood). 10 MB / file. |
| Auth | Butterbase email/password. JWT access token in `localStorage`. |

### Tables

**`nodes`** — every file or folder is a row. `is_folder` distinguishes them.
Folders reference `parent_id` self-FK with `ON DELETE CASCADE`. Files carry a
`storage_object_id` pointing at the Butterbase storage object.

**`shares`** — opaque token → node id. Optional `expires_at`. `permission` is
`'read'` for now. Cascades on node delete.

### Functions

| Function | Method | Auth | Purpose |
|---|---|---|---|
| `me` | GET | user | Profile + storage usage tally. |
| `nodes-list` | GET | user | List children of a folder, with breadcrumbs. |
| `nodes-create-folder` | POST | user | Make a folder. |
| `nodes-rename` | POST | user | Rename a node. |
| `nodes-move` | POST | user | Move into a different parent. Rejects cycles. |
| `nodes-delete` | POST | user | Delete a node and free its subtree's storage. |
| `files-presign-upload` | POST | user | Presign a storage upload URL and insert a placeholder node row. |
| `files-download` | GET | user | Presigned download URL for a node you own. |
| `shares-create` | POST | user | Create a public share link with optional expiry. |
| `shares-resolve` | GET | **none** | Resolve a token, return node info or browse a shared folder one level at a time. |
| `shares-download` | GET | **none** | Presigned download URL for a file inside a shared subtree. |

Every owner-side function checks `owner_id = ctx.user.id` server-side. Every
share endpoint validates the token is unexpired and that the target file is
inside the shared subtree before presigning.

## Self-hosting

1. **Create a Butterbase app** for your copy of the recipe (or use the
   [Recipes Hub](https://butterbase-recipes-hub.butterbase.dev) one-click
   clone).
2. **Apply the schema** from `schema.json` via the `manage_schema` MCP tool or
   the platform UI.
3. **Generate a service key** for storage presigns.
4. **Deploy each function** in `functions/`. Each one expects two env vars:
   - `APP_ID` — your app id (e.g. `app_abc123`).
   - `SERVICE_KEY` — a service key with storage write access.
5. **Set the auth flag** correctly: `shares-resolve` and `shares-download` use
   `auth: "none"` (public). Everything else uses `auth: "required"`.
6. **Edit `index.html`**: change the `APP_ID` constant near the top to your
   app id. Update CORS allowed origins on the app to include the URL where
   you'll serve the page.
7. **Zip and deploy** `index.html` as a `static` frontend deployment.

The whole flow takes about three minutes once you've done it once.

## Clean-room note

butterDrive is a clean-room reimplementation. The concept it explores —
"open-source Drive: files, folders, sharing" — is associated most strongly
with [Nextcloud](https://github.com/nextcloud/server) (AGPL-3.0) and
[ownCloud](https://github.com/owncloud/ocis) (Apache-2.0). Nextcloud's source
was **not** read or copied during this build; it was treated as a black-box
feature spec via its public product surface and docs only. ownCloud OCIS is
Apache-licensed and was occasionally consulted for shape, but no source was
copied. Everything in this repo is original code, licensed MIT.

If you want a *full* Nextcloud — calendars, contacts, mail, talk, photos,
groupware, mobile sync clients — you should run Nextcloud itself. butterDrive
is the focused Drive subset, rebuilt on serverless primitives.

## License

MIT. See `LICENSE`.
