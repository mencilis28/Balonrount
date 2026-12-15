import struct, json, io, sys, glob, os
from PIL import Image
import numpy as np

def pad4(b, fill=b'\x00'):
    return b + fill * ((4 - len(b) % 4) % 4)

def convert(src, dst, q=95):
    d = open(src, 'rb').read()
    jl = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20+jl])
    binoff = 20 + jl + 8
    bl = struct.unpack('<I', d[20+jl:24+jl])[0]
    binb = d[binoff:binoff+bl]
    bvs = j['bufferViews']

    # normal map olan texture'lar -> lossless
    normal_tex = set()
    for m in j.get('materials', []):
        nt = m.get('normalTexture')
        if nt: normal_tex.add(nt['index'])
    normal_img = {j['textures'][t].get('source') for t in normal_tex}

    new_img = {}
    rep = []
    for k, img in enumerate(j['images']):
        v = bvs[img['bufferView']]
        raw = binb[v.get('byteOffset', 0): v.get('byteOffset', 0) + v['byteLength']]
        im = Image.open(io.BytesIO(raw)).convert('RGBA')
        a = np.asarray(im)
        if (a[..., 3] == 255).all():
            im = im.convert('RGB')
        b = io.BytesIO()
        if k in normal_img or max(im.size) <= 64:
            im.save(b, 'WEBP', lossless=True, quality=100, method=6)
            mode = 'lossless'
        else:
            im.save(b, 'WEBP', quality=q, method=6, alpha_quality=100)
            mode = f'q{q}'
        data = b.getvalue()
        if len(data) >= len(raw):      # küçülmüyorsa orijinal PNG kalsın
            data, mime, mode = raw, 'image/png', 'png(kept)'
        else:
            mime = 'image/webp'
        new_img[img['bufferView']] = data
        img['mimeType'] = mime
        rep.append((k, mode, len(raw), len(data)))

    # yeni bin: bufferView sırası korunur
    out = bytearray()
    for i, v in enumerate(bvs):
        data = new_img.get(i)
        if data is None:
            off = v.get('byteOffset', 0)
            data = binb[off:off + v['byteLength']]
        pad = (-len(out)) % 4
        out += b'\x00' * pad
        v['byteOffset'] = len(out)
        v['byteLength'] = len(data)
        out += data
    out = bytes(pad4(bytes(out)))
    j['buffers'][0]['byteLength'] = len(out)

    # texture -> EXT_texture_webp (sadece webp olan image'lar)
    used = False
    for t in j.get('textures', []):
        s = t.get('source')
        if s is not None and j['images'][s]['mimeType'] == 'image/webp':
            t.setdefault('extensions', {})['EXT_texture_webp'] = {'source': s}
            del t['source']
            used = True
    if used:
        eu = j.setdefault('extensionsUsed', [])
        if 'EXT_texture_webp' not in eu: eu.append('EXT_texture_webp')
        er = j.setdefault('extensionsRequired', [])
        if 'EXT_texture_webp' not in er: er.append('EXT_texture_webp')

    js = pad4(json.dumps(j, separators=(',', ':')).encode(), b' ')
    total = 12 + 8 + len(js) + 8 + len(out)
    with open(dst, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total))
        f.write(struct.pack('<I4s', len(js), b'JSON')); f.write(js)
        f.write(struct.pack('<I4s', len(out), b'BIN\x00')); f.write(out)
    return rep, len(d), total

if __name__ == '__main__':
    tot0 = tot1 = 0
    for p in sorted(glob.glob('/home/claude/Balonrount-main/public/models/*valorant-guided.glb')):
        dst = '/home/claude/out_models/' + os.path.basename(p)
        rep, a, b = convert(p, dst)
        tot0 += a; tot1 += b
        print(f'{os.path.basename(p):38s} {a/1048576:6.2f} MB -> {b/1048576:6.2f} MB  ({100*(1-b/a):.0f}% küçüldü)')
        for r in rep: print('    img', r)
    print(f'TOPLAM karakter: {tot0/1048576:.1f} MB -> {tot1/1048576:.1f} MB')
