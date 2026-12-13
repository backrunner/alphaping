use std::{
    sync::{Arc, RwLock, mpsc},
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use alphaping_protocol::v1::{
    ContainerCatalogEntry, ContainerInventory, ContainerMetric, ContainerPort, RuntimeSnapshot,
};
use alphaping_runtime_adapters::{RuntimeCollector, RuntimeInventory};

pub struct ContainerMonitor {
    state: Arc<RwLock<MonitorState>>,
    control: mpsc::SyncSender<()>,
}

struct MonitorState {
    enabled: bool,
    generation: u64,
    latest: Option<ContainerInventory>,
}

impl ContainerMonitor {
    pub fn start() -> Self {
        let state = Arc::new(RwLock::new(MonitorState {
            enabled: true,
            generation: 0,
            latest: None,
        }));
        let thread_state = Arc::clone(&state);
        let (control, receiver) = mpsc::sync_channel(1);
        // The collector owns no persistent state and exits when the sender drops.
        // Never wait for container I/O on the telemetry or service shutdown path.
        if let Err(error) = thread::Builder::new()
            .name("alphaping-containers".to_owned())
            .spawn(move || {
                let mut collector = RuntimeCollector::new();
                loop {
                    let (enabled, generation) = match thread_state.read() {
                        Ok(current) => (current.enabled, current.generation),
                        Err(_) => break,
                    };
                    if !enabled {
                        if receiver.recv().is_err() {
                            break;
                        }
                        continue;
                    }
                    let started = Instant::now();
                    let inventory = to_protocol(collector.collect(unix_time_ms()));
                    if let Ok(mut current) = thread_state.write()
                        && current.generation == generation
                    {
                        current.latest = Some(inventory);
                    }
                    let wait = Duration::from_secs(60).saturating_sub(started.elapsed());
                    match receiver.recv_timeout(wait) {
                        Ok(()) | Err(mpsc::RecvTimeoutError::Timeout) => {}
                        Err(mpsc::RecvTimeoutError::Disconnected) => {
                            break;
                        }
                    }
                }
            })
        {
            tracing::warn!(%error, "could not start the container collector");
        }
        Self { state, control }
    }

    pub fn snapshot(&self) -> Option<ContainerInventory> {
        self.state
            .read()
            .ok()
            .and_then(|state| state.latest.clone())
    }

    pub fn set_enabled(&self, enabled: bool) {
        if let Ok(mut state) = self.state.write()
            && state.enabled != enabled
        {
            state.enabled = enabled;
            state.generation = state.generation.wrapping_add(1);
            state.latest = None;
            let _ = self.control.try_send(());
        }
    }

    pub fn refresh(&self) -> bool {
        self.state.read().is_ok_and(|state| {
            state.enabled
                && matches!(
                    self.control.try_send(()),
                    Ok(()) | Err(mpsc::TrySendError::Full(_))
                )
        })
    }
}

fn unix_time_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .ok()
        .and_then(|duration| i64::try_from(duration.as_millis()).ok())
        .unwrap_or(i64::MAX)
}

fn to_protocol(inventory: RuntimeInventory) -> ContainerInventory {
    let catalog_digest = inventory.catalog_digest().to_vec();
    let runtimes = inventory
        .runtimes
        .into_iter()
        .map(|runtime| RuntimeSnapshot {
            kind: runtime.kind.protocol_value(),
            instance: runtime.instance,
            availability: runtime.availability.protocol_value(),
            version: runtime.version,
            detail_code: runtime.detail_code,
        })
        .collect();
    let mut catalog = Vec::with_capacity(inventory.containers.len());
    let mut metrics = Vec::with_capacity(inventory.containers.len());
    for container in inventory.containers {
        catalog.push(ContainerCatalogEntry {
            container_key: container.key.to_vec(),
            runtime: container.runtime.protocol_value(),
            runtime_instance: container.runtime_instance,
            runtime_container_id: container.runtime_container_id,
            name: container.name,
            image: container.image,
        });
        metrics.push(ContainerMetric {
            container_key: container.key.to_vec(),
            state: container.state.protocol_value(),
            health: container.health.protocol_value(),
            started_at_ms: container.started_at_ms,
            restart_count: container.restart_count,
            cpu_permille: container.cpu_permille,
            memory_used_bytes: container.memory_used_bytes,
            memory_limit_bytes: container.memory_limit_bytes,
            network_rx_bytes_per_second: container.network_rx_bytes_per_second,
            network_tx_bytes_per_second: container.network_tx_bytes_per_second,
            network_rx_bytes_total: container.network_rx_bytes_total,
            network_tx_bytes_total: container.network_tx_bytes_total,
            ports: container
                .ports
                .into_iter()
                .map(|port| ContainerPort {
                    private_port: u32::from(port.private_port),
                    public_port: port.public_port.map_or(0, u32::from),
                    protocol: port.protocol,
                    host_ip: port.host_ip,
                })
                .collect(),
            exit_code: container.exit_code,
        });
    }
    ContainerInventory {
        observed_at_ms: inventory.observed_at_ms,
        catalog_digest,
        runtimes,
        catalog,
        metrics,
        catalog_included: true,
    }
}
