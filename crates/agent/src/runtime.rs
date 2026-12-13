use std::{
    path::Path,
    sync::Arc,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use alphaping_protocol::v1::{AgentCommandType, AgentConfigSnapshot, DurableAck};
use anyhow::{Context, Result, bail};
use rand::RngExt;
use tokio::{
    sync::{mpsc, watch},
    task::JoinSet,
    time::{Instant, MissedTickBehavior, interval, interval_at, sleep_until},
};
use tracing::{error, info, warn};

use crate::{
    backoff::equal_jitter_delay,
    commands::{CommandExecution, command_result, execute_update_command},
    config::AgentConfig,
    containers::ContainerMonitor,
    key_rotation::rotated_agent_config,
    live::LiveHandle,
    probes::{ProbeMonitor, validate_config},
    sampler::Sampler,
    spool::{PendingDelivery, Spool},
    updater::{UpdateRequest, Updater},
    uploader::{UploadError, Uploader},
};

struct RuntimeControl<'a> {
    probe_monitor: &'a ProbeMonitor,
    live: &'a LiveHandle,
    config_path: &'a Path,
    config: &'a mut AgentConfig,
    container_monitor: &'a mut Option<ContainerMonitor>,
}

const TRANSPORT_SEQUENCE_RESERVATION: u64 = 1_024;
const BACKLOG_WAKE_BATCH: u32 = 4;
const DELIVERY_CREATE_BATCH: u32 = 64;
const MAX_MATERIALIZED_PENDING_DELIVERIES: u64 = 16;

pub async fn run(
    config_path: &Path,
    mut service_shutdown: Option<watch::Receiver<bool>>,
    on_ready: impl FnOnce() -> Result<()>,
) -> Result<()> {
    let mut config = AgentConfig::load(config_path)?;
    #[cfg(target_os = "macos")]
    if config.credential_storage == crate::config::CredentialStorage::RestrictedFile {
        warn!(
            credential_storage = "restricted_file",
            "macOS System Keychain capability is unavailable; Agent credentials use the restricted config file"
        );
    }
    let startup_now = unix_time_ms()?;
    let mut spool = Spool::open_existing(&config.spool_path)?;
    spool.configure_capacity(config.max_spool_bytes)?;
    spool.protect_probe_config(&config.identity_private_key()?)?;
    spool.reconcile_sequence_checkpoint(config.transport_sequence_checkpoint)?;
    spool.reconcile_pending_windows_update(env!("CARGO_PKG_VERSION"), startup_now)?;
    let mut sampler = Sampler::new()?;
    let initial_probe_config = spool.load_probe_config()?;
    let (probe_monitor, mut probe_results) =
        ProbeMonitor::start(config.agent_id.clone(), initial_probe_config)?;
    let mut container_monitor = config
        .container_monitoring_enabled
        .then(ContainerMonitor::start);
    let mut uploader = Uploader::new(
        config.endpoint.clone(),
        config.agent_id.as_bytes().to_vec(),
        config.key_epoch,
        config.data_key()?,
        config.nonce_prefix()?,
    )?;
    let live = LiveHandle::start(config.machine_pk);
    let updater = match Updater::new(&config, config_path, unix_time_ms()?) {
        Ok(updater) => Some(Arc::new(updater)),
        Err(error) => {
            warn!(error = %error, "automatic updates are unavailable for this Agent build");
            None
        }
    };

    let mut sample_tick = interval(Duration::from_secs(config.sample_interval_seconds));
    sample_tick.set_missed_tick_behavior(MissedTickBehavior::Skip);
    let mut report_tick = interval(Duration::from_secs(config.report_interval_seconds));
    report_tick.set_missed_tick_behavior(MissedTickBehavior::Skip);
    let mut next_upload = queue_deadline(spool.next_delivery_at()?)?;
    let mut upload_not_before = queue_deadline(
        Some(spool.endpoint_next_attempt_at(startup_now)?).filter(|due| *due > startup_now),
    )?
    .unwrap_or_else(Instant::now);
    let mut endpoint_failures = 0_u32;
    let mut last_persisted_container_at = 0_i64;
    let mut next_command = queue_deadline(spool.next_command_at()?)?;
    let update_jitter = rand::rng().random_range(0..=30 * 60);
    let mut automatic_update_tick = interval_at(
        Instant::now() + Duration::from_secs(6 * 60 * 60 + update_jitter),
        Duration::from_secs(6 * 60 * 60),
    );
    automatic_update_tick.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let (command_result_tx, mut command_result_rx) = mpsc::channel::<CommandExecution>(1);
    let (automatic_result_tx, mut automatic_result_rx) = mpsc::channel::<bool>(1);
    let mut uploads = JoinSet::new();
    let mut command_in_flight = false;
    let mut automatic_update_in_flight = false;
    on_ready()?;
    info!("agent started");

    loop {
        tokio::select! {
            _ = sample_tick.tick() => {
                let now = unix_time_ms()?;
                let sample = sampler.sample(now);
                let inserted = match spool.append_sample(&sample, now) {
                    Ok(inserted) => inserted,
                    Err(error) => {
                        error!(error = %error, "sample could not be persisted; durable upload remains active");
                        false
                    }
                };
                if inserted
                    && let Err(error) = live.send_snapshot(&mut spool, config.machine_pk, &sample, now)
                {
                    warn!(error = %error, "live snapshot was dropped");
                }
                if let Some(inventory) = container_monitor.as_ref().and_then(ContainerMonitor::snapshot)
                    && inventory.observed_at_ms > last_persisted_container_at
                {
                    match spool.append_container_inventory(&inventory, now) {
                        Ok(()) => last_persisted_container_at = inventory.observed_at_ms,
                        Err(error) => error!(error = %error, "failed to persist container inventory"),
                    }
                }
                match spool.enforce_capacity(config.max_spool_bytes, now) {
                    Ok(capacity) if capacity.compacted_samples > 0 || capacity.dropped_samples > 0 || capacity.evicted_deliveries > 0 => {
                        warn!(compacted_samples = capacity.compacted_samples, dropped_samples = capacity.dropped_samples,
                            evicted_deliveries = capacity.evicted_deliveries,
                            "spool pressure reduced retained data");
                    }
                    Ok(_) => {}
                    Err(error) => warn!(error = %error, "spool maintenance failed; durable upload remains active"),
                }
            }
            _ = report_tick.tick() => {
                let now = unix_time_ms()?;
                if let Some(inventory) = container_monitor.as_ref().and_then(ContainerMonitor::snapshot)
                    && inventory.observed_at_ms > last_persisted_container_at
                {
                    match spool.append_container_inventory(&inventory, now) {
                        Ok(()) => last_persisted_container_at = inventory.observed_at_ms,
                        Err(error) => error!(error = %error, "failed to persist container inventory"),
                    }
                }
                match spool.redrive_quarantined(now) {
                    Ok(0) => {}
                    Ok(redriven) => info!(redriven, "quarantined durable reports rescheduled"),
                    Err(error) => warn!(error = %error, "quarantined report redrive failed"),
                }
                materialize_deliveries(
                    &mut spool,
                    config.machine_pk,
                    config.workspace_pk,
                    now,
                    DELIVERY_CREATE_BATCH,
                )?;
                next_upload = queue_deadline(spool.next_delivery_at()?)?;
            }
            _ = wait_for_queue(next_upload.map(|due| due.max(upload_not_before))), if uploads.is_empty() => {
                let now = unix_time_ms()?;
                if spool.endpoint_next_attempt_at(now)? > now {
                    upload_not_before = queue_deadline(Some(spool.endpoint_next_attempt_at(now)?))?
                        .unwrap_or_else(|| Instant::now() + Duration::from_secs(1));
                } else {
                    start_due_upload(
                        &mut uploads,
                        &mut spool,
                        &uploader,
                        &mut config,
                        config_path,
                        now,
                    )?;
                    upload_not_before = Instant::now() + Duration::from_secs(1);
                }
                next_upload = queue_deadline(spool.next_delivery_at()?)?;
            }
            Some(completion) = uploads.join_next(), if !uploads.is_empty() => {
                let completion = completion.context("durable upload task failed")?;
                let now = unix_time_ms()?;
                let outcome = finish_upload(
                    completion,
                    &mut spool,
                    &mut uploader,
                    &mut RuntimeControl {
                        probe_monitor: &probe_monitor,
                        live: &live,
                        config_path,
                        config: &mut config,
                        container_monitor: &mut container_monitor,
                    },
                    &mut endpoint_failures,
                    now,
                )?;
                upload_not_before = outcome.next_upload_not_before;
                if outcome.acknowledged {
                    materialize_deliveries(
                        &mut spool,
                        config.machine_pk,
                        config.workspace_pk,
                        now,
                        BACKLOG_WAKE_BATCH,
                    )?;
                }
                next_upload = queue_deadline(spool.next_delivery_at()?)?;
                next_command = queue_deadline(spool.next_command_at()?)?;
                if outcome.schedule_changed {
                    sample_tick = interval(Duration::from_secs(config.sample_interval_seconds));
                    sample_tick.set_missed_tick_behavior(MissedTickBehavior::Skip);
                    report_tick = interval(Duration::from_secs(config.report_interval_seconds));
                    report_tick.set_missed_tick_behavior(MissedTickBehavior::Skip);
                }
            }
            _ = wait_for_queue(next_command), if !command_in_flight && !automatic_update_in_flight => {
                command_in_flight = start_due_command(
                    &mut spool,
                    container_monitor.as_ref(),
                    updater.clone(),
                    &command_result_tx,
                    unix_time_ms()?,
                )?;
                next_command = queue_deadline(spool.next_command_at()?)?;
            }
            Some(execution) = command_result_rx.recv() => {
                command_in_flight = false;
                let now = unix_time_ms()?;
                if execution.retryable
                    && execution.attempt_count < execution.command.attempt_limit
                    && execution.command.expires_at_ms > now
                {
                    warn!(
                        command_id = %execution.command.id,
                        attempt = execution.attempt_count,
                        "Agent command will be retried"
                    );
                } else if cfg!(windows) && execution.restart_required {
                    spool.record_pending_windows_update(
                        &execution.command.id,
                        &execution.result.installed_version,
                    )?;
                    info!("Windows Agent update staged; requesting service restart");
                    return Ok(());
                } else {
                    spool.complete_command(&execution.result)?;
                    if execution.restart_required {
                        info!("Agent update installed; requesting service restart");
                        return Ok(());
                    }
                }
                next_command = queue_deadline(spool.next_command_at()?)?;
            }
            _ = automatic_update_tick.tick(), if config.auto_update && updater.is_some() && !automatic_update_in_flight && !command_in_flight => {
                if let Some(updater) = updater.clone() {
                    automatic_update_in_flight = true;
                    spawn_automatic_update(updater, automatic_result_tx.clone());
                }
            }
            Some(restart_required) = automatic_result_rx.recv() => {
                automatic_update_in_flight = false;
                if restart_required {
                    info!("automatic Agent update installed; requesting service restart");
                    return Ok(());
                }
            }
            Some(result) = probe_results.recv() => {
                let now = unix_time_ms()?;
                if let Err(error) = spool.append_probe_result(&result, now) {
                    error!(error = %error, check_id = %result.check_id, "failed to persist probe result");
                }
            }
            result = tokio::signal::ctrl_c() => {
                result?;
                info!("shutdown requested");
                break;
            }
            result = wait_for_service_shutdown(&mut service_shutdown), if service_shutdown.is_some() => {
                result?;
                info!("service shutdown requested");
                break;
            }
        }
    }
    Ok(())
}

fn queue_deadline(due_ms: Option<i64>) -> Result<Option<Instant>> {
    let now_ms = unix_time_ms()?;
    // Recheck far-away wall-clock deadlines if the system time moves.
    Ok(due_ms.map(|due| {
        Instant::now() + Duration::from_millis(due.saturating_sub(now_ms).clamp(0, 15_000) as u64)
    }))
}

async fn wait_for_queue(deadline: Option<Instant>) {
    match deadline {
        Some(deadline) => sleep_until(deadline).await,
        None => std::future::pending().await,
    }
}

struct UploadCompletion {
    delivery: PendingDelivery,
    result: std::result::Result<DurableAck, UploadError>,
    retry_delay: Duration,
}

fn start_due_upload(
    uploads: &mut JoinSet<UploadCompletion>,
    spool: &mut Spool,
    uploader: &Uploader,
    config: &mut AgentConfig,
    config_path: &Path,
    now_ms: i64,
) -> Result<()> {
    if !uploads.is_empty() {
        return Ok(());
    }
    let Some(delivery) = spool.due_delivery(now_ms)? else {
        return Ok(());
    };
    let random = rand::rng().random_range(0.0..=1.0);
    let retry_delay = equal_jitter_delay(delivery.attempt_count, random);
    let next_attempt_at =
        now_ms.saturating_add(i64::try_from(retry_delay.as_millis()).unwrap_or(300_000));
    // Reserve the nonce and persist the attempt before handing off network I/O.
    // Only the main loop owns the spool and applies authenticated ACKs/key rotation.
    ensure_sequence_reservation(spool, config, config_path)?;
    let sequence = spool.begin_delivery_attempt(&delivery.report_id, next_attempt_at)?;
    let uploader = uploader.clone();
    uploads.spawn(async move {
        let result = uploader.upload(&delivery, sequence, now_ms).await;
        UploadCompletion {
            delivery,
            result,
            retry_delay,
        }
    });
    Ok(())
}

fn materialize_deliveries(
    spool: &mut Spool,
    machine_pk: u64,
    workspace_pk: u64,
    now_ms: i64,
    batch_limit: u32,
) -> Result<()> {
    let mut pending = spool.pending_delivery_count()?;
    for _ in 0..batch_limit {
        if pending >= MAX_MATERIALIZED_PENDING_DELIVERIES {
            break;
        }
        match spool.create_next_delivery(machine_pk, workspace_pk, now_ms) {
            Ok(Some(_)) => pending = pending.saturating_add(1),
            Ok(None) => break,
            Err(error) => {
                error!(error = %error, "failed to create durable report");
                break;
            }
        }
    }
    Ok(())
}

struct FinishUploadOutcome {
    schedule_changed: bool,
    acknowledged: bool,
    next_upload_not_before: Instant,
}

fn finish_upload(
    completion: UploadCompletion,
    spool: &mut Spool,
    uploader: &mut Uploader,
    control: &mut RuntimeControl<'_>,
    endpoint_failures: &mut u32,
    now_ms: i64,
) -> Result<FinishUploadOutcome> {
    let UploadCompletion {
        delivery,
        result,
        retry_delay,
    } = completion;
    let mut schedule_changed = false;
    let mut acknowledged = false;
    let next_upload_not_before = match result {
        Ok(acknowledgement) => {
            match apply_ack(
                spool,
                uploader,
                control,
                &delivery.report_id,
                &acknowledgement,
                now_ms,
            ) {
                Ok(changed) => {
                    schedule_changed = changed;
                    acknowledged = true;
                    *endpoint_failures = 0;
                    spool.set_endpoint_next_attempt_at(0)?;
                    let recovery_jitter_ms = rand::rng().random_range(0_i64..=5_000);
                    spool.wake_backlog(
                        now_ms.saturating_add(recovery_jitter_ms),
                        BACKLOG_WAKE_BATCH,
                    )?;
                    Instant::now() + Duration::from_millis(250)
                }
                Err(error) => {
                    spool.reschedule_delivery(
                        &delivery.report_id,
                        now_ms.saturating_add(300_000),
                        "local_config",
                    )?;
                    error!(error = %error, "failed to apply authenticated Agent response");
                    Instant::now() + Duration::from_secs(1)
                }
            }
        }
        Err(UploadError::PermanentStatus(status)) => {
            *endpoint_failures = 0;
            spool.set_endpoint_next_attempt_at(0)?;
            spool.quarantine_delivery(&delivery.report_id, "server_rejected_payload", now_ms)?;
            error!(
                status,
                nominal_minute_ms = delivery.nominal_minute_ms,
                "durable report was quarantined after a permanent rejection"
            );
            Instant::now() + Duration::from_secs(1)
        }
        Err(UploadError::Oversized) => {
            spool.quarantine_delivery(&delivery.report_id, "payload_too_large", now_ms)?;
            error!(
                nominal_minute_ms = delivery.nominal_minute_ms,
                "durable report exceeded the envelope limit and was quarantined"
            );
            Instant::now() + Duration::from_secs(1)
        }
        Err(UploadError::Revoked) => {
            let pause_ms = rand::rng().random_range(240_000_i64..=300_000);
            let retry_at = now_ms.saturating_add(pause_ms);
            *endpoint_failures = endpoint_failures.saturating_add(1);
            spool.set_endpoint_next_attempt_at(retry_at)?;
            spool.reschedule_delivery(&delivery.report_id, retry_at, "identity_revoked")?;
            warn!(
                retry_seconds = pause_ms / 1_000,
                "server rejected Agent credentials; pausing durable uploads"
            );
            Instant::now() + Duration::from_millis(pause_ms as u64)
        }
        Err(error) => {
            let random = rand::rng().random_range(0.0..=1.0);
            let endpoint_delay = equal_jitter_delay(*endpoint_failures, random);
            *endpoint_failures = endpoint_failures.saturating_add(1);
            let endpoint_retry_at =
                now_ms.saturating_add(i64::try_from(endpoint_delay.as_millis()).unwrap_or(300_000));
            spool.set_endpoint_next_attempt_at(endpoint_retry_at)?;
            let delivery_retry_at = now_ms
                .saturating_add(i64::try_from(retry_delay.as_millis()).unwrap_or(300_000))
                .max(endpoint_retry_at);
            spool.reschedule_delivery(&delivery.report_id, delivery_retry_at, "upload_failed")?;
            warn!(
                error = %error,
                retry_seconds = endpoint_delay.as_secs(),
                "durable report upload failed"
            );
            Instant::now() + endpoint_delay
        }
    };
    Ok(FinishUploadOutcome {
        schedule_changed,
        acknowledged,
        next_upload_not_before,
    })
}

fn ensure_sequence_reservation(
    spool: &mut Spool,
    config: &mut AgentConfig,
    config_path: &Path,
) -> Result<()> {
    let current = spool.transport_sequence()?;
    if current >= config.transport_sequence_checkpoint {
        let checkpoint = current
            .saturating_add(TRANSPORT_SEQUENCE_RESERVATION)
            .min(alphaping_protocol::MAX_SEQUENCE);
        if checkpoint == current {
            bail!("transport sequence reached the protocol limit; key rotation is required");
        }
        let mut updated = config.clone();
        updated.transport_sequence_checkpoint = checkpoint;
        updated.save(config_path)?;
        *config = updated;
    }
    Ok(())
}

fn apply_ack(
    spool: &mut Spool,
    uploader: &mut Uploader,
    control: &mut RuntimeControl<'_>,
    report_id: &[u8],
    acknowledgement: &alphaping_protocol::v1::DurableAck,
    now_ms: i64,
) -> Result<bool> {
    let mut schedule_changed = false;
    let current_revision = spool.applied_config_revision()?;
    if acknowledgement.config_revision > current_revision {
        let next = acknowledgement
            .config
            .as_ref()
            .context("server omitted the newer Agent configuration")?;
        validate_new_config(next, acknowledgement.config_revision)?;
        let mut updated = control.config.clone();
        if let Some(sample) = next.sample_interval_seconds {
            updated.sample_interval_seconds = u64::from(sample);
        }
        if let Some(report) = next.report_interval_seconds {
            updated.report_interval_seconds = u64::from(report);
        }
        if let Some(enabled) = next.container_monitoring_enabled {
            updated.container_monitoring_enabled = enabled;
        }
        schedule_changed = updated.sample_interval_seconds
            != control.config.sample_interval_seconds
            || updated.report_interval_seconds != control.config.report_interval_seconds;
        let container_changed =
            updated.container_monitoring_enabled != control.config.container_monitoring_enabled;
        updated.save(control.config_path)?;
        control.probe_monitor.apply_config(next.clone())?;
        if container_changed {
            if let Some(monitor) = control.container_monitor.as_ref() {
                monitor.set_enabled(updated.container_monitoring_enabled);
            } else if updated.container_monitoring_enabled {
                *control.container_monitor = Some(ContainerMonitor::start());
            }
        }
        spool.apply_probe_config(next, now_ms)?;
        *control.config = updated;
    }
    if let Some(proposal) = acknowledgement.key_rotation.as_ref() {
        let updated = rotated_agent_config(control.config, proposal, now_ms)?;
        updated.save(control.config_path)?;
        spool.reset_transport_sequence()?;
        let replacement = Uploader::new(
            updated.endpoint.clone(),
            updated.agent_id.as_bytes().to_vec(),
            updated.key_epoch,
            updated.data_key()?,
            updated.nonce_prefix()?,
        )?;
        let key_epoch = updated.key_epoch;
        *control.config = updated;
        *uploader = replacement;
        info!(key_epoch, "Agent data key rotated");
    }
    spool.accept_commands(&acknowledgement.commands, now_ms)?;
    if let Some(credential) = acknowledgement.live_session.clone()
        && let Err(error) = control.live.update_credential(credential, now_ms)
    {
        warn!(error = %error, "authenticated live session credential was ignored");
    }
    if !spool.acknowledge(report_id)? {
        bail!("durable ACK did not match a local delivery");
    }
    Ok(schedule_changed)
}

fn validate_new_config(config: &AgentConfigSnapshot, expected_revision: u64) -> Result<()> {
    if config.revision != expected_revision {
        bail!("Agent configuration revision does not match ACK");
    }
    validate_config(config)
}

fn start_due_command(
    spool: &mut Spool,
    container_monitor: Option<&ContainerMonitor>,
    updater: Option<Arc<Updater>>,
    result_sender: &mpsc::Sender<CommandExecution>,
    now_ms: i64,
) -> Result<bool> {
    let Some(pending) = spool.due_command(now_ms)? else {
        return Ok(false);
    };
    if pending.command.expires_at_ms <= now_ms {
        spool.complete_command(&command_result(
            pending.command.id,
            false,
            now_ms,
            "command_expired",
            env!("CARGO_PKG_VERSION").to_owned(),
        ))?;
        return Ok(false);
    }
    if pending.attempt_count >= pending.command.attempt_limit {
        spool.complete_command(&command_result(
            pending.command.id,
            false,
            now_ms,
            "command_attempt_limit_reached",
            env!("CARGO_PKG_VERSION").to_owned(),
        ))?;
        return Ok(false);
    }
    let random = rand::rng().random_range(0.0..=1.0);
    let retry_delay =
        equal_jitter_delay(pending.attempt_count, random).max(Duration::from_secs(30));
    let retry_at = now_ms.saturating_add(i64::try_from(retry_delay.as_millis()).unwrap_or(300_000));
    let attempt_count = spool.mark_command_attempt(&pending.command.id, retry_at)?;
    match AgentCommandType::try_from(pending.command.r#type).unwrap_or_default() {
        AgentCommandType::RefreshConfig => {
            spool.complete_command(&command_result(
                pending.command.id,
                true,
                now_ms,
                "config_refreshed",
                env!("CARGO_PKG_VERSION").to_owned(),
            ))?;
            Ok(false)
        }
        AgentCommandType::RedetectRuntimes => {
            let refreshed = container_monitor.is_some_and(ContainerMonitor::refresh);
            spool.complete_command(&command_result(
                pending.command.id,
                refreshed,
                now_ms,
                if refreshed {
                    "runtime_scan_started"
                } else {
                    "container_monitoring_disabled"
                },
                env!("CARGO_PKG_VERSION").to_owned(),
            ))?;
            Ok(false)
        }
        AgentCommandType::CheckUpdate | AgentCommandType::InstallVersion => {
            let sender = result_sender.clone();
            tokio::spawn(async move {
                let execution =
                    execute_update_command(updater, pending.command, attempt_count).await;
                let _ = sender.send(execution).await;
            });
            Ok(true)
        }
        AgentCommandType::Unspecified => {
            spool.complete_command(&command_result(
                pending.command.id,
                false,
                now_ms,
                "unsupported_command",
                env!("CARGO_PKG_VERSION").to_owned(),
            ))?;
            Ok(false)
        }
    }
}

fn spawn_automatic_update(updater: Arc<Updater>, sender: mpsc::Sender<bool>) {
    tokio::spawn(async move {
        let restart = match updater
            .execute(
                UpdateRequest::Check {
                    bypass_rollout: false,
                },
                unix_time_ms().unwrap_or(i64::MAX),
            )
            .await
        {
            Ok(outcome) => outcome.restart_required,
            Err(error) => {
                warn!(error = %error, "automatic Agent update check failed");
                false
            }
        };
        let _ = sender.send(restart).await;
    });
}

async fn wait_for_service_shutdown(shutdown: &mut Option<watch::Receiver<bool>>) -> Result<()> {
    match shutdown {
        Some(receiver) => {
            if *receiver.borrow() {
                return Ok(());
            }
            receiver.changed().await?;
            Ok(())
        }
        None => std::future::pending().await,
    }
}

fn unix_time_ms() -> Result<i64> {
    let millis = SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis();
    i64::try_from(millis).context("system time is outside the protocol range")
}

#[cfg(test)]
mod tests {
    use alphaping_protocol::v1::MetricSample;
    use tempfile::tempdir;

    use super::ensure_sequence_reservation;
    use crate::{
        config::{AgentConfig, CredentialStorage},
        spool::Spool,
    };

    fn test_config(spool_path: &std::path::Path) -> AgentConfig {
        AgentConfig {
            endpoint: "https://ingest.example.test/v1/reports".to_owned(),
            agent_id: "018f5f7e-7d28-7e12-a521-123456789abc".to_owned(),
            machine_pk: 7,
            workspace_pk: 3,
            key_epoch: 1,
            data_key_hex: hex::encode([1; 32]),
            nonce_prefix_hex: hex::encode([2; 4]),
            identity_private_key_hex: hex::encode([3; 32]),
            transport_sequence_checkpoint: 0,
            credential_storage: CredentialStorage::RestrictedFile,
            spool_path: spool_path.to_string_lossy().into_owned(),
            sample_interval_seconds: 10,
            report_interval_seconds: 60,
            max_spool_bytes: 512 * 1024 * 1024,
            container_monitoring_enabled: false,
            auto_update: false,
            update_channel: "stable".to_owned(),
            pinned_version: None,
        }
    }

    #[tokio::test]
    async fn stalled_upload_keeps_spool_available_and_only_one_attempt_in_flight() {
        use super::start_due_upload;
        use crate::uploader::{UploadError, Uploader};
        use std::time::Duration;
        use tokio::{
            io::{AsyncReadExt, AsyncWriteExt},
            net::TcpListener,
            sync::oneshot,
            task::JoinSet,
            time::timeout,
        };

        let directory = tempdir().expect("temporary directory");
        let config_path = directory.path().join("agent.toml");
        let spool_path = directory.path().join("spool.db");
        let mut config = test_config(&spool_path);
        let mut spool = Spool::create(&spool_path, 1).expect("spool");
        spool
            .append_sample(
                &MetricSample {
                    observed_at_ms: 60_000,
                    ..MetricSample::default()
                },
                120_000,
            )
            .expect("sample");
        spool
            .create_next_delivery(7, 3, 120_000)
            .expect("delivery")
            .expect("pending");

        let listener = TcpListener::bind("127.0.0.1:0").await.expect("listener");
        let uploader = Uploader::new(
            format!(
                "http://{}/v1/reports",
                listener.local_addr().expect("address")
            ),
            config.agent_id.as_bytes().to_vec(),
            1,
            [1; 32],
            [2; 4],
        )
        .expect("uploader");
        let (received_tx, received_rx) = oneshot::channel();
        let (release_tx, release_rx) = oneshot::channel();
        let mut servers = JoinSet::new();
        servers.spawn(async move {
            let (mut socket, _) = listener.accept().await.expect("accept upload");
            let mut request = [0; 4096];
            assert!(socket.read(&mut request).await.expect("request") > 0);
            received_tx.send(()).expect("notify request");
            release_rx.await.expect("release slow server");
            socket.write_all(b"HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").await.expect("response");
        });
        let mut uploads = JoinSet::new();
        start_due_upload(
            &mut uploads,
            &mut spool,
            &uploader,
            &mut config,
            &config_path,
            120_000,
        )
        .expect("start upload");
        timeout(Duration::from_secs(2), received_rx)
            .await
            .expect("network started independently")
            .expect("request received");
        let sequence = spool.transport_sequence().expect("reserved sequence");
        // The runtime can keep sampling and making durable reports while the peer stalls.
        for minute in 2..=4 {
            tokio::time::sleep(Duration::from_millis(10)).await;
            let observed_at_ms = minute * 60_000;
            spool
                .append_sample(
                    &MetricSample {
                        observed_at_ms,
                        ..MetricSample::default()
                    },
                    observed_at_ms + 60_000,
                )
                .expect("sample during upload");
            spool
                .create_next_delivery(7, 3, observed_at_ms + 60_000)
                .expect("report during upload");
            start_due_upload(
                &mut uploads,
                &mut spool,
                &uploader,
                &mut config,
                &config_path,
                observed_at_ms + 60_000,
            )
            .expect("bounded concurrent upload");
            assert_eq!(uploads.len(), 1);
            assert_eq!(spool.transport_sequence().expect("sequence"), sequence);
        }
        assert!(
            timeout(Duration::from_millis(20), uploads.join_next())
                .await
                .is_err()
        );
        assert_eq!(spool.delivery_count().expect("retained deliveries"), 4);
        release_tx.send(()).expect("unblock server");
        let completion = timeout(Duration::from_secs(2), uploads.join_next())
            .await
            .expect("upload completed")
            .expect("upload exists")
            .expect("task finished");
        assert!(matches!(completion.result, Err(UploadError::ServerStatus)));
        assert_eq!(
            spool
                .delivery_count()
                .expect("no unauthenticated ACK deletion"),
            4
        );
        servers
            .join_next()
            .await
            .expect("server")
            .expect("server completed");

        // Dropping the task set on shutdown cancels I/O without losing the durable report.
        start_due_upload(
            &mut uploads,
            &mut spool,
            &uploader,
            &mut config,
            &config_path,
            360_000,
        )
        .expect("retry");
        drop(uploads);
        assert_eq!(spool.delivery_count().expect("retained on cancellation"), 4);
        assert!(spool.transport_sequence().expect("fresh retry nonce") > sequence);
    }

    #[test]
    fn sequence_range_is_persisted_before_use_and_skipped_after_rollback() {
        let directory = tempdir().expect("temporary directory");
        let config_path = directory.path().join("agent.toml");
        let spool_path = directory.path().join("spool.db");
        let mut spool = Spool::create(&spool_path, 1).expect("enrollment spool");
        spool
            .append_sample(
                &MetricSample {
                    observed_at_ms: 60_000,
                    ..MetricSample::default()
                },
                120_000,
            )
            .expect("append sample");
        let report_id = spool
            .create_next_delivery(7, 3, 120_000)
            .expect("create delivery")
            .expect("delivery exists");
        let mut config = test_config(&spool_path);

        ensure_sequence_reservation(&mut spool, &mut config, &config_path)
            .expect("first sequence reservation");
        assert_eq!(
            spool
                .begin_delivery_attempt(&report_id, 130_000)
                .expect("first sequence"),
            1
        );
        assert_eq!(config.transport_sequence_checkpoint, 1_024);
        let stored = AgentConfig::load(&config_path).expect("stored Agent config");
        assert_eq!(stored.transport_sequence_checkpoint, 1_024);

        assert_eq!(
            spool
                .reconcile_sequence_checkpoint(stored.transport_sequence_checkpoint)
                .expect("skip reserved range"),
            1_024
        );
        ensure_sequence_reservation(&mut spool, &mut config, &config_path)
            .expect("sequence after restart reservation");
        assert_eq!(
            spool
                .begin_delivery_attempt(&report_id, 130_000)
                .expect("sequence after restart"),
            1_025
        );
        assert_eq!(config.transport_sequence_checkpoint, 2_048);
    }
}
