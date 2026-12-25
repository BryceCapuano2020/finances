import type { DeletionFigure } from "@finances/core";
import { useEffect, useState } from "react";
import { getJson } from "../api.ts";
import { Button } from "../components/Button.tsx";
import { useLayers } from "../components/Layers.tsx";
import { Card, PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { ExportButton, JSON_EXPORT } from "./data/ExportButton.tsx";

const FILES = [
  { label: "All data", format: "JSON", ...JSON_EXPORT },
  {
    label: "Transactions",
    format: "CSV",
    name: "Export transactions as CSV",
    href: "/api/data/transactions.csv",
  },
];

interface Preview {
  figures: DeletionFigure[];
  unfinished: boolean;
}

const DeleteCard = () => {
  const { demo } = useData();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const { erasing, setErasing } = useLayers();
  const open = erasing !== null;

  useEffect(() => {
    if (demo || open) return;
    setFailed(false);
    let gone = false;
    getJson<Preview>("/api/data/erase").then(
      (next) => !gone && setPreview(next),
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
    };
  }, [demo, open, tries]);

  return (
    <Card title="Delete">
      <div className="row-between line">
        {preview?.unfinished ? (
          <span className="neg">Delete not finished</span>
        ) : (
          <span>All data</span>
        )}
        {failed ? (
          <Button onClick={() => setTries(tries + 1)}>Try again</Button>
        ) : (
          <Button
            disabled={demo || !preview}
            title={demo ? "Not in demo" : undefined}
            onClick={() => preview && setErasing(preview.figures)}
          >
            {preview?.unfinished ? "Finish delete" : "Delete all data"}
          </Button>
        )}
      </div>
    </Card>
  );
};

export const Data = () => (
  <>
    <PageHead stable title="Data" />
    <Card title="Export">
      {FILES.map(({ label, format, name, href }) => (
        <div className="row-between line" key={format}>
          <span>{label}</span>
          <ExportButton name={name} href={href}>
            {format}
          </ExportButton>
        </div>
      ))}
    </Card>
    <DeleteCard />
  </>
);
