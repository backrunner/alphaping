-- Existing service slugs can contain a normalized target or the service ID.
ALTER TABLE services ADD COLUMN public_slug TEXT;

UPDATE services SET public_slug = lower(hex(randomblob(16))) WHERE public_slug IS NULL;

CREATE UNIQUE INDEX services_workspace_public_slug_uq ON services (workspace_id, public_slug);
