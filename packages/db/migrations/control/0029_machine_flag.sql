-- Apply before Web. Both columns can stay in place on rollback.
ALTER TABLE machines ADD COLUMN flag_country TEXT
  CHECK (flag_country IS NULL OR flag_country GLOB '[A-Z][A-Z]');
ALTER TABLE machines ADD COLUMN flag_position TEXT NOT NULL DEFAULT 'before'
  CHECK (flag_position IN ('before','after'));
