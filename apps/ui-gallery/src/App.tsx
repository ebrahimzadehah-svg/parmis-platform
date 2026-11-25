import {
  ActionIcon, Alert, AppShell, Avatar, Badge, Button, Card, ColorSwatch, DirectionProvider, Divider, Group, Indicator,
  MantineProvider, NavLink, NumberInput, Paper, Progress, Select, SegmentedControl, SimpleGrid, Skeleton, Stack, Table,
  Text, TextInput, Textarea, ThemeIcon, Title, useDirection, useMantineTheme,
} from '@mantine/core';
import {
  IconAlertTriangle, IconBell, IconBuilding, IconCalendarStats, IconCheck, IconChecklist, IconCircleX, IconFileInvoice,
  IconHome, IconInfoCircle, IconLayoutGrid, IconMoodEmpty, IconReportMoney, IconSearch, IconSettings, IconUsers,
  IconCloudOff, IconRefresh,
} from '@tabler/icons-react';
import { createPaxTheme, DEFAULT_BRAND, DIRECTIONS, FONT_EN, FONT_FA, Logo, type Direction, type FontEn, type FontFa, type Locale, type LogoConcept } from '@pax/ui';
import { Drawer } from '@mantine/core';
import { IconAdjustments } from '@tabler/icons-react';
import { BrandBoard } from './BrandBoard';
import { useEffect, useMemo, useState } from 'react';
import { MESSAGES, type Msg } from './messages';
import { Launchpad } from './Launchpad';

/* Locale-aware formatting through CLDR (Intl), as TECH_STACK and D-13 require: Persian calendar and digits for fa. */
const fmtDate = (iso: string, l: Locale) =>
  new Intl.DateTimeFormat(l === 'fa' ? 'fa-IR-u-ca-persian' : 'en-GB',
    /* English: day and month name ("3 Jan 2026"), never 03/01/2026, which Europe and the US read differently */
    l === 'fa' ? { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' } : { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' },
  ).format(new Date(iso + 'T00:00:00Z'));
const fmtPct = (x: number, l: Locale) => new Intl.NumberFormat(l === 'fa' ? 'fa-IR' : 'en-US', { style: 'percent', maximumFractionDigits: 1 }).format(x);
const fmtNum = (x: number, l: Locale, d = 0) => new Intl.NumberFormat(l === 'fa' ? 'fa-IR' : 'en-US', { maximumFractionDigits: d, minimumFractionDigits: d }).format(x);

type Status = 'notStarted' | 'inProgress' | 'done';
const ACTIVITIES: { code: string; fa: string; en: string; start: string; finish: string; pct: number; st: Status; crit?: boolean }[] = [
  { code: 'A-110', fa: 'گودبرداری و پایدارسازی', en: 'Excavation and shoring', start: '2026-01-03', finish: '2026-02-10', pct: 1, st: 'done' },
  { code: 'A-120', fa: 'فونداسیون و آرماتوربندی', en: 'Foundations and rebar', start: '2026-02-11', finish: '2026-03-28', pct: 0.72, st: 'inProgress', crit: true },
  { code: 'A-130', fa: 'اسکلت بتنی طبقات ۱ تا ۴', en: 'Concrete frame, floors 1–4', start: '2026-03-29', finish: '2026-06-15', pct: 0.18, st: 'inProgress', crit: true },
  { code: 'A-210', fa: 'تأسیسات مکانیکی — لوله‌کشی', en: 'Mechanical — piping', start: '2026-05-02', finish: '2026-08-20', pct: 0, st: 'notStarted' },
  { code: 'A-310', fa: 'نما و پنجره‌ها', en: 'Façade and windows', start: '2026-07-01', finish: '2026-10-12', pct: 0, st: 'notStarted' },
];

function DirSync({ dir }: { dir: 'rtl' | 'ltr' }) {
  const { setDirection } = useDirection();
  useEffect(() => { setDirection(dir); }, [dir, setDirection]);
  return null;
}

export function App() {
  const [dirId, setDirId] = useState<Direction['id']>('blue');
  const [scheme, setScheme] = useState<'light' | 'dark'>('light');
  const [locale, setLocale] = useState<Locale>('fa');
  const [view, setView] = useState<'home' | 'module' | 'brand'>('brand');
  const [fontFa, setFontFa] = useState<FontFa>('estedad');
  const [fontEn, setFontEn] = useState<FontEn>('geist');
  const [logo, setLogo] = useState<LogoConcept>('brace');
  const [open, setOpen] = useState(false);
  const brand = useMemo(() => ({ ...DEFAULT_BRAND, direction: dirId, fontFa, fontEn, logo }), [dirId, fontFa, fontEn, logo]);
  const theme = useMemo(() => createPaxTheme(brand, locale), [brand, locale]);
  const dir = locale === 'fa' ? 'rtl' : 'ltr';
  useEffect(() => { document.documentElement.dir = dir; document.documentElement.lang = locale; }, [dir, locale]);
  const t: Msg = MESSAGES[locale];
  return (
    <DirectionProvider initialDirection={dir} detectDirection={false}>
      <DirSync dir={dir} />
      <MantineProvider theme={theme} forceColorScheme={scheme}>
        <Button pos="fixed" bottom={16} leftSection={<IconAdjustments size={18} />} onClick={() => setOpen(true)} style={{ insetInlineEnd: 16, zIndex: 300, boxShadow: "var(--mantine-shadow-md)" }}>{t.gallery}</Button>
        <Drawer opened={open} onClose={() => setOpen(false)} position={dir === 'rtl' ? 'left' : 'right'} title={t.gallery} size={360}>
          <Stack gap="md">
            {([
              [t.view, view, setView, [{ value: 'brand', label: t.viewBrand }, { value: 'home', label: t.viewHome }, { value: 'module', label: t.viewModule }]],
              [t.language, locale, setLocale, [{ value: 'fa', label: 'فارسی' }, { value: 'en', label: 'English' }]],
              [t.scheme, scheme, setScheme, [{ value: 'light', label: t.light }, { value: 'dark', label: t.dark }]],
              [t.logo, logo, setLogo, [{ value: 'brace', label: t.logoBrace }, { value: 'blocks', label: t.logoBlocks }, { value: 'gantt', label: t.logoGantt }]],
            ] as const).map(([label, value, set, data]) => (
              <div key={label}><Text size="sm" fw={600} mb={4}>{label}</Text>
                <SegmentedControl fullWidth size="xs" value={value} onChange={(v: string) => (set as (x: any) => void)(v)} data={data as any} /></div>
            ))}
            <Select label={t.direction} value={dirId} onChange={v => v && setDirId(v as Direction['id'])} allowDeselect={false}
              data={Object.values(DIRECTIONS).map(d => ({ value: d.id, label: d.name[locale] }))} />
            <Select label={t.fontFa} value={fontFa} onChange={v => v && setFontFa(v as FontFa)} allowDeselect={false}
              data={Object.entries(FONT_FA).map(([k, f]) => ({ value: k, label: f.name }))} />
            <Select label={t.fontEn} value={fontEn} onChange={v => v && setFontEn(v as FontEn)} allowDeselect={false}
              data={Object.entries(FONT_EN).map(([k, f]) => ({ value: k, label: f.name }))} />
            <Text size="xs" c="dimmed">{DIRECTIONS[dirId].idea[locale]} — {t.note}</Text>
          </Stack>
        </Drawer>
        {view === 'brand' ? <BrandBoard brand={brand} locale={locale} /> : view === 'home' ? <Launchpad brand={brand} locale={locale} /> : (
        <AppShell header={{ height: 60 }} navbar={{ width: 250, breakpoint: 'sm' }} padding="lg">
          <AppShell.Header px="md">
            <Group h="100%" justify="space-between" wrap="nowrap">
              <Group gap="sm" wrap="nowrap">
                <Logo concept={brand.logo} name={brand.productName[locale]} size={30} />
                <Select aria-label={t.company} data={[t.company, t.otherCompany]} defaultValue={t.company} key={'c' + locale} w={200} leftSection={<IconBuilding size={16} />} allowDeselect={false} />
                <Button variant="subtle" leftSection={<IconLayoutGrid size={18} />}>{t.modules}</Button>
              </Group>
              <TextInput aria-label={t.search} placeholder={t.search} leftSection={<IconSearch size={16} />} w={320} visibleFrom="md" />
              <Group gap="sm" wrap="nowrap">
                <Indicator label={fmtNum(7, locale)} size={18} offset={4}>
                  <ActionIcon variant="subtle" size="lg" aria-label={t.navInbox}><IconBell size={20} /></ActionIcon>
                </Indicator>
                <Avatar radius="xl" color="brand">{locale === 'fa' ? 'ک' : 'U'}</Avatar>
              </Group>
            </Group>
          </AppShell.Header>

          <AppShell.Navbar p="sm">
            <Select label={t.project} data={[t.projectA, t.projectB]} defaultValue={t.projectA} key={'p' + locale} allowDeselect={false} mb="sm" />
            {[
              [IconHome, t.navHome, false], [IconCalendarStats, t.navPc, true], [IconChecklist, t.navSite, false],
              [IconFileInvoice, t.navContracts, false], [IconReportMoney, t.navFinance, false], [IconUsers, t.navHr, false],
              [IconBell, t.navInbox, false], [IconSettings, t.navSettings, false],
            ].map(([I, label, active]: any) => <NavLink key={label} label={label} leftSection={<I size={18} />} active={active} variant="filled" />)}
          </AppShell.Navbar>

          <AppShell.Main>
            <Stack gap="xl" maw={1200}>

              <div>
                <Title order={2}>{t.pageTitle}</Title>
                <Text c="dimmed" size="sm">{t.asOf} {fmtDate('2026-03-15', locale)}</Text>
              </div>

              <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }}>
                <Kpi label={t.kpiActual} value={fmtPct(0.425, locale)} bar={0.425} />
                <Kpi label={t.kpiPlanned} value={fmtPct(0.47, locale)} bar={0.47} />
                <Kpi label={t.kpiSpi} value={fmtNum(0.9, locale, 2)} note={t.behind} warn />
                <Kpi label={t.kpiApprovals} value={`${fmtNum(7, locale)} ${t.items}`} />
              </SimpleGrid>

              <Card withBorder padding="lg">
                <Title order={4} mb="md">{t.activities}</Title>
                <Table.ScrollContainer minWidth={720}>
                  <Table striped highlightOnHover verticalSpacing="sm">
                    <Table.Thead><Table.Tr>
                      <Table.Th>{t.code}</Table.Th><Table.Th>{t.activity}</Table.Th><Table.Th>{t.start}</Table.Th>
                      <Table.Th>{t.finish}</Table.Th><Table.Th w={180}>{t.progress}</Table.Th><Table.Th>{t.status}</Table.Th>
                    </Table.Tr></Table.Thead>
                    <Table.Tbody>
                      {ACTIVITIES.map(a => (
                        <Table.Tr key={a.code}>
                          <Table.Td ff="monospace" dir="ltr" style={{ whiteSpace: 'nowrap' }}>{a.code}</Table.Td>
                          <Table.Td><Group gap="xs" wrap="nowrap">{a[locale]}{a.crit && <Badge color="red" variant="light" size="sm" style={{ flexShrink: 0, overflow: 'visible' }}>{t.critical}</Badge>}</Group></Table.Td>
                          <Table.Td>{fmtDate(a.start, locale)}</Table.Td>
                          <Table.Td>{fmtDate(a.finish, locale)}</Table.Td>
                          <Table.Td><Group gap="xs" wrap="nowrap"><Progress value={a.pct * 100} w={100} aria-label={t.progress} /><Text size="sm">{fmtPct(a.pct, locale)}</Text></Group></Table.Td>
                          <Table.Td><StatusBadge st={a.st} t={t} /></Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Table.ScrollContainer>
              </Card>

              <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
                <Card withBorder padding="lg">
                  <Title order={4} mb="md">{t.form}</Title>
                  <Stack>
                    <TextInput label={t.date} value={fmtDate('2026-03-15', locale)} readOnly withAsterisk />
                    <Group grow>
                      <Select label={t.weather} data={[t.sunny, t.rainy]} defaultValue={t.sunny} key={'w' + locale} allowDeselect={false} />
                      <NumberInput label={t.crew} defaultValue={24} min={0} withAsterisk />
                    </Group>
                    <Textarea label={t.description} placeholder={t.descHint} withAsterisk error={t.required} autosize minRows={3} />
                    <Group justify="flex-end">
                      <Button variant="default">{t.cancel}</Button>
                      <Button variant="light">{t.save}</Button>
                      <Button>{t.submit}</Button>
                    </Group>
                  </Stack>
                </Card>

                <Card withBorder padding="lg">
                  <Title order={4} mb="md">{t.statuses}</Title>
                  <Group gap="xs" mb="lg">
                    <Badge color="gray" variant="light">{t.draft}</Badge>
                    <Badge color="blue" variant="light">{t.submitted}</Badge>
                    <Badge color="green" variant="light">{t.approved}</Badge>
                    <Badge color="yellow" variant="light">{t.returned}</Badge>
                    <Badge color="red" variant="light">{t.rejected}</Badge>
                  </Group>
                  <Stack gap="sm">
                    <Alert color="blue" icon={<IconInfoCircle />}>{t.alertInfo}</Alert>
                    <Alert color="green" icon={<IconCheck />}>{t.alertOk}</Alert>
                    <Alert color="yellow" icon={<IconAlertTriangle />}>{t.alertWarn}</Alert>
                    <Alert color="red" icon={<IconCircleX />}>{t.alertErr}</Alert>
                  </Stack>
                </Card>
              </SimpleGrid>

              <div>
                <Title order={4} mb="md">{t.states}</Title>
                <SimpleGrid cols={{ base: 1, md: 3 }} spacing="lg">
                  <Card withBorder padding="xl"><Stack align="center" gap="xs" ta="center">
                    <ThemeIcon size={48} variant="light" radius="xl"><IconMoodEmpty /></ThemeIcon>
                    <Text fw={700}>{t.emptyTitle}</Text><Text size="sm" c="dimmed">{t.emptyBody}</Text>
                    <Button size="sm" mt="xs">{t.emptyAction}</Button>
                  </Stack></Card>
                  <Card withBorder padding="xl"><Stack align="center" gap="xs" ta="center">
                    <ThemeIcon size={48} variant="light" color="red" radius="xl"><IconCloudOff /></ThemeIcon>
                    <Text fw={700}>{t.errorTitle}</Text><Text size="sm" c="dimmed">{t.errorBody}</Text>
                    <Button size="sm" mt="xs" variant="default" leftSection={<IconRefresh size={16} />}>{t.retry}</Button>
                  </Stack></Card>
                  <Card withBorder padding="xl" aria-busy="true" aria-label={t.loading}>
                    <Skeleton h={14} w="60%" mb="md" /><Skeleton h={10} mb="xs" /><Skeleton h={10} mb="xs" /><Skeleton h={10} w="80%" mb="lg" /><Skeleton h={30} w={120} />
                  </Card>
                </SimpleGrid>
              </div>

              <Palette label={t.palette} typo={t.typography} sample={t.sample} />
            </Stack>
          </AppShell.Main>
        </AppShell>
        )}
      </MantineProvider>
    </DirectionProvider>
  );
}

function Kpi({ label, value, bar, note, warn }: { label: string; value: string; bar?: number; note?: string; warn?: boolean }) {
  return (
    <Card withBorder padding="lg">
      <Text size="sm" c="dimmed">{label}</Text>
      <Text fz={28} fw={700} mt={4}>{value}</Text>
      {bar !== undefined && <Progress value={bar * 100} mt="sm" aria-label={label} />}
      {note && <Badge mt="sm" color={warn ? 'yellow' : 'gray'} variant="light">{note}</Badge>}
    </Card>
  );
}

function StatusBadge({ st, t }: { st: Status; t: Msg }) {
  const c = { notStarted: 'gray', inProgress: 'blue', done: 'green' }[st];
  return <Badge color={c} variant="dot">{t[st]}</Badge>;
}

function Palette({ label, typo, sample }: { label: string; typo: string; sample: string }) {
  const theme = useMantineTheme();
  return (
    <Card withBorder padding="lg">
      <Title order={4} mb="md">{label}</Title>
      {(['brand', 'gray'] as const).map(c => (
        <Group key={c} gap={6} mb="xs">{theme.colors[c].map((x, i) => <ColorSwatch key={i} color={x} size={32} radius="sm" title={`${c}.${i} ${x}`} />)}</Group>
      ))}
      <Divider my="lg" />
      <Title order={4} mb="sm">{typo}</Title>
      {(['xl', 'lg', 'md', 'sm', 'xs'] as const).map(s => <Text key={s} size={s}>{s} — {sample}</Text>)}
    </Card>
  );
}
