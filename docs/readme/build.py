"""Draws the README artwork. Text becomes outlines because GitHub does not load fonts.
Usage: python docs/readme/build.py ClimateCrisis.ttf   (needs fonttools; font: github.com/google/fonts, ofl/climatecrisis)"""
import sys
from pathlib import Path
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

HERE = Path(__file__).parent
MELT, TEXT = TTFont(sys.argv[1]), TTFont(HERE.parents[1] / 'apps/customer/assets/fonts/Figtree.ttf')
ORANGE, NAVY, DEEP, INK, SOFT, GREY, BLUE = '#FF8500', '#02214D', '#021229', '#00143B', '#EAEEFA', '#43496B', '#1462CE'
sets = {}
def glyphs(font, loc):
    key = (id(font), tuple(loc.items()))
    if key not in sets: sets[key] = font.getGlyphSet(location=loc)
    return sets[key]
def outline(font, loc, ch, x, y, size):
    g, name, k = glyphs(font, loc), font.getBestCmap()[ord(ch)], size / font['head'].unitsPerEm
    pen = SVGPathPen(g, ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.'))
    g[name].draw(TransformPen(pen, (k, 0, 0, -k, x, y)))
    return pen.getCommands(), g[name].width * k
def text(s, x, y, size, fill, weight=500, anchor='start', font=TEXT, year=None):
    loc = {'YEAR': year} if year else {'wght': weight}
    parts, w = [], 0
    for ch in s:
        d, a = outline(font, loc, ch, w, 0, size); parts.append(d); w += a
    dx = x - {'start': 0, 'middle': w / 2, 'end': w}[anchor]
    return f'<path fill="{fill}" transform="translate({dx:.1f} {y})" d="{"".join(parts)}"/>', w
T = lambda *a, **k: text(*a, **k)[0]
def save(name, w, h, body, label):
    (HERE / name).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-label="{label}"><title>{label}</title>{body}</svg>', encoding='utf8')

# Title: solid at first, then it washes out from left to right and stays that way.
def hero():
    W, H, size, x0, y = 1200, 560, 0, 0, 350
    word, last = 'WashOut', [1979, 1984, 1994, 2004, 2014, 2026, 2038]
    size = 1072 / sum(outline(MELT, {'YEAR': yr}, c, 0, 0, 1)[1] for c, yr in zip(word, last))
    moving = still = ''; x = 64
    for i, (c, yr) in enumerate(zip(word, last)):
        steps = [outline(MELT, {'YEAR': 1979 + (yr - 1979) * t}, c, 0, 0, size)[0] for t in (0, .25, .5, .75, 1)]
        fill = ORANGE if i >= 4 else '#FFFFFF'; end, w = outline(MELT, {'YEAR': yr}, c, 0, 0, size)
        p = f'<path fill="{fill}" transform="translate({x:.1f} {y})" d="{end}"'
        still += p + '/>'
        moving += p + (f'><animate attributeName="d" begin="0s" dur="2.6s" fill="freeze" values="{";".join([steps[0]] * 2 + steps[1:])}" keyTimes="0;{.1 + i * .05:.2f};.5;.65;.82;1"/></path>' if i else '/>')
        x += w
    css = '<style>.s{display:none}@media(prefers-reduced-motion:reduce){.m{display:none}.s{display:inline}}</style>'
    mark = f'<g transform="translate(64 60) scale(.13)"><path fill="{ORANGE}" d="M196 101C300 35 400 5 495 5C690 5 819 100 819 200C819 245 800 280 770 302C775 150 640 43 455 43C360 43 270 65 196 101Z"/><g fill="#fff"><path d="M6 320C4 220 30 150 160 140C185 138 200 139 221 138C290 90 330 76 405 76C500 76 570 95 636 132C500 148 400 158 300 159C250 160 210 160 175 164C60 176 28 215 28 312Z"/><path d="M75 307C150 225 290 176 480 175L689 176L655 230C440 226 250 250 75 307Z"/><path d="M703 210C712 245 747 272 747 311C747 337 726 357 700 357C674 357 653 337 653 311C653 272 694 245 703 210Z"/></g></g>'
    body = css + f'<rect width="{W}" height="{H}" rx="28" fill="{DEEP}"/>' + mark + f'<g class="m">{moving}</g><g class="s">{still}</g>'
    body += T('Drive clean. Feel great.', 64, 446, 40, '#FFFFFF', 600) + T('Car wash booking for Kenya', 64, 496, 28, '#B9C6E2')
    save('title.svg', W, H, body, 'WashOut. Drive clean. Feel great. Car wash booking for Kenya.')

# Headings wash out a little more the further down the page you read.
def headings():
    for name, s, year in [('why', 'The wait is the worst part', 1984), ('drivers', 'For drivers', 1992), ('washes', 'For car washes', 2000), ('journey', 'One wash, two sides', 2008), ('bays', 'No double booking', 2014), ('trust', 'Checked before listed', 2020), ('status', 'Where it stands', 2026)]:
        for mode, fill in (('light', INK), ('dark', '#FFFFFF')):
            p, w = text(s, 2, 46, 44, fill, font=MELT, year=year); save(f'h-{name}-{mode}.svg', round(w) + 6, 62, p, s)

# The journey: one hose running between the two sides.
def journey():
    W, top, gap = 900, 190, 150
    steps = [('Finds a car wash', 'By area, service and price'), ('Holds a bay', 'As soon as the driver books'), ('Drops off the car', 'At the time they picked'), ('Updates each stage', 'Received, washing, finished'), ('Hears it is ready', 'With a message on the phone'), ('Hands the car back', 'And closes the booking')]
    H, lx, rx = top + gap * 5 + 110, 90, W - 90
    body = f'<rect width="{W}" height="{H}" rx="28" fill="{SOFT}"/>' + T('Driver', 50, 84, 34, INK, font=MELT, year=1984) + T('Car wash', W - 50, 84, 34, INK, anchor='end', font=MELT, year=1984)
    path = f'M{lx} {top}'
    for i in range(1, 6):
        x, y = (rx if i % 2 else lx), top + gap * i; px, py = (lx if i % 2 else rx), y - gap
        path += f'C{px} {py + gap * .95:.0f} {x} {y - gap * .95:.0f} {x} {y}'
    body += f'<path d="{path}" fill="none" stroke="#fff" stroke-width="26" stroke-linecap="round"/><path d="{path}" fill="none" stroke="{BLUE}" stroke-width="10" stroke-linecap="round"/>'
    for i, (a, b) in enumerate(steps):
        right = i % 2; x, y = (rx if right else lx), top + gap * i; tx, an = (x - 56, 'end') if right else (x + 56, 'start')
        body += f'<circle cx="{x}" cy="{y}" r="36" fill="{ORANGE if right else NAVY}" stroke="#fff" stroke-width="6"/>' + T(str(i + 1), x, y + 11, 32, INK if right else '#fff', 750, 'middle')
        body += T(a, tx, y - 3, 31, INK, 700, an) + T(b, tx, y + 30, 24, GREY, 500, an)
    save('journey.svg', W, H, body, 'The journey of one wash: the driver finds a car wash, the car wash holds a bay, the driver drops off the car, the car wash updates each stage, the driver hears it is ready, and the car wash hands the car back.')

# Bays: bookings and walk-ins on the same clock.
def bays():
    W, H, x0, hour = 900, 560, 130, 180
    X = lambda t: x0 + (t - 8) * hour
    body = f'<rect width="{W}" height="{H}" rx="28" fill="{DEEP}"/>' + T('An example morning', 50, 72, 30, '#fff', 700)
    for t in range(8, 13):
        body += f'<path d="M{X(t)} 128V420" stroke="#2B3A5C" stroke-width="2"/>' + T(f'{t}:00', X(t), 116, 23, '#B9C6E2', 500, 'middle')
    rows = [('Bay 1', 150, [(8, 9, 'KDL 123A', 1), (9, 10.5, 'KCZ 907T', 1), (11, 12, 'KDA 551Q', 1)]), ('Bay 2', 290, [(8.5, 9.5, 'KBX 318J', 0), (9.5, 10, '', 2), (10, 11.5, 'KDK 482C', 1)])]
    for name, y, items in rows:
        body += T(name, 50, y + 65, 25, '#fff', 700)
        for a, b, s, kind in items:
            fill = (BLUE, ORANGE, 'none')[kind]; extra = ' stroke="#fff" stroke-width="3" stroke-dasharray="9 8"' if kind == 2 else ''
            body += f'<rect x="{X(a) + 4}" y="{y}" width="{(b - a) * hour - 8}" height="110" rx="18" fill="{fill}"{extra}/>' + (T(s, (X(a) + X(b)) / 2, y + 64, 27, INK if kind else '#fff', 750, 'middle') if s else '')
    x = 50
    for fill, s, extra in ((ORANGE, 'Booked in the app', ''), (BLUE, 'Walk-in', ''), ('none', 'Free for a 30-minute walk-in', ' stroke="#fff" stroke-width="3" stroke-dasharray="6 5"')):
        p, w = text(s, x + 40, 489, 25, '#fff'); body += f'<rect x="{x}" y="467" width="28" height="28" rx="8" fill="{fill}"{extra}/>' + p; x += 40 + w + 36
    save('bays.svg', W, H, body, 'An example morning with two bays. App bookings and walk-ins sit side by side without overlapping, and a free half hour in Bay 2 is open for a 30-minute walk-in.')

# Review: nobody is listed until WashOut has checked them.
def review():
    W, H = 900, 470
    def box(x, y, w, a, b, fill, ink):
        return f'<rect x="{x}" y="{y}" width="{w}" height="120" rx="22" fill="{fill}"/>' + T(a, x + w / 2, y + 55, 29, ink, 700, 'middle') + T(b, x + w / 2, y + 89, 22, ink, 500, 'middle')
    arrow = lambda d, tip: f'<path d="{d}" fill="none" stroke="{INK}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="{tip}" fill="none" stroke="{INK}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'
    body = f'<rect width="{W}" height="{H}" rx="28" fill="#FFE9CF"/>'
    body += box(40, 60, 236, 'Registers', 'Place, hours, prices', '#fff', INK) + box(332, 60, 236, 'Is checked', 'By a person', NAVY, '#fff') + box(624, 60, 236, 'Goes live', 'Drivers can book', ORANGE, INK) + box(332, 300, 236, 'Fixes details', 'With a clear note', '#fff', INK)
    body += arrow('M286 120H320', 'M310 109L321 120L310 131') + arrow('M578 120H612', 'M602 109L613 120L602 131') + arrow('M418 190V288', 'M407 278L418 289L429 278') + arrow('M482 290V192', 'M471 202L482 191L493 202')
    body += T('Needs more', 398, 247, 23, INK, 600, 'end') + T('Sent again', 502, 247, 23, INK, 600)
    save('review.svg', W, H, body, 'A car wash registers, is checked by a person, and then goes live. If something is missing it gets a clear note, fixes the details and is checked again.')
hero(); headings(); journey(); bays(); review()
