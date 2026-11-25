/* Brand board for the owner's choice (1405/09/05): Pax logo concepts, colour directions and Persian fonts side by side. */
import { Badge, Box, Card, Group, SimpleGrid, Stack, Text, Title, useComputedColorScheme } from '@mantine/core';
import { DIRECTIONS, FONT_EN, FONT_FA, PaxMonogram, PaxWordmark, type Brand, type Locale } from '@pax/ui';
/* Owner's original logo file, used only to check the vector trace against it */
import REF from '../../../docs/phase2/assets/pax-logo-reference.png';

const T = {
  fa: {
    title: 'هویت Pax', sub: 'لوگوی نوشتاری، پنج رنگ و پنج قلم فارسی؛ از تنظیمات نمونه (دکمه‌ی پایین صفحه) هر ترکیب را روی صفحه‌های واقعی ببینید.',
    logos: 'لوگو', logoNote: 'لوگوی اصلی شما (فایل مرجع در docs/phase2/assets) به‌صورت برداری (SVG) دقیقاً با مختصات همان فایل بازسازی شد: رنگ سرمه‌ای #0F2533 و آبی #5DAEF4، ضخامت خط ۱۲. زیرنویس: Platform for Administration & eXecution. نسخه‌ی تیره برای زمینه‌ی سرمه‌ای و بنفش.', compare: 'مقایسه با فایل اصلی (قرمز: نسخه‌ی برداری روی فایل اصلی)',
    onLight: 'روی زمینه‌ی روشن', alt: 'نسخه‌ی دوم: توپر با شیب رنگ', mono: 'تک‌رنگ', monogram: 'نشانه‌ی کوچک (Favicon و آیکون برنامه)', colours: 'رنگ‌ها', fonts: 'قلم‌های فارسی', current: 'انتخاب فعلی', onDark: 'روی زمینه‌ی تیره', inColours: 'در پنج رنگ',
    sample: 'گزارش روزانه‌ی پروژه‌ی ساختمان اداری تأیید شد و پیشرفت فیزیکی به ۴۲٫۵٪ رسید.',
    sample2: 'صورت‌وضعیت شماره‌ی ۴ — مبلغ ۱۷۹٬۶۰۰٬۰۰۰٬۰۰۰ ریال — مهلت پرداخت ۱۴۰۵/۰۱/۱۵',
    free: 'رایگان (OFL)',
  },
  en: {
    title: 'Pax identity', sub: 'Wordmark logo, five colours and five Persian fonts; use Sample settings (button at the bottom) to see any combination on the real screens.',
    logos: 'Logo', logoNote: 'Your original logo (reference file in docs/phase2/assets) rebuilt as a vector (SVG) on the exact coordinates of that file: navy #0F2533, blue #5DAEF4, 12 px outline. Tagline: Platform for Administration & eXecution. Dark version for navy and purple backgrounds.', compare: 'Check against the original (red: vector over the original file)',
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
      <Box dir="ltr" style={{ borderRadius: 20, padding: '56px 24px', display: 'flex', justifyContent: 'center', background: '#ffffff', border: '1px solid var(--mantine-color-gray-3)' }}>
        <PaxWordmark height={150} tagline on="light" />
      </Box>
      <Text size="sm" c="dimmed" mt="sm" maw={820}>{t.logoNote}</Text>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md" mt="md">
        <Box dir="ltr" style={{ borderRadius: 20, padding: '48px 24px', display: 'flex', justifyContent: 'center', background: '#0b1622' }}><PaxWordmark height={90} tagline on="dark" /></Box>
        <Box dir="ltr" style={{ borderRadius: 20, padding: '48px 24px', display: 'flex', justifyContent: 'center', background: '#2b0c4e' }}><PaxWordmark height={90} tagline on="dark" /></Box>
      </SimpleGrid>
      <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md" mt="md">
        <Card padding="xl" withBorder><Text size="xs" c="dimmed" mb="lg">{t.compare}</Text>
          <Box dir="ltr" pos="relative" style={{ width: 352, height: 200, margin: '0 auto' }}>
            <img src={REF} width={352} height={200} alt="" style={{ position: 'absolute', inset: 0, opacity: .35 }} />
            {/* same scale as the image: 352 / 1408 = 0.25; the vector's viewBox starts at (16, 14) */}
            <div style={{ position: 'absolute', left: 4, top: 3.5 }}><PaxWordmark height={152} tagline on="light" mono="rgba(220,38,38,.8)" /></div>
          </Box></Card>
        <Card padding="xl" withBorder><Text size="xs" c="dimmed" mb="lg">{t.mono}</Text>
          <Stack gap="sm" dir="ltr">
            <Group justify="center" py="sm" bg="#0f2533" style={{ borderRadius: 12 }}><PaxWordmark height={34} mono="#ffffff" /></Group>
            <Group justify="center" py="sm" bg="#ffffff" style={{ borderRadius: 12, border: '1px solid #e2e8f0' }}><PaxWordmark height={34} mono="#0f2533" /></Group>
            <Group justify="center" py="sm" style={{ borderRadius: 12, background: 'var(--mantine-primary-color-filled)' }}><PaxWordmark height={34} mono="#ffffff" /></Group>
          </Stack></Card>
        <Card padding="xl" withBorder><Text size="xs" c="dimmed" mb="lg">{t.monogram}</Text>
          <Group gap="md" align="end" justify="center" dir="ltr">{[16, 24, 32, 48, 64].map(n => <PaxMonogram key={n} size={n} />)}</Group>
          <Group gap="md" align="end" justify="center" mt="md" dir="ltr">{[16, 24, 32, 48, 64].map(n => <PaxMonogram key={n} size={n} tile="#5daef4" />)}</Group></Card>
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
