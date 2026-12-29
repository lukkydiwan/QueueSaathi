import { Component } from 'react';

/** Shows a way out instead of a blank page if rendering fails. */
export default class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
        <h1 className="text-2xl font-bold">Something went wrong</h1>
        <p className="mt-2 text-muted">Reload the page to carry on where you left off.</p>
        <button type="button" onClick={() => window.location.reload()} className="btn-primary mt-6">Reload</button>
      </main>
    );
  }
}
