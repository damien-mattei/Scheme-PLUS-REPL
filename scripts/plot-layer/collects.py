# collects.py DOCS RACKET OUT : copies to RACKET/collects the sources of the runtime that differ , and writes in OUT
# runtime-files.txt , layer-files.txt (what the browser already has) and version.txt
import sys, re, gzip, glob, os, json
docs, racket, out = sys.argv[1:4]
runtime = glob.glob(docs + '/runtime/*/')[0]
loader = open(runtime + 'racket-web.js', encoding='utf-8', errors='replace').read()
data = gzip.open(runtime + 'racket-web.data.gz').read()
files = [(n, int(a), int(b)) for n, a, b in re.findall(r'\{filename:"([^"]+)",start:(\d+),end:(\d+)', loader)]
changed = 0
for name, start, end in files:
    if name.startswith('/collects/') and name.endswith('.rkt'):
        path, new = racket + name, data[start:end]
        if not os.path.exists(path) or open(path, 'rb').read() != new:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            open(path, 'wb').write(new)
            changed += 1
print(changed, 'files of collects/ replaced')
open(out + '/runtime-files.txt', 'w').write('\n'.join(n for n, _, _ in files))
layer = json.load(open(docs + '/layer/scheme-plus.json'))
open(out + '/layer-files.txt', 'w').write('\n'.join(f[0] for f in layer['files']))
zo = next(data[a:b] for n, a, b in files if n.endswith('base_rkt.zo'))
open(out + '/version.txt', 'w').write(zo[3:3 + zo[2]].decode())
