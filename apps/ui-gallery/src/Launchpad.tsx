/* Company Workspace home in the launchpad pattern (owner's reference, 1405/09/05): module tabs on top,
   an Apps section with favourite shortcuts, and Insights cards (headline number + target + small chart).
   Our own visual language (Steel & Teal, ADR-013); only the layout pattern is borrowed. Synthetic data. */
import { BarChart, CompositeChart, DonutChart } from '@mantine/charts';
import '@mantine/charts/styles.css';
import {
  ActionIcon, Avatar, Badge, Box, Card, Group, Indicator, Menu, Paper, ScrollArea, Select, SimpleGrid, Stack, Table, Tabs,
  Text, TextInput, ThemeIcon, Title, Tooltip, UnstyledButton, useComputedColorScheme,
} from '@mantine/core';
import {
  IconAlertTriangle, IconBell, IconCalendarStats, IconChecklist, IconChevronDown, IconClipboardCheck, IconFileInvoice,
  IconHelp, IconMail, IconPencil, IconReceipt, IconSearch, IconShoppingCart, IconTable, IconUsersGroup, IconCash,
} from '@tabler/icons-react';
import { CHART, type Brand, type Locale } from '@parmis/ui';
import { useState, type ReactNode } from 'react';
import { LP } from './launchpad-messages';

const nf = (l: Locale, d = 0) => new Intl.NumberFormat(l === 'fa' ? 'fa-IR' : 'en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
const TILE_ICONS = [IconClipboardCheck, IconChecklist, IconCalendarStats, IconFileInvoice, IconReceipt, IconShoppingCart, IconCash, IconUsersGroup, IconMail];

export function Launchpad({ brand, locale }: { brand: Brand; locale: Locale }) {
  const t = LP[locale];
  const scheme = useComputedColorScheme('light');
  const S = CHART[scheme];
  const n0 = nf(locale), n1 = nf(locale, 1);

  const progress = t.months.map((m, i) => ({ month: m, actual: [18, 26, 34, 42.5][i], planned: [20, 29, 38, 47][i] }));
  const statements = t.months.map((m, i) => ({ month: m, value: [41.2, 38.5, 52.8, 47.1][i] }));
  const pending = [{ name: t.dr, value: 4, color: S[0] }, { name: t.st, value: 2, color: S[1] }, { name: t.pr, value: 1, color: S[2] }];
  const week = t.days.map((d, i) => ({ day: d, count: [4, 4, 3, 4, 3][i] }));

  return (
    <Box>
      {/* Top bar */}
      <Paper radius={0} withBorder px="lg" py={10}>
        <Group justify="space-between" wrap="nowrap" gap="lg">
          <Group gap="sm" wrap="nowrap">
            <ThemeIcon size={34} radius="sm" aria-hidden><Text fw={700} c="white">{brand.mark}</Text></ThemeIcon>
            <Text fw={700} size="lg">{brand.productName[locale]}</Text>
            <Menu>
              <Menu.Target><UnstyledButton px="xs"><Group gap={4}><Text fw={500}>{t.home}</Text><IconChevronDown size={14} /></Group></UnstyledButton></Menu.Target>
              <Menu.Dropdown><Menu.Item>{t.tabs[0]}</Menu.Item></Menu.Dropdown>
            </Menu>
          </Group>
          <Group gap={0} wrap="nowrap" style={{ flex: 1, maxWidth: 560 }} visibleFrom="sm">
            <Select aria-label={t.searchScope} data={[t.searchScope, t.apps]} defaultValue={t.searchScope} key={'s' + locale} w={110} allowDeselect={false}
              radius="xl" styles={{ input: { borderStartEndRadius: 0, borderEndEndRadius: 0 } }} />
            <TextInput aria-label={t.searchIn} placeholder={t.searchIn} rightSection={<IconSearch size={16} />} radius="xl" style={{ flex: 1 }}
              styles={{ input: { borderStartStartRadius: 0, borderEndStartRadius: 0 } }} />
          </Group>
          <Group gap="xs" wrap="nowrap">
            <Tooltip label={t.help}><ActionIcon variant="subtle" size="lg" aria-label={t.help}><IconHelp size={20} /></ActionIcon></Tooltip>
            <Indicator label={n0.format(7)} size={18} offset={4}><ActionIcon variant="subtle" size="lg" aria-label="notifications"><IconBell size={20} /></ActionIcon></Indicator>
            <Avatar radius="xl" color="brand" size={34}>{locale === 'fa' ? 'ک' : 'JD'}</Avatar>
          </Group>
        </Group>
      </Paper>

      {/* Module tabs (only modules the company is entitled to and the user may open, ARCHITECTURE_BLUEPRINT §6) */}
      <Paper radius={0} withBorder style={{ borderTop: 0 }} px="lg">
        <Group justify="space-between" wrap="nowrap">
          <ScrollArea type="never" style={{ flex: 1 }}>
            <Tabs defaultValue="0" key={'t' + locale}>
              <Tabs.List style={{ flexWrap: 'nowrap', borderBottom: 0 }}>
                {t.tabs.map((x, i) => <Tabs.Tab key={i} value={String(i)} fw={i === 0 ? 700 : 500} py="md">{x}</Tabs.Tab>)}
              </Tabs.List>
            </Tabs>
          </ScrollArea>
          <UnstyledButton px="sm"><Group gap={4} wrap="nowrap"><Text size="sm" fw={500}>{t.more}</Text><IconChevronDown size={14} /></Group></UnstyledButton>
        </Group>
      </Paper>

      <Stack p="xl" gap="xl" bg={scheme === 'light' ? 'gray.1' : undefined}>
        {/* Apps */}
        <div>
          <Group gap="xs" mb="sm"><Title order={3}>{t.apps}</Title><ActionIcon variant="subtle" aria-label={t.edit}><IconPencil size={18} /></ActionIcon></Group>
          <Tabs defaultValue="fav" key={'a' + locale} mb="md">
            <Tabs.List>
              <Tabs.Tab value="fav">{t.favorites}</Tabs.Tab><Tabs.Tab value="rec">{t.recent}</Tabs.Tab><Tabs.Tab value="freq">{t.frequent}</Tabs.Tab>
            </Tabs.List>
          </Tabs>
          <Paper p="md" withBorder>
            <SimpleGrid cols={{ base: 1, sm: 2, md: 3, xl: 5 }} spacing="xs" verticalSpacing="xs">
              {t.tiles.map(([title, sub], i) => {
                const I = TILE_ICONS[i];
                return (
                  <UnstyledButton key={i} p="sm" style={{ borderRadius: 'var(--mantine-radius-sm)' }} className="lp-tile">
                    <Group gap="sm" wrap="nowrap">
                      <ThemeIcon size={40} variant="light" radius="sm"><I size={22} /></ThemeIcon>
                      <div><Text fw={600} size="sm" lh={1.4}>{title}</Text><Text size="xs" c="dimmed">{sub}</Text></div>
                    </Group>
                  </UnstyledButton>
                );
              })}
            </SimpleGrid>
          </Paper>
        </div>

        {/* Insights */}
        <div>
          <Group gap="xs" mb="sm"><Title order={3}>{t.insights}</Title><ActionIcon variant="subtle" aria-label={t.edit}><IconPencil size={18} /></ActionIcon></Group>
          <SimpleGrid cols={{ base: 1, sm: 2, lg: 3, xl: 5 }} spacing="md">
            <Insight title={t.c1} sub={t.c1s} tableLabel={t.table}
              head={<Kpi value={n1.format(42.5) + (locale === 'fa' ? '٪' : '%')} target={[t.target, n0.format(47) + (locale === 'fa' ? '٪' : '%')]} dev={[t.deviation, n1.format(-4.5)]} warn />}
              rows={progress.map(r => [r.month, n1.format(r.actual), n1.format(r.planned)])} cols={['', t.actual, t.planned]}>
              <CompositeChart h={170} data={progress} dataKey="month" withLegend legendProps={{ verticalAlign: 'bottom', height: 28 }}
                series={[{ name: 'actual', label: t.actual, color: S[0], type: 'bar' }, { name: 'planned', label: t.planned, color: S[1], type: 'line' }]}
                curveType="linear" gridAxis="y" strokeDasharray="3 3" barProps={{ radius: [4, 4, 0, 0], maxBarSize: 22 }} withDots
                valueFormatter={v => n1.format(v)} yAxisProps={{ width: 36, tickFormatter: (v: number) => n0.format(v) }} />
            </Insight>

            <Insight title={t.c2} sub={t.c2s} tableLabel={t.table}
              head={<Kpi value={n1.format(179.6)} target={[t.thisYear, '']} />}
              rows={statements.map(r => [r.month, n1.format(r.value)])} cols={['', t.c2s]}>
              <BarChart h={170} data={statements} dataKey="month" series={[{ name: 'value', label: t.c2, color: S[0] }]} gridAxis="y" strokeDasharray="3 3"
                barProps={{ radius: [4, 4, 0, 0], maxBarSize: 22 }} valueFormatter={v => n1.format(v)} yAxisProps={{ width: 36, tickFormatter: (v: number) => n0.format(v) }} />
            </Insight>

            <Insight title={t.c3} sub={t.c3s} tableLabel={t.table}
              head={<Kpi value={n0.format(7)} />}
              rows={pending.map(r => [r.name, n0.format(r.value)])} cols={['', t.c3]}>
              <Group justify="center" wrap="nowrap" gap="md">
                <DonutChart data={pending} size={130} thickness={22} paddingAngle={2} withTooltip tooltipDataSource="segment" valueFormatter={v => n0.format(v)} />
                <Stack gap={6}>{pending.map(p => (
                  <Group key={p.name} gap={6} wrap="nowrap"><Box w={10} h={10} style={{ background: p.color, borderRadius: 2 }} /><Text size="xs">{p.name}</Text><Text size="xs" fw={600}>{n0.format(p.value)}</Text></Group>
                ))}</Stack>
              </Group>
            </Insight>

            <Insight title={t.c4} sub={t.c4s} tableLabel={t.table}
              head={<Kpi value={`${n0.format(18)} ${t.reports}`} target={[t.target, n0.format(20)]} />}
              rows={week.map(r => [r.day, n0.format(r.count)])} cols={['', t.reports]}>
              <BarChart h={170} data={week} dataKey="day" series={[{ name: 'count', label: t.c4, color: S[0] }]} gridAxis="y" strokeDasharray="3 3"
                barProps={{ radius: [4, 4, 0, 0], maxBarSize: 22 }} valueFormatter={v => n0.format(v)} yAxisProps={{ width: 28, tickFormatter: (v: number) => n0.format(v) }} />
            </Insight>

            {/* A single headline number is a stat tile, not a chart (data-viz: choosing a form) */}
            <Card withBorder padding="lg">
              <Text fw={600} size="sm">{t.c5}</Text><Text size="xs" c="dimmed">{t.c5s}</Text>
              <Text fz={44} fw={300} mt="md" lh={1}>{n0.format(3)}</Text>
              <Badge mt="md" color="yellow" variant="light" leftSection={<IconAlertTriangle size={12} />}>{t.late}</Badge>
            </Card>
          </SimpleGrid>
        </div>
      </Stack>
      <style>{`.lp-tile:hover{background:var(--mantine-color-default-hover)}.lp-tile:focus-visible{outline:2px solid var(--mantine-primary-color-filled)}`}</style>
    </Box>
  );
}

function Kpi({ value, target, dev, warn }: { value: string; target?: [string, string]; dev?: [string, string]; warn?: boolean }) {
  return (
    <Group justify="space-between" align="flex-start" wrap="wrap" gap="xs" mt="sm" mb="xs">
      <Group gap={6} align="center" wrap="nowrap">
        <Text fz={32} fw={300} lh={1}>{value}</Text>
        {warn && <IconAlertTriangle size={18} color="var(--mantine-color-yellow-filled)" aria-label="warning" />}
      </Group>
      {(target || dev) && (
        <Group gap="md" wrap="nowrap">
          {target && target[1] && <div><Text size="xs" c="dimmed">{target[0]}</Text><Text size="xs" fw={600}>{target[1]}</Text></div>}
          {dev && <div><Text size="xs" c="dimmed">{dev[0]}</Text><Text size="xs" fw={600}>{dev[1]}</Text></div>}
        </Group>
      )}
    </Group>
  );
}

function Insight({ title, sub, head, children, rows, cols, tableLabel }: { title: string; sub: string; head: ReactNode; children: ReactNode; rows: string[][]; cols: string[]; tableLabel: string }) {
  const [table, setTable] = useState(false);
  return (
    <Card withBorder padding="lg">
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <div><Text fw={600} size="sm">{title}</Text><Text size="xs" c="dimmed">{sub}</Text></div>
        <Tooltip label={tableLabel}><ActionIcon variant={table ? 'light' : 'subtle'} size="sm" aria-label={tableLabel} aria-pressed={table} onClick={() => setTable(!table)}><IconTable size={16} /></ActionIcon></Tooltip>
      </Group>
      {head}
      {table
        ? <Table fz="xs" withRowBorders><Table.Thead><Table.Tr>{cols.map((c, i) => <Table.Th key={i}>{c}</Table.Th>)}</Table.Tr></Table.Thead>
            <Table.Tbody>{rows.map((r, i) => <Table.Tr key={i}>{r.map((c, j) => <Table.Td key={j}>{c}</Table.Td>)}</Table.Tr>)}</Table.Tbody></Table>
        /* Charts are drawn left-to-right in both languages (time runs left to right); labels stay localised */
        : <Box dir="ltr">{children}</Box>}
    </Card>
  );
}
