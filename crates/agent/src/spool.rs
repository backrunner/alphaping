use std::{
    fs,
    path::{Path, PathBuf},
};

use alphaping_protocol::{
    compress_message, decode_message, encode_message,
    v1::{AgentCommandResult, ContainerInventory, MachineReport, MetricSample, ProbeResult},
};
use anyhow::{Context, Result, bail};
use rusqlite::{Connection, OpenFlags, OptionalExtension, params};
use uuid::Uuid;

mod capacity;
mod commands;
mod probes;
pub use commands::PendingCommand;

const QUARANTINE_REDRIVE_MS: i64 = 3_600_000;
const MAX_DELIVERY_ATTEMPTS: i64 = 8;
const REDRIVE_BATCH: u32 = 64;

#[derive(Debug, Clone)]
pub struct PendingDelivery {
    pub report_id: Vec<u8>,
    pub nominal_minute_ms: i64,
    pub payload: Vec<u8>,
    pub attempt_count: u32,
}

pub struct Spool {
    connection: Connection,
    path: PathBuf,
    config_key: Option<[u8; 32]>,
}

impl Spool {
    #[cfg(test)]
    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        let path = path.as_ref().to_path_buf();
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let connection = Connection::open(&path)?;
        let mut spool = Self::from_connection(connection, path)?;
        spool.protect_probe_config(&[7; 32])?;
        Ok(spool)
    }

    pub fn create(path: impl AsRef<Path>, initial_client_sequence: u64) -> Result<Self> {
        if initial_client_sequence == 0
            || initial_client_sequence > alphaping_protocol::MAX_SEQUENCE
        {
            bail!("initial client sequence is outside the protocol range");
        }
        let path = path.as_ref().to_path_buf();
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let mut options = fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        options.open(&path).with_context(|| {
            format!(
                "spool already exists or cannot be created at {}",
                path.display()
            )
        })?;
        let mut spool = match Self::open_existing(&path) {
            Ok(spool) => spool,
            Err(error) => {
                let _ = fs::remove_file(&path);
                return Err(error);
            }
        };
        spool.set_transport_sequence(initial_client_sequence - 1)?;
        Ok(spool)
    }

    pub fn open_existing(path: impl AsRef<Path>) -> Result<Self> {
        let path = path.as_ref().to_path_buf();
        protect_spool_files(&path)?;
        let connection = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_WRITE)
            .with_context(|| {
                format!(
                    "registered Agent spool is missing or unreadable at {}; re-enrollment is required",
                    path.display()
                )
            })?;
        Self::from_connection(connection, path)
    }

    fn from_connection(connection: Connection, path: PathBuf) -> Result<Self> {
        connection.execute_batch(
            "PRAGMA busy_timeout = 5000;
             PRAGMA auto_vacuum = INCREMENTAL;
             PRAGMA journal_mode = WAL;
             PRAGMA synchronous = FULL;
             PRAGMA secure_delete = ON;
             PRAGMA foreign_keys = ON;
             PRAGMA temp_store = MEMORY;
             PRAGMA wal_autocheckpoint = 1000;
             CREATE TABLE IF NOT EXISTS meta (
               key TEXT PRIMARY KEY NOT NULL,
               value INTEGER NOT NULL
             ) WITHOUT ROWID;
             CREATE TABLE IF NOT EXISTS meta_blobs (
               key TEXT PRIMARY KEY NOT NULL,
               value BLOB NOT NULL
             ) WITHOUT ROWID;
             CREATE TABLE IF NOT EXISTS samples (
               id INTEGER PRIMARY KEY AUTOINCREMENT,
               sample_bucket INTEGER NOT NULL UNIQUE,
               observed_at INTEGER NOT NULL,
               payload BLOB NOT NULL,
               created_at INTEGER NOT NULL
             );
             CREATE TABLE IF NOT EXISTS container_snapshots (
               nominal_minute INTEGER PRIMARY KEY NOT NULL,
               observed_at INTEGER NOT NULL,
               payload BLOB NOT NULL,
               created_at INTEGER NOT NULL
             ) WITHOUT ROWID;
             CREATE TABLE IF NOT EXISTS deliveries (
               report_id BLOB PRIMARY KEY NOT NULL,
               nominal_minute INTEGER NOT NULL UNIQUE,
               payload BLOB NOT NULL,
               payload_hash BLOB NOT NULL,
               created_at INTEGER NOT NULL,
               next_attempt_at INTEGER NOT NULL,
               attempt_count INTEGER NOT NULL DEFAULT 0,
               state TEXT NOT NULL DEFAULT 'pending'
                 CHECK (state IN ('pending', 'quarantined')),
               last_error_code TEXT,
               catalog_digest BLOB,
               catalog_included INTEGER NOT NULL DEFAULT 0
             ) WITHOUT ROWID;
             CREATE TABLE IF NOT EXISTS delivery_samples (
               report_id BLOB NOT NULL REFERENCES deliveries(report_id) ON DELETE CASCADE,
               sample_id INTEGER NOT NULL REFERENCES samples(id) ON DELETE RESTRICT,
               PRIMARY KEY (report_id, sample_id)
             ) WITHOUT ROWID;
             CREATE INDEX IF NOT EXISTS delivery_samples_sample_idx
               ON delivery_samples (sample_id);
             CREATE TABLE IF NOT EXISTS probe_config (
               singleton INTEGER PRIMARY KEY NOT NULL CHECK (singleton = 1),
               revision INTEGER NOT NULL,
               payload BLOB NOT NULL,
               updated_at INTEGER NOT NULL
             ) WITHOUT ROWID;
             CREATE TABLE IF NOT EXISTS probe_results (
               execution_id BLOB PRIMARY KEY NOT NULL,
               nominal_minute INTEGER NOT NULL,
               observed_at INTEGER NOT NULL,
               payload BLOB NOT NULL,
               created_at INTEGER NOT NULL
             ) WITHOUT ROWID;
             CREATE INDEX IF NOT EXISTS probe_results_minute_idx
               ON probe_results (nominal_minute, observed_at);
             CREATE TABLE IF NOT EXISTS agent_commands (
               command_id TEXT PRIMARY KEY NOT NULL,
               payload BLOB NOT NULL,
               state TEXT NOT NULL CHECK (state IN ('pending', 'running', 'completed')),
               attempt_count INTEGER NOT NULL DEFAULT 0,
               attempt_limit INTEGER NOT NULL,
               next_attempt_at INTEGER NOT NULL,
               created_at INTEGER NOT NULL,
               updated_at INTEGER NOT NULL
             ) WITHOUT ROWID;
             CREATE INDEX IF NOT EXISTS agent_commands_due_idx
               ON agent_commands (state, next_attempt_at);
             CREATE TABLE IF NOT EXISTS agent_command_results (
               command_id TEXT PRIMARY KEY NOT NULL,
               payload BLOB NOT NULL,
               completed_at INTEGER NOT NULL
             ) WITHOUT ROWID;
             CREATE TABLE IF NOT EXISTS delivery_command_results (
               report_id BLOB NOT NULL REFERENCES deliveries(report_id) ON DELETE CASCADE,
               command_id TEXT NOT NULL REFERENCES agent_command_results(command_id) ON DELETE RESTRICT,
               PRIMARY KEY (report_id, command_id)
             ) WITHOUT ROWID;
             CREATE TABLE IF NOT EXISTS data_gaps (
               hour_start INTEGER PRIMARY KEY NOT NULL,
               dropped_samples INTEGER NOT NULL,
               reason TEXT NOT NULL,
               updated_at INTEGER NOT NULL
             ) WITHOUT ROWID;",
        )?;
        ensure_delivery_columns(&connection)?;
        connection.execute(
            "CREATE INDEX IF NOT EXISTS deliveries_due_idx
             ON deliveries (state, next_attempt_at, nominal_minute)",
            [],
        )?;
        connection.execute(
            "INSERT OR IGNORE INTO meta (key, value) VALUES ('transport_sequence', 0)",
            [],
        )?;
        connection.execute(
            "INSERT OR IGNORE INTO meta (key, value) VALUES ('applied_config_revision', 0)",
            [],
        )?;
        connection.execute(
            "INSERT OR IGNORE INTO meta (key, value) VALUES ('live_sequence', 0)",
            [],
        )?;
        connection.execute(
            "INSERT OR IGNORE INTO meta (key, value) VALUES ('endpoint_next_attempt_at', 0)",
            [],
        )?;
        let has_encrypted = connection
            .prepare("PRAGMA table_info(probe_config)")?
            .query_map([], |row| row.get::<_, String>(1))?
            .collect::<rusqlite::Result<Vec<_>>>()?
            .iter()
            .any(|name| name == "encrypted");
        if !has_encrypted {
            connection.execute(
                "ALTER TABLE probe_config ADD COLUMN encrypted INTEGER NOT NULL DEFAULT 0",
                [],
            )?;
        }
        Ok(Self {
            connection,
            path,
            config_key: None,
        })
    }

    fn set_transport_sequence(&mut self, sequence: u64) -> Result<()> {
        let sequence =
            i64::try_from(sequence).context("transport sequence is outside SQLite range")?;
        self.connection.execute(
            "UPDATE meta SET value = ? WHERE key = 'transport_sequence'",
            [sequence],
        )?;
        Ok(())
    }

    pub fn reset_transport_sequence(&mut self) -> Result<()> {
        self.set_transport_sequence(0)
    }

    pub fn endpoint_next_attempt_at(&self, now_ms: i64) -> Result<i64> {
        let value: i64 = self.connection.query_row(
            "SELECT value FROM meta WHERE key = 'endpoint_next_attempt_at'",
            [],
            |row| row.get(0),
        )?;
        Ok(value.clamp(0, now_ms.saturating_add(300_000)))
    }

    pub fn set_endpoint_next_attempt_at(&self, next_attempt_at_ms: i64) -> Result<()> {
        self.connection.execute(
            "UPDATE meta SET value = ? WHERE key = 'endpoint_next_attempt_at'",
            [next_attempt_at_ms.max(0)],
        )?;
        Ok(())
    }

    pub fn transport_sequence(&self) -> Result<u64> {
        let sequence: i64 = self.connection.query_row(
            "SELECT value FROM meta WHERE key = 'transport_sequence'",
            [],
            |row| row.get(0),
        )?;
        u64::try_from(sequence).context("transport sequence is invalid")
    }

    pub fn reconcile_sequence_checkpoint(&mut self, checkpoint: u64) -> Result<u64> {
        if checkpoint > alphaping_protocol::MAX_SEQUENCE {
            bail!("transport sequence checkpoint exceeds the protocol limit");
        }
        let mut sequence = self.transport_sequence()?;
        if sequence < checkpoint {
            self.set_transport_sequence(checkpoint)?;
            sequence = checkpoint;
        }
        if sequence > alphaping_protocol::MAX_SEQUENCE {
            bail!("transport sequence exceeds the protocol limit");
        }
        Ok(sequence)
    }

    pub fn append_sample(&mut self, sample: &MetricSample, now_ms: i64) -> Result<bool> {
        if sample.observed_at_ms <= 0 {
            bail!("sample timestamp must be positive");
        }
        let inserted = self.connection.execute(
            "INSERT OR IGNORE INTO samples (sample_bucket, observed_at, payload, created_at)
             VALUES (?, ?, ?, ?)",
            params![
                sample.observed_at_ms,
                sample.observed_at_ms,
                encode_message(sample),
                now_ms
            ],
        )?;
        Ok(inserted == 1)
    }

    pub fn append_container_inventory(
        &self,
        inventory: &ContainerInventory,
        now_ms: i64,
    ) -> Result<()> {
        if inventory.observed_at_ms <= 0 {
            bail!("container inventory timestamp must be positive");
        }
        let nominal_minute = inventory.observed_at_ms.div_euclid(60_000) * 60_000;
        self.connection.execute(
            "INSERT INTO container_snapshots (nominal_minute, observed_at, payload, created_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(nominal_minute) DO UPDATE SET
               observed_at = excluded.observed_at, payload = excluded.payload,
               created_at = excluded.created_at
             WHERE excluded.observed_at >= container_snapshots.observed_at",
            params![
                nominal_minute,
                inventory.observed_at_ms,
                encode_message(inventory),
                now_ms
            ],
        )?;
        Ok(())
    }

    pub fn create_next_delivery(
        &mut self,
        machine_pk: u64,
        workspace_pk: u64,
        now_ms: i64,
    ) -> Result<Option<Vec<u8>>> {
        let current_minute = now_ms.div_euclid(60_000) * 60_000;
        let mut stale_minutes = 0_u32;
        let nominal_minute = loop {
            let Some(minute) = self
                .connection
                .query_row(
                    "SELECT (s.observed_at / 60000) * 60000
                     FROM samples s LEFT JOIN delivery_samples ds ON ds.sample_id = s.id
                     WHERE ds.sample_id IS NULL AND s.observed_at < ?
                     ORDER BY s.observed_at LIMIT 1",
                    [current_minute],
                    |row| row.get::<_, i64>(0),
                )
                .optional()?
            else {
                return Ok(None);
            };
            // A minute that already has a delivery can never accept another one;
            // park leftover samples on that delivery so they resolve with it
            // instead of permanently blocking newer minutes.
            let existing = self
                .connection
                .query_row(
                    "SELECT report_id FROM deliveries WHERE nominal_minute = ?",
                    [minute],
                    |row| row.get::<_, Vec<u8>>(0),
                )
                .optional()?;
            let Some(report_id) = existing else {
                break minute;
            };
            self.connection.execute(
                "INSERT OR IGNORE INTO delivery_samples (report_id, sample_id)
                 SELECT ?, s.id FROM samples s
                 LEFT JOIN delivery_samples ds ON ds.sample_id = s.id
                 WHERE ds.sample_id IS NULL AND s.observed_at >= ? AND s.observed_at < ?",
                params![report_id, minute, minute + 60_000],
            )?;
            stale_minutes += 1;
            if stale_minutes >= 256 {
                return Ok(None);
            }
        };

        let mut statement = self.connection.prepare(
            "SELECT s.id, s.payload FROM samples s
             LEFT JOIN delivery_samples ds ON ds.sample_id = s.id
             WHERE ds.sample_id IS NULL AND s.observed_at >= ? AND s.observed_at < ?
             ORDER BY s.observed_at LIMIT ?",
        )?;
        let rows = statement.query_map(
            params![
                nominal_minute,
                nominal_minute + 60_000,
                i64::try_from(alphaping_protocol::MAX_REPORT_SAMPLES)?
            ],
            |row| Ok((row.get::<_, i64>(0)?, row.get::<_, Vec<u8>>(1)?)),
        )?;
        let mut sample_ids = Vec::with_capacity(alphaping_protocol::MAX_REPORT_SAMPLES);
        let mut samples = Vec::with_capacity(alphaping_protocol::MAX_REPORT_SAMPLES);
        for row in rows {
            let (sample_id, bytes) = row?;
            sample_ids.push(sample_id);
            samples.push(decode_message::<MetricSample>(&bytes)?);
        }
        drop(statement);
        if samples.is_empty() {
            return Ok(None);
        }
        let mut container_inventory = self
            .connection
            .query_row(
                "SELECT payload FROM container_snapshots WHERE nominal_minute = ?",
                [nominal_minute],
                |row| row.get::<_, Vec<u8>>(0),
            )
            .optional()?
            .map(|bytes| decode_message::<ContainerInventory>(&bytes))
            .transpose()?;
        let catalog_digest = container_inventory
            .as_ref()
            .map(|inventory| inventory.catalog_digest.clone());
        let last_acked_catalog = self
            .connection
            .query_row(
                "SELECT value FROM meta_blobs WHERE key = 'container_catalog_digest'",
                [],
                |row| row.get::<_, Vec<u8>>(0),
            )
            .optional()?;
        let catalog_included = catalog_digest
            .as_ref()
            .is_some_and(|digest| last_acked_catalog.as_ref() != Some(digest));
        if let Some(inventory) = &mut container_inventory {
            inventory.catalog_included = catalog_included;
            if !catalog_included {
                inventory.catalog.clear();
            }
        }
        let mut probe_statement = self.connection.prepare(
            "SELECT p.execution_id, p.payload FROM probe_results p
             WHERE p.nominal_minute <= ?
             ORDER BY p.nominal_minute, p.observed_at LIMIT 512",
        )?;
        let probe_rows = probe_statement.query_map([nominal_minute], |row| {
            Ok((row.get::<_, Vec<u8>>(0)?, row.get::<_, Vec<u8>>(1)?))
        })?;
        let mut probe_result_ids = Vec::new();
        let mut probe_results = Vec::new();
        for row in probe_rows {
            let (execution_id, payload) = row?;
            probe_result_ids.push(execution_id);
            probe_results.push(decode_message::<ProbeResult>(&payload)?);
        }
        drop(probe_statement);

        let mut command_statement = self.connection.prepare(
            "SELECT r.command_id, r.payload FROM agent_command_results r
             LEFT JOIN delivery_command_results d ON d.command_id = r.command_id
             WHERE d.command_id IS NULL ORDER BY r.completed_at LIMIT 16",
        )?;
        let command_rows = command_statement.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, Vec<u8>>(1)?))
        })?;
        let mut command_result_ids = Vec::new();
        let mut command_results = Vec::new();
        for row in command_rows {
            let (command_id, payload) = row?;
            command_result_ids.push(command_id);
            command_results.push(decode_message::<AgentCommandResult>(&payload)?);
        }
        drop(command_statement);

        let report_id = Uuid::now_v7().into_bytes().to_vec();
        let mut report = MachineReport {
            report_id: report_id.clone(),
            machine_pk,
            workspace_pk,
            nominal_minute_ms: nominal_minute,
            samples,
            schema_version: 4,
            container_inventory,
            probe_results,
            applied_config_revision: self.applied_config_revision()?,
            command_results,
            agent_version: env!("CARGO_PKG_VERSION").to_owned(),
        };
        let mut payload = compress_message(&report)?;
        let max_compressed_payload = alphaping_protocol::MAX_ENVELOPE_BYTES.saturating_sub(256);
        while payload.len() > max_compressed_payload && !report.probe_results.is_empty() {
            let keep = if report.probe_results.len() > 1 {
                report.probe_results.len() / 2
            } else {
                0
            };
            report.probe_results.truncate(keep);
            probe_result_ids.truncate(keep);
            payload = compress_message(&report)?;
        }
        let payload_hash = blake3::hash(&payload);
        let transaction = self.connection.transaction()?;
        transaction.execute(
            "INSERT INTO deliveries
             (report_id, nominal_minute, payload, payload_hash, created_at, next_attempt_at)
             VALUES (?, ?, ?, ?, ?, ?)",
            params![
                report_id,
                nominal_minute,
                payload,
                payload_hash.as_bytes(),
                now_ms,
                now_ms
            ],
        )?;
        transaction.execute(
            "UPDATE deliveries SET catalog_digest = ?, catalog_included = ? WHERE report_id = ?",
            params![catalog_digest, catalog_included, report_id],
        )?;
        for sample_id in sample_ids {
            transaction.execute(
                "INSERT INTO delivery_samples (report_id, sample_id) VALUES (?, ?)",
                params![report_id, sample_id],
            )?;
        }
        for execution_id in probe_result_ids {
            transaction.execute(
                "DELETE FROM probe_results WHERE execution_id = ?",
                [execution_id],
            )?;
        }
        for command_id in command_result_ids {
            transaction.execute(
                "INSERT INTO delivery_command_results (report_id, command_id) VALUES (?, ?)",
                params![report_id, command_id],
            )?;
        }
        transaction.execute(
            "DELETE FROM container_snapshots WHERE nominal_minute = ?",
            [nominal_minute],
        )?;
        transaction.commit()?;
        Ok(Some(report_id))
    }

    pub fn next_delivery_at(&self) -> Result<Option<i64>> {
        self.connection
            .query_row(
                "SELECT MIN(next_attempt_at) FROM deliveries WHERE state = 'pending'",
                [],
                |row| row.get(0),
            )
            .context("failed to read the next delivery time")
    }

    pub fn due_delivery(&self, now_ms: i64) -> Result<Option<PendingDelivery>> {
        self.connection
            .query_row(
                "SELECT report_id, nominal_minute, payload, attempt_count
                 FROM deliveries WHERE state = 'pending' AND next_attempt_at <= ?
                 ORDER BY nominal_minute LIMIT 1",
                [now_ms],
                |row| {
                    Ok(PendingDelivery {
                        report_id: row.get(0)?,
                        nominal_minute_ms: row.get(1)?,
                        payload: row.get(2)?,
                        attempt_count: row.get(3)?,
                    })
                },
            )
            .optional()
            .context("failed to read due delivery")
    }

    pub fn next_sequence(&mut self) -> Result<u64> {
        let transaction = self.connection.transaction()?;
        let current: i64 = transaction.query_row(
            "SELECT value FROM meta WHERE key = 'transport_sequence'",
            [],
            |row| row.get(0),
        )?;
        let next = current
            .checked_add(1)
            .context("transport sequence exhausted")?;
        let next_sequence = u64::try_from(next).context("transport sequence rolled back")?;
        if next_sequence > alphaping_protocol::MAX_SEQUENCE {
            bail!("transport sequence reached the protocol limit; key rotation is required");
        }
        transaction.execute(
            "UPDATE meta SET value = ? WHERE key = 'transport_sequence'",
            [next],
        )?;
        transaction.commit()?;
        Ok(next_sequence)
    }

    pub fn begin_delivery_attempt(
        &mut self,
        report_id: &[u8],
        next_attempt_at: i64,
    ) -> Result<u64> {
        let transaction = self.connection.transaction()?;
        let current: i64 = transaction.query_row(
            "SELECT value FROM meta WHERE key = 'transport_sequence'",
            [],
            |row| row.get(0),
        )?;
        let next = current
            .checked_add(1)
            .context("transport sequence exhausted")?;
        let next_sequence = u64::try_from(next).context("transport sequence rolled back")?;
        if next_sequence > alphaping_protocol::MAX_SEQUENCE {
            bail!("transport sequence reached the protocol limit; key rotation is required");
        }
        transaction.execute(
            "UPDATE meta SET value = ? WHERE key = 'transport_sequence'",
            [next],
        )?;
        let changed = transaction.execute(
            "UPDATE deliveries SET attempt_count = attempt_count + 1,
             next_attempt_at = ?, last_error_code = NULL
             WHERE report_id = ? AND state = 'pending'",
            params![next_attempt_at, report_id],
        )?;
        if changed != 1 {
            bail!("Agent delivery is no longer pending");
        }
        transaction.commit()?;
        Ok(next_sequence)
    }

    pub fn next_live_sequence(&mut self, session_id: &[u8]) -> Result<u64> {
        if session_id.len() != 16 {
            bail!("live session ID must be 16 bytes");
        }
        let transaction = self.connection.transaction()?;
        let stored = transaction
            .query_row(
                "SELECT value FROM meta_blobs WHERE key = 'live_session_id'",
                [],
                |row| row.get::<_, Vec<u8>>(0),
            )
            .optional()?;
        if stored.as_deref() != Some(session_id) {
            transaction.execute(
                "INSERT INTO meta_blobs (key, value) VALUES ('live_session_id', ?)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                [session_id],
            )?;
            transaction.execute("UPDATE meta SET value = 0 WHERE key = 'live_sequence'", [])?;
        }
        let current: i64 = transaction.query_row(
            "SELECT value FROM meta WHERE key = 'live_sequence'",
            [],
            |row| row.get(0),
        )?;
        let next = current.checked_add(1).context("live sequence exhausted")?;
        if next > 1_000_000 {
            bail!("live sequence exceeded the session limit");
        }
        transaction.execute(
            "UPDATE meta SET value = ? WHERE key = 'live_sequence'",
            [next],
        )?;
        transaction.commit()?;
        u64::try_from(next).context("live sequence rolled back")
    }

    pub fn mark_failure(
        &self,
        report_id: &[u8],
        next_attempt_at: i64,
        error_code: &str,
    ) -> Result<()> {
        self.connection.execute(
            "UPDATE deliveries SET attempt_count = attempt_count + 1,
             next_attempt_at = ?, last_error_code = ? WHERE report_id = ?",
            params![next_attempt_at, error_code, report_id],
        )?;
        Ok(())
    }

    pub fn reschedule_delivery(
        &self,
        report_id: &[u8],
        next_attempt_at: i64,
        error_code: &str,
    ) -> Result<()> {
        let changed = self.connection.execute(
            "UPDATE deliveries SET next_attempt_at = ?, last_error_code = ?
             WHERE report_id = ? AND state = 'pending'",
            params![next_attempt_at, error_code, report_id],
        )?;
        if changed != 1 {
            bail!("Agent delivery is no longer pending");
        }
        Ok(())
    }

    pub fn quarantine_delivery(
        &mut self,
        report_id: &[u8],
        error_code: &str,
        now_ms: i64,
    ) -> Result<()> {
        let transaction = self.connection.transaction()?;
        let changed = transaction.execute(
            "UPDATE deliveries SET state = 'quarantined', last_error_code = ?,
             next_attempt_at = ?
             WHERE report_id = ? AND state = 'pending'",
            params![
                error_code,
                now_ms.saturating_add(QUARANTINE_REDRIVE_MS),
                report_id
            ],
        )?;
        if changed != 1 {
            bail!("Agent delivery is no longer pending");
        }
        transaction.execute(
            "DELETE FROM delivery_command_results WHERE report_id = ?",
            [report_id],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub fn redrive_quarantined(&self, now_ms: i64) -> Result<usize> {
        self.connection
            .execute(
                "UPDATE deliveries SET state = 'pending' WHERE report_id IN (
                   SELECT report_id FROM deliveries
                   WHERE state = 'quarantined' AND next_attempt_at <= ?
                     AND attempt_count < ? AND last_error_code IS NOT 'payload_too_large'
                   ORDER BY nominal_minute LIMIT ?)",
                params![now_ms, MAX_DELIVERY_ATTEMPTS, i64::from(REDRIVE_BATCH)],
            )
            .context("failed to redrive quarantined deliveries")
    }

    pub fn wake_backlog(&self, retry_at: i64, limit: u32) -> Result<usize> {
        if limit == 0 || limit > 64 {
            bail!("delivery wake batch must be between 1 and 64");
        }
        self.connection
            .execute(
                "UPDATE deliveries SET next_attempt_at = ? WHERE report_id IN (
                   SELECT report_id FROM deliveries
                   WHERE state = 'pending' AND next_attempt_at > ?
                   ORDER BY nominal_minute LIMIT ?
                 )",
                params![retry_at, retry_at, limit],
            )
            .context("failed to wake delivery backlog")
    }

    pub fn acknowledge(&mut self, report_id: &[u8]) -> Result<bool> {
        let transaction = self.connection.transaction()?;
        let catalog = transaction
            .query_row(
                "SELECT catalog_digest, catalog_included FROM deliveries WHERE report_id = ?",
                [report_id],
                |row| Ok((row.get::<_, Option<Vec<u8>>>(0)?, row.get::<_, bool>(1)?)),
            )
            .optional()?;
        let sample_ids = {
            let mut statement = transaction
                .prepare("SELECT sample_id FROM delivery_samples WHERE report_id = ?")?;
            statement
                .query_map([report_id], |row| row.get::<_, i64>(0))?
                .collect::<rusqlite::Result<Vec<_>>>()?
        };
        let command_ids = {
            let mut statement = transaction
                .prepare("SELECT command_id FROM delivery_command_results WHERE report_id = ?")?;
            statement
                .query_map([report_id], |row| row.get::<_, String>(0))?
                .collect::<rusqlite::Result<Vec<_>>>()?
        };
        transaction.execute(
            "DELETE FROM delivery_samples WHERE report_id = ?",
            [report_id],
        )?;
        let deleted_delivery =
            transaction.execute("DELETE FROM deliveries WHERE report_id = ?", [report_id])?;
        if let Some((Some(digest), true)) = catalog {
            transaction.execute(
                "INSERT INTO meta_blobs (key, value) VALUES ('container_catalog_digest', ?)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                [digest],
            )?;
        }
        let mut deleted_samples = 0;
        for sample_id in sample_ids {
            deleted_samples +=
                transaction.execute("DELETE FROM samples WHERE id = ?", [sample_id])?;
        }
        for command_id in command_ids {
            transaction.execute(
                "DELETE FROM agent_command_results WHERE command_id = ?",
                [&command_id],
            )?;
            transaction.execute(
                "DELETE FROM agent_commands WHERE command_id = ? AND state = 'completed'",
                [&command_id],
            )?;
        }
        transaction.commit()?;
        Ok(deleted_delivery == 1 && deleted_samples > 0)
    }

    pub fn delivery_count(&self) -> Result<u64> {
        let count: i64 = self
            .connection
            .query_row("SELECT COUNT(*) FROM deliveries", [], |row| row.get(0))
            .context("failed to count deliveries")?;
        u64::try_from(count).context("invalid delivery count")
    }

    pub fn pending_delivery_count(&self) -> Result<u64> {
        let count: i64 = self
            .connection
            .query_row(
                "SELECT COUNT(*) FROM deliveries WHERE state = 'pending'",
                [],
                |row| row.get(0),
            )
            .context("failed to count pending deliveries")?;
        u64::try_from(count).context("invalid pending delivery count")
    }
}

fn protect_spool_files(path: &Path) -> Result<()> {
    for suffix in ["", "-wal", "-shm"] {
        let mut file_path = path.as_os_str().to_os_string();
        file_path.push(suffix);
        let metadata = match fs::symlink_metadata(&file_path) {
            Ok(metadata) => metadata,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound && !suffix.is_empty() => {
                continue;
            }
            Err(error) => return Err(error.into()),
        };
        if !metadata.is_file() {
            bail!("spool files must be regular files, not symlinks");
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&file_path, fs::Permissions::from_mode(0o600))?;
        }
    }
    Ok(())
}

fn ensure_delivery_columns(connection: &Connection) -> Result<()> {
    let columns = {
        let mut statement = connection.prepare("PRAGMA table_info(deliveries)")?;
        statement
            .query_map([], |row| row.get::<_, String>(1))?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    if !columns.iter().any(|column| column == "catalog_digest") {
        connection.execute("ALTER TABLE deliveries ADD COLUMN catalog_digest BLOB", [])?;
    }
    if !columns.iter().any(|column| column == "catalog_included") {
        connection.execute(
            "ALTER TABLE deliveries ADD COLUMN catalog_included INTEGER NOT NULL DEFAULT 0",
            [],
        )?;
    }
    if !columns.iter().any(|column| column == "state") {
        connection.execute(
            "ALTER TABLE deliveries ADD COLUMN state TEXT NOT NULL DEFAULT 'pending'
             CHECK (state IN ('pending', 'quarantined'))",
            [],
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod tests;
