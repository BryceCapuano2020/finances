import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { connectRequestId } from "./lib/connections.ts";
import { installKeyGate } from "./lib/keyGate.ts";
import { isOauthReturn } from "./lib/plaidLinkStash.ts";
import { Connect } from "./screens/connect/Connect.tsx";
import { OauthReturn } from "./screens/connect/OauthReturn.tsx";
import "@fontsource-variable/inter";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

installKeyGate();

const requestId = connectRequestId(window.location.pathname);

const page = () => {
  if (isOauthReturn(window.location.pathname)) return <OauthReturn />;
  return requestId ? <Connect requestId={requestId} /> : <App />;
};

createRoot(root).render(<StrictMode>{page()}</StrictMode>);
