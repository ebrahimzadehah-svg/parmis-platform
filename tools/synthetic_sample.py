"""A fully fictional replacement for the built-in SAMPLE project (data.js).

The original SAMPLE comes from a real project's WBS and contract (ADR-003), so
it is never copied. This one keeps the same shape so the app's "solar" template
and "open sample" button still work:

  info{...}, items[{code,title,ref,amount}], tasks[{id,lvl,name,k,pr,d,it,rs,rf,nt,ow}],
  targets[{title,task,day,on}], notes[{t,x}], itemAmountTotal

task.k: 'S' summary, 'A' activity, 'M' milestone. task.pr: [[predId, 'FS', lagDays], ...]
"""
import json

ITEMS = [
    ('R1', 'طراحی و مهندسی (ساختگی)', 120000),
    ('R2', 'تأمین پنل و اینورتر (ساختگی)', 900000),
    ('R3', 'سازه و فونداسیون (ساختگی)', 300000),
    ('R4', 'نصب و کابل‌کشی (ساختگی)', 380000),
    ('R5', 'آزمایش و راه‌اندازی (ساختگی)', 100000),
]

# (id, lvl, name, kind, duration, item, predecessors)
TASKS = [
    ('A001', 1, 'نیروگاه خورشیدی نمونه ۲ مگاواتی (ساختگی)', 'S', 0, None, []),
    ('A002', 2, 'شروع پروژه', 'M', 0, None, []),
    ('A010', 2, 'مهندسی', 'S', 0, None, []),
    ('A011', 3, 'طراحی پایه', 'A', 15, 'R1', [('A002', 0)]),
    ('A012', 3, 'طراحی تفصیلی سازه', 'A', 20, 'R1', [('A011', 0)]),
    ('A013', 3, 'طراحی تفصیلی الکتریکال', 'A', 20, 'R1', [('A011', 0)]),
    ('A014', 3, 'تأیید نقشه‌ها', 'M', 0, None, [('A012', 0), ('A013', 0)]),
    ('A020', 2, 'تأمین', 'S', 0, None, []),
    ('A021', 3, 'استعلام و سفارش پنل', 'A', 10, 'R2', [('A011', 5)]),
    ('A022', 3, 'ساخت و حمل پنل', 'A', 45, 'R2', [('A021', 0)]),
    ('A023', 3, 'استعلام و سفارش اینورتر', 'A', 10, 'R2', [('A013', 0)]),
    ('A024', 3, 'ساخت و حمل اینورتر', 'A', 40, 'R2', [('A023', 0)]),
    ('A025', 3, 'تأمین سازه‌ی فلزی', 'A', 30, 'R3', [('A012', 0)]),
    ('A030', 2, 'اجرا', 'S', 0, None, []),
    ('A031', 3, 'تجهیز کارگاه', 'A', 7, 'R4', [('A002', 10)]),
    ('A032', 3, 'عملیات خاکی و فونداسیون', 'A', 25, 'R3', [('A031', 0), ('A014', 0)]),
    ('A033', 3, 'نصب سازه', 'A', 20, 'R3', [('A032', 0), ('A025', 0)]),
    ('A034', 3, 'نصب پنل‌ها', 'A', 20, 'R4', [('A033', 0), ('A022', 0)]),
    ('A035', 3, 'نصب اینورترها و تابلوها', 'A', 10, 'R4', [('A033', 0), ('A024', 0)]),
    ('A036', 3, 'کابل‌کشی DC و AC', 'A', 15, 'R4', [('A034', 0), ('A035', 0)]),
    ('A040', 2, 'راه‌اندازی و تحویل', 'S', 0, None, []),
    ('A041', 3, 'آزمایش‌های پیش از راه‌اندازی', 'A', 7, 'R5', [('A036', 0)]),
    ('A042', 3, 'اتصال به شبکه و راه‌اندازی', 'A', 5, 'R5', [('A041', 0)]),
    ('A043', 3, 'تحویل موقت', 'M', 0, None, [('A042', 0)]),
]


def sample():
    total = float(sum(a for _, _, a in ITEMS))
    return {
        'info': {
            'name': 'نیروگاه خورشیدی نمونه ۲ مگاواتی (ساختگی)', 'code': 'DEMO-PV',
            'contractNo': 'DEMO-0000', 'employer': 'کارفرمای نمونه', 'contractor': 'پیمانکار نمونه',
            'consultant': 'مشاور نمونه', 'location': 'شهر نمونه', 'start': '2026-01-01',
            'currency': 'USD', 'cal': 'all', 'execDays': 180, 'maintMonths': 12,
        },
        'items': [{'code': c, 'title': t, 'ref': '', 'amount': a} for c, t, a in ITEMS],
        'tasks': [
            {'id': i, 'lvl': l, 'name': n, 'k': k, 'd': d, 'pr': [[p, 'FS', lag] for p, lag in pr],
             **({'it': it} if it else {}), 'rs': 'پیمانکار', 'rf': '', 'nt': '', 'ow': ''}
            for i, l, n, k, d, it, pr in TASKS
        ],
        'targets': [
            {'title': 'تأیید نقشه‌ها', 'task': 'A014', 'day': 60, 'on': 'f'},
            {'title': 'تحویل موقت', 'task': 'A043', 'day': 180, 'on': 'f'},
        ],
        'notes': [
            {'t': 'داده‌ی ساختگی', 'x': 'این پروژه‌ی نمونه کاملاً ساختگی است و به هیچ پروژه‌ی واقعی مربوط نیست.'},
        ],
        'itemAmountTotal': total,
    }


def js_line():
    return 'const SAMPLE=' + json.dumps(sample(), ensure_ascii=False) + ';'


if __name__ == '__main__':
    print(js_line())
