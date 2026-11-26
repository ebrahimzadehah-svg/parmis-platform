import { DirectionProvider } from '@radix-ui/react-direction';
import { PrefsProvider, usePrefs } from '@/lib/prefs';
import { TooltipProvider } from '@pax/ui';
import { ShellProvider } from '@/components/shell/context';
import { CommandPalette, GlobalSearch, ShortcutsDialog } from '@/components/shell/common';
import { AiProvider } from '@/ai/ai-context';
import { PreviewToolbar } from '@/components/shell/preview-toolbar';
import { OptionA } from '@/options/a/option-a';
import { OptionB } from '@/options/b/option-b';
import { OptionC } from '@/options/c/option-c';

function Root() {
  const { option, dir, lang } = usePrefs();
  return (
    <DirectionProvider dir={dir}>
      <TooltipProvider delayDuration={300} skipDelayDuration={100}>
        <ShellProvider>
          <AiProvider>
          {/* key on lang so charts and measured layouts re-measure after a direction change */}
          <div key={`${option}-${lang}`} className="h-full">
            {option === 'A' && <OptionA />}
            {option === 'B' && <OptionB />}
            {option === 'C' && <OptionC />}
          </div>
          <CommandPalette />
          <GlobalSearch />
          <ShortcutsDialog />
          <PreviewToolbar />
          </AiProvider>
        </ShellProvider>
      </TooltipProvider>
    </DirectionProvider>
  );
}

export function App() {
  return (
    <PrefsProvider>
      <Root />
    </PrefsProvider>
  );
}
