import { describe, expect, it } from 'vitest';
import { activate, close, closeOthers, follow, MAX_TABS, open, titled, wantsNewTab, type TabsState } from '../src/lib/tabs';

/* Tabs inside PAX (ADR-082): pages stay open at the top like a browser's tabs. */
const empty: TabsState = { tabs: [], active: '' };

describe('app tabs', () => {
  it('the first address opens the first tab; moving inside the app changes only the active tab', () => {
    let s = follow(empty, '#/finance');
    expect(s.tabs).toHaveLength(1);
    s = open(s, '#/hse');
    s = follow(s, '#/hse/inc/e1');
    expect(s.tabs.map((t) => t.hash)).toEqual(['#/finance', '#/hse/inc/e1']);
  });
  it('a new tab opens next to the active one; in the background it does not take the focus', () => {
    let s = follow(empty, '#/a');
    const first = s.active;
    s = open(s, '#/b', { background: true });
    expect(s.active).toBe(first);
    s = open(s, '#/c');
    expect(s.tabs.map((t) => t.hash)).toEqual(['#/a', '#/c', '#/b']);
    expect(s.tabs.find((t) => t.id === s.active)!.hash).toBe('#/c');
  });
  it('closing the active tab activates its neighbour; the last tab is never closed', () => {
    let s = follow(empty, '#/a'); s = open(s, '#/b'); s = open(s, '#/c');
    const c = s.active;
    s = close(s, c);
    expect(s.tabs.map((t) => t.hash)).toEqual(['#/a', '#/b']);
    expect(s.tabs.find((t) => t.id === s.active)!.hash).toBe('#/b');
    const one = closeOthers(s, s.active);
    expect(close(one, one.active)).toBe(one);
  });
  it('at most MAX_TABS: the oldest inactive tab goes first', () => {
    let s = follow(empty, '#/0');
    for (let i = 1; i <= MAX_TABS + 2; i++) s = open(s, `#/${i}`);
    expect(s.tabs).toHaveLength(MAX_TABS);
    expect(s.tabs.some((t) => t.hash === '#/0')).toBe(false);
    expect(s.tabs.find((t) => t.id === s.active)!.hash).toBe(`#/${MAX_TABS + 2}`);
  });
  it('a tab carries the title of its page; an unknown tab is not activated', () => {
    let s = follow(empty, '#/finance'); s = titled(s, 'Finance');
    expect(s.tabs[0]!.title).toBe('Finance');
    expect(activate(s, 'nope')).toBe(s);
  });
  it('Ctrl or Cmd + click, or the middle button, asks for a new tab', () => {
    expect(wantsNewTab({ metaKey: true, ctrlKey: false, button: 0 })).toBe(true);
    expect(wantsNewTab({ metaKey: false, ctrlKey: true, button: 0 })).toBe(true);
    expect(wantsNewTab({ metaKey: false, ctrlKey: false, button: 1 })).toBe(true);
    expect(wantsNewTab({ metaKey: false, ctrlKey: false, button: 0 })).toBe(false);
  });
});

import { greetingOf } from '../src/lib/now';
describe('the greeting of the moment (ADR-083)', () => {
  it('morning from 5 to noon, afternoon to 18, evening otherwise (never "good morning" at midnight)', () => {
    expect([0, 4, 5, 11, 12, 17, 18, 23].map(greetingOf)).toEqual(['goodEvening', 'goodEvening', 'goodMorning', 'goodMorning', 'goodAfternoon', 'goodAfternoon', 'goodEvening', 'goodEvening']);
  });
});
