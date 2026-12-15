import type { ActionPoint, ClientErrorPoint } from "@finances/core";
import { silently } from "./safe.ts";

export type ClientPoint = ActionPoint | ClientErrorPoint;

export const beaconSink = (url: string) =>
  silently((points: ClientPoint[]) => {
    const body = new Blob([JSON.stringify(points)], { type: "application/json" });
    navigator.sendBeacon?.(url, body);
  });
