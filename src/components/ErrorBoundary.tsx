import { Component, ReactNode } from "react";

interface Props { children: ReactNode; }
interface State { error: Error | null; }

/**
 * Lightweight error boundary so a render bug on one screen doesn't blank
 * the entire app or trigger a crash/reload loop.
 */
class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State { return { error }; }

  componentDidCatch(error: Error, info: unknown) {
    console.error("[ErrorBoundary]", error, info);
  }

  reset = () => this.setState({ error: null });

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center px-6 bg-background">
          <div className="brand-card max-w-sm text-center">
            <h2 className="text-base font-bold text-brand-forest mb-1">Something hiccuped.</h2>
            <p className="text-xs text-muted-foreground mb-4">
              We caught the error before it crashed the app. Try again or head home.
            </p>
            <div className="flex gap-2 justify-center">
              <button onClick={this.reset} className="btn-secondary !w-auto px-4">Try again</button>
              <button onClick={() => { window.history.pushState({}, "", "/home"); window.dispatchEvent(new PopStateEvent("popstate")); this.reset(); }} className="btn-primary !w-auto px-4">Home</button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
