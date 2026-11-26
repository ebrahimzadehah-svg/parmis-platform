/* PAX Intelligence concept band: a scripted, local mini-demo (ask → answer with sources → action preview →
   confirmation). No model, no network, nothing stored: the steps are server-rendered and only revealed here.
   Focus follows the conversation so keyboard users never lose their place; reduced motion skips the typing. */

export function mountIntelligence(box: HTMLElement) {
  const step = (name: string) => box.querySelector<HTMLElement>(`[data-ai-step="${name}"]`)!;
  const q = <E extends HTMLElement = HTMLElement>(sel: string) => box.querySelector<E>(sel)!;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const typed = q('[data-ai-type]');
  let timer = 0;

  const show = (...names: string[]) => {
    for (const n of ['ask', 'question', 'answer', 'preview', 'result']) step(n).hidden = !names.includes(n);
  };
  const focus = (sel: string) => q(sel).focus({ preventScroll: false });

  function typeQuestion(done: () => void) {
    const text = typed.dataset.text ?? '';
    if (reduced()) { typed.textContent = text; done(); return; }
    let i = 0;
    typed.classList.add('ai-typing');
    const tick = () => {
      i += 1;
      typed.textContent = text.slice(0, i);
      if (i < text.length) timer = window.setTimeout(tick, 26);
      else { typed.classList.remove('ai-typing'); timer = window.setTimeout(done, 450); }
    };
    tick();
  }

  q('[data-ai-ask]').addEventListener('click', () => {
    show('question');
    typed.textContent = '';
    typeQuestion(() => { show('question', 'answer'); focus('[data-ai-action]'); });
  });
  q('[data-ai-action]').addEventListener('click', () => { show('question', 'answer', 'preview'); focus('[data-ai-confirm]'); });
  const finish = (ok: boolean) => {
    q('[data-ai-done]').hidden = !ok;
    q('[data-ai-cancelled]').hidden = ok;
    show('question', 'answer', 'result');
    q<HTMLButtonElement>('[data-ai-action]').disabled = true;
    focus('[data-ai-reset]');
  };
  q('[data-ai-confirm]').addEventListener('click', () => finish(true));
  q('[data-ai-cancel]').addEventListener('click', () => finish(false));
  q('[data-ai-reset]').addEventListener('click', () => {
    clearTimeout(timer);
    q<HTMLButtonElement>('[data-ai-action]').disabled = false;
    typed.textContent = '';
    show('ask');
    focus('[data-ai-ask]');
  });
}
