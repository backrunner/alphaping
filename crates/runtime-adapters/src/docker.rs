use std::collections::{HashMap, HashSet};
#[cfg(unix)]
use std::path::PathBuf;

use thiserror::Error;

use crate::{
    ContainerHealth, ContainerRecord, ContainerState, PortBinding, RuntimeAvailability,
    RuntimeKind, RuntimeStatus,
    docker_http::{DockerTransport, parse_host, request_json, transport_key},
    docker_models::{ContainerStats, DockerVersion, InspectContainer, ListContainer},
    time::parse_rfc3339_ms,
};

#[derive(Clone, Debug)]
struct DockerEndpoint {
    kind: RuntimeKind,
    instance: String,
    transport: DockerTransport,
}

#[derive(Debug, Error)]
pub(crate) enum DockerError {
    #[error("runtime is not available")]
    Unavailable,
    #[error("runtime access was denied")]
    PermissionDenied,
    #[error("runtime response was incompatible")]
    Incompatible,
    #[error("runtime request failed")]
    Io,
}

pub fn collect(
    previous_cpu: &mut HashMap<[u8; 16], (u64, u64)>,
) -> (Vec<RuntimeStatus>, Vec<ContainerRecord>) {
    let endpoints = discover_endpoints();
    let mut runtimes = Vec::new();
    let mut containers = Vec::new();
    let mut next_cpu = HashMap::new();
    let has_docker = endpoints
        .iter()
        .any(|endpoint| endpoint.kind == RuntimeKind::Docker);
    let has_colima = endpoints
        .iter()
        .any(|endpoint| endpoint.kind == RuntimeKind::ColimaDocker);
    for endpoint in endpoints {
        match collect_endpoint(&endpoint, previous_cpu, &mut next_cpu) {
            Ok((version, mut found)) => {
                runtimes.push(RuntimeStatus {
                    kind: endpoint.kind,
                    instance: endpoint.instance,
                    availability: RuntimeAvailability::Available,
                    version,
                    detail_code: String::new(),
                });
                containers.append(&mut found);
            }
            Err(error) => runtimes.push(RuntimeStatus {
                kind: endpoint.kind,
                instance: endpoint.instance,
                availability: availability(&error),
                version: String::new(),
                detail_code: detail_code(&error).to_owned(),
            }),
        }
    }
    if !has_docker {
        runtimes.push(RuntimeStatus {
            kind: RuntimeKind::Docker,
            instance: "default".to_owned(),
            availability: RuntimeAvailability::Absent,
            version: String::new(),
            detail_code: "socket_absent".to_owned(),
        });
    }
    if !has_colima {
        runtimes.push(RuntimeStatus {
            kind: RuntimeKind::ColimaDocker,
            instance: "profiles".to_owned(),
            availability: RuntimeAvailability::Absent,
            version: String::new(),
            detail_code: "profile_absent".to_owned(),
        });
    }
    *previous_cpu = next_cpu;
    (runtimes, containers)
}

fn availability(error: &DockerError) -> RuntimeAvailability {
    match error {
        DockerError::Unavailable => RuntimeAvailability::Stopped,
        DockerError::PermissionDenied => RuntimeAvailability::PermissionDenied,
        DockerError::Incompatible => RuntimeAvailability::Incompatible,
        DockerError::Io => RuntimeAvailability::Error,
    }
}

fn detail_code(error: &DockerError) -> &'static str {
    match error {
        DockerError::Unavailable => "daemon_unavailable",
        DockerError::PermissionDenied => "permission_denied",
        DockerError::Incompatible => "api_incompatible",
        DockerError::Io => "request_failed",
    }
}

fn discover_endpoints() -> Vec<DockerEndpoint> {
    let mut endpoints = Vec::new();
    let mut seen = HashSet::new();
    if let Ok(host) = std::env::var("DOCKER_HOST")
        && let Some(transport) = parse_host(&host)
    {
        let key = transport_key(&transport);
        if seen.insert(key) {
            endpoints.push(DockerEndpoint {
                kind: RuntimeKind::Docker,
                instance: "environment".to_owned(),
                transport,
            });
        }
    }
    #[cfg(unix)]
    {
        let mut defaults = vec![PathBuf::from("/var/run/docker.sock")];
        if let Some(home) = home_directory() {
            defaults.push(home.join(".docker/run/docker.sock"));
        }
        for path in defaults.into_iter().filter(|path| path.exists()) {
            if seen.insert(format!("unix:{}", path.display())) {
                endpoints.push(DockerEndpoint {
                    kind: RuntimeKind::Docker,
                    instance: "default".to_owned(),
                    transport: DockerTransport::Unix(path),
                });
            }
        }
        if let Some(home) = home_directory() {
            let root = home.join(".colima");
            if let Ok(entries) = std::fs::read_dir(root) {
                for entry in entries.flatten() {
                    let profile = entry.file_name().to_string_lossy().into_owned();
                    if profile.starts_with('_') || !valid_instance(&profile) {
                        continue;
                    }
                    let socket = entry.path().join("docker.sock");
                    if socket.exists() && seen.insert(format!("unix:{}", socket.display())) {
                        endpoints.push(DockerEndpoint {
                            kind: RuntimeKind::ColimaDocker,
                            instance: profile,
                            transport: DockerTransport::Unix(socket),
                        });
                    }
                }
            }
        }
    }
    endpoints
}

#[cfg(unix)]
fn home_directory() -> Option<PathBuf> {
    std::env::var_os("HOME").map(PathBuf::from)
}

#[cfg(unix)]
fn valid_instance(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 64
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.'))
}

fn collect_endpoint(
    endpoint: &DockerEndpoint,
    previous_cpu: &HashMap<[u8; 16], (u64, u64)>,
    next_cpu: &mut HashMap<[u8; 16], (u64, u64)>,
) -> Result<(String, Vec<ContainerRecord>), DockerError> {
    let version: DockerVersion = request_json(&endpoint.transport, "/version")?;
    if !valid_api_version(&version.api_version) {
        return Err(DockerError::Incompatible);
    }
    let list_path = format!("/v{}/containers/json?all=1", version.api_version);
    let listed: Vec<ListContainer> = request_json(&endpoint.transport, &list_path)?;
    let mut containers = Vec::new();
    for item in listed.into_iter().take(crate::MAX_CONTAINERS) {
        if !valid_container_id(&item.id) {
            continue;
        }
        let inspect_path = format!("/v{}/containers/{}/json", version.api_version, item.id);
        let inspect: InspectContainer =
            request_json(&endpoint.transport, &inspect_path).unwrap_or_default();
        let state = inspect.state.status.as_deref().unwrap_or(&item.state);
        let stats = if matches!(state, "created" | "exited" | "dead" | "removing") {
            ContainerStats::default()
        } else {
            let stats_path = format!(
                "/v{}/containers/{}/stats?stream=false&one-shot=true",
                version.api_version, item.id
            );
            request_json(&endpoint.transport, &stats_path).unwrap_or_default()
        };
        containers.push(to_record(
            endpoint,
            item,
            inspect,
            stats,
            previous_cpu,
            next_cpu,
        ));
    }
    Ok((version.version, containers))
}

fn valid_api_version(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 16
        && value
            .bytes()
            .all(|byte| byte.is_ascii_digit() || byte == b'.')
}

fn valid_container_id(value: &str) -> bool {
    value.len() >= 12 && value.len() <= 128 && value.bytes().all(|byte| byte.is_ascii_hexdigit())
}

fn to_record(
    endpoint: &DockerEndpoint,
    item: ListContainer,
    inspect: InspectContainer,
    stats: ContainerStats,
    previous_cpu: &HashMap<[u8; 16], (u64, u64)>,
    next_cpu: &mut HashMap<[u8; 16], (u64, u64)>,
) -> ContainerRecord {
    let key = ContainerRecord::stable_key(endpoint.kind, &endpoint.instance, &item.id);
    let state = parse_state(
        &inspect
            .state
            .status
            .or(Some(item.state))
            .unwrap_or_default(),
    );
    let health = inspect
        .state
        .health
        .and_then(|health| health.status)
        .map_or(ContainerHealth::None, |health| parse_health(&health));
    let cpu_permille = cpu_permille(&stats, previous_cpu.get(&key).copied());
    if stats.cpu_stats.system_cpu_usage > 0 {
        next_cpu.insert(
            key,
            (
                stats.cpu_stats.cpu_usage.total_usage,
                stats.cpu_stats.system_cpu_usage,
            ),
        );
    }
    let (rx_total, tx_total) = stats
        .networks
        .values()
        .fold((0_u64, 0_u64), |total, network| {
            (
                total.0.saturating_add(network.rx_bytes),
                total.1.saturating_add(network.tx_bytes),
            )
        });
    ContainerRecord {
        key,
        runtime: endpoint.kind,
        runtime_instance: endpoint.instance.clone(),
        runtime_container_id: item.id,
        name: item
            .names
            .first()
            .map(|name| name.trim_start_matches('/').to_owned())
            .filter(|name| !name.is_empty())
            .unwrap_or_else(|| inspect.name.trim_start_matches('/').to_owned()),
        image: item.image,
        state,
        health,
        started_at_ms: inspect
            .state
            .started_at
            .as_deref()
            .and_then(parse_rfc3339_ms)
            .unwrap_or(0),
        restart_count: inspect.restart_count.min(u64::from(u32::MAX)) as u32,
        cpu_permille,
        memory_used_bytes: stats.memory_stats.usage,
        memory_limit_bytes: stats.memory_stats.limit,
        network_rx_bytes_per_second: 0,
        network_tx_bytes_per_second: 0,
        network_rx_bytes_total: rx_total,
        network_tx_bytes_total: tx_total,
        ports: item
            .ports
            .into_iter()
            .take(crate::MAX_PORTS_PER_CONTAINER)
            .map(|port| PortBinding {
                private_port: port.private_port,
                public_port: port.public_port,
                protocol: port.kind,
                host_ip: port.ip,
            })
            .collect(),
        exit_code: inspect.state.exit_code.unwrap_or_default(),
    }
}

fn parse_state(value: &str) -> ContainerState {
    match value {
        "created" => ContainerState::Created,
        "running" => ContainerState::Running,
        "paused" => ContainerState::Paused,
        "restarting" => ContainerState::Restarting,
        "exited" => ContainerState::Exited,
        "dead" => ContainerState::Dead,
        _ => ContainerState::Unknown,
    }
}

fn parse_health(value: &str) -> ContainerHealth {
    match value {
        "starting" => ContainerHealth::Starting,
        "healthy" => ContainerHealth::Healthy,
        "unhealthy" => ContainerHealth::Unhealthy,
        _ => ContainerHealth::Unknown,
    }
}

fn cpu_permille(stats: &ContainerStats, previous: Option<(u64, u64)>) -> u32 {
    let (prev_cpu, prev_system) = if stats.precpu_stats.system_cpu_usage > 0 {
        (
            stats.precpu_stats.cpu_usage.total_usage,
            stats.precpu_stats.system_cpu_usage,
        )
    } else if let Some(previous) = previous {
        previous
    } else {
        return 0;
    };
    let cpu_delta = stats
        .cpu_stats
        .cpu_usage
        .total_usage
        .saturating_sub(prev_cpu);
    let system_delta = stats.cpu_stats.system_cpu_usage.saturating_sub(prev_system);
    if cpu_delta == 0 || system_delta == 0 {
        return 0;
    }
    let online = stats.cpu_stats.online_cpus.max(1);
    let value = (cpu_delta as u128)
        .saturating_mul(u128::from(online))
        .saturating_mul(1_000)
        / u128::from(system_delta);
    value.min(u128::from(u32::MAX)) as u32
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::docker_models::{CpuStats, CpuUsage};

    #[test]
    fn cpu_permille_uses_consecutive_one_shot_deltas_when_precpu_is_zero() {
        let first = ContainerStats {
            cpu_stats: CpuStats {
                cpu_usage: CpuUsage {
                    total_usage: 500_000_000,
                },
                system_cpu_usage: 100_000_000_000,
                online_cpus: 4,
            },
            ..Default::default()
        };
        assert_eq!(cpu_permille(&first, None), 0);

        let second = ContainerStats {
            cpu_stats: CpuStats {
                cpu_usage: CpuUsage {
                    total_usage: 1_500_000_000,
                },
                system_cpu_usage: 104_000_000_000,
                online_cpus: 4,
            },
            ..Default::default()
        };
        assert_eq!(
            cpu_permille(
                &second,
                Some((
                    first.cpu_stats.cpu_usage.total_usage,
                    first.cpu_stats.system_cpu_usage,
                )),
            ),
            1_000,
        );
    }
}
