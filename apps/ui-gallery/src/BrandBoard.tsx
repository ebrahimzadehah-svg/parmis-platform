/* Brand board for the owner's choice (1405/09/05): Pax logo concepts, colour directions and Persian fonts side by side. */
import { Badge, Box, Card, Group, SimpleGrid, Stack, Text, Title, useComputedColorScheme } from '@mantine/core';
import { DIRECTIONS, FONT_EN, FONT_FA, PaxMonogram, PaxWordmark, type Brand, type Locale } from '@pax/ui';

const T = {
  fa: {
    title: 'هویت Pax', sub: 'لوگوی نوشتاری، پنج رنگ و پنج قلم فارسی؛ از تنظیمات نمونه (دکمه‌ی پایین صفحه) هر ترکیب را روی صفحه‌های واقعی ببینید.',
    logos: 'لوگو', logoNote: 'حروف PAX روی شبکه‌ی ۱۰۰ واحدی رسم شده‌اند، نه با قلم آماده: منحصربه‌فرد و بدون نیاز به مجوز قلم. P و A به‌صورت خط‌دور دوخطی؛ در X یک تیر خط‌دور و یک تیر توپر آبی که از رویش می‌گذرد.',
    onLight: 'روی زمینه‌ی روشن', alt: 'نسخه‌ی دوم: توپر با شیب رنگ', mono: 'تک‌رنگ', monogram: 'نشانه‌ی کوچک (Favicon و آیکون برنامه)', colours: 'رنگ‌ها', fonts: 'قلم‌های فارسی', current: 'انتخاب فعلی', onDark: 'روی زمینه‌ی تیره', inColours: 'در پنج رنگ',
    sample: 'گزارش روزانه‌ی پروژه‌ی ساختمان اداری تأیید شد و پیشرفت فیزیکی به ۴۲٫۵٪ رسید.',
    sample2: 'صورت‌وضعیت شماره‌ی ۴ — مبلغ ۱۷۹٬۶۰۰٬۰۰۰٬۰۰۰ ریال — مهلت پرداخت ۱۴۰۵/۰۱/۱۵',
    free: 'رایگان (OFL)',
  },
  en: {
    title: 'Pax identity', sub: 'Wordmark logo, five colours and five Persian fonts; use Sample settings (button at the bottom) to see any combination on the real screens.',
    logos: 'Logo', logoNote: 'The letters PAX are drawn on a 100-unit grid, not typed in a font: unique and licence-free. P and A as double-line outlines; in the X one outlined beam is crossed by a solid blue beam.',
    onLight: 'On light', alt: 'Second version: solid with gradient', mono: 'Single colour', monogram: 'Monogram (favicon and app icon)', colours: 'Colours', fonts: 'Persian fonts', current: 'Current choice', onDark: 'On dark', inColours: 'In five colours',
    sample: 'گزارش روزانه‌ی پروژه‌ی ساختمان اداری تأیید شد و پیشرفت فیزیکی به ۴۲٫۵٪ رسید.',
    sample2: 'صورت‌وضعیت شماره‌ی ۴ — مبلغ ۱۷۹٬۶۰۰٬۰۰۰٬۰۰۰ ریال — مهلت پرداخت ۱۴۰۵/۰۱/۱۵',
    free: 'Free (OFL)',
  },
} as const;

export function BrandBoard({ brand, locale }: { brand: Brand; locale: Locale }) {
  const t = T[locale];
  const scheme = useComputedColorScheme('light');
  return (
    <Box p="xl" maw={1240} mx="auto" bg={scheme === 'light' ? 'gray.0' : undefined} mih="100vh">
      <Title order={1} mt="xl">{t.title}</Title>
      <Text c="dimmed" maw={760}>{t.sub}</Text>

      <Title order={3} mt={40} mb="md">{t.logos}</Title>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        <Box dir="ltr" style={{ borderRadius: 20, padding: '64px 24px', display: 'flex', justifyContent: 'center', background: '#2b0c4e',
          backgroundImage: 'radial-gradient(rgba(255,255,255,.05) 1px, transparent 1px)', backgroundSize: '6px 6px' }}>
          <PaxWordmark height={110} on="dark" />
        </Box>
        <Box dir="ltr" style={{ borderRadius: 20, padding: '64px 24px', display: 'flex', justifyContent: 'center', background: '#0b1622',
          backgroundImage: 'linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px)', backgroundSize: '32px 32px' }}>
          <PaxWordmark height={110} on="dark" />
        </Box>
      </SimpleGrid>
      <Text size="sm" c="dimmed" mt="sm" maw={820}>{t.logoNote}</Text>
      <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md" mt="md">
        <Card padding="xl" withBorder><Text size="xs" c="dimmed" mb="lg">{t.onLight}</Text>
          <Group justify="center" py="lg" dir="ltr" bg="#ffffff" style={{ borderRadius: 12 }}><PaxWordmark height={56} on="light" /></Group>
          <Text size="xs" c="dimmed" mt="lg" mb="xs">{t.alt}</Text>
          <Group justify="center" py="sm" dir="ltr" bg="#0b1622" style={{ borderRadius: 12 }}><PaxWordmark height={40} variant="solid" on="dark" /></Group></Card>
        <Card padding="xl" withBorder><Text size="xs" c="dimmed" mb="lg">{t.mono}</Text>
          <Stack gap="sm" dir="ltr">
            <Group justify="center" py="sm" bg="#16132b" style={{ borderRadius: 12 }}><PaxWordmark height={34} mono="#ffffff" /></Group>
            <Group justify="center" py="sm" bg="#ffffff" style={{ borderRadius: 12, border: '1px solid #e2e8f0' }}><PaxWordmark height={34} mono="#16132b" /></Group>
            <Group justify="center" py="sm" style={{ borderRadius: 12, background: 'var(--mantine-primary-color-filled)' }}><PaxWordmark height={34} mono="#ffffff" /></Group>
          </Stack></Card>
        <Card padding="xl" withBorder><Text size="xs" c="dimmed" mb="lg">{t.monogram}</Text>
          <Group gap="md" align="end" justify="center" dir="ltr">{[16, 24, 32, 48, 64].map(n => <PaxMonogram key={n} size={n} />)}</Group>
          <Group gap="md" align="end" justify="center" mt="md" dir="ltr">{[16, 24, 32, 48, 64].map(n => <PaxMonogram key={n} size={n} tile="#0b1622" />)}</Group></Card>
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
