import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/Button.tsx";

const COPIED_MS = 1500;
const LABELS = { idle: "Copy", copied: "Copied", failed: "Not copied" };

export const ServerAddress = () => {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const address = `${window.location.origin}/mcp`;
  const copy = async () => {
    const ok = await (navigator.clipboard?.writeText(address) ?? Promise.reject()).then(
      () => true,
      () => false,
    );
    setState(ok ? "copied" : "failed");
    setTimeout(() => setState("idle"), COPIED_MS);
  };
  const Icon = state === "copied" ? Check : Copy;
  return (
    <div className="ag-addr">
      <code>{address}</code>
      <Button onClick={copy}>
        <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
        {LABELS[state]}
      </Button>
    </div>
  );
};
