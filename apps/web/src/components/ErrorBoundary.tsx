import { Component, type ReactNode, useEffect } from "react";
import { canReloadPage } from "../lib/reload.ts";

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
    document.title = "Can't load | Finances";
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
          onClick={() => this.setState({ error: null }, focusHeading)}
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
