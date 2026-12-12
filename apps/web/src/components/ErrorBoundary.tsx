import { Component, type ReactNode } from "react";

interface Props {
  resetKey: string;
  children: ReactNode;
}

interface State {
  failed: boolean;
  key: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, key: this.props.resetKey };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): State | null {
    return props.resetKey === state.key ? null : { failed: false, key: props.resetKey };
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="error-frame" role="alert">
        <h2>Something broke</h2>
        <a
          className="btn primary"
          href={window.location.href}
          onClick={(e) => {
            e.preventDefault();
            window.location.reload();
          }}
        >
          Reload
        </a>
      </div>
    );
  }
}
