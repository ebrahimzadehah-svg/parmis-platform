/* Brand board for the owner's choice (1405/09/05): Pax logo concepts, colour directions and Persian fonts side by side. */
import { Badge, Box, Card, Group, SimpleGrid, Stack, Text, Title, useComputedColorScheme } from '@mantine/core';
import { DIRECTIONS, FONT_EN, FONT_FA, Logo, LogoMark, type Brand, type Locale, type LogoConcept } from '@pax/ui';

const T = {
  fa: {
    title: 'هویت Pax', sub: 'سه طرح لوگو، پنج رنگ و پنج قلم فارسی؛ از تنظیمات نمونه (دکمه‌ی پایین صفحه) هر ترکیب را روی صفحه‌های واقعی ببینید.',
    logos: 'طرح‌های لوگو', colours: 'رنگ‌ها', fonts: 'قلم‌های فارسی', current: 'انتخاب فعلی', onDark: 'روی زمینه‌ی تیره', inColours: 'در پنج رنگ',
    concept: {
      brace: ['مهاربند', 'قاب سازه با مهاربند ضربدری: X در نام pax همان چیزی است که ساختمان را سرپا نگه می‌دارد. ساده، محکم و مهندسی.'],
      blocks: ['ماژول‌ها', 'چهار ماژول که ۴۵ درجه چرخیده‌اند و فاصله‌ی میانشان X می‌سازد؛ یعنی ماژول‌هایی که جدا یا با هم خریده می‌شوند.'],
      gantt: ['گانت', 'سه نوار برنامه‌ی زمان‌بندی که پله‌پله به پایان می‌رسند؛ برنامه‌ریزی و پیشرفت، قلب نرم‌افزار.'],
    },
    sample: 'گزارش روزانه‌ی پروژه‌ی ساختمان اداری تأیید شد و پیشرفت فیزیکی به ۴۲٫۵٪ رسید.',
    sample2: 'صورت‌وضعیت شماره‌ی ۴ — مبلغ ۱۷۹٬۶۰۰٬۰۰۰٬۰۰۰ ریال — مهلت پرداخت ۱۴۰۵/۰۱/۱۵',
    free: 'رایگان (OFL)',
  },
  en: {
    title: 'Pax identity', sub: 'Three logo concepts, five colours and five Persian fonts; use Sample settings (button at the bottom) to see any combination on the real screens.',
    logos: 'Logo concepts', colours: 'Colours', fonts: 'Persian fonts', current: 'Current choice', onDark: 'On dark', inColours: 'In five colours',
    concept: {
      brace: ['Brace', 'A structural frame with cross-bracing: the X in pax is what keeps a building standing. Simple, solid, engineered.'],
      blocks: ['Blocks', 'Four modules turned 45°, the gaps between them draw an X: modules bought one by one or as a suite.'],
      gantt: ['Gantt', 'Three schedule bars stepping to a finish: planning and progress, the heart of the product.'],
    },
    sample: 'گزارش روزانه‌ی پروژه‌ی ساختمان اداری تأیید شد و پیشرفت فیزیکی به ۴۲٫۵٪ رسید.',
    sample2: 'صورت‌وضعیت شماره‌ی ۴ — مبلغ ۱۷۹٬۶۰۰٬۰۰۰٬۰۰۰ ریال — مهلت پرداخت ۱۴۰۵/۰۱/۱۵',
    free: 'Free (OFL)',
  },
} as const;

export function BrandBoard({ brand, locale }: { brand: Brand; locale: Locale }) {
  const t = T[locale];
  const scheme = useComputedColorScheme('light');
  const concepts: LogoConcept[] = ['brace', 'blocks', 'gantt'];
  return (
    <Box p="xl" maw={1240} mx="auto" bg={scheme === 'light' ? 'gray.0' : undefined} mih="100vh">
      <Logo concept={brand.logo} name={brand.productName[locale]} size={44} />
      <Title order={1} mt="xl">{t.title}</Title>
      <Text c="dimmed" maw={760}>{t.sub}</Text>

      <Title order={3} mt={48} mb="md">{t.logos}</Title>
      <SimpleGrid cols={{ base: 1, md: 3 }} spacing="lg">
        {concepts.map(c => (
          <Card key={c} padding="xl" withBorder style={brand.logo === c ? { outline: '2px solid var(--mantine-primary-color-filled)' } : undefined}>
            <Group justify="space-between"><Text fw={700}>{t.concept[c][0]}</Text>{brand.logo === c && <Badge variant="light">{t.current}</Badge>}</Group>
            <Group justify="center" py={36}><Logo concept={c} name="pax" size={64} /></Group>
            <Text size="sm" c="dimmed" mih={66}>{t.concept[c][1]}</Text>
            <Group mt="lg" gap="md" align="center">
              <Box p="md" style={{ background: '#0b1015', borderRadius: 12 }} title={t.onDark}>
                <Group gap={8} wrap="nowrap"><LogoMark concept={c} size={32} /><Text c="white" fw={750} fz={22} style={{ letterSpacing: '-0.035em' }}>pax</Text></Group>
              </Box>
              <Group gap={6}>{Object.values(DIRECTIONS).map(d => <LogoMark key={d.id} concept={c} size={28} color={d.primary[d.primaryShadeLight]} title={d.name[locale]} />)}</Group>
            </Group>
            <Group mt="md" gap="lg" align="center">
              <LogoMark concept={c} size={16} /><LogoMark concept={c} size={24} /><Text size="xs" c="dimmed" dir="ltr">16 / 24 px (favicon)</Text>
            </Group>
          </Card>
        ))}
      </SimpleGrid>

      <Title order={3} mt={48} mb="md">{t.colours}</Title>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 5 }} spacing="md">
        {Object.values(DIRECTIONS).map(d => (
          <Card key={d.id} padding="md" withBorder style={brand.direction === d.id ? { outline: `2px solid ${d.primary[d.primaryShadeLight]}` } : undefined}>
            <Box h={64} style={{ borderRadius: 10, background: `linear-gradient(135deg, ${d.primary[d.primaryShadeLight]}, ${d.primary[4]})` }} />
            <Group gap={3} mt="sm">{d.primary.map((x, i) => <Box key={i} w={18} h={18} style={{ background: x, borderRadius: 4 }} />)}</Group>
            <Text fw={700} mt="sm">{d.name[locale]}</Text>
            <Text size="xs" c="dimmed">{d.idea[locale]}</Text>
          </Card>
        ))}
      </SimpleGrid>

      <Title order={3} mt={48} mb="md">{t.fonts}</Title>
      <Stack gap="md">
        {Object.entries(FONT_FA).map(([k, f]) => (
          <Card key={k} padding="lg" withBorder style={brand.fontFa === k ? { outline: '2px solid var(--mantine-primary-color-filled)' } : undefined}>
            <Group justify="space-between" mb="xs"><Text fw={700} ff={`${FONT_EN.inter.family}, sans-serif`}>{f.name}</Text><Badge variant="light" color="gray">{t.free}</Badge></Group>
            <div dir="rtl" style={{ fontFamily: `${f.family}, sans-serif` }}>
              <Text fz={30} fw={700} lh={1.4}>پکس — مدیریت یکپارچه‌ی پروژه‌های ساخت</Text>
              <Text fz={17} lh={1.8} mt={4}>{t.sample}</Text>
              <Text fz={14} lh={1.8} c="dimmed">{t.sample2}</Text>
            </div>
          </Card>
        ))}
      </Stack>
    </Box>
  );
}
