use std::{fs, io::Write, path::Path, process::Stdio};

use anyhow::{Context, Result, bail};
use tokio::{
    process::{Child, Command},
    time::{Duration, timeout},
};
use uuid::Uuid;

const CANDIDATE_CHECK_TIMEOUT: Duration = Duration::from_secs(30);

async fn spawn_candidate(command: &mut Command) -> std::io::Result<Child> {
    // A concurrent fork can briefly retain an inherited writer even after the
    // parent closes the candidate file. Only retry the OS executable-busy error;
    // callers also keep the existing deadline around spawning and health checks.
    let mut retries = 0;
    loop {
        match command.spawn() {
            Err(error)
                if error.kind() == std::io::ErrorKind::ExecutableFileBusy && retries < 10 =>
            {
                retries += 1;
                tokio::time::sleep(Duration::from_millis(25)).await;
            }
            result => return result,
        }
    }
}

pub async fn install_verified_binary(
    bytes: &[u8],
    config_path: &Path,
    expected_version: &str,
) -> Result<()> {
    let current = std::env::current_exe().context("cannot locate the running Agent binary")?;
    install_verified_binary_at(&current, bytes, config_path, expected_version).await
}

async fn install_verified_binary_at(
    current: &Path,
    bytes: &[u8],
    config_path: &Path,
    expected_version: &str,
) -> Result<()> {
    let parent = current
        .parent()
        .context("running Agent binary has no parent directory")?;
    let temporary = parent.join(format!(".alphaping-agent-{}.new", Uuid::now_v7()));
    let result = stage_and_install(current, &temporary, bytes, config_path, expected_version).await;
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}

async fn stage_and_install(
    current: &Path,
    temporary: &Path,
    bytes: &[u8],
    config_path: &Path,
    expected_version: &str,
) -> Result<()> {
    let parent = current
        .parent()
        .context("running Agent binary has no parent directory")?;
    write_executable(temporary, bytes)?;
    verify_binary_version(temporary, expected_version).await?;
    self_test(temporary, config_path)
        .await
        .context("candidate Agent failed its pre-install health check")?;

    #[cfg(unix)]
    {
        let previous = parent.join("alphaping-agent.previous");
        let previous_temporary =
            parent.join(format!(".alphaping-agent-{}.previous", Uuid::now_v7()));
        let backup = (|| -> Result<()> {
            fs::copy(current, &previous_temporary)
                .context("cannot copy the current Agent binary for rollback")?;
            fs::File::open(&previous_temporary)?.sync_all()?;
            fs::rename(&previous_temporary, &previous)
                .context("cannot preserve the current Agent binary for rollback")?;
            Ok(())
        })();
        if backup.is_err() {
            let _ = fs::remove_file(&previous_temporary);
        }
        backup?;
        sync_directory(parent)?;
        if let Err(error) = fs::rename(temporary, current) {
            return Err(error).context("cannot atomically install the Agent update");
        }
        if let Err(error) = sync_directory(parent) {
            fs::rename(&previous, current)
                .context("cannot roll back an Agent update after directory sync failed")?;
            sync_directory(parent)?;
            return Err(error).context("cannot durably install the Agent update");
        }
        if let Err(error) = self_test(current, config_path).await {
            fs::rename(&previous, current)
                .context("updated Agent failed health check and rollback failed")?;
            sync_directory(parent)?;
            return Err(error.context("updated Agent failed health check and was rolled back"));
        }
        return Ok(());
    }

    #[cfg(windows)]
    {
        let helper = parent.join("alphaping-updater-helper.exe");
        if helper.exists() {
            fs::remove_file(&helper).context("cannot replace the Windows updater helper")?;
        }
        fs::copy(current, &helper).context("cannot create the Windows updater helper")?;
        Command::new(&helper)
            .arg("apply-update")
            .arg("--current")
            .arg(current)
            .arg("--candidate")
            .arg(temporary)
            .arg("--config")
            .arg(config_path)
            .arg("--version")
            .arg(expected_version)
            .spawn()
            .context("cannot launch the Windows updater helper")?;
        return Ok(());
    }

    #[allow(unreachable_code)]
    Ok(())
}

#[cfg(windows)]
pub async fn apply_windows_update(arguments: &[std::ffi::OsString]) -> Result<()> {
    use tokio::time::sleep;
    use windows_service::{
        service::{ServiceAccess, ServiceState},
        service_manager::{ServiceManager, ServiceManagerAccess},
    };

    let mut current = None;
    let mut candidate = None;
    let mut config = None;
    let mut version = None;
    let mut index = 0;
    while index < arguments.len() {
        let value = arguments
            .get(index + 1)
            .context("Windows updater flag is missing a value")?;
        match arguments[index].to_string_lossy().as_ref() {
            "--current" => current = Some(std::path::PathBuf::from(value)),
            "--candidate" => candidate = Some(std::path::PathBuf::from(value)),
            "--config" => config = Some(std::path::PathBuf::from(value)),
            "--version" => version = Some(value.to_string_lossy().into_owned()),
            _ => bail!("unknown Windows updater flag"),
        }
        index += 2;
    }
    let current = current.context("--current is required")?;
    let candidate = candidate.context("--candidate is required")?;
    let config = config.context("--config is required")?;
    let version = version.context("--version is required")?;
    let manager = ServiceManager::local_computer(None::<&str>, ServiceManagerAccess::CONNECT)?;
    let service =
        manager.open_service(crate::service::SERVICE_NAME, ServiceAccess::QUERY_STATUS)?;
    if let Err(error) = timeout(CANDIDATE_CHECK_TIMEOUT, async {
        while service.query_status()?.current_state != ServiceState::Stopped {
            sleep(Duration::from_millis(250)).await;
        }
        Ok::<_, windows_service::Error>(())
    })
    .await
    .context("timed out waiting for the Windows Agent service to stop")
    .and_then(|inner| inner.map_err(anyhow::Error::from))
    {
        let _ = fs::remove_file(&candidate);
        return Err(error);
    }
    let previous = current.with_extension("previous.exe");
    match fs::remove_file(&previous) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => {
            let _ = fs::remove_file(&candidate);
            start_windows_service(&service).await?;
            return Err(error).context("could not clear the previous Agent backup");
        }
    }
    if let Err(error) = fs::rename(&current, &previous) {
        let _ = fs::remove_file(&candidate);
        start_windows_service(&service).await?;
        return Err(error).context("could not preserve the active Agent for rollback");
    }
    if let Err(error) = fs::rename(&candidate, &current) {
        let _ = fs::remove_file(&candidate);
        fs::rename(&previous, &current).context("could not restore the active Agent")?;
        start_windows_service(&service).await?;
        return Err(error).context("cannot install the Windows Agent update");
    }
    if let Err(error) = verify_binary_version(&current, &version).await {
        let _ = fs::remove_file(&current);
        fs::rename(&previous, &current).context("cannot roll back the Windows Agent update")?;
        start_windows_service(&service).await?;
        return Err(error.context("Windows Agent update reported an unexpected version"));
    }
    if let Err(error) = self_test(&current, &config).await {
        let _ = fs::remove_file(&current);
        fs::rename(&previous, &current).context("cannot roll back the Windows Agent update")?;
        start_windows_service(&service).await?;
        return Err(error.context("Windows Agent update failed health check and was rolled back"));
    }
    if let Err(error) = start_windows_service(&service).await {
        if service.query_status()?.current_state != ServiceState::Stopped {
            return Err(error).context("updated Agent did not reach the running state");
        }
        fs::remove_file(&current).context("could not remove the failed Windows Agent update")?;
        fs::rename(&previous, &current)
            .context("Windows Agent service restart failed and rollback failed")?;
        start_windows_service(&service)
            .await
            .context("previous Windows Agent binary was restored but could not be restarted")?;
        return Err(error).context("Windows Agent service failed to start and was rolled back");
    }
    Ok(())
}

#[cfg(windows)]
async fn start_windows_service(service: &windows_service::service::Service) -> Result<()> {
    use windows_service::service::ServiceState;

    let mut command = Command::new("sc.exe");
    command
        .args(["start", crate::service::SERVICE_NAME])
        .kill_on_drop(true);
    timeout(CANDIDATE_CHECK_TIMEOUT, async {
        let status = command
            .status()
            .await
            .context("cannot restart the Windows Agent service")?;
        if !status.success() {
            bail!("Windows Agent service start returned {status}");
        }
        loop {
            let status = service.query_status()?;
            match status.current_state {
                ServiceState::Running => return Ok(()),
                ServiceState::StartPending => tokio::time::sleep(Duration::from_millis(250)).await,
                state => bail!("Windows Agent service entered state {state:?}"),
            }
        }
    })
    .await
    .context("Windows Agent service restart timed out")?
}

fn write_executable(path: &Path, bytes: &[u8]) -> Result<()> {
    let mut options = fs::OpenOptions::new();
    options.create_new(true).write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o755);
    }
    let mut file = options
        .open(path)
        .with_context(|| format!("cannot create update at {}", path.display()))?;
    file.write_all(bytes)?;
    file.sync_all()?;
    Ok(())
}

async fn self_test(binary: &Path, config_path: &Path) -> Result<()> {
    self_test_with_timeout(binary, config_path, CANDIDATE_CHECK_TIMEOUT).await
}

fn configure_candidate_env(command: &mut Command) {
    command
        .env_clear()
        .env("PATH", std::env::var_os("PATH").unwrap_or_default());
    #[cfg(windows)]
    for key in ["SystemRoot", "windir", "ProgramData", "TEMP", "TMP"] {
        if let Some(value) = std::env::var_os(key) {
            command.env(key, value);
        }
    }
}

async fn self_test_with_timeout(
    binary: &Path,
    config_path: &Path,
    duration: Duration,
) -> Result<()> {
    let mut command = Command::new(binary);
    command
        .arg("self-test")
        .arg("--config")
        .arg(config_path)
        .kill_on_drop(true);
    configure_candidate_env(&mut command);
    let status = timeout(duration, async {
        spawn_candidate(&mut command).await?.wait().await
    })
    .await
    .context("candidate Agent health check timed out")?
    .context("cannot run the candidate Agent health check")?;
    if !status.success() {
        bail!("candidate Agent health check returned {status}");
    }
    Ok(())
}

async fn verify_binary_version(binary: &Path, expected_version: &str) -> Result<()> {
    let mut command = Command::new(binary);
    command
        .arg("--version")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    configure_candidate_env(&mut command);
    let output = timeout(CANDIDATE_CHECK_TIMEOUT, async {
        spawn_candidate(&mut command)
            .await?
            .wait_with_output()
            .await
    })
    .await
    .context("candidate Agent version check timed out")?
    .context("cannot read the candidate Agent version")?;
    let expected = format!("alphaping-agent {expected_version}\n");
    if !output.status.success() || output.stdout != expected.as_bytes() || !output.stderr.is_empty()
    {
        bail!("candidate Agent version did not match signed metadata");
    }
    Ok(())
}

#[cfg(unix)]
fn sync_directory(path: &Path) -> Result<()> {
    fs::File::open(path)?.sync_all()?;
    Ok(())
}

#[cfg(all(test, unix))]
mod tests {
    use std::os::unix::fs::PermissionsExt;

    use tempfile::tempdir;

    use super::*;

    fn write_script(path: &Path, body: &str) {
        fs::write(path, body).expect("write test Agent");
        fs::set_permissions(path, fs::Permissions::from_mode(0o755))
            .expect("make test Agent executable");
    }

    #[tokio::test]
    async fn installs_a_candidate_after_both_health_checks_pass() {
        let directory = tempdir().expect("temporary directory");
        let current = directory.path().join("alphaping-agent");
        let config = directory.path().join("agent.toml");
        fs::write(&config, "unused").expect("test config");
        write_script(&current, "#!/bin/sh\necho old\n");
        fs::write(
            directory.path().join("alphaping-agent.previous"),
            "stale backup",
        )
        .expect("stale previous Agent");
        let candidate = b"#!/bin/sh\ncase \"$1\" in\n  --version) echo 'alphaping-agent 0.2.0' ;;\n  self-test) exit 0 ;;\n  *) exit 2 ;;\nesac\n";

        install_verified_binary_at(&current, candidate, &config, "0.2.0")
            .await
            .expect("install verified candidate");

        assert_eq!(fs::read(&current).expect("installed Agent"), candidate);
        assert_eq!(
            fs::read(directory.path().join("alphaping-agent.previous")).expect("previous Agent"),
            b"#!/bin/sh\necho old\n"
        );
    }

    #[tokio::test]
    async fn restores_the_previous_binary_when_post_install_health_fails() {
        let directory = tempdir().expect("temporary directory");
        let current = directory.path().join("alphaping-agent");
        let state = directory.path().join("health-count");
        fs::write(&state, "0").expect("health state");
        let previous = b"#!/bin/sh\necho old\n";
        write_script(
            &current,
            std::str::from_utf8(previous).expect("test script"),
        );
        let candidate = b"#!/bin/sh\ncase \"$1\" in\n  --version) echo 'alphaping-agent 0.2.0' ;;\n  self-test)\n    count=$(cat \"$3\")\n    if [ \"$count\" = 0 ]; then echo 1 >\"$3\"; exit 0; fi\n    exit 1 ;;\n  *) exit 2 ;;\nesac\n";

        let error = install_verified_binary_at(&current, candidate, &state, "0.2.0")
            .await
            .expect_err("post-install health must fail");

        assert!(error.to_string().contains("rolled back"), "{error:#}");
        assert_eq!(fs::read(&current).expect("restored Agent"), previous);
        assert!(!directory.path().join("alphaping-agent.previous").exists());
    }

    #[tokio::test]
    async fn terminates_a_candidate_that_exceeds_the_health_check_deadline() {
        let directory = tempdir().expect("temporary directory");
        let candidate = directory.path().join("alphaping-agent");
        let config = directory.path().join("agent.toml");
        fs::write(&config, "unused").expect("test config");
        write_script(&candidate, "#!/bin/sh\nsleep 5\n");

        let error = self_test_with_timeout(&candidate, &config, Duration::from_millis(50))
            .await
            .expect_err("candidate health check must time out");

        assert!(error.to_string().contains("timed out"));
    }

    #[cfg(target_os = "linux")]
    #[tokio::test]
    async fn candidate_checks_wait_for_a_transient_executable_writer() {
        let directory = tempdir().expect("temporary directory");
        let candidate = directory.path().join("alphaping-agent");
        write_script(&candidate, "#!/bin/sh\necho 'alphaping-agent 0.2.0'\n");
        let writer = fs::OpenOptions::new()
            .write(true)
            .open(&candidate)
            .expect("hold candidate writer");
        let release = tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(75)).await;
            drop(writer);
        });
        verify_binary_version(&candidate, "0.2.0")
            .await
            .expect("retry the transient executable-busy error");
        release.await.expect("release writer");
    }

    #[cfg(target_os = "linux")]
    #[tokio::test]
    async fn executable_busy_retries_respect_the_health_check_deadline() {
        let directory = tempdir().expect("temporary directory");
        let candidate = directory.path().join("alphaping-agent");
        write_script(&candidate, "#!/bin/sh\nexit 0\n");
        let _writer = fs::OpenOptions::new()
            .write(true)
            .open(&candidate)
            .expect("hold candidate writer");
        let error = self_test_with_timeout(&candidate, &candidate, Duration::from_millis(50))
            .await
            .expect_err("busy candidate must honor the deadline");
        assert!(error.to_string().contains("timed out"), "{error:#}");
    }
}
