# WINC private artwork intake · IT handoff

Please confirm the destination environment and owner before any originals are sent. Do not send passwords, private keys, service tokens or long-lived credentials in chat.

## For the client operating a separate AWS environment

Please confirm whether the client wants delivery of private files, a software release, or both. For files, please provide a client-managed upload portal or short-lived S3 presigned PUT URLs, one unique key per file, limited to a dedicated private intake prefix. Keep S3 Block Public Access enabled. Please specify expiry, required content type, checksum headers, file size limits and a way to confirm byte counts and SHA-256 after upload. Use unguessable new keys to avoid replacing existing files. Transfer the URLs through a secure channel. A client operator may alternatively retrieve the verified files directly. No public links or Git commits containing assets.

For a software release, provide the intended repository, target branch, deployment owner and staging procedure. The client can review a PR and deploy using its existing authorised pipeline. A source code push alone does not deliver private files. This implementation targets Supabase Storage, not an arbitrary S3 endpoint. An S3-only environment needs a separate transfer or integration.

## For the existing self-hosted Supabase deployment

Please report available storage on the actual object volume, available inodes, quotas, backups, largest allowed request through each proxy and the configured per-file limit. If the repo Compose layout matches the host, run from the deployment directory and share only the non-secret results.

```sh
docker compose --env-file deploy/compose.env ps --services --status running
docker compose --env-file deploy/compose.env exec -T storage df -h /var/lib/storage
docker compose --env-file deploy/compose.env exec -T storage df -i /var/lib/storage
docker compose --env-file deploy/compose.env exec -T storage printenv FILE_SIZE_LIMIT
```

1. Confirm adequate room for the measured batch, future growth, temporary operations and backups. Verify volume persistence, encryption and restore procedures. The P6 client limit is 100 MiB per individual file. Test the effective proxy limit in staging.
2. Review the schema and existing policies. Back up the database. Apply pending migrations in order in staging, including 20261216140000_product_processing_rules.sql and 20261216142000_private_artwork.sql. The private migration intentionally fails if the bucket already exists. Do not reuse a public bucket.
3. A database administrator grants only authorised catalogue editors a row in public.artwork_operators by verified Auth user_id. Remove that row to revoke intake access. Keep all privileged credentials server-side.
4. Build and deploy the matching frontend. In Admin → Products → Artwork centre → Upload private originals, test a harmless model and companions. Confirm denial for guests and ordinary users, including a direct public-object request. Verify authorised readback hashes, duplicate detection, retry and unchanged public product paths. Repeat after production approval.
5. The manifest in public.artwork_intakes maps original names to private sha256/<digest> objects. Interrupted batches can leave unreferenced blobs. Reconcile by hash before any cleanup. Never delete shared blobs on a failed batch. Promote only separately reviewed display derivatives via the existing product model flow.

## WIN-CYC UAT · factory review before transfer

Use the existing Nginx-fronted Compose project at /srv/wincyc-uat on wincyc1.tunebrighthk.com. Keep the original site and other VPS projects unchanged. Do not start a second HTTPS proxy. Record the current frontend image, verify a database backup, review pending migrations and apply the two above followed by 20261216150000_private_catalogues.sql. Replace only the UAT frontend. On failure restore the previous frontend image and suspend intake. Preserve all private manifests, objects and review snapshots.

Run bash deploy/scripts/artwork-preflight.sh on the server. Pass the measured batch bytes and an explicit operating reserve in bytes to test disk headroom. Check inodes and limits separately. Missing relations or a missing private bucket block intake even if the disk test passes.

1. In Artwork centre → 3D Artwork Library, verify access using an authorised operator and a denied account. Import the private JSON index, review the two views, then save and reload. A snapshot includes supplier names, file paths and thumbnails. Keep it outside Git and public assets. A saved index does not create products or transfer models.
2. Filter by product family then supplier. Keep production folders as separate provenance. Resolve conflicting statuses with the factory. A digest identifies bytes, not a SKU. Preserve every source path. Verify intended use, scale and variants before publishing.
3. Pilot five to ten approved models including referenced companions. Keep test files separate. Quarantine inconsistent STL triangle counts for a factory re-export. Arrange a private large-object route for originals above 100 MiB. Do not split a mesh or substitute a simplified derivative as its original.
4. Continue with batches of roughly 100–200 MiB, one file at a time. Compare SHA-256, bytes and manifest against the source after each upload. Resume from the last verified object. Retain the original archive. Review derivatives separately before public release or client delivery.
