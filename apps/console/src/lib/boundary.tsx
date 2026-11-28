/* A page that fails to draw shows a message and a way to try again instead of blanking the whole console (the
   auditor's check of 1405/09/08 found one bad response blanked everything). Logged to the browser console only. */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@pax/ui';
import { useT } from './i18n';

function Fallback({ onRetry }: { onRetry: () => void }) {
  const { t } = useT();
  return (
    <div role="alert" data-boundary="failed" className="mt-5 flex flex-col items-start gap-2 rounded-2xl border border-line bg-danger-soft p-4 text-sm">
      <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4 text-danger" />{t.errors.generic}</p>
      <Button size="sm" variant="secondary" onClick={onRetry}><RotateCcw className="size-3.5" />{t.common.retry}</Button>
    </div>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null; key?: string }> {
  state: { error: Error | null; key?: string } = { error: null, key: this.props.resetKey };
  static getDerivedStateFromError(error: Error) { return { error }; }
  static getDerivedStateFromProps(p: { resetKey?: string }, s: { error: Error | null; key?: string }) { return p.resetKey !== s.key ? { error: null, key: p.resetKey } : null; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('PAX console: a page failed to draw', error, info.componentStack); }
  render() { return this.state.error ? <Fallback onRetry={() => this.setState({ error: null })} /> : this.props.children; }
}
