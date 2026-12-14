use std::{
    collections::VecDeque,
    fs::{self, File},
    io::Read,
    path::Path,
    time::{Duration, Instant},
};

use alphaping_protocol::v1::MetricSample;

const WINDOW: Duration = Duration::from_secs(300);
const MIN_SPAN: Duration = Duration::from_secs(120);
const MAX_POINTS: usize = 300;

// The aggregate line includes guest and guest_nice in user and nice already.
#[derive(Clone, Copy)]
struct CpuTicks([u64; 8]);

#[derive(Debug, PartialEq)]
struct CpuDelta {
    user: u32,
    system: u32,
    wait: Option<u32>,
    steal: u32,
}

impl CpuTicks {
    fn parse(stat: &str) -> Option<Self> {
        let mut fields = stat.lines().next()?.split_ascii_whitespace();
        if fields.next()? != "cpu" {
            return None;
        }
        let mut ticks = [0; 8];
        for tick in &mut ticks {
            *tick = fields.next()?.parse().ok()?;
        }
        Some(Self(ticks))
    }

    fn delta(self, previous: Self) -> Option<CpuDelta> {
        // Linux may revise iowait downwards. Omit just that interval's wait
        // instead of losing the other counters and resetting the steal window.
        let wait = self.0[4].checked_sub(previous.0[4]);
        let mut ticks = [0; 8];
        for (index, tick) in ticks.iter_mut().enumerate() {
            *tick = if index == 4 {
                wait.unwrap_or_default()
            } else {
                self.0[index].checked_sub(previous.0[index])?
            };
        }
        let total = ticks.iter().try_fold(0_u64, |sum, n| sum.checked_add(*n))?;
        if total == 0 {
            return None;
        }
        let [user, nice, system, _, _, irq, softirq, steal] = ticks;
        let permille = |value: u64| {
            ((u128::from(value) * 1_000 + u128::from(total / 2)) / u128::from(total)) as u32
        };
        Some(CpuDelta {
            user: permille(user + nice),
            system: permille(system + irq + softirq),
            wait: wait.map(permille),
            steal: permille(steal),
        })
    }
}

#[derive(Default)]
pub(super) struct Diagnostics {
    previous: Option<CpuTicks>,
    steal: VecDeque<(Instant, u32)>,
}

impl Diagnostics {
    pub(super) fn collect(&mut self, sample: &mut MetricSample) {
        let ticks = read_prefix("/proc/stat", 512).and_then(|text| CpuTicks::parse(&text));
        self.update_cpu(ticks, Instant::now(), sample);
        sample.cpu_pressure_10s_permille =
            read_prefix("/proc/pressure/cpu", 512).and_then(|text| cpu_pressure(&text));
        sample.balloon_bytes =
            read_prefix("/proc/meminfo", 8192).and_then(|text| balloon_bytes(&text));
        sample.virtio_balloon_attached =
            virtio_balloon_attached(Path::new("/sys/bus/virtio/drivers/virtio_balloon"));
    }

    fn update_cpu(&mut self, ticks: Option<CpuTicks>, now: Instant, sample: &mut MetricSample) {
        let previous = std::mem::replace(&mut self.previous, ticks);
        let Some(CpuDelta {
            user,
            system,
            wait,
            steal,
        }) = ticks.zip(previous).and_then(|(a, b)| a.delta(b))
        else {
            self.steal.clear();
            return;
        };
        sample.cpu_user_permille = Some(user);
        sample.cpu_system_permille = Some(system);
        sample.cpu_iowait_permille = wait;
        sample.cpu_steal_permille = Some(steal);

        if self
            .steal
            .back()
            .is_some_and(|(time, _)| now.duration_since(*time) > WINDOW / 2)
        {
            self.steal.clear();
        }
        while self.steal.len() >= MAX_POINTS
            || self
                .steal
                .front()
                .is_some_and(|(time, _)| now.duration_since(*time) >= WINDOW)
        {
            self.steal.pop_front();
        }
        self.steal.push_back((now, steal));
        if self.steal.len() >= 3
            && self
                .steal
                .front()
                .is_some_and(|(time, _)| now.duration_since(*time) >= MIN_SPAN)
        {
            // Lower median requires a strict majority even with an even sample count.
            let mut values: Vec<_> = self.steal.iter().map(|(_, value)| *value).collect();
            let middle = (values.len() - 1) / 2;
            sample.cpu_steal_median_5m_permille = Some(*values.select_nth_unstable(middle).1);
        }
    }
}

fn read_prefix(path: &str, limit: u64) -> Option<String> {
    let mut text = String::new();
    File::open(path)
        .ok()?
        .take(limit)
        .read_to_string(&mut text)
        .ok()?;
    Some(text)
}

fn cpu_pressure(text: &str) -> Option<u32> {
    let line = text.lines().find_map(|line| line.strip_prefix("some "))?;
    let value: f64 = line
        .split_ascii_whitespace()
        .find_map(|field| field.strip_prefix("avg10="))?
        .parse()
        .ok()?;
    (0.0..=100.0)
        .contains(&value)
        .then(|| (value * 10.0).round() as u32)
}

fn balloon_bytes(text: &str) -> Option<u64> {
    let mut fields = text
        .lines()
        .find_map(|line| line.strip_prefix("Balloon:"))?
        .split_ascii_whitespace();
    let bytes = fields.next()?.parse::<u64>().ok()?.checked_mul(1024)?;
    (fields.next()? == "kB" && bytes <= alphaping_protocol::MAX_SEQUENCE).then_some(bytes)
}

fn virtio_balloon_attached(driver: &Path) -> Option<bool> {
    // A registered driver alone does not imply that any device is bound.
    for (index, entry) in fs::read_dir(driver).ok()?.enumerate() {
        if index >= 64 {
            return None;
        }
        let name = entry.ok()?.file_name();
        if name.to_str()?.strip_prefix("virtio").is_some_and(|suffix| {
            !suffix.is_empty() && suffix.bytes().all(|byte| byte.is_ascii_digit())
        }) {
            return Some(true);
        }
    }
    Some(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cpu_delta_ignores_guest_columns_and_rejects_invalid_intervals() {
        let before = CpuTicks::parse("cpu 1 2 3 4 5 6 7 8 9 10").unwrap();
        let after = CpuTicks::parse("cpu 21 7 13 44 10 9 9 23 19 12\ncpu0 0").unwrap();
        assert_eq!(
            after.delta(before),
            Some(CpuDelta {
                user: 250,
                system: 150,
                wait: Some(50),
                steal: 150
            })
        );
        assert_eq!(before.delta(before), None);
        assert_eq!(before.delta(after), None);
        assert!(CpuTicks::parse("cpu 0 1 2 3 4 5 6\ncpu0 0 0").is_none());
        assert!(CpuTicks::parse("cpu0 1 2 3 4 5 6 7 8").is_none());
    }

    #[test]
    fn iowait_correction_and_two_minute_sampling_preserve_steal() {
        let mut diagnostics = Diagnostics::default();
        let start = Instant::now();
        for index in 0..=3 {
            let mut sample = MetricSample::default();
            let wait = if index == 3 { 99 } else { 100 };
            let ticks = CpuTicks([10 * index, 0, 0, 84 * index, wait, 0, 0, 6 * index]);
            diagnostics.update_cpu(
                Some(ticks),
                start + Duration::from_secs(121 * index),
                &mut sample,
            );
            if index == 3 {
                assert_eq!(sample.cpu_iowait_permille, None);
                assert_eq!(sample.cpu_user_permille, Some(100));
                assert_eq!(sample.cpu_steal_permille, Some(60));
                assert_eq!(sample.cpu_steal_median_5m_permille, Some(60));
            }
        }
    }

    #[test]
    fn median_requires_coverage_and_recovers_after_a_gap_or_reset() {
        let mut diagnostics = Diagnostics::default();
        let start = Instant::now();
        let mut ticks = CpuTicks([0; 8]);
        let mut observe = |seconds, steal: Option<u64>| {
            let mut sample = MetricSample::default();
            let current = steal.map(|value| {
                ticks.0[7] += value;
                ticks.0[3] += 100 - value;
                ticks
            });
            diagnostics.update_cpu(current, start + Duration::from_secs(seconds), &mut sample);
            (
                sample.cpu_steal_permille,
                sample.cpu_steal_median_5m_permille,
            )
        };
        assert_eq!(observe(0, Some(0)), (None, None));
        assert_eq!(observe(60, Some(0)), (Some(0), None));
        assert_eq!(observe(120, Some(90)), (Some(900), None));
        assert_eq!(observe(180, Some(0)), (Some(0), Some(0)));
        assert_eq!(observe(240, Some(10)), (Some(100), Some(0)));
        assert_eq!(observe(300, Some(10)), (Some(100), Some(100)));
        assert_eq!(observe(360, Some(20)), (Some(200), Some(100)));
        assert_eq!(observe(540, Some(20)), (Some(200), None));
        assert_eq!(observe(550, None), (None, None));
        assert_eq!(observe(560, Some(50)), (None, None));
    }

    #[test]
    fn pressure_and_balloon_distinguish_zero_from_unavailable() {
        assert_eq!(
            cpu_pressure("some avg10=12.36 avg60=20.00\nfull avg10=0.00"),
            Some(124)
        );
        assert_eq!(cpu_pressure("some avg10=NaN"), None);
        assert_eq!(cpu_pressure("full avg10=33"), None);
        assert_eq!(balloon_bytes("Balloon:  0 kB"), Some(0));
        assert_eq!(
            balloon_bytes("MemFree: 8 kB\nBalloon:  512 kB"),
            Some(524_288)
        );
        assert_eq!(balloon_bytes("Balloon: 9 MB"), None);
        assert_eq!(balloon_bytes("MemTotal: 8 kB"), None);
        assert_eq!(balloon_bytes("Balloon: 18446744073709551615 kB"), None);
        let driver = tempfile::tempdir().unwrap();
        assert_eq!(
            virtio_balloon_attached(&driver.path().join("missing")),
            None
        );
        fs::write(driver.path().join("bind"), "").unwrap();
        assert_eq!(virtio_balloon_attached(driver.path()), Some(false));
        fs::write(driver.path().join("virtio3"), "").unwrap();
        assert_eq!(virtio_balloon_attached(driver.path()), Some(true));
    }

    #[test]
    fn native_collection_is_best_effort() {
        let mut diagnostics = Diagnostics::default();
        let mut sample = MetricSample::default();
        diagnostics.collect(&mut sample);
        assert_eq!(sample.cpu_steal_permille, None);
        #[cfg(target_os = "linux")]
        if diagnostics.previous.is_some() {
            std::thread::sleep(Duration::from_millis(100));
            diagnostics.collect(&mut sample);
            assert!(sample.cpu_steal_permille.is_some());
        }
    }
}
