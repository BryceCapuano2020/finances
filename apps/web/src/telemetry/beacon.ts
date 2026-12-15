import type { ActionPoint } from "@finances/core";
import { silently } from "./safe.ts";

export const beaconSink = (url: string) =>
  silently((points: ActionPoint[]) => {
    const body = new Blob([JSON.stringify(points)], { type: "application/json" });
    navigator.sendBeacon?.(url, body);
  });
