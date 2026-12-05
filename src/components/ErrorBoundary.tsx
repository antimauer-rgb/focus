import { Component, type ErrorInfo, type ReactNode } from "react";
import { L } from "../lib/i18n";

/**
 * Catches render crashes so one broken view never leaves the whole window blank
 * (previously the only way out was F5). `resetKey` changes → the subtree remounts.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string; compact?: boolean }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[Focus] UI crash:", error, info.componentStack);
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className={this.props.compact ? "grid h-full place-items-center p-6" : "grid h-full w-full place-items-center bg-[#090712] p-6"}>
        <div className="max-w-md rounded-2xl border border-rose-400/30 bg-rose-500/10 p-6 text-center">
          <div className="font-display text-lg font-semibold text-white">{L("Ups, ten widok się wysypał", "Oops, this view crashed")}</div>
          <p className="mt-2 break-words font-mono text-xs text-rose-200/80">{String(this.state.error.message || this.state.error)}</p>
          <div className="mt-4 flex justify-center gap-2">
            <button onClick={() => this.setState({ error: null })} className="rounded-lg bg-white/10 px-4 py-2 text-sm text-white hover:bg-white/20">
              {L("Spróbuj ponownie", "Try again")}
            </button>
            <button onClick={() => location.reload()} className="rounded-lg bg-fuchsia-500/80 px-4 py-2 text-sm text-white hover:bg-fuchsia-500">
              {L("Przeładuj aplikację", "Reload app")}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
