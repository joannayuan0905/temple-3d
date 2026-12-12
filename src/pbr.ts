import * as THREE from 'three';

// CC0 Poly Haven texture sets (public/textures/<id>/{diff,nor,arm}_{1k,512}.webp).
// arm = R: ambient occlusion, G: roughness, B: metalness — three.js reads AO from R and roughness from G.
// Base textures are loaded once per URL; materials receive clones (shared GPU source, own repeat).

THREE.Cache.enabled = true;
const loader = new THREE.TextureLoader();
const base = new Map<string, { tex: THREE.Texture; loaded: boolean; views: THREE.Texture[] }>();

export interface PbrSet { map: THREE.Texture; normalMap: THREE.Texture; arm: THREE.Texture }

/** A view shares the GPU source of its base texture but owns wrap/repeat; flagged for upload once the image arrives. */
function view(url: string, srgb: boolean, aniso: number) {
  let b = base.get(url);
  if (!b) {
    const entry = { tex: null as unknown as THREE.Texture, loaded: false, views: [] as THREE.Texture[] };
    entry.tex = loader.load(url, () => { entry.loaded = true; for (const v of entry.views) v.needsUpdate = true; });
    base.set(url, entry);
    b = entry;
  }
  const t = new THREE.Texture();
  t.source = b.tex.source;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  b.views.push(t);
  if (b.loaded) t.needsUpdate = true;
  return t;
}

/** sizeM: physical width of one texture tile in meters (geometry UVs are authored in world meters). */
export function pbr(id: string, mobile: boolean, sizeM: number, sizeV = sizeM): PbrSet {
  const suf = mobile ? '512' : '1k';
  const dir = `${import.meta.env.BASE_URL}textures/${id}/`;
  const aniso = mobile ? 4 : 8;
  const mk = (k: string, srgb: boolean) => {
    const t = view(`${dir}${k}_${suf}.webp`, srgb, aniso);
    t.repeat.set(1 / sizeM, 1 / sizeV);
    return t;
  };
  return { map: mk('diff', true), normalMap: mk('nor', false), arm: mk('arm', false) };
}

/** Retile a PbrSet for a different UV scale (e.g. cylinder UVs in 0..1). */
export function retile(s: PbrSet, ru: number, rv: number): PbrSet {
  const c = (t: THREE.Texture) => {
    const n = new THREE.Texture();
    n.source = t.source; n.wrapS = n.wrapT = THREE.RepeatWrapping; n.anisotropy = t.anisotropy; n.colorSpace = t.colorSpace;
    n.repeat.set(ru, rv);
    for (const b of base.values()) if (b.tex.source === t.source) { b.views.push(n); if (b.loaded) n.needsUpdate = true; }
    return n;
  };
  return { map: c(s.map), normalMap: c(s.normalMap), arm: c(s.arm) };
}

/** Sobel height → tangent-space normal map (OpenGL convention) from a grayscale canvas. */
export function heightToNormal(src: HTMLCanvasElement, strength = 2.0, wrap = true) {
  const w = src.width, h = src.height;
  const sctx = src.getContext('2d')!;
  const d = sctx.getImageData(0, 0, w, h).data;
  const H = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) H[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  const out = ctx.createImageData(w, h);
  const o = out.data;
  // neighbour index tables (wrap or clamp) so the hot loop is plain typed-array reads
  const idx = (n: number) => {
    const lo = new Int32Array(n), hi = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      lo[i] = wrap ? (i - 1 + n) % n : Math.max(0, i - 1);
      hi[i] = wrap ? (i + 1) % n : Math.min(n - 1, i + 1);
    }
    return { lo, hi };
  };
  const X = idx(w), Y = idx(h);
  for (let y = 0; y < h; y++) {
    const r0 = Y.lo[y] * w, r1 = y * w, r2 = Y.hi[y] * w;
    for (let x = 0; x < w; x++) {
      const xl = X.lo[x], xr = X.hi[x];
      const tl = H[r0 + xl], t = H[r0 + x], tr = H[r0 + xr];
      const l = H[r1 + xl], r = H[r1 + xr];
      const bl = H[r2 + xl], b = H[r2 + x], br = H[r2 + xr];
      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      // canvas y runs down, texture v runs up → flip dy for OpenGL-style green
      const nx = -dx * strength, ny = dy * strength;
      const inv = 127.5 / Math.sqrt(nx * nx + ny * ny + 1);
      const k = (r1 + x) * 4;
      o[k] = nx * inv + 127.5; o[k + 1] = ny * inv + 127.5; o[k + 2] = inv + 127.5; o[k + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return c;
}

export function canvasTex(c: HTMLCanvasElement, srgb: boolean, repeat = true, aniso = 8) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

const TEX_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap'] as const;

/**
 * The one place texture sampling quality is set: every material texture in `root` gets trilinear mipmapping
 * (LinearMipmapLinear min / Linear mag) and the GPU's maximum anisotropic filtering (doors, jambs, pots, leaves, bark
 * stay crisp at grazing angles). `cap` limits it on mobile. Call before the first upload (re-flags already-uploaded ones).
 */
export function applyTextureQuality(root: THREE.Object3D, maxAniso: number, cap = Infinity) {
  const aniso = Math.max(1, Math.min(maxAniso, cap));
  const seen = new Set<THREE.Texture>();
  root.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const rec = m as unknown as Record<string, unknown>;
      for (const k of TEX_SLOTS) {
        const t = rec[k] as THREE.Texture | null | undefined;
        if (!t || !t.isTexture || seen.has(t) || (t as THREE.DataTexture).isDataTexture) continue;
        seen.add(t);
        if (t.anisotropy === aniso && t.minFilter === THREE.LinearMipmapLinearFilter && t.generateMipmaps) continue;
        t.anisotropy = aniso;
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.magFilter = THREE.LinearFilter;
        const img = t.image as { width?: number } | undefined;
        if (t.version > 0 && img && img.width) t.needsUpdate = true;
      }
    }
  });
  return seen.size;
}
