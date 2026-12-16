const MONTH_MINUTES = 43_200;
const AGENT_HEARTBEAT_INTERVAL_MINUTES = 15;
const AGENT_HEARTBEAT_WRITES = MONTH_MINUTES / AGENT_HEARTBEAT_INTERVAL_MINUTES;
const FIVE_MINUTE_BUCKETS = MONTH_MINUTES / 5;
const HOUR_BUCKETS = MONTH_MINUTES / 60;
const D1_INCLUDED_WRITES = 50_000_000;
const D1_WRITE_PRICE_PER_MILLION = 1;
const D1_INCLUDED_READS = 25_000_000_000;
const D1_READ_PRICE_PER_MILLION = 0.001;
const D1_INCLUDED_STORAGE_GB = 5;
const D1_STORAGE_PRICE_PER_GB = 0.75;
const WORKERS_INCLUDED_REQUESTS = 10_000_000;
const WORKERS_REQUEST_PRICE_PER_MILLION = 0.3;
const DO_INCLUDED_REQUESTS = 1_000_000;
const DO_REQUEST_PRICE_PER_MILLION = 0.15;
const R2_INCLUDED_CLASS_A_OPERATIONS = 1_000_000;
const IMPLEMENTATION_MARGIN = 1.25;
const REPORTS_PER_MACHINE_7D = 10_080;
const DASHBOARD_REQUESTS = 144_000;
const DASHBOARD_SESSIONS = 5;
const DASHBOARD_HOURS_PER_DAY = 8;
const DAYS_PER_MONTH = 30;
const VIEWER_REFRESH_SECONDS = 290;
const OVERVIEW_SESSIONS = 2; // one public + one authenticated viewer
const OVERVIEW_TOPIC_LIMIT = 12;
const ACTIVE_SECONDS = DASHBOARD_HOURS_PER_DAY * DAYS_PER_MONTH * 3600;
const OVERVIEW_REFRESHES = (OVERVIEW_SESSIONS * ACTIVE_SECONDS) / 60;
const INCLUDED_CPU_MS = 30_000_000;
const PUBLIC_STATUS_CACHE_TTL_SECONDS = 30;
const PUBLIC_STATUS_MAX_SERVICE_PAGES = 8;
const PUBLIC_STATUS_SERVICE_PAGE_SIZE = 25;
const PUBLIC_STATUS_MAX_MACHINES = 200;
const PUBLIC_STATUS_MAX_SERVICES = 200;
const PUBLIC_STATUS_CONTAINER_QUERY_LIMIT = 500;
const PUBLIC_STATUS_INCIDENT_LIMIT = 20;
const PUBLIC_STATUS_INCIDENT_SERVICE_LIMIT = 20;
const PUBLIC_STATUS_INCIDENT_UPDATES_PER_INCIDENT_LIMIT = 20;
const PUBLIC_STATUS_ANNOUNCEMENT_LIMIT = 20;
const NOTIFICATION_RUNS = MONTH_MINUTES;
const NOTIFICATION_EVENTS_PER_RESOURCE_MONTH = 8;
const NOTIFICATION_CHANNELS_PER_RESOURCE = 3;
const PUBLIC_STATUS_BUCKETS_PER_SERVICE = (24 * 60) / 5 + 1;
const D1_IN_BATCH_SIZE = 90;
const TYPICAL_CONTAINER_COUNT = 10;
const TYPICAL_REPORT_BYTES = 2 * 1024;
const MAX_CONTAINER_COUNT = 64;
const MAX_REPORT_BYTES = 8 * 1024;
const HOURLY_RUNS = 720;
const CHECK_SCHEDULER_CURSOR_WRITES = 2 * MONTH_MINUTES;
const WORKSPACE_RETENTION_CURSOR_WRITES = 9 * HOURLY_RUNS;
const ARTIFACT_RETENTION_CURSOR_WRITES = 4 * HOURLY_RUNS;
const RETENTION_RUN_HISTORY_WRITES = 7 * HOURLY_RUNS;
const FIXED_RETENTION_WRITES =
  WORKSPACE_RETENTION_CURSOR_WRITES +
  ARTIFACT_RETENTION_CURSOR_WRITES +
  RETENTION_RUN_HISTORY_WRITES;
const R2_ARTIFACT_LIST_OPERATIONS = 2 * HOURLY_RUNS;
const MACHINE_NON_RAW_STORAGE_GB =
  0.0262 - (REPORTS_PER_MACHINE_7D * TYPICAL_REPORT_BYTES) / 1_000_000_000;

function commonResourceWrites() {
  return (
    MONTH_MINUTES +
    FIVE_MINUTE_BUCKETS +
    MONTH_MINUTES +
    FIVE_MINUTE_BUCKETS * 2 +
    HOUR_BUCKETS * 2 +
    MONTH_MINUTES
  );
}

function writesPerMachine() {
  return commonResourceWrites() + AGENT_HEARTBEAT_WRITES;
}

function writesPerCheck() {
  return commonResourceWrites() + FIVE_MINUTE_BUCKETS * 2;
}

function reportBytesForContainers(containersPerMachine) {
  const bounded = Math.max(0, Math.min(MAX_CONTAINER_COUNT, containersPerMachine));
  if (bounded <= TYPICAL_CONTAINER_COUNT) return TYPICAL_REPORT_BYTES;
  const ratio =
    (bounded - TYPICAL_CONTAINER_COUNT) / (MAX_CONTAINER_COUNT - TYPICAL_CONTAINER_COUNT);
  return TYPICAL_REPORT_BYTES + ratio * (MAX_REPORT_BYTES - TYPICAL_REPORT_BYTES);
}

function liveRequests(machines) {
  // Existing detail sessions plus two disjoint sets of overview machines.
  // An overlapping topic only incurs one Agent frame per interval.
  const visibleTopics = Math.min(
    machines,
    DASHBOARD_SESSIONS + OVERVIEW_SESSIONS * OVERVIEW_TOPIC_LIMIT,
  );
  const viewers = machines > 0 ? DASHBOARD_SESSIONS + OVERVIEW_SESSIONS : 0;
  const agentConnections = machines * (MONTH_MINUTES / 10);
  const visibleSeconds = viewers * ACTIVE_SECONDS;
  const viewerConnections = Math.ceil(visibleSeconds / VIEWER_REFRESH_SECONDS);
  const agentFrames = visibleTopics * DASHBOARD_HOURS_PER_DAY * DAYS_PER_MONTH * (3_600 / 10);
  const demandRefreshes = visibleSeconds / 15 + viewerConnections;
  return {
    visibleTopics,
    viewerConnections,
    // Upper bound for a single workspace DO kept awake for the entire visible window.
    visibleDurationGbSeconds: viewers ? ACTIVE_SECONDS * 0.125 : 0,
    workerRequests: agentConnections + viewerConnections * 2,
    durableObjectRequests:
      agentConnections + viewerConnections + Math.ceil((agentFrames + demandRefreshes) / 20),
  };
}

function publicContainerQueryRows(machines, containersPerMachine) {
  const boundedContainers = Math.max(
    0,
    Math.min(MAX_CONTAINER_COUNT, Math.floor(containersPerMachine)),
  );
  let rows = 0;
  for (let offset = 0; offset < machines; offset += D1_IN_BATCH_SIZE) {
    const batchSize = Math.min(D1_IN_BATCH_SIZE, machines - offset);
    rows += Math.min(PUBLIC_STATUS_CONTAINER_QUERY_LIMIT, batchSize * boundedContainers);
  }
  return rows;
}

function publicStatusLedger(
  machines,
  checks,
  containersPerMachine,
  activeEdgeLocations,
  refreshesPerWindow,
) {
  const visibleMachines = Math.min(PUBLIC_STATUS_MAX_MACHINES, Math.max(0, machines));
  // The scale model assumes one check per service, matching the documented scale table.
  const visibleServices = Math.min(PUBLIC_STATUS_MAX_SERVICES, Math.max(0, checks));
  const incidentQueryBatches = Math.ceil(visibleServices / D1_IN_BATCH_SIZE);
  const incidentRows = visibleServices > 0 ? PUBLIC_STATUS_INCIDENT_LIMIT : 0;
  const fixedRowsPerProjection =
    1 +
    visibleMachines * 2 +
    publicContainerQueryRows(visibleMachines, containersPerMachine) +
    visibleServices * 4 +
    incidentQueryBatches * PUBLIC_STATUS_INCIDENT_LIMIT +
    incidentRows * Math.min(PUBLIC_STATUS_INCIDENT_SERVICE_LIMIT, visibleServices) +
    incidentRows * PUBLIC_STATUS_INCIDENT_UPDATES_PER_INCIDENT_LIMIT +
    PUBLIC_STATUS_ANNOUNCEMENT_LIMIT;
  const actualPageCount = Math.max(1, Math.ceil(visibleServices / PUBLIC_STATUS_SERVICE_PAGE_SIZE));
  const timelineRowsPerRefreshWindow = visibleServices * PUBLIC_STATUS_BUCKETS_PER_SERVICE;
  const boundedEdgeLocations = Math.max(0, Math.floor(activeEdgeLocations));
  const boundedRefreshesPerWindow = Math.max(1, Math.floor(refreshesPerWindow));
  const refreshWindows = (MONTH_MINUTES * 60) / PUBLIC_STATUS_CACHE_TTL_SECONDS;
  const routeCacheKeys = actualPageCount;
  const rowsPerRefreshWindow =
    fixedRowsPerProjection * routeCacheKeys + timelineRowsPerRefreshWindow;
  const requestedWindows = refreshWindows * boundedEdgeLocations * boundedRefreshesPerWindow;
  const liveProjections = requestedWindows * routeCacheKeys;
  return {
    activeEdgeLocations: boundedEdgeLocations,
    refreshesPerWindow: boundedRefreshesPerWindow,
    routeCacheKeys,
    fixedRowsPerProjection,
    rowsPerRefreshWindow,
    liveProjections,
    readRows: rowsPerRefreshWindow * requestedWindows,
    workerRequests: PUBLIC_STATUS_MAX_SERVICE_PAGES * requestedWindows,
  };
}

function notificationLedger(machines, checks) {
  const resources = Math.max(0, machines) + Math.max(0, checks);
  const events = resources * NOTIFICATION_EVENTS_PER_RESOURCE_MONTH;
  const deliveries = events * NOTIFICATION_CHANNELS_PER_RESOURCE;
  return {
    runs: NOTIFICATION_RUNS,
    events,
    deliveries,
    // Include event receipt lookup, current delivery policy checks, queue/sequence
    // maintenance, outbox indexes and terminal retention (before retry overhead).
    readRows: NOTIFICATION_RUNS * 2 + events * 4 + deliveries * 8,
    writes: NOTIFICATION_RUNS + events * 5 + deliveries * 20,
    workerRequests: NOTIFICATION_RUNS,
  };
}

export function estimateScale(
  machines,
  checks,
  {
    containersPerMachine = TYPICAL_CONTAINER_COUNT,
    catalogChangesPerDay = 0,
    publicStatusActiveEdgeLocations = 1,
    publicStatusRefreshesPerWindow = 1,
  } = {},
) {
  const catalogWrites =
    machines *
    catalogChangesPerDay *
    30 *
    (Math.min(MAX_CONTAINER_COUNT, containersPerMachine) * 2 + 1);
  const notifications = notificationLedger(machines, checks);
  const knownWrites =
    machines * writesPerMachine() +
    checks * writesPerCheck() +
    catalogWrites +
    CHECK_SCHEDULER_CURSOR_WRITES +
    FIXED_RETENTION_WRITES +
    notifications.writes;
  const budgetedWrites = knownWrites * IMPLEMENTATION_MARGIN;
  const publicStatus = publicStatusLedger(
    machines,
    checks,
    containersPerMachine,
    publicStatusActiveEdgeLocations,
    publicStatusRefreshesPerWindow,
  );
  const live = liveRequests(machines);
  // Allow four scope/permission reads per machine, plus membership. Count the
  // authenticated summary and 30 timeline buckets per preview. Public
  // revalidations share the already modeled per-edge projection windows.
  const overviewReads =
    live.viewerConnections * (4 * OVERVIEW_TOPIC_LIMIT + 2) +
    (OVERVIEW_REFRESHES / 2) * (4 * machines + 6 * checks + 30 * Math.min(10, checks) + 500);
  const controlPlaneReads =
    overviewReads +
    DASHBOARD_REQUESTS * (machines + checks) +
    checks * MONTH_MINUTES * 2 +
    machines * MONTH_MINUTES * 5 +
    machines * MONTH_MINUTES * 2 +
    5_000_000 +
    notifications.readRows;
  const modeledReads = controlPlaneReads + publicStatus.readRows;
  const machineStorageGb =
    MACHINE_NON_RAW_STORAGE_GB +
    (REPORTS_PER_MACHINE_7D * reportBytesForContainers(containersPerMachine)) / 1_000_000_000;
  const storageGb = machines * machineStorageGb + checks * 0.0116 + 0.5;
  const workersRequests =
    HOURLY_RUNS +
    OVERVIEW_REFRESHES +
    machines * MONTH_MINUTES +
    MONTH_MINUTES +
    DASHBOARD_REQUESTS +
    live.workerRequests +
    publicStatus.workerRequests +
    notifications.workerRequests;
  // Conservative CPU envelope from the cost baseline, including non-ingest traffic.
  const cpuMs =
    machines * MONTH_MINUTES * 10 +
    checks * MONTH_MINUTES * 2 +
    (workersRequests - machines * MONTH_MINUTES) * 3;
  const cpuOverage = (Math.max(0, cpuMs - INCLUDED_CPU_MS) / 1_000_000) * 0.02;
  const d1WriteOverage =
    (Math.max(0, budgetedWrites - D1_INCLUDED_WRITES) / 1_000_000) * D1_WRITE_PRICE_PER_MILLION;
  const d1ReadOverage =
    (Math.max(0, modeledReads - D1_INCLUDED_READS) / 1_000_000) * D1_READ_PRICE_PER_MILLION;
  const storageOverage = Math.max(0, storageGb - D1_INCLUDED_STORAGE_GB) * D1_STORAGE_PRICE_PER_GB;
  const requestOverage =
    (Math.max(0, workersRequests - WORKERS_INCLUDED_REQUESTS) / 1_000_000) *
    WORKERS_REQUEST_PRICE_PER_MILLION;
  const durableObjectOverage =
    (Math.max(0, live.durableObjectRequests - DO_INCLUDED_REQUESTS) / 1_000_000) *
    DO_REQUEST_PRICE_PER_MILLION;
  return {
    machines,
    checks,
    containersPerMachine,
    catalogWrites,
    cpuMs,
    cpuOverage,
    overviewReads,
    visibleTopics: live.visibleTopics,
    visibleDurationGbSeconds: live.visibleDurationGbSeconds,
    checkSchedulerCursorWrites: CHECK_SCHEDULER_CURSOR_WRITES,
    fixedRetentionWrites: FIXED_RETENTION_WRITES,
    r2ClassAOperations: R2_ARTIFACT_LIST_OPERATIONS,
    controlPlaneReads,
    publicStatusActiveEdgeLocations: publicStatus.activeEdgeLocations,
    publicStatusRefreshesPerWindow: publicStatus.refreshesPerWindow,
    publicStatusRouteCacheKeys: publicStatus.routeCacheKeys,
    publicStatusRowsPerRefreshWindow: publicStatus.rowsPerRefreshWindow,
    publicStatusLiveProjections: publicStatus.liveProjections,
    publicStatusReadRows: publicStatus.readRows,
    publicStatusWorkerRequests: publicStatus.workerRequests,
    notificationRuns: notifications.runs,
    notificationEvents: notifications.events,
    notificationDeliveries: notifications.deliveries,
    notificationReadRows: notifications.readRows,
    notificationWrites: notifications.writes,
    notificationWorkerRequests: notifications.workerRequests,
    knownWrites,
    budgetedWrites,
    modeledReads,
    storageGb,
    workersRequests,
    durableObjectRequests: live.durableObjectRequests,
    platformOverage:
      d1WriteOverage + d1ReadOverage + storageOverage + requestOverage + durableObjectOverage,
  };
}

function millions(value) {
  return `${(value / 1_000_000).toFixed(3)}m`;
}

const scales = [30, 100, 150, 200, 300, 1_000].map((resources) =>
  estimateScale(resources, resources),
);
scales.push(
  estimateScale(100, 100, {
    containersPerMachine: 64,
    catalogChangesPerDay: 1,
  }),
);
scales.push(
  estimateScale(100, 100, { publicStatusActiveEdgeLocations: 5 }),
  estimateScale(100, 100, { publicStatusActiveEdgeLocations: 20 }),
);

console.table(
  scales.map((scale) => ({
    scale: `${scale.machines}+${scale.checks} / ${scale.containersPerMachine}c / ${scale.publicStatusActiveEdgeLocations}e`,
    knownWrites: millions(scale.knownWrites),
    budgetedWrites: millions(scale.budgetedWrites),
    modeledReads: millions(scale.modeledReads),
    publicStatusReads: millions(scale.publicStatusReadRows),
    notificationWrites: millions(scale.notificationWrites),
    notificationRequests: millions(scale.notificationWorkerRequests),
    storage: `${scale.storageGb.toFixed(3)} GB`,
    requests: millions(scale.workersRequests),
    liveDoRequests: millions(scale.durableObjectRequests),
    r2ClassA: millions(scale.r2ClassAOperations),
    cpuMs: millions(scale.cpuMs),
    monthlyPaid: `$${(5 + scale.platformOverage + scale.cpuOverage).toFixed(2)}`,
  })),
);

const baseline = estimateScale(100, 100);
if (baseline.visibleTopics !== 29 || baseline.visibleDurationGbSeconds > 400_000)
  throw new Error("live duration or fanout drift");
if (
  baseline.budgetedWrites > D1_INCLUDED_WRITES ||
  baseline.modeledReads > D1_INCLUDED_READS ||
  baseline.storageGb > D1_INCLUDED_STORAGE_GB
) {
  throw new Error("100 machines + 100 checks no longer fit the Cloudflare Paid baseline");
}
if (baseline.workersRequests !== 5_744_832 || baseline.durableObjectRequests !== 599_339) {
  throw new Error(
    `live request ledger drifted: ${baseline.workersRequests} Worker / ${baseline.durableObjectRequests} DO requests`,
  );
}
if (
  baseline.controlPlaneReads !== 99_774_000 ||
  baseline.publicStatusRouteCacheKeys !== 4 ||
  baseline.publicStatusRowsPerRefreshWindow !== 37_144 ||
  baseline.publicStatusLiveProjections !== 345_600 ||
  baseline.publicStatusReadRows !== 3_209_241_600 ||
  baseline.modeledReads !== 3_309_015_600
) {
  throw new Error(`D1 read ledger drifted: ${baseline.modeledReads}`);
}
if (
  baseline.notificationRuns !== 43_200 ||
  baseline.notificationEvents !== 1_600 ||
  baseline.notificationDeliveries !== 4_800 ||
  baseline.notificationReadRows !== 131_200 ||
  baseline.notificationWrites !== 147_200 ||
  baseline.notificationWorkerRequests !== 43_200
) {
  throw new Error("notification delivery ledger drifted");
}
const regionalPublicStatus = estimateScale(100, 100, {
  publicStatusActiveEdgeLocations: 5,
});
if (
  regionalPublicStatus.publicStatusReadRows !== 16_046_208_000 ||
  regionalPublicStatus.workersRequests !== 8_509_632 ||
  regionalPublicStatus.platformOverage !== 0
) {
  throw new Error("regional public status cost ledger drifted");
}
const publicStatusRefreshBurst = estimateScale(100, 100, {
  publicStatusRefreshesPerWindow: 2,
});
if (
  publicStatusRefreshBurst.publicStatusReadRows !== 6_418_483_200 ||
  publicStatusRefreshBurst.publicStatusWorkerRequests !== 1_382_400 ||
  publicStatusRefreshBurst.modeledReads !== 6_518_257_200
) {
  throw new Error("public status refresh burst ledger drifted");
}
if (
  baseline.checkSchedulerCursorWrites !== 86_400 ||
  baseline.fixedRetentionWrites !== 14_400 ||
  baseline.r2ClassAOperations !== 1_440 ||
  baseline.r2ClassAOperations > R2_INCLUDED_CLASS_A_OPERATIONS
) {
  throw new Error("scheduler or retention operation ledger drifted");
}
const maximumContainerDensity = estimateScale(100, 100, {
  containersPerMachine: 64,
  catalogChangesPerDay: 1,
});
if (maximumContainerDensity.catalogWrites !== 387_000) {
  throw new Error(`container catalog ledger drifted: ${maximumContainerDensity.catalogWrites}`);
}
if (writesPerMachine() !== 159_840 || writesPerCheck() !== 174_240) {
  throw new Error(
    `cost ledger drifted: ${writesPerMachine()} machine / ${writesPerCheck()} check writes`,
  );
}
