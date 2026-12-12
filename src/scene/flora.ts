import * as THREE from 'three';
import { L } from '../layout';
import { addWind, type Mats } from '../materials';
import { rand } from '../textures';
import { BAMBOO_CLUMPS } from './floorplan';
import { Builder, cyl } from './geo';
import { makeOrigamiPivot, type FoldGroup } from './temple';

// Progressive botanical growth (origami-clay-fold §4): tube drawRange trunks + instanced foliage

function taperTube(curve: THREE.Curve<THREE.Vector3>, segs: number, r0: number, r1: number, radial = 7) {
  const g = new THREE.TubeGeometry(curve, segs, 1, radial, false);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  // vertices are laid out ring by ring along the curve
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const c = curve.getPointAt(t);
    const r = THREE.MathUtils.lerp(r0, r1, Math.pow(t, 0.8));
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      v.fromBufferAttribute(p, k).sub(c).multiplyScalar(r).add(c);
      p.setXYZ(k, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  return g;
}

export interface Flora {
  update(growT: number, time: number): void;
  folds: FoldGroup[];
}

const easeOutBack = (x: number) => { const c1 = 1.4, c3 = c1 + 1; const t = Math.min(1, Math.max(0, x)); return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const easeOutCubic = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

export function buildFlora(mats: Mats, root: THREE.Group, mobile: boolean): Flora {
  const folds: FoldGroup[] = [];
  const matMap = mats as unknown as Record<string, THREE.Material>;
  addWind(mats.leaf, 0.0016, 0.012, 1.5);
  addWind(mats.bambooLeaf, 0.004, 0.015, 0);
  addWind(mats.bamboo, 0.004, 0.0, 0);

  // ---- planters (fold up like furniture) ----
  const tx = L.tree.x, tz = L.tree.z;
  {
    const { pivot, content } = makeOrigamiPivot(root, tx, 0, tz + 1.0);
    const b = new Builder();
    b.add('plinth', cyl(0.95, 1.0, 0.5, tx, 0, tz, 20));
    b.add('wood', cyl(0.82, 0.82, 0.02, tx, 0.49, tz, 20), false);
    for (const [x, z] of BAMBOO_CLUMPS.slice(0, 2)) b.add('plinth', cyl(0.85, 0.9, 0.42, x, 0, z, 16));
    const { lines } = b.build(content, matMap, mats.edge);
    folds.push({ name: 'planters', pivot, content, axis: 'x', startAng: -Math.PI / 2, t0: 2.2, t1: 2.8, lines: lines ? [lines] : [] });
  }

  // ---- courtyard tree: trunk + branches grow with drawRange ----
  const tubes: { mesh: THREE.Mesh; total: number; t0: number; t1: number }[] = [];
  const base = new THREE.Vector3(tx, 0.5, tz);
  const trunkCurve = new THREE.CatmullRomCurve3([
    base.clone(), base.clone().add(new THREE.Vector3(0.15, 1.0, -0.05)), base.clone().add(new THREE.Vector3(-0.1, 2.0, 0.1)),
    base.clone().add(new THREE.Vector3(0.1, 2.9, 0.0)), base.clone().add(new THREE.Vector3(0.0, 3.6, -0.1)),
  ]);
  const addTube = (curve: THREE.Curve<THREE.Vector3>, r0: number, r1: number, t0: number, t1: number) => {
    const g = taperTube(curve, 24, r0, r1);
    const mesh = new THREE.Mesh(g, mats.bark);
    mesh.castShadow = true; mesh.receiveShadow = true;
    root.add(mesh);
    tubes.push({ mesh, total: g.index!.count, t0, t1 });
  };
  addTube(trunkCurve, 0.2, 0.08, 4.35, 5.3);
  const branchEnds: THREE.Vector3[] = [];
  const bdefs = [[1.6, 0.8, -1.2, 2.3], [2.0, -1.2, 0.9, 2.6], [2.5, 0.6, 1.3, 3.2], [2.7, -0.9, -1.0, 3.4], [3.2, 0.2, 0.1, 4.3]];
  bdefs.forEach(([h, dx, dz, top], i) => {
    const s = trunkCurve.getPointAt(Math.min(1, h / 3.6 - 0.05));
    const e = new THREE.Vector3(tx + dx, 0.5 + top, tz + dz);
    const m = s.clone().lerp(e, 0.5).add(new THREE.Vector3(0, 0.35, 0));
    addTube(new THREE.QuadraticBezierCurve3(s, m, e), 0.07, 0.02, 4.8 + i * 0.12, 5.6 + i * 0.12);
    branchEnds.push(e);
  });

  // leaves: instanced, clustered at branch ends, bloom with easeOutBack
  const leafCount = mobile ? 500 : 1100;
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0); leafShape.quadraticCurveTo(0.07, 0.06, 0.17, 0); leafShape.quadraticCurveTo(0.07, -0.06, 0, 0);
  const leafG = new THREE.ShapeGeometry(leafShape, 3);
  const leaves = new THREE.InstancedMesh(leafG, mats.leaf, leafCount);
  leaves.castShadow = true;
  leaves.frustumCulled = false; // instances span the whole courtyard; base-geometry bounds at origin would cull them up close
  leaves.receiveShadow = true;
  const leafData: { m: THREE.Matrix4; order: number }[] = [];
  const dummy = new THREE.Object3D();
  const colors = [new THREE.Color('#3b4a31'), new THREE.Color('#4a5a3a'), new THREE.Color('#2f3b29'), new THREE.Color('#56603e')];
  for (let i = 0; i < leafCount; i++) {
    const e = branchEnds[i % branchEnds.length];
    const r = 0.2 + Math.pow(rand(), 0.7) * 1.0;
    const th = rand() * Math.PI * 2, ph = Math.acos(rand() * 2 - 1);
    dummy.position.set(e.x + Math.sin(ph) * Math.cos(th) * r * 1.2, e.y + Math.cos(ph) * r * 0.55 + 0.1, e.z + Math.sin(ph) * Math.sin(th) * r * 1.2);
    dummy.rotation.set(rand() * 6.28, rand() * 6.28, rand() * 6.28);
    dummy.scale.setScalar(1.3 + rand() * 0.9);
    dummy.updateMatrix();
    leafData.push({ m: dummy.matrix.clone(), order: rand() });
    leaves.setColorAt(i, colors[i % colors.length]);
  }
  root.add(leaves);

  // ---- bamboo: instanced node segments + leaves ----
  const segH = 0.44;
  const stalks: { x: number; z: number; n: number; lean: THREE.Vector3; order: number }[] = [];
  for (const [cx, cz] of BAMBOO_CLUMPS) {
    const inner = Math.abs(cx) < 8 && cz > -5; // courtyard planters: shorter
    const count = mobile ? 4 : 6;
    for (let i = 0; i < count; i++) {
      const a = rand() * 6.28, r = rand() * 0.55;
      const h = inner ? 3.2 + rand() * 1.4 : 5.0 + rand() * 2.6;
      stalks.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, n: Math.round(h / segH), lean: new THREE.Vector3((rand() - 0.5) * 0.12, 1, (rand() - 0.5) * 0.12).normalize(), order: rand() });
    }
  }
  const segTotal = stalks.reduce((s, k) => s + k.n, 0);
  const segG = new THREE.CylinderGeometry(0.032, 0.036, segH, 7);
  segG.translate(0, segH / 2, 0);
  const segMesh = new THREE.InstancedMesh(segG, mats.bamboo, segTotal);
  segMesh.castShadow = true;
  segMesh.frustumCulled = false;
  const segInfo: { m: THREE.Matrix4; stalk: number; i: number }[] = [];
  stalks.forEach((s, si) => {
    const baseY = Math.abs(s.x) < 8 && s.z > -5 ? 0.42 : 0;
    for (let i = 0; i < s.n; i++) {
      const p = new THREE.Vector3(s.x, baseY, s.z).addScaledVector(s.lean, i * segH);
      dummy.position.copy(p);
      dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), s.lean);
      dummy.scale.set(1 - i * 0.012, 1, 1 - i * 0.012);
      dummy.updateMatrix();
      segInfo.push({ m: dummy.matrix.clone(), stalk: si, i });
    }
  });
  root.add(segMesh);

  const bLeafPer = mobile ? 14 : 24;
  const bLeafG = new THREE.PlaneGeometry(0.34, 0.05);
  bLeafG.translate(0.16, 0, 0);
  const bLeaves = new THREE.InstancedMesh(bLeafG, mats.bambooLeaf, stalks.length * bLeafPer);
  bLeaves.castShadow = true;
  bLeaves.frustumCulled = false;
  const bLeafInfo: { m: THREE.Matrix4; stalk: number }[] = [];
  stalks.forEach((s, si) => {
    const baseY = Math.abs(s.x) < 8 && s.z > -5 ? 0.42 : 0;
    for (let k = 0; k < bLeafPer; k++) {
      const t = 0.45 + rand() * 0.55;
      const p = new THREE.Vector3(s.x, baseY, s.z).addScaledVector(s.lean, t * s.n * segH);
      dummy.position.copy(p).add(new THREE.Vector3((rand() - 0.5) * 0.3, 0, (rand() - 0.5) * 0.3));
      dummy.rotation.set((rand() - 0.5) * 0.6, rand() * 6.28, -0.3 - rand() * 0.6);
      dummy.scale.setScalar(0.8 + rand() * 0.5);
      dummy.updateMatrix();
      bLeafInfo.push({ m: dummy.matrix.clone(), stalk: si });
    }
  });
  root.add(bLeaves);

  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const tmpM = new THREE.Matrix4(), tmpS = new THREE.Matrix4();
  let lastGrow = -1;
  const update = (g: number) => {
    // tubes
    for (const t of tubes) {
      const u = easeOutCubic((g - t.t0) / (t.t1 - t.t0));
      t.mesh.visible = u > 0.001;
      const segs = Math.ceil(u * 24);
      t.mesh.geometry.setDrawRange(0, Math.min(t.total, segs * 7 * 6));
    }
    if (Math.abs(g - lastGrow) < 1e-4) return;
    lastGrow = g;
    // leaves
    const lv = g > 5.0;
    leaves.visible = lv;
    if (lv) {
      leafData.forEach((d, i) => {
        const u = easeOutBack((g - 5.0 - d.order * 1.0) / 0.7);
        if (u <= 0.001) { leaves.setMatrixAt(i, zero); return; }
        tmpS.makeScale(u, u, u);
        leaves.setMatrixAt(i, tmpM.copy(d.m).multiply(tmpS));
      });
      leaves.instanceMatrix.needsUpdate = true;
    }
    // bamboo
    segMesh.visible = g > 4.4;
    if (segMesh.visible) {
      segInfo.forEach((s, i) => {
        const st = stalks[s.stalk];
        const grow = (g - 4.4 - st.order * 0.8) / 1.4; // 0..1 along the stalk
        const local = grow * st.n - s.i;
        const u = easeOutCubic(local);
        if (u <= 0.001) { segMesh.setMatrixAt(i, zero); return; }
        tmpS.makeScale(Math.min(1, u * 1.2), u, Math.min(1, u * 1.2));
        segMesh.setMatrixAt(i, tmpM.copy(s.m).multiply(tmpS));
      });
      segMesh.instanceMatrix.needsUpdate = true;
    }
    bLeaves.visible = g > 5.2;
    if (bLeaves.visible) {
      bLeafInfo.forEach((s, i) => {
        const st = stalks[s.stalk];
        const u = easeOutBack((g - 5.4 - st.order * 0.8) / 0.6);
        if (u <= 0.001) { bLeaves.setMatrixAt(i, zero); return; }
        tmpS.makeScale(u, u, u);
        bLeaves.setMatrixAt(i, tmpM.copy(s.m).multiply(tmpS));
      });
      bLeaves.instanceMatrix.needsUpdate = true;
    }
  };
  return { update, folds };
}
