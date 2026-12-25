import { type ReactNode, useRef, useState } from "react";
import { ApiError, checkDownload, errorMessage } from "../../api.ts";
import { Button } from "../../components/Button.tsx";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { createGate } from "../../lib/exclusive.ts";

const PRESS_AGAIN_AFTER_MS = 2000;

export const JSON_EXPORT = { name: "Export all data as JSON", href: "/api/data/export.json" };

const save = (href: string) => {
  const link = document.createElement("a");
  link.href = href;
  link.download = "";
  link.click();
};

export const ExportButton = ({
  name,
  href,
  children,
}: {
  name: string;
  href: string;
  children: ReactNode;
}) => {
  const { demo } = useData();
  const toast = useToast();
  const gate = useRef(createGate()).current;
  const [busy, setBusy] = useState(false);

  const start = () =>
    gate(async () => {
      setBusy(true);
      try {
        await checkDownload(href);
        save(href);
        await new Promise((done) => setTimeout(done, PRESS_AGAIN_AFTER_MS));
      } catch (e) {
        const server = e instanceof ApiError && e.status >= 500;
        toast.refuse(server ? "Export failed" : errorMessage(e));
      }
      setBusy(false);
    });

  return (
    <Button
      aria-label={name}
      aria-disabled={busy}
      disabled={demo}
      title={demo ? "Not in demo" : undefined}
      onClick={start}
    >
      {children}
    </Button>
  );
};
