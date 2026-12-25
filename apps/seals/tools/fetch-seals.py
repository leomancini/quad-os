#!/usr/bin/env python3
"""Fetch the fifty state seals and make the pictures the Seals app shows.

The source is Leo Mancini's US State Seals API (https://leomancini.net/us-state-seals-api):
plain static files, one per state, named by postal code:

    https://static.fcc.lol/us-state-seals/png/{512,1024,2048}/NY.png
    https://static.fcc.lol/us-state-seals/svg/NY.svg

The SVGs are 50 KB to 2.8 MB each (about 20 MB in all) and slow to draw on a Pi, so this
takes the 1024 px PNGs and makes, in apps/seals/:

    seals/NY.webp   640 px on the longer side, transparent ground: the large view
    thumbs.webp     one sheet of all fifty, 96 px each, ten to a row: the index
    index.json      the states in alphabetical order, with what the app says about each

The API has no index and no facts about the states; the names, capitals and dates of
admission are in the table below. Requests are made one at a time with a pause between,
and the downloads are kept (--cache) so a second run asks for nothing.

Needs ImageMagick (`magick`).   Usage: python3 apps/seals/tools/fetch-seals.py
"""
import argparse, json, pathlib, subprocess, sys, tempfile, time, urllib.request

BASE = 'https://static.fcc.lol/us-state-seals/png/1024/'
LARGE = 640    # px, longer side
THUMB = 96     # px, a square cell of the sheet
COLS = 10

# code, name, capital, admitted to the Union (ISO date), order of admission
STATES = [
    ('AL', 'Alabama', 'Montgomery', '1819-12-14', 22), ('AK', 'Alaska', 'Juneau', '1959-01-03', 49),
    ('AZ', 'Arizona', 'Phoenix', '1912-02-14', 48), ('AR', 'Arkansas', 'Little Rock', '1836-06-15', 25),
    ('CA', 'California', 'Sacramento', '1850-09-09', 31), ('CO', 'Colorado', 'Denver', '1876-08-01', 38),
    ('CT', 'Connecticut', 'Hartford', '1788-01-09', 5), ('DE', 'Delaware', 'Dover', '1787-12-07', 1),
    ('FL', 'Florida', 'Tallahassee', '1845-03-03', 27), ('GA', 'Georgia', 'Atlanta', '1788-01-02', 4),
    ('HI', 'Hawaii', 'Honolulu', '1959-08-21', 50), ('ID', 'Idaho', 'Boise', '1890-07-03', 43),
    ('IL', 'Illinois', 'Springfield', '1818-12-03', 21), ('IN', 'Indiana', 'Indianapolis', '1816-12-11', 19),
    ('IA', 'Iowa', 'Des Moines', '1846-12-28', 29), ('KS', 'Kansas', 'Topeka', '1861-01-29', 34),
    ('KY', 'Kentucky', 'Frankfort', '1792-06-01', 15), ('LA', 'Louisiana', 'Baton Rouge', '1812-04-30', 18),
    ('ME', 'Maine', 'Augusta', '1820-03-15', 23), ('MD', 'Maryland', 'Annapolis', '1788-04-28', 7),
    ('MA', 'Massachusetts', 'Boston', '1788-02-06', 6), ('MI', 'Michigan', 'Lansing', '1837-01-26', 26),
    ('MN', 'Minnesota', 'Saint Paul', '1858-05-11', 32), ('MS', 'Mississippi', 'Jackson', '1817-12-10', 20),
    ('MO', 'Missouri', 'Jefferson City', '1821-08-10', 24), ('MT', 'Montana', 'Helena', '1889-11-08', 41),
    ('NE', 'Nebraska', 'Lincoln', '1867-03-01', 37), ('NV', 'Nevada', 'Carson City', '1864-10-31', 36),
    ('NH', 'New Hampshire', 'Concord', '1788-06-21', 9), ('NJ', 'New Jersey', 'Trenton', '1787-12-18', 3),
    ('NM', 'New Mexico', 'Santa Fe', '1912-01-06', 47), ('NY', 'New York', 'Albany', '1788-07-26', 11),
    ('NC', 'North Carolina', 'Raleigh', '1789-11-21', 12), ('ND', 'North Dakota', 'Bismarck', '1889-11-02', 39),
    ('OH', 'Ohio', 'Columbus', '1803-03-01', 17), ('OK', 'Oklahoma', 'Oklahoma City', '1907-11-16', 46),
    ('OR', 'Oregon', 'Salem', '1859-02-14', 33), ('PA', 'Pennsylvania', 'Harrisburg', '1787-12-12', 2),
    ('RI', 'Rhode Island', 'Providence', '1790-05-29', 13), ('SC', 'South Carolina', 'Columbia', '1788-05-23', 8),
    ('SD', 'South Dakota', 'Pierre', '1889-11-02', 40), ('TN', 'Tennessee', 'Nashville', '1796-06-01', 16),
    ('TX', 'Texas', 'Austin', '1845-12-29', 28), ('UT', 'Utah', 'Salt Lake City', '1896-01-04', 45),
    ('VT', 'Vermont', 'Montpelier', '1791-03-04', 14), ('VA', 'Virginia', 'Richmond', '1788-06-25', 10),
    ('WA', 'Washington', 'Olympia', '1889-11-11', 42), ('WV', 'West Virginia', 'Charleston', '1863-06-20', 35),
    ('WI', 'Wisconsin', 'Madison', '1848-05-29', 30), ('WY', 'Wyoming', 'Cheyenne', '1890-07-10', 44),
]


# Seals that are really upright ovals but come drawn round: how much narrower than tall the
# real one is. The app narrows the picture by this. (Connecticut's is 2 1/4 in wide by 2 3/4 long.)
NARROW = {'CT': 0.818}


def magick(*args):
    return subprocess.run(['magick', *map(str, args)], check=True, capture_output=True, text=True).stdout


def main():
    app = pathlib.Path(__file__).resolve().parent.parent
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--cache', type=pathlib.Path, default=pathlib.Path(tempfile.gettempdir()) / 'us-state-seals-png-1024',
                    help='where the downloaded PNGs are kept')
    ap.add_argument('--pause', type=float, default=0.4, help='seconds between requests')
    args = ap.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    (app / 'seals').mkdir(exist_ok=True)

    states = sorted(STATES, key=lambda s: s[1])
    index, cells = [], []
    for code, name, capital, admitted, order in states:
        src = args.cache / f'{code}.png'
        if not src.exists() or src.stat().st_size == 0:
            req = urllib.request.Request(BASE + f'{code}.png', headers={'User-Agent': 'quad-os-seals/1.0'})
            with urllib.request.urlopen(req, timeout=60) as reply:
                data = reply.read()
            if data[:8] != b'\x89PNG\r\n\x1a\n':
                sys.exit(f'{code}: not a PNG')
            src.write_bytes(data)
            time.sleep(args.pause)
        out = app / 'seals' / f'{code}.webp'
        magick(src, '-resize', f'{LARGE}x{LARGE}', '-quality', 84, '-define', 'webp:alpha-quality=95',
               '-define', 'webp:method=6', '-strip', out)
        w, h = map(int, magick('identify', '-format', '%w %h', out).split())
        cell = args.cache / f'{code}.thumb.png'
        magick(src, '-resize', f'{THUMB}x{THUMB}', '-background', 'none', '-gravity', 'center',
               '-extent', f'{THUMB}x{THUMB}', cell)
        cells.append(cell)
        index.append({'code': code, 'name': name, 'capital': capital, 'admitted': admitted, 'order': order,
                      'file': f'seals/{code}.webp', 'w': w, 'h': h,
                      **({'narrow': NARROW[code]} if code in NARROW else {})})
        print(f'{code}  {w}x{h}  {out.stat().st_size // 1024} KB')

    sheet = app / 'thumbs.webp'
    magick('montage', *cells, '-tile', f'{COLS}x', '-geometry', f'{THUMB}x{THUMB}+0+0', '-background', 'none',
           '-quality', 82, '-define', 'webp:alpha-quality=90', '-define', 'webp:method=6', sheet)
    doc = {'source': 'https://leomancini.net/us-state-seals-api', 'thumbs': {'file': 'thumbs.webp', 'size': THUMB, 'cols': COLS},
           'states': index}
    (app / 'index.json').write_text(json.dumps(doc, indent=1) + '\n')
    total = sum(f.stat().st_size for f in (app / 'seals').glob('*.webp')) + sheet.stat().st_size
    print(f'{len(index)} seals, {total / 1e6:.1f} MB with the sheet ({sheet.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main()
