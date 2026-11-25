/* Brand board for the owner's choice (1405/09/05): Pax logo concepts, colour directions and Persian fonts side by side. */
import { Badge, Box, Card, Group, SimpleGrid, Stack, Text, Title, useComputedColorScheme } from '@mantine/core';
import { BRAND_COLORS, contrast, DIRECTIONS, PaxMonogram, PaxWordmark, type Brand } from '@pax/ui';
/* Owner's original logo file, used only to check the vector trace against it */
import REF from '../../../docs/phase2/assets/pax-logo-reference.png';

type Locale = 'fa' | 'en';
const T = {
  fa: {
    title: 'هویت PAX', sub: 'لوگو، پنج رنگ برند و دو قلم طبق DESIGN.md؛ صفحه‌های واقعی از دکمه‌ی «تنظیمات نمونه».',
    logos: 'لوگو', steps: 'بالا: پله‌های آبی لوگو (کادر = #5DAEF4، رنگ دکمه‌ی اصلی با متن تیره؛ پیوندها در حالت روشن با درجه‌ی ۷). پایین: خاکستری‌ها از Snow تا Graphite. پله‌های میانی فقط جایی اضافه شده‌اند که معیار WCAG 2.2 AA لازم داشت (DESIGN.md بخش ۳-۱).', use: { carbon: 'زمینه‌ی حالت تیره', graphite: 'متن اصلی؛ کارت‌های حالت تیره', snow: 'زمینه‌ی حالت روشن', steel: 'آیکون، خط جداکننده، متن کم‌رنگ حالت تیره', sky: 'آبی لوگو و رنگ تأکید: دکمه‌ی اصلی (با متن تیره)، انتخاب؛ پیوند روشن با درجه‌ی تیره‌تر' }, logoNote: 'لوگوی اصلی شما (فایل مرجع در docs/phase2/assets) به‌صورت برداری (SVG) دقیقاً با مختصات همان فایل بازسازی شد: رنگ سرمه‌ای #0F2533 و آبی #5DAEF4، ضخامت خط ۱۲. زیرنویس: Platform for Administration & eXecution. نسخه‌ی تیره برای زمینه‌ی سرمه‌ای و بنفش.', compare: 'مقایسه با فایل اصلی (قرمز: نسخه‌ی برداری روی فایل اصلی)',
    onLight: 'روی زمینه‌ی روشن', alt: 'نسخه‌ی دوم: توپر با شیب رنگ', mono: 'تک‌رنگ', monogram: 'نشانه‌ی کوچک (Favicon و آیکون برنامه)', colours: 'رنگ‌ها', fonts: 'حروف‌نگاری', current: 'انتخاب فعلی', onDark: 'روی زمینه‌ی تیره', inColours: 'در پنج رنگ',
    sample: 'گزارش روزانه‌ی پروژه‌ی ساختمان اداری تأیید شد و پیشرفت فیزیکی به ۴۲٫۵٪ رسید.',
    sample2: 'صورت‌وضعیت شماره‌ی ۴ — مبلغ ۱۷۹٬۶۰۰٬۰۰۰٬۰۰۰ ریال — مهلت پرداخت ۱۴۰۵/۰۱/۱۵',
    free: 'رایگان (OFL)',
  },
  en: {
    title: 'PAX identity', sub: 'Logo, the five brand colours and two typefaces per DESIGN.md; real screens via Sample settings.',
    logos: 'Logo', steps: 'Top: logo-blue steps (outlined = #5DAEF4, primary button colour with dark text; light-mode links use step 7). Bottom: neutrals from Snow to Graphite. In-between steps exist only where WCAG 2.2 AA required them (DESIGN.md §3.1).', use: { carbon: 'Dark-mode background', graphite: 'Primary text; dark-mode cards', snow: 'Light-mode background', steel: 'Icons, dividers, dark-mode secondary text', sky: 'Logo blue and accent: primary button (dark text), selection; light links use a darker step' }, logoNote: 'Your original logo (reference file in docs/phase2/assets) rebuilt as a vector (SVG) on the exact coordinates of that file: navy #0F2533, blue #5DAEF4, 12 px outline. Tagline: Platform for Administration & eXecution. Dark version for navy and purple backgrounds.', compare: 'Check against the original (red: vector over the original file)',
    onLight: 'On light', alt: 'Second version: solid with gradient', mono: 'Single colour', monogram: 'Monogram (favicon and app icon)', colours: 'Colours', fonts: 'Typography', current: 'Current choice', onDark: 'On dark', inColours: 'In five colours',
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

      <Group mt={40} gap="xl" align="center" dir="ltr">
        <PaxWordmark height={44} on={scheme} />
        <div><Text fw={600}>{brand.descriptor[locale === 'fa' ? 'fa' : 'en']}</Text><Text c="dimmed">{brand.slogan[locale === 'fa' ? 'fa' : 'en']}</Text></div>
      </Group>

      <Title order={3} mt={48} mb="md">{t.colours}</Title>
      <SimpleGrid cols={{ base: 2, sm: 3, lg: 5 }} spacing="md">
        {(Object.entries(BRAND_COLORS) as [keyof typeof BRAND_COLORS, string][]).map(([k, hex]) => (
          <Card key={k} padding={0} style={{ overflow: 'hidden' }}>
            <Box h={88} style={{ background: hex, borderBottom: '1px solid var(--mantine-color-default-border)' }} />
            <Box p="md">
              <Text fw={600} tt="capitalize">{k}</Text>
              <Text size="xs" ff="monospace" c="dimmed" dir="ltr" ta="start">{hex}</Text>
              <Text size="xs" mt={6}>{t.use[k]}</Text>
              <Text size="xs" c="dimmed" mt={4} ff="monospace" dir="ltr">{contrast(hex, '#FFFFFF').toFixed(2)} : white · {contrast(hex, BRAND_COLORS.carbon).toFixed(2)} : carbon</Text>
            </Box>
          </Card>
        ))}
      </SimpleGrid>
      <Group gap={4} mt="md" dir="ltr">{DIRECTIONS.pax.primary.map((x, i) => <Box key={i} w={36} h={20} title={x} style={{ background: x, borderRadius: 3, outline: i === 4 ? '2px solid var(--mantine-color-text)' : undefined, outlineOffset: 1 }} />)}</Group>
      <Group gap={4} mt={6} dir="ltr">{DIRECTIONS.pax.neutral.map((x, i) => <Box key={i} w={36} h={20} title={x} style={{ background: x, borderRadius: 3, border: '1px solid var(--mantine-color-default-border)' }} />)}</Group>
      <Text size="xs" c="dimmed" mt="xs" maw={820}>{t.steps}</Text>

      <Title order={3} mt={48} mb="md">{t.fonts}</Title>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        <Card dir="ltr"><Text size="xs" c="dimmed" mb="sm">Inter — English, Français</Text>
          <div style={{ fontFamily: '"Inter Variable", sans-serif' }}>
            <Text fz={32} fw={600} lh={1.15} style={{ letterSpacing: '-0.02em' }}>From Strategy to Execution.</Text>
            <Text fz={18} fw={500} mt="xs" style={{ letterSpacing: '-0.01em' }}>De la stratégie à l’exécution.</Text>
            <Text fz={14} mt="sm" c="dimmed">Schedule performance index 0.90 · Statement #4 approved · 1,796,000,000 IRR</Text>
            <Text fz={13} mt={4} ff="monospace" c="dimmed">A-120 · 2026-03-15 · 42.5%</Text>
          </div></Card>
        <Card dir="rtl"><Text size="xs" c="dimmed" mb="sm">Vazirmatn — فارسی</Text>
          <div style={{ fontFamily: '"Vazirmatn Variable", sans-serif' }}>
            <Text fz={30} fw={600} lh={1.5}>از راهبرد تا اجرا.</Text>
            <Text fz={18} fw={500} mt={4}>پلتفرم یکپارچه‌ی مدیریت سازمانی</Text>
            <Text fz={14} mt="sm" lh={1.8} c="dimmed">شاخص عملکرد زمانی ۰٫۹۰ · صورت‌وضعیت شماره‌ی ۴ تأیید شد · ۱٬۷۹۶٬۰۰۰٬۰۰۰ ریال</Text>
          </div></Card>
      </SimpleGrid>
    </Box>
  );
}
