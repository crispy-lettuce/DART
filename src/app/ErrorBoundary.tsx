import { Component, type ErrorInfo, type ReactNode, useEffect, useState } from 'react';
import { useRouteError } from 'react-router';
import { STORAGE_HELP, checkStorage, db } from '../data';
import ui from '../ui/ui.module.css';

interface State {
  error: Error | null;
}

/** Catches a screen that fails to draw, and shows what happened instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(error, info.componentStack);
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return <Broken error={error} onHome={() => this.setState({ error: null })} />;
  }
}

/** Used by the router for a screen that throws while drawing. */
export function RouteError() {
  const e = useRouteError();
  return <Broken error={e instanceof Error ? e : new Error(String(e))} />;
}

function Broken({ error, onHome }: { error: Error; onHome?: () => void }) {
  return (
    <main className={ui.section}>
      <h1 className={ui.sheetTitle}>Something went wrong</h1>
      <p style={{ margin: 0 }}>This screen couldn&rsquo;t be shown. Your games are saved on this device.</p>
      <p className={ui.muted} style={{ margin: 0, overflowWrap: 'anywhere' }}>
        {error.name}: {error.message}
      </p>
      <button type="button" className={ui.inverse} onClick={() => window.location.reload()}>
        Reload
      </button>
      <a href="#/" className={ui.button} onClick={onHome}>
        Home
      </a>
    </main>
  );
}

/** Shows errors from background work (saving, loading) that would otherwise go unseen. */
export function UnhandledErrors() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    // Is the browser's storage answering at all? Say so if not.
    checkStorage(db).catch((e: unknown) => setText(`${e instanceof Error ? e.message : String(e)} ${STORAGE_HELP}`));
    const onRejection = (e: PromiseRejectionEvent) => {
      const r: unknown = e.reason;
      setText(r instanceof Error ? `${r.name}: ${r.message}` : String(r));
    };
    window.addEventListener('unhandledrejection', onRejection);
    return () => window.removeEventListener('unhandledrejection', onRejection);
  }, []);
  if (!text) return null;
  return (
    <div role="alert" className={ui.alert}>
      <span>Something went wrong: {text}</span>
      <button type="button" className={ui.iconButton} aria-label="Dismiss" onClick={() => setText(null)}>
        ×
      </button>
    </div>
  );
}
