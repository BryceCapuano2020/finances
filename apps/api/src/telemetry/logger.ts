import { type EventFields, type EventName, parseEventFields } from "@finances/core";

export interface Ids {
  traceId: string;
  sessionId?: string;
}

export interface Telemetry extends Readonly<Ids> {
  emit<N extends EventName>(name: N, fields: EventFields<N>, ids?: Partial<Ids>): void;
}

export type WriteLine = (line: object) => void;

const consoleLine: WriteLine = (line) => console.log(line);

export const createTelemetry = (ids: Ids, write: WriteLine = consoleLine): Telemetry => ({
  ...ids,
  emit: (name, fields, override) => {
    try {
      if (!parseEventFields(name, fields)) return;
      write({ event: name, ...ids, ...override, ...fields });
    } catch {
      return;
    }
  },
});
