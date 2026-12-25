#!/bin/sh
# Makes img/<code points>.webp (160 px, transparent) for every emoji this Mac's emoji font
# has, and index.json listing them. Needs Chrome, python3 and cwebp. See make.html.
# The pictures are not in the repository (.gitignore): they are the font maker's artwork.
# deploy.sh copies them to the panel's computer, which has no emoji font of its own.
set -e
here=$(cd "$(dirname "$0")" && pwd)
chrome="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
tmp=$(mktemp -d)
"$chrome" --headless=new --virtual-time-budget=120000 --dump-dom "file://$here/make.html#list" 2>/dev/null > "$tmp/list.html"
total=$(python3 -c "
import re,json,html,sys
l=json.loads(html.unescape(re.search(r'<pre id=\"out\">(.*?)</pre>',open('$tmp/list.html').read(),re.S).group(1)))['list']
json.dump(sorted(k for k,s in l),open('$tmp/index.json','w'),separators=(',',':'))
print(len(l))")
rm -rf "$here/img" && mkdir -p "$here/img"
from=0
while [ "$from" -lt "$total" ]; do
  "$chrome" --headless=new --virtual-time-budget=120000 --dump-dom "file://$here/make.html#$from,300" 2>/dev/null > "$tmp/batch.html"
  python3 - "$tmp" "$here/img" <<'PY'
import sys, re, json, base64, html, subprocess
from concurrent.futures import ThreadPoolExecutor
tmp, out = sys.argv[1], sys.argv[2]
data = json.loads(html.unescape(re.search(r'<pre id="out">(.*?)</pre>', open(tmp + '/batch.html').read(), re.S).group(1)))
def one(item):
    name, url = item
    png = f'{tmp}/{name}.png'
    open(png, 'wb').write(base64.b64decode(url.split(',', 1)[1]))
    subprocess.run(['cwebp', '-quiet', '-q', '90', '-alpha_q', '100', png, '-o', f'{out}/{name}.webp'], check=True)
with ThreadPoolExecutor(8) as ex: list(ex.map(one, data.items()))
PY
  rm -f "$tmp"/*.png
  from=$((from + 300))
done
# only those that were drawn
python3 -c "
import json,os
have={f[:-5] for f in os.listdir('$here/img')}
keys=[k for k in json.load(open('$tmp/index.json')) if k in have]
json.dump(keys,open('$here/index.json','w'),separators=(',',':'))
print(len(keys),'emoji')"
rm -rf "$tmp"
