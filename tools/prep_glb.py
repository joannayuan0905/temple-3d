"""TRELLIS GLB -> web GLB: welded smooth normals, uint16 indices, JPEG base colour."""
import json, struct, sys, io
import numpy as np
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
b = open(src, 'rb').read()
jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + jl]); bo = 20 + jl + 8
CT = {5125: np.uint32, 5123: np.uint16, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}
def acc(i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]
    off = bo + v.get('byteOffset', 0) + a.get('byteOffset', 0)
    n = a['count'] * NC[a['type']]
    return np.frombuffer(b, CT[a['componentType']], n, off).reshape(a['count'], -1)
prim = j['meshes'][0]['primitives'][0]
idx = acc(prim['indices']).reshape(-1).astype(np.int64)
pos = acc(prim['attributes']['POSITION']).astype(np.float64)
uv = acc(prim['attributes']['TEXCOORD_0']).astype(np.float32)
img_bv = j['bufferViews'][j['images'][0]['bufferView']]
png = b[bo + img_bv.get('byteOffset', 0): bo + img_bv.get('byteOffset', 0) + img_bv['byteLength']]
# smooth normals welded across UV seams
key = np.round(pos / 1e-5).astype(np.int64)
_, weld = np.unique(key, axis=0, return_inverse=True); weld = weld.reshape(-1)
tri = idx.reshape(-1, 3)
fn = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])  # area weighted
acc_n = np.zeros((weld.max() + 1, 3))
for k in range(3): np.add.at(acc_n, weld[tri[:, k]], fn)
nrm = acc_n[weld]; nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-12)
im = Image.open(io.BytesIO(png)).convert('RGB')
q = int(sys.argv[3]) if len(sys.argv) > 3 else 90
jb = io.BytesIO(); im.save(jb, 'JPEG', quality=q, optimize=True, subsampling=0); jpg = jb.getvalue()
blobs = [idx.astype(np.uint16).tobytes(), pos.astype(np.float32).tobytes(), nrm.astype(np.float32).tobytes(), uv.tobytes(), jpg]
views, binb = [], b''
for i, bl in enumerate(blobs):
    while len(binb) % 4: binb += b'\0'
    v = {'buffer': 0, 'byteOffset': len(binb), 'byteLength': len(bl)}
    if i == 0: v['target'] = 34963
    elif i < 4: v['target'] = 34962
    views.append(v); binb += bl
while len(binb) % 4: binb += b'\0'
p32 = pos.astype(np.float32)
out = {
  'asset': {'version': '2.0', 'generator': 'TRELLIS + temple-3d prep_glb.py'},
  'scene': 0, 'scenes': [{'nodes': [0]}],
  'nodes': [{'name': 'guan-yu', 'mesh': 0}],
  'meshes': [{'name': 'guan-yu', 'primitives': [{'attributes': {'POSITION': 1, 'NORMAL': 2, 'TEXCOORD_0': 3}, 'indices': 0, 'material': 0}]}],
  'materials': [{'name': 'statue', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0.0, 'roughnessFactor': 1.0}}],
  'textures': [{'source': 0, 'sampler': 0}],
  'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
  'images': [{'bufferView': 4, 'mimeType': 'image/jpeg'}],
  'accessors': [
    {'bufferView': 0, 'componentType': 5123, 'count': int(idx.size), 'type': 'SCALAR'},
    {'bufferView': 1, 'componentType': 5126, 'count': len(pos), 'type': 'VEC3', 'min': p32.min(0).tolist(), 'max': p32.max(0).tolist()},
    {'bufferView': 2, 'componentType': 5126, 'count': len(pos), 'type': 'VEC3'},
    {'bufferView': 3, 'componentType': 5126, 'count': len(pos), 'type': 'VEC2'},
  ],
  'bufferViews': views, 'buffers': [{'byteLength': len(binb)}],
}
js = json.dumps(out, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binb)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(binb), 0x004E4942) + binb
open(dst, 'wb').write(glb)
print(f'{dst}: {len(glb)/1e6:.2f} MB, {len(tri)} tris, {len(pos)} verts, jpeg {len(jpg)/1e3:.0f} KB')
