import { useRef, useState } from "react";
import { ApiError, checkDownload, errorMessage } from "../api.ts";
import { Button } from "../components/Button.tsx";
import { useToast } from "../components/Toast.tsx";
import { Card, PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { createGate } from "../lib/exclusive.ts";

const PRESS_AGAIN_AFTER_MS = 2000;

const FILES = [
  {
    label: "All data",
    format: "JSON",
    name: "Export all data as JSON",
    href: "/api/data/export.json",
  },
  {
    label: "Transactions",
    format: "CSV",
    name: "Export transactions as CSV",
    href: "/api/data/transactions.csv",
  },
];

const save = (href: string) => {
  const link = document.createElement("a");
  link.href = href;
  link.download = "";
  link.click();
};

const ExportRow = ({ label, format, name, href }: (typeof FILES)[number]) => {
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
        toast.refuse(server ? "Could not export" : errorMessage(e));
      }
      setBusy(false);
    });

  return (
    <div className="row-between line">
      <span>{label}</span>
      <Button
        aria-label={name}
        aria-disabled={busy}
        disabled={demo}
        title={demo ? "Not in demo" : undefined}
        onClick={start}
      >
        {format}
      </Button>
    </div>
  );
};

export const Data = () => (
  <>
    <PageHead stable title="Data" />
    <Card title="Export">
      {FILES.map((file) => (
        <ExportRow key={file.format} {...file} />
      ))}
    </Card>
  </>
);
