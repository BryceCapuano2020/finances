import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { connectRequestId } from "./lib/connections.ts";
import { installKeyGate } from "./lib/keyGate.ts";
import { Connect } from "./screens/connect/Connect.tsx";
import "@fontsource-variable/inter";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

installKeyGate();

const requestId = connectRequestId(window.location.pathname);

createRoot(root).render(
  <StrictMode>{requestId ? <Connect requestId={requestId} /> : <App />}</StrictMode>,
);
