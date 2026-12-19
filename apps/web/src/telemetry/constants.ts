export const METRICS_URL = "/api/metrics";
export const EVENT_DURATION_THRESHOLD_MS = 16;
export const SETTLE_MS = 150;
export const MAX_REQUEST_WAIT_MS = 10_000;
export const REQUEST_RETENTION_MS = 30_000;
export const BATCH_CAP = 20;
export const RING_SIZE = 200;
export const INPUT_MEMORY = 32;
export const APP_TIMING = "app";
// Interactions the collector remembers so late entries merge into them. Far more than can be
// in flight within one settle window, so a late entry always finds its interaction.
export const SEEN_INTERACTIONS = 64;
