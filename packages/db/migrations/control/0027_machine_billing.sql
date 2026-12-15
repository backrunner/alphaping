-- Validate with pnpm db:validate. Back up CONTROL_DB before migrating ahead of Web.
-- Older Web versions ignore both columns. Keep them when rolling Web back.
ALTER TABLE machines ADD COLUMN billing_json TEXT
  CHECK (billing_json IS NULL OR (length(billing_json) <= 512 AND json_valid(billing_json)));
ALTER TABLE machines ADD COLUMN billing_revision INTEGER NOT NULL DEFAULT 0;
