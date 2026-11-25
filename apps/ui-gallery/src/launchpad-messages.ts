/* Text for the Company Workspace home (launchpad pattern). Synthetic sample content only. */
export const LP = {
  fa: {
    home: 'خانه', searchScope: 'همه', searchIn: 'جست‌وجو در برنامه‌ها، پروژه‌ها و اسناد…', help: 'راهنما', more: 'بیشتر',
    tabs: ['خانه‌ی من', 'کنترل پروژه', 'گزارش روزانه و کارگاه', 'قرارداد و صورت‌وضعیت', 'پیمانکاران جزء', 'خرید', 'مالی', 'منابع انسانی'],
    apps: 'برنامه‌ها', edit: 'ویرایش', favorites: 'برگزیده‌ها', recent: 'اخیراً استفاده‌شده', frequent: 'پرکاربرد',
    tiles: [
      ['ثبت گزارش روزانه', 'پروژه‌ی نمونه‌ی الف'], ['کارتابل تأییدها', '۷ مورد در انتظار'], ['برنامه‌ی زمان‌بندی', 'گانت و مسیر بحرانی'],
      ['صورت‌وضعیت کارفرما', 'پیمان اصلی'], ['صورت‌وضعیت پیمانکاران', '۳ پیمانکار فعال'], ['درخواست خرید', 'ثبت و پیگیری'],
      ['دریافت و پرداخت', 'خزانه'], ['کارکرد ماهانه', 'اسفند ۱۴۰۴'], ['نامه‌ها', 'دبیرخانه'],
    ],
    insights: 'بینش‌ها',
    c1: 'پیشرفت فیزیکی', c1s: 'ماهانه | درصد', actual: 'واقعی', planned: 'برنامه‌ای', target: 'هدف', deviation: 'انحراف',
    c2: 'صورت‌وضعیت‌های تأییدشده', c2s: 'ماهانه | میلیارد ریال', thisYear: 'سال جاری',
    c3: 'در انتظار تأیید', c3s: 'بر اساس نوع سند', dr: 'گزارش روزانه', st: 'صورت‌وضعیت', pr: 'درخواست خرید',
    c4: 'گزارش‌های روزانه‌ی این هفته', c4s: 'تعداد بر اساس روز', reports: 'گزارش',
    c5: 'فعالیت‌های بحرانی با تأخیر', c5s: 'بیش از ۵ روز', late: 'نیاز به اقدام',
    months: ['آذر', 'دی', 'بهمن', 'اسفند'], days: ['شنبه', '۱شنبه', '۲شنبه', '۳شنبه', '۴شنبه'],
    table: 'نمایش جدول',
  },
  en: {
    home: 'Home', searchScope: 'All', searchIn: 'Search apps, projects and documents…', help: 'Help', more: 'More',
    tabs: ['My home', 'Project controls', 'Daily reports & site', 'Contracts & statements', 'Subcontractors', 'Procurement', 'Finance', 'Human resources'],
    apps: 'Apps', edit: 'Edit', favorites: 'Favorites', recent: 'Recently used', frequent: 'Frequently used',
    tiles: [
      ['New daily report', 'Sample Project A'], ['Approvals inbox', '7 pending'], ['Schedule', 'Gantt and critical path'],
      ['Client statements', 'Main contract'], ['Subcontractor statements', '3 active subcontractors'], ['Purchase requests', 'Create and track'],
      ['Receipts & payments', 'Treasury'], ['Monthly timesheets', 'March 2026'], ['Letters', 'Correspondence'],
    ],
    insights: 'Insights',
    c1: 'Physical progress', c1s: 'By month | %', actual: 'Actual', planned: 'Planned', target: 'Target', deviation: 'Deviation',
    c2: 'Approved client statements', c2s: 'By month | billion IRR', thisYear: 'This year',
    c3: 'Awaiting approval', c3s: 'By document type', dr: 'Daily report', st: 'Statement', pr: 'Purchase request',
    c4: 'Daily reports this week', c4s: 'Count by day', reports: 'reports',
    c5: 'Late critical activities', c5s: 'More than 5 days', late: 'Action needed',
    months: ['Dec', 'Jan', 'Feb', 'Mar'], days: ['Sat', 'Sun', 'Mon', 'Tue', 'Wed'],
    table: 'Show table',
  },
} as const;
