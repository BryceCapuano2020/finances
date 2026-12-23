import { Component, type ReactNode, useEffect } from "react";
import { canReloadPage, RELOAD_KEY, reloadForNewBuild } from "../lib/reload.ts";
import { errorClassOf } from "../telemetry/errors.ts";
import { reportError } from "../telemetry/index.ts";
import { loadFailures } from "./lazyPart.tsx";

interface Props {
  resetKey: string;
  title?: string | undefined;
  children: ReactNode;
}

interface State {
  error: Error | null;
  key: string;
}

const FrameTitle = ({ restore }: { restore: string | undefined }) => {
  useEffect(() => {
    document.title = "Can't load | Ingot";
    return () => {
      if (restore) document.title = restore;
    };
  }, [restore]);
  return null;
};

const focusHeading = () =>
  document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State): State | null {
    return props.resetKey === state.key ? null : { error: null, key: props.resetKey };
  }

  componentDidCatch(error: Error): void {
    reportError("render", { surface: "boundary", errorClass: errorClassOf(error) });
  }

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="error-frame" role="alert">
        <FrameTitle restore={this.props.title} />
        <h2>Something broke</h2>
        <button
          type="button"
          className="btn primary"
          onClick={() => {
            if (loadFailures.has(error)) {
              sessionStorage.removeItem(RELOAD_KEY);
              reloadForNewBuild();
            } else this.setState({ error: null }, focusHeading);
          }}
        >
          Retry
        </button>
        {canReloadPage(window.location.search) ? (
          <a
            href={window.location.href}
            onClick={(e) => {
              e.preventDefault();
              window.location.reload();
            }}
          >
            Reload
          </a>
        ) : null}
        <details>
          <summary>Details</summary>
          <p className="muted small">{error.message}</p>
        </details>
      </div>
    );
  }
}
