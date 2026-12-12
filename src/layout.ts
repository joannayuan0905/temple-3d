// Shared world-space layout (meters). The ink floorplan canvas and every 3D hinge are
// generated from these same numbers so drafted lines sit 1:1 under folding geometry.
// Axis: +Z is the entrance (south), -Z is the main hall (north).

export const L = {
  site: { x0: -15, x1: 15, z0: -17.5, z1: 15.5 },
  gate: {
    x0: -8, x1: 8, z0: 8.5, z1: 12.5, platformH: 0.45,
    frontCols: 12.0, backCols: 9.0, wallZ: 10.5,
    centerHalf: 1.6, // central opening half width
    sideOpen: [3.6, 5.2], // side opening x range (abs)
  },
  steps: { z0: 12.5, z1: 14.3, x0: -4.5, x1: 4.5 },
  court: { x0: -8, x1: 8, z0: -4.5, z1: 8.5 },
  // side corridors share the gate platform height and run from the hall terrace up to the gate's
  // front-wall line, where their gable end closes the compound corner (no separate corner walls).
  corridor: { inner: 8.4, outer: 11.0, z0: -4.5, z1: 10.5, cols: [9.0, 6.4, 3.8, 1.2, -1.4, -4.0], floorH: 0.45, eaveY: 4.05, ridgeY: 5.15, eaveX: 8.05, colH: 2.8 },
  // one wall system everywhere: brick dado to 1.1 m, molding strip, plaster above, tile coping
  wall: { dado: 1.1, h: 3.45 },
  burner: { x: 0, z: 2.6 },
  terrace: { x0: -8.6, x1: 8.6, z0: -15.2, z1: -4.5, h: 0.9 },
  terraceSteps: { z0: -4.5, z1: -2.9, x0: -3.2, x1: 3.2 },
  hall: {
    x0: -7.5, x1: 7.5, front: -7.4, back: -14.0, verandah: -5.9,
    cols: [-7.0, -4.2, -1.4, 1.4, 4.2, 7.0],
  },
  tree: { x: -6.0, z: -2.0 },
  tree2: { x: 6.2, z: -2.6 },
  // 盆栽 (potted 羅漢松) either side of the hall terrace steps, on the courtyard paving
  pots: [[-4.1, -3.55], [4.1, -3.55]] as [number, number][],
};

export const PLAN = {
  cx: 0, cz: -1.0, // drafting sheet center
  w: 64, h: 48,    // sheet extents in meters (1:1 with world)
};
