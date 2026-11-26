import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import {
  AiPanel, aiLabels, aiReducer, buildContext, initialAiState, isAskPaxShortcut, useAiStreaming, visibleContext,
  type AiAccess, type AiLabels, type AiState,
} from '@pax/ui/ai';
import { Button } from '@pax/ui';
import { COMPANIES, moduleById, projectById, type ModuleId } from '@/data/core';
import { useT } from '@/lib/i18n';
import { usePrefs, type PageId } from '@/lib/prefs';
import { PAGE_MODULE, useShell } from '@/components/shell/context';
import { SAMPLE_FILE, examples, historyItems, matchScript, respond, type ScriptId } from './scripts';

/* Preview wiring of PAX Intelligence (concept): one conversation per session, context from where the user is,
   access from the preview toolbar's AI switch, scripted answers. Nothing leaves the browser. */

export type AiMode = 'on' | 'company-off' | 'no-access';

/** Pages whose module has AI switched off by the (synthetic) company policy: company settings / roles. */
const AI_OFF_PAGES: PageId[] = ['roles'];

/** The demo user's own module permissions relevant to the scripted proposals (Sara, finance manager, AI level L4, policy ≤ R2). */
const PERMISSIONS = ['procurement.purchase-request.create', 'procurement.purchase-request.submit', 'finance.cash-flow.create', 'documents.document.create'];

interface AiApi {
  state: AiState;
  labels: AiLabels;
  mode: AiMode;
  setMode: (m: AiMode) => void;
  open: () => void;
  toggle: () => void;
  /** contextual entry: opens the panel and asks a scripted question */
  askAbout: (prompt: string, scriptId: ScriptId) => void;
  setRecord: (r: { id: string; label: string } | null) => void;
}

const Ctx = createContext<AiApi | null>(null);
let seq = 0;
const nextId = (p: string) => `${p}${++seq}`;

export function AiProvider({ children }: { children: ReactNode }) {
  const { t, l, fmt, lang } = useT();
  const prefs = usePrefs();
  const shell = useShell();
  const [mode, setMode] = useState<AiMode>('on');
  const [record, setRecord] = useState<{ id: string; label: string } | null>(null);
  const labels = useMemo(() => aiLabels(lang), [lang]);

  const access = useMemo<AiAccess>(() => ({
    tenantEnabled: mode !== 'company-off',
    moduleEnabled: !AI_OFF_PAGES.includes(prefs.page),
    level: mode === 'no-access' ? 0 : 4,
    maxRisk: 'R2',
    permissions: PERMISSIONS,
    usage: { used: 142, limit: 500 },
  }), [mode, prefs.page]);

  const chips = useMemo(() => {
    const company = COMPANIES.find((c) => c.id === shell.companyId) ?? COMPANIES[0];
    const mod = PAGE_MODULE[prefs.page];
    const projectId = prefs.page === 'pc' ? 'p101' : prefs.page === 'project' ? shell.projectId ?? 'p101' : prefs.page === 'record' && record ? 'p101' : shell.projectId;
    return buildContext({
      company: { id: company.id, label: l(company.name) },
      module: mod ? { id: mod, label: l(moduleById(mod as ModuleId).name) } : prefs.page === 'roles' ? { id: 'company-settings', label: t.nav.companySettings } : null,
      project: projectId ? { id: projectId, label: l(projectById(projectId).short) } : null,
      record: prefs.page === 'record' ? record : null,
    });
  }, [shell.companyId, shell.projectId, prefs.page, record, l, t]);

  const [state, dispatch] = useReducer(aiReducer, undefined, () => initialAiState(access, chips));
  useEffect(() => { dispatch({ type: 'set-access', access }); }, [access]);
  useEffect(() => { dispatch({ type: 'set-context', chips }); }, [chips]);
  useAiStreaming(state, dispatch);

  const optionRef = useRef(prefs.option);
  optionRef.current = prefs.option;
  const stateRef = useRef(state);
  stateRef.current = state;

  const ask = useCallback((text: string, opts?: { scriptId?: string; attachment?: { name: string; pages?: number } }) => {
    const s = stateRef.current;
    const projectChip = visibleContext(s).find((c) => c.kind === 'project');
    const project = projectChip ? { id: projectChip.id.split(':')[1], label: projectChip.label } : null;
    const id = (opts?.scriptId as ScriptId | undefined) ?? (opts?.attachment ? 'file' : matchScript(text, { lang, fmt, project }));
    dispatch({ type: 'ask', id: nextId('u'), text, attachment: opts?.attachment });
    // a short "thinking" pause before the scripted answer streams in
    window.setTimeout(() => {
      const answer = respond(id, { lang, fmt, project: id === 'nl04-project' && !project ? null : project });
      dispatch({ type: 'answer', id: nextId('a'), text: answer.text, blocks: answer.blocks });
    }, 350);
  }, [lang, fmt]);

  const askAbout = useCallback((prompt: string, scriptId: ScriptId) => {
    dispatch({ type: 'open', view: 'chat' });
    if (stateRef.current.streamingId === null) ask(prompt, { scriptId });
  }, [ask]);

  // ⌘J / Ctrl J toggles Ask PAX (⌘K stays the command palette, / is search)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isAskPaxShortcut(e) || optionRef.current !== 'A') return;
      e.preventDefault();
      dispatch({ type: 'toggle' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const api = useMemo<AiApi>(() => ({
    state, labels, mode, setMode,
    open: () => dispatch({ type: 'open' }),
    toggle: () => dispatch({ type: 'toggle' }),
    askAbout, setRecord,
  }), [state, labels, mode, askAbout]);

  const onOpen = (target: string) => {
    const [kind, a] = target.split(':');
    if (kind === 'project') { shell.setProjectId(a); prefs.go('project'); }
    else if (kind === 'page') prefs.go(a as PageId);
    if (window.matchMedia('(max-width: 767.98px)').matches) dispatch({ type: 'close' });
  };

  const panel = (
    <AiPanel
      state={state}
      dispatch={dispatch}
      labels={labels}
      onAsk={ask}
      onOpen={onOpen}
      examples={examples(lang)}
      history={historyItems(lang)}
      sampleFile={{ ...SAMPLE_FILE, prompt: lang === 'fa' ? 'این فایل را خلاصه کن.' : 'Summarise this file.', scriptId: 'file' }}
      keys={{ search: '/', palette: '⌘K', ai: '⌘J' }}
      format={fmt.num}
      stateAction={mode === 'on' ? undefined : <Button variant="secondary" size="sm" onClick={() => setMode('on')}>{t.ai.demoTurnOn}</Button>}
    />
  );

  return <Ctx.Provider value={api}><PanelSlot.Provider value={panel}>{children}</PanelSlot.Provider></Ctx.Provider>;
}

const PanelSlot = createContext<ReactNode>(null);

/** Renders the Ask PAX panel where the shell wants it (Option A passes it to AppShell's inline-end slot). */
export function AiPanelSlot() {
  return <>{useContext(PanelSlot)}</>;
}

export function useAi(): AiApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAi outside AiProvider');
  return v;
}
