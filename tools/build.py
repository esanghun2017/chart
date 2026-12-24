"""python3 tools/build.py sheet.json data.json YYYY-MM-DD
sheet.json = get_values result of C1:Y4500 of the price sheet, as saved.
Writes weekly bars per stock. Output holds public market prices only."""
import sys, json
from datetime import date, timedelta

src, out, today = sys.argv[1:4]
V = json.load(open(src))['values']
NAMES = dict(AEM="Agnico Eagle", AMZN="Amazon", ATRL="AtkinsRéalis", CNQ="Canadian Natural", CNR="CN Rail", COST="Costco", ENB="Enbridge",
             GOOGL="Alphabet", JNJ="Johnson & Johnson", JPM="JPMorgan Chase", LIN="Linde", LLY="Eli Lilly", MSFT="Microsoft", NVDA="NVIDIA",
             RY="Royal Bank", TRI="Thomson Reuters", TSLA="Tesla", V="Visa", WPM="Wheaton Precious Metals")

def both_closed(d):
    """Weekends and the holidays when New York and Toronto are both closed."""
    if d.weekday() > 4: return True
    y = d.year; a = y % 19; b, c = divmod(y, 100); e, f = divmod(b, 4); g = (8 * b + 13) // 25
    h = (19 * a + b - e - g + 15) % 30; i, k = divmod(c, 4); l = (32 + 2 * f + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451; mo, da = divmod(h + l - 7 * m + 114, 31)
    if d == date(y, mo, da + 1) - timedelta(2): return True
    if d.weekday() == 0 and (d.month, (d.day - 1) // 7) in ((2, 2), (9, 0)): return True
    if (d.month, d.day) in ((1, 1), (12, 25)): return True
    return d.weekday() == 0 and (d.month, d.day) in ((1, 2), (12, 26))

def num(x):
    try: return float(str(x).replace(',', ''))
    except ValueError: return None

def rows(c):
    """Rows of one block (ticker, date, then five numbers) that are complete."""
    r = {}
    for x in V:
        x = x + [''] * (23 - len(x)); t, d = x[c], x[c+1][:10]; v = [num(q) for q in x[c+2:c+7]]
        if ':' in t and d[:2] == '20' and all(q for q in v[:4]): r.setdefault(t, {})[d] = v
    return r

W, D, L = rows(0), rows(8), rows(16)
monday = lambda s: (lambda d: d - timedelta(d.weekday()))(date.fromisoformat(s))
stocks, last = [], []
for t, wk in W.items():
    days = dict(D.get(t, {}))
    for d, v in L.get(t, {}).items():
        if d <= today and d not in days: days[d] = v[:4] + [None]     # today's row can be late; live volume is unreliable
    bars = [[d] + v for d, v in sorted(wk.items())]
    end = max(monday(b[0]) for b in bars)
    new = {}
    for d, v in sorted(days.items()):
        if monday(d) > end: new.setdefault(monday(d), []).append((d, v))
    for ds in new.values():
        vol = [v[4] for _, v in ds if v[4]]
        bars.append([ds[-1][0], ds[0][1][0], max(v[1] for _, v in ds), min(v[2] for _, v in ds), ds[-1][1][3], sum(vol)])
    s = t.split(':')[1]
    bars = [[b[0]] + [round(x, 2) for x in b[1:5]] + [round((b[5] or 0) / 1e6, 2)] for b in bars][-144:]
    for b in bars: assert b[3] <= min(b[1], b[4]) + .011 and b[2] >= max(b[1], b[4]) - .011, (t, b)
    assert len(bars) >= 45, (t, 'too little history', len(bars))
    j = max(abs(b[4] / a[4] - 1) for a, b in zip(bars, bars[1:])); assert j < .45, (t, 'price jump, check for a split', j)
    stocks.append(dict(t=s, n=NAMES.get(s, s), c='CA$' if t.startswith('TSE:') else 'US$', w=bars)); last.append(bars[-1][0])

as_of = max(last)
nxt = date.fromisoformat(as_of) + timedelta(1)
while both_closed(nxt): nxt += timedelta(1)
part = monday(nxt.isoformat()) == monday(as_of)      # the week still has a trading day to come
stocks.sort(key=lambda s: s['t'])
with open(out, 'w') as f:
    f.write('{"asOf":"%s","next":"%s","part":%s,"stocks":[\n' % (as_of, nxt, str(part).lower()))
    f.write(',\n'.join(json.dumps(s, ensure_ascii=False, separators=(',', ':')) for s in stocks) + '\n]}\n')
print('asOf', as_of, 'next', nxt, 'part', part, 'stocks', len(stocks))
for s, d in zip(sorted(W, key=lambda t: t.split(':')[1]), stocks): print(d['t'], d['w'][-1], '' if d['w'][-1][0] == as_of else '** older than asOf')
