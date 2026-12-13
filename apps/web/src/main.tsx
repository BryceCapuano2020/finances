import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { installKeyGate } from "./lib/keyGate.ts";
import "@fontsource-variable/inter";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

installKeyGate();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
