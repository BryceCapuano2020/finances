import "./roomStyles.ts";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { connectRequestId } from "./lib/connections.ts";
import { installKeyGate } from "./lib/keyGate.ts";
import { isOauthReturn } from "./lib/plaidLinkStash.ts";
import { reloadOnceOnline } from "./lib/reload.ts";
import { loadRoom, roomOf } from "./rooms.tsx";
import { readLocation } from "./router.ts";
import { Connect } from "./screens/connect/Connect.tsx";
import { OauthReturn } from "./screens/connect/OauthReturn.tsx";
import { initTelemetry } from "./telemetry/index.ts";
import "@fontsource-variable/inter";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

installKeyGate();
initTelemetry();

window.addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  const reload = () =>
    reloadOnceOnline(navigator.onLine, sessionStorage, () => window.location.reload());
  if (!reload()) window.addEventListener("online", reload, { once: true });
});

const requestId = connectRequestId(window.location.pathname);

const page = () => {
  if (isOauthReturn(window.location.pathname)) return <OauthReturn />;
  if (requestId) return <Connect requestId={requestId} />;
  loadRoom(roomOf(readLocation().path)).catch(() => undefined);
  return <App />;
};

createRoot(root).render(<StrictMode>{page()}</StrictMode>);
