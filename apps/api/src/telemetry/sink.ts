import { type MetricPoint, type TenantKey, toAnalyticsRow } from "@finances/core";

export interface MetricsSink {
  write(point: MetricPoint, tenant: TenantKey): void;
}

export const noopSink: MetricsSink = { write: () => undefined };

const analyticsSink = (dataset: AnalyticsEngineDataset): MetricsSink => ({
  write: (point, tenant) => dataset.writeDataPoint(toAnalyticsRow(point, tenant)),
});

const failSilently = (sink: MetricsSink): MetricsSink => ({
  write: (point, tenant) => {
    try {
      sink.write(point, tenant);
    } catch {
      return;
    }
  },
});

export const metricsSink = (dataset: AnalyticsEngineDataset | undefined): MetricsSink =>
  failSilently(dataset ? analyticsSink(dataset) : noopSink);
