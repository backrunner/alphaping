ALTER TABLE machine_latest ADD COLUMN cpu_steal_permille INTEGER;
ALTER TABLE machine_latest ADD COLUMN cpu_user_permille INTEGER;
ALTER TABLE machine_latest ADD COLUMN cpu_system_permille INTEGER;
ALTER TABLE machine_latest ADD COLUMN cpu_iowait_permille INTEGER;
ALTER TABLE machine_latest ADD COLUMN cpu_pressure_10s_permille INTEGER;
ALTER TABLE machine_latest ADD COLUMN cpu_steal_median_5m_permille INTEGER;
ALTER TABLE machine_latest ADD COLUMN balloon_bytes INTEGER;
ALTER TABLE machine_latest ADD COLUMN virtio_balloon_attached INTEGER;

ALTER TABLE machine_rollups_5m ADD COLUMN cpu_steal_total_permille INTEGER;
ALTER TABLE machine_rollups_5m ADD COLUMN cpu_steal_sample_count INTEGER;
ALTER TABLE machine_rollups_5m ADD COLUMN balloon_max_bytes INTEGER;

ALTER TABLE machine_rollups_1h ADD COLUMN cpu_steal_total_permille INTEGER;
ALTER TABLE machine_rollups_1h ADD COLUMN cpu_steal_sample_count INTEGER;
ALTER TABLE machine_rollups_1h ADD COLUMN balloon_max_bytes INTEGER;
