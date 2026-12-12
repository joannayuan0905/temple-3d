// Sketchfab scan -> web GLB. Usage: ERR=0.002 node prep_scan_glb.mjs scene.gltf out.glb 0.1 0
// Texture: TEX=tex_crop.webp (top 6144 rows of the 8192 baseColor resized to 2048x1536, WebP). Output uses EXT_meshopt_compression (MeshoptDecoder bundled with three) + EXT_texture_webp.
// deps: @gltf-transform/{core,functions,extensions}, meshoptimizer, sharp, gl-matrix. Expects tex_crop.jpg (top 6144 rows of the 8192 baseColor, resized 2560x1920; UV v is rescaled by 1/0.75).

import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';
import { quantize, flatten, join, weld, simplify, dedup, prune, getBounds, transformMesh, textureCompress } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'fs';
import { mat4 } from 'gl-matrix';
const [,, src, dst, ratioS, rotS, texS] = process.argv;
const ratio = parseFloat(ratioS), rotY = parseFloat(rotS||'0')*Math.PI/180, texSize = parseInt(texS||'2048');
await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder': MeshoptEncoder});
const doc = await io.read(src);
const root = doc.getRoot();
await doc.transform(flatten(), join({keepMeshes:false,keepNamed:false}), weld({tolerance:0}));
const count = () => { let t=0; for (const m of root.listMeshes()) for (const p of m.listPrimitives()) t += p.getIndices().getCount()/3; return t; };
console.log('tris before', count());
await doc.transform(simplify({simplifier: MeshoptSimplifier, ratio, error: parseFloat(process.env.ERR||'0.002'), lockBorder:false}));
console.log('tris after', count());
// bbox & normalise: height 1, x/z centred, y from 0, optional yaw
const mesh = root.listMeshes()[0]; const prim = mesh.listPrimitives()[0];
const pos = prim.getAttribute('POSITION'); const nrm = prim.getAttribute('NORMAL');
const node = root.listNodes().find(n=>n.getMesh()); const M = node.getWorldMatrix(); node.setMatrix([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
const v=[0,0,0]; const c=Math.cos(rotY), s=Math.sin(rotY);
const P=[]; for(let i=0;i<pos.getCount();i++){pos.getElement(i,v); {const [x,y,z]=v; v[0]=M[0]*x+M[4]*y+M[8]*z; v[1]=M[1]*x+M[5]*y+M[9]*z; v[2]=M[2]*x+M[6]*y+M[10]*z;} P.push([v[0]*c+v[2]*s, v[1], -v[0]*s+v[2]*c]);}
let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9]; for(const p of P) for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],p[k]);mx[k]=Math.max(mx[k],p[k]);}
const sc=1/(mx[1]-mn[1]); const cx=(mn[0]+mx[0])/2, cz=(mn[2]+mx[2])/2;
for(let i=0;i<P.length;i++) pos.setElement(i,[(P[i][0]-cx)*sc,(P[i][1]-mn[1])*sc,(P[i][2]-cz)*sc]);
for(let i=0;i<nrm.getCount();i++){nrm.getElement(i,v); {const [x,y,z]=v; v[0]=M[0]*x+M[4]*y+M[8]*z; v[1]=M[1]*x+M[5]*y+M[9]*z; v[2]=M[2]*x+M[6]*y+M[10]*z;} nrm.setElement(i,[v[0]*c+v[2]*s, v[1], -v[0]*s+v[2]*c]);}
// material: drop unlit so PBR lighting applies; keep texture
for (const m of root.listMaterials()) { for (const e of m.listExtensions()) e.dispose(); m.setDoubleSided(false); m.setRoughnessFactor(0.8).setMetallicFactor(0); }
import_fs: {}
const tex = root.listTextures()[0];
const TEXFILE = process.env.TEX || 'tex_crop.webp';
tex.setImage(new Uint8Array(fs.readFileSync(TEXFILE))).setMimeType(TEXFILE.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
const uv = prim.getAttribute('TEXCOORD_0'); const u=[0,0];
for(let i=0;i<uv.getCount();i++){uv.getElement(i,u); uv.setElement(i,[u[0],u[1]/0.75]);}
await doc.transform(prune(), dedup(), quantize({quantizePosition:14, quantizeNormal:10, quantizeTexcoord:14}));
for (const t of root.listTextures()) console.log('tex', t.getMimeType(), t.getSize(), t.getImage().byteLength);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method: EXTMeshoptCompression.EncoderMethod.QUANTIZE});
await io.write(dst, doc);
