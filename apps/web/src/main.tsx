import "./startEarly.ts";
import "./roomStyles.ts";
import { StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { Lazy, lazyPart } from "./components/lazyPart.tsx";
import { connectRequestId } from "./lib/connections.ts";
import { installKeyGate } from "./lib/keyGate.ts";
import { isOauthReturn } from "./lib/plaidLinkStash.ts";
import { isLeaving, reloadOnceOnline } from "./lib/reload.ts";
import { loadRoom, roomOf } from "./rooms.tsx";
import { readLocation } from "./router.ts";
import { initTelemetry } from "./telemetry/index.ts";
import "@fontsource-variable/inter";
import "./styles.css";
import "./screens/schedule/schedule.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

installKeyGate();
initTelemetry();

window.addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  if (isLeaving()) return;
  const reload = () =>
    reloadOnceOnline(navigator.onLine, sessionStorage, () => window.location.reload());
  if (!reload()) window.addEventListener("online", reload, { once: true });
});

const requestId = connectRequestId(window.location.pathname);

const connect = lazyPart(() => import("./screens/connect/Connect.tsx").then((m) => m.Connect));
const oauthReturn = lazyPart(() =>
  import("./screens/connect/OauthReturn.tsx").then((m) => m.OauthReturn),
);

const page = () => {
  if (isOauthReturn(window.location.pathname)) return <Lazy part={oauthReturn} props={{}} />;
  if (requestId) return <Lazy part={connect} props={{ requestId }} />;
  loadRoom(roomOf(readLocation().path)).catch(() => undefined);
  return <App />;
};

createRoot(root).render(
  <StrictMode>
    <Suspense fallback={null}>{page()}</Suspense>
  </StrictMode>,
);
