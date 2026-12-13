import { Component, type ReactNode, useEffect } from "react";
import { canReloadPage } from "../lib/reload.ts";

interface Props {
  resetKey: string;
  children: ReactNode;
}

interface State {
  error: Error | null;
  key: string;
}

const FrameTitle = () => {
  useEffect(() => {
    document.title = "Can't load | Finances";
  }, []);
  return null;
};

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
        <FrameTitle />
        <h2>Something broke</h2>
        <button
          type="button"
          className="btn primary"
          onClick={() => this.setState({ error: null })}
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
