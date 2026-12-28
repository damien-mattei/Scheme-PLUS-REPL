# version.py IN OUT VERSION : the version of Racket written in the machine-independent .zo files becomes VERSION , and the
# positions in the directories of submodules follow
import sys, os, struct
source, target, new = sys.argv[1], sys.argv[2], sys.argv[3].encode()
VM = b'\x07linklet'
def convert(b):
    old = b[3:3 + b[2]]
    head = lambda v: b'#~' + bytes([len(v)]) + v + VM
    d = len(new) - len(old)
    def bundle(x):
        assert x.startswith(head(old) + b'B')
        return head(new) + x[len(head(old)):]
    if not b.startswith(head(old) + b'D'): return bundle(b)
    at = len(head(old)) + 1
    count, = struct.unpack_from('<i', b, at); at += 4
    nodes = [] # name , position , length , left , right
    for _ in range(count):
        size, = struct.unpack_from('<i', b, at)
        nodes.append((b[at + 4:at + 4 + size],) + struct.unpack_from('<4i', b, at + 4 + size)); at += 4 + size + 16
    order = sorted(nodes, key=lambda n: n[1])
    assert order[0][1] == at and order[-1][1] + order[-1][2] == len(b)
    moved = {n[1]: n[1] + d + d * i for i, n in enumerate(order)}
    out = head(new) + b'D' + struct.pack('<i', count)
    for name, pos, length, left, right in nodes:
        out += struct.pack('<i', len(name)) + name + struct.pack('<4i', moved[pos], length + d, left + d if left else 0, right + d if right else 0)
    for _, pos, length, _, _ in order:
        assert len(out) == moved[pos]
        out += bundle(b[pos:pos + length])
    return out
for directory, _, files in os.walk(source):
    for name in files:
        to = os.path.join(target, os.path.relpath(directory, source)); os.makedirs(to, exist_ok=True)
        open(os.path.join(to, name), 'wb').write(convert(open(os.path.join(directory, name), 'rb').read()))
