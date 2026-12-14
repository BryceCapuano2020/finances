import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/Button.tsx";

const COPIED_MS = 1500;

export const ServerAddress = () => {
  const [copied, setCopied] = useState(false);
  const address = `${window.location.origin}/mcp`;
  const copy = async () => {
    await navigator.clipboard?.writeText(address).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), COPIED_MS);
  };
  const Icon = copied ? Check : Copy;
  return (
    <div className="ag-addr">
      <code>{address}</code>
      <Button onClick={copy}>
        <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
};
