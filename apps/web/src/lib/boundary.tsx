/* A part of a page that fails to draw shows a message and a way to try again instead of blanking the whole app; the
   rest of the page and the navigation stay usable. The error is logged to the console for the developers; nothing
   is sent anywhere. */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@pax/ui';
import { useT } from './i18n';

function Fallback({ onRetry }: { onRetry: () => void }) {
  const { t } = useT();
  return (
    <div role="alert" data-boundary="failed" className="flex flex-col items-start gap-2 rounded-lg border border-line bg-danger-soft p-4 text-sm">
      <p className="flex items-center gap-2 font-medium"><AlertTriangle className="size-4 text-danger" />{t.errors.render}</p>
      <p className="text-xs text-fg-2">{t.errors.renderHelp}</p>
      <Button size="sm" variant="secondary" onClick={onRetry}><RotateCcw className="size-3.5" />{t.errors.retry}</Button>
    </div>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null; key?: string }> {
  state: { error: Error | null; key?: string } = { error: null, key: this.props.resetKey };
  static getDerivedStateFromError(error: Error) { return { error }; }
  static getDerivedStateFromProps(p: { resetKey?: string }, s: { error: Error | null; key?: string }) {
    /* moving to another page starts again */
    return p.resetKey !== s.key ? { error: null, key: p.resetKey } : null;
  }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('PAX: a part of the page failed to draw', error, info.componentStack); }
  render() { return this.state.error ? <Fallback onRetry={() => this.setState({ error: null })} /> : this.props.children; }
}
