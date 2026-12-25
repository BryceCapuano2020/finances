import { confirmsErase, type DeletionFigure, ERASE_PHRASE } from "@finances/core";
import { ChevronDown } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ApiError, errorMessage, getJson, postJson } from "../../api.ts";
import { Button } from "../../components/Button.tsx";
import { useLayer } from "../../components/useLayer.ts";
import { useData } from "../../data.tsx";
import { trapTab } from "../../lib/focusTrap.ts";
import { formatCount } from "../../lib/format.ts";
import { leaveRef } from "../../lib/motion.ts";
import { ExportButton, JSON_EXPORT } from "./ExportButton.tsx";

const DELETE_TIMEOUT_MS = 10 * 60_000;

interface Bank {
  itemId: string;
  name: string;
}

type Stage =
  | { at: "ask" | "running" }
  | { at: "refused"; banks: Bank[]; unlinked: string[] }
  | { at: "failed"; message: string }
  | { at: "left"; names: string[] };

const forgetBrowser = () => {
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    return;
  }
};

const startOver = () => {
  forgetBrowser();
  const { pathname, search } = window.location;
  window.location.replace(`${pathname}${search}#/settings/connections`);
  window.location.reload();
};

const refusal = (e: unknown) => {
  const body = e instanceof ApiError ? (e.body as { banks?: Bank[]; unlinked?: string[] }) : null;
  return body?.banks
    ? { at: "refused" as const, banks: body.banks, unlinked: body.unlinked ?? [] }
    : null;
};

const mayHaveRun = (e: unknown) => !(e instanceof ApiError) || e.status === 408 || e.status >= 500;

const nothingLeft = () =>
  getJson<{ figures: DeletionFigure[]; unfinished: boolean }>("/api/data/erase").then(
    (now) => !now.unfinished && now.figures.every((f) => f.count === 0),
    () => false,
  );

const holdPage = (e: BeforeUnloadEvent) => e.preventDefault();

export const EraseDialog = ({
  figures,
  onClose,
}: {
  figures: DeletionFigure[];
  onClose: () => void;
}) => {
  const [typed, setTyped] = useState("");
  const [stage, setStage] = useState<Stage>({ at: "ask" });
  const skipped = useRef<string[]>([]);
  const running = stage.at === "running";
  const locked = useRef(false);
  locked.current = running || stage.at === "left";
  const root = useRef<HTMLDivElement | null>(null);
  const attach = useCallback((el: HTMLDivElement | null) => {
    root.current = el;
    return leaveRef(el);
  }, []);
  const { refresh } = useData();
  const tried = useRef(false);
  const dismiss = useLayer(() => {
    if (locked.current) return false;
    if (tried.current) refresh().catch(() => undefined);
    onClose();
    return true;
  });
  useEffect(() => {
    if (!running) return;
    window.addEventListener("beforeunload", holdPage);
    return () => window.removeEventListener("beforeunload", holdPage);
  }, [running]);
  const input = useRef<HTMLInputElement | null>(null);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    if (stage.at !== "ask") root.current?.focus();
  }, [stage.at]);

  const run = async () => {
    if (locked.current) return;
    locked.current = true;
    tried.current = true;
    setStage({ at: "running" });
    try {
      const { leftLinked } = await postJson<{ leftLinked: string[] }>(
        "/api/data/delete",
        { confirm: typed, leaveLinked: skipped.current.length ? skipped.current : undefined },
        DELETE_TIMEOUT_MS,
      );
      window.removeEventListener("beforeunload", holdPage);
      forgetBrowser();
      if (leftLinked.length) setStage({ at: "left", names: leftLinked });
      else startOver();
    } catch (e) {
      window.removeEventListener("beforeunload", holdPage);
      if (mayHaveRun(e) && !refusal(e) && (await nothingLeft())) return startOver();
      setStage(refusal(e) ?? { at: "failed", message: errorMessage(e) });
      if (navigator.onLine) refresh().catch(() => undefined);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (confirmsErase(typed)) run();
  };

  const goOn = () => {
    if (stage.at !== "refused") return;
    skipped.current = [...skipped.current, ...stage.banks.map((b) => b.itemId)];
    run();
  };

  return (
    <>
      <button
        ref={leaveRef}
        type="button"
        className="scrim"
        aria-label="Cancel delete"
        tabIndex={-1}
        onMouseDown={(e) => e.preventDefault()}
        onClick={dismiss}
      />
      <div
        ref={attach}
        className="palette shortcuts erase"
        role="dialog"
        aria-modal="true"
        aria-label="Delete all data"
        aria-busy={running}
        data-layer="erase"
        tabIndex={-1}
        onKeyDown={(e) => root.current && trapTab(e, root.current)}
      >
        <h2>Delete all data</h2>
        {stage.at === "left" ? (
          <>
            <ul className="erase-banks">
              {stage.names.map((name) => (
                <li className="row-between line" key={name}>
                  <span>{name}</span>
                  <span className="caution">Still linked at Plaid</span>
                </li>
              ))}
            </ul>
            <p className="muted small">Close it at my.plaid.com.</p>
            <div className="actions">
              <Button variant="primary" onClick={startOver}>
                Done
              </Button>
            </div>
          </>
        ) : (
          <>
            <dl className="erase-figures">
              {figures.map((f) => (
                <div className="tile" key={f.label}>
                  <dt className="label">{f.label}</dt>
                  <dd className="num value">{formatCount(f.count)}</dd>
                </div>
              ))}
            </dl>
            <p>This cannot be undone.</p>
            <details className="px-details">
              <summary>
                Details <ChevronDown aria-hidden="true" strokeWidth={2} />
              </summary>
              <p className="muted small">Cloudflare keeps a copy for up to 30 days.</p>
            </details>
            {stage.at === "refused" ? (
              <>
                <ul className="erase-banks" aria-live="polite">
                  {stage.unlinked.map((name) => (
                    <li className="row-between line" key={name}>
                      <span>{name}</span>
                      <span className="muted">Unlinked</span>
                    </li>
                  ))}
                  {stage.banks.map((bank) => (
                    <li className="row-between line" key={bank.itemId}>
                      <span>{bank.name}</span>
                      <span className="neg">Not unlinked</span>
                    </li>
                  ))}
                </ul>
                <p className="muted small">
                  Plaid keeps this bank linked, and its fee can go on. Close it at my.plaid.com.
                </p>
                <div className="actions">
                  <Button onClick={dismiss}>Cancel</Button>
                  <Button variant="primary" onClick={run}>
                    Try again
                  </Button>
                  <Button onClick={goOn}>
                    Delete without {stage.banks.length > 1 ? "them" : "it"}
                  </Button>
                </div>
              </>
            ) : (
              <form onSubmit={submit}>
                {running ? null : <ExportButton {...JSON_EXPORT}>Export JSON</ExportButton>}
                <label className="erase-phrase">
                  <span className="label">Type {ERASE_PHRASE}</span>
                  <input
                    ref={input}
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    disabled={running}
                    autoCapitalize="characters"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </label>
                {stage.at === "failed" && (
                  <p className="neg" role="alert">
                    {stage.message}
                  </p>
                )}
                <div className="actions">
                  <Button onClick={dismiss} disabled={running}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={running || !confirmsErase(typed)}
                  >
                    {running ? "Deleting" : "Delete"}
                  </Button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </>
  );
};
