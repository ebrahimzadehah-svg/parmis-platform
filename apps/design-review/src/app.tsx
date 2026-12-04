/* Design review 2 entry: one screen at a time, chosen by the hash (#/a/schedule). Both alternatives render the same
   screen components and data; only tokens, density and the shell's surfaces differ. */
import type { ComponentType } from 'react';
import { PrefsProvider, usePrefs, type Screen } from './lib/prefs';
import { ShellProvider } from './shell/shell';
import { ReviewBar } from './review/review-bar';
import { OwnerScreen } from './screens/owner';
import { CompaniesScreen } from './screens/companies';
import { HomeScreen } from './screens/home';
import { LauncherScreen } from './screens/launcher';
import { ProjectScreen } from './screens/project';
import { ScheduleScreen } from './screens/schedule';
import { GridScreen } from './screens/grid';
import { RecordScreen } from './screens/record';
import { ApprovalsScreen } from './screens/approvals';
import { HazopScreen } from './screens/hazop';
import { RolesScreen } from './screens/roles';
import { AskScreen } from './screens/ask';
import { ModuleHomeScreen } from './screens/module-home';
import { HeadingsScreen } from './screens/headings';

const SCREEN: Record<Screen, ComponentType> = {
  owner: OwnerScreen, companies: CompaniesScreen, home: HomeScreen, launcher: LauncherScreen, project: ProjectScreen, schedule: ScheduleScreen,
  grid: GridScreen, record: RecordScreen, approvals: ApprovalsScreen, hazop: HazopScreen, roles: RolesScreen, ask: AskScreen, module: ModuleHomeScreen, headings: HeadingsScreen,
};

function Current() {
  const { screen } = usePrefs();
  const C = SCREEN[screen];
  return <C />;
}

export function App() {
  return (
    <PrefsProvider>
      <ShellProvider>
        <Current />
        <ReviewBar />
      </ShellProvider>
    </PrefsProvider>
  );
}
