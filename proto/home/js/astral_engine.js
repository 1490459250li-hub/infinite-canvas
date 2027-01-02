async function bootStage2v3() {
  try {
    await initStage2v3();
  } catch (err) {
    console.error('Stage 2 v3 Init Error:', err);
    const el = document.getElementById('loader-status');
    if (el) el.textContent = 'WebGL 初始化异常：' + (err && err.message ? err.message : String(err));
  }
}

function createSeededRandom(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * ============================================================================
 * 2. 锁定资产：阶段 1 v3 · 200 面四重对称单尖钻石水晶心 + 100% 实心左缘 Voronoi CSG
 * ============================================================================
 */
function buildPolarHeartLUT() {
  const N = 2048;
  const lut = new Float32Array(N);
  const cy = 0.08;
  const samples = 4096;
  const pts = [];
  for (let i = 0; i < samples; i++) {
    const t = (i / samples) * Math.PI * 2;
    const hx = (16 * Math.pow(Math.sin(t), 3)) / 14.6;
    const hy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 14.6 + 0.14;
    const dx = hx, dy = hy - cy;
    let ang = Math.atan2(dy, dx);
    if (ang < 0) ang += Math.PI * 2;
    pts.push({ ang, r: Math.hypot(dx, dy) });
  }
  pts.sort((a, b) => a.ang - b.ang);

  let j = 0;
  for (let i = 0; i < N; i++) {
    const targetAng = (i / N) * Math.PI * 2;
    while (j < pts.length - 1 && pts[j + 1].ang < targetAng) j++;
    const p0 = pts[j];
    const p1 = pts[(j + 1) % pts.length];
    let span = p1.ang - p0.ang;
    if (span < 0) span += Math.PI * 2;
    let d = targetAng - p0.ang;
    if (d < 0) d += Math.PI * 2;
    const f = span > 1e-6 ? Math.min(1, Math.max(0, d / span)) : 0;
    lut[i] = p0.r * (1 - f) + p1.r * f;
  }
  return { lut, cy, N };
}

function samplePolarLUT(lutObj, ang) {
  let a = ang % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  const pos = (a / (Math.PI * 2)) * lutObj.N;
  const i0 = Math.floor(pos) % lutObj.N;
  const i1 = (i0 + 1) % lutObj.N;
  const f = pos - Math.floor(pos);
  return lutObj.lut[i0] * (1 - f) + lutObj.lut[i1] * f;
}

function generate200FacetSingleTipHeart() {
  const octVerts = [
    new THREE.Vector3( 1,  0,  0), new THREE.Vector3(-1,  0,  0),
    new THREE.Vector3( 0,  1,  0), new THREE.Vector3( 0, -1,  0),
    new THREE.Vector3( 0,  0,  1), new THREE.Vector3( 0,  0, -1)
  ];
  const octFaces = [
    [2, 4, 0], [2, 0, 5], [2, 5, 1], [2, 1, 4],
    [3, 0, 4], [3, 5, 0], [3, 1, 5], [3, 4, 1]
  ];
  const F = 5;
  const vertMap = new Map();
  const uniqueDirs = [];
  function getDirIndex(v) {
    const n = v.clone().normalize();
    const key = `${Math.round(n.x * 1e5)},${Math.round(n.y * 1e5)},${Math.round(n.z * 1e5)}`;
    if (vertMap.has(key)) return vertMap.get(key);
    const idx = uniqueDirs.length;
    uniqueDirs.push(n);
    vertMap.set(key, idx);
    return idx;
  }

  const triIndices = [];
  for (let f = 0; f < octFaces.length; f++) {
    const vA = octVerts[octFaces[f][0]], vB = octVerts[octFaces[f][1]], vC = octVerts[octFaces[f][2]];
    const grid = [];
    for (let i = 0; i <= F; i++) {
      grid[i] = [];
      for (let j = 0; j <= F - i; j++) {
        const k = F - i - j;
        const p = new THREE.Vector3()
          .addScaledVector(vA, i / F)
          .addScaledVector(vB, j / F)
          .addScaledVector(vC, k / F);
        grid[i][j] = getDirIndex(p);
      }
    }
    for (let i = 0; i < F; i++) {
      for (let j = 0; j < F - i; j++) {
        triIndices.push([grid[i][j], grid[i + 1][j], grid[i][j + 1]]);
        if (i + j < F - 1) triIndices.push([grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]]);
      }
    }
  }

  const lutObj = buildPolarHeartLUT();
  const mappedVerts = uniqueDirs.map((d) => {
    if (d.y < -0.999) return new THREE.Vector3(0, -1.060, 0);
    const rho = Math.hypot(d.x, d.y);
    const R = samplePolarLUT(lutObj, Math.atan2(d.y, d.x));
    const radial = Math.pow(rho, 0.96);
    let px = (rho > 1e-6 ? (d.x / rho) : 0) * R * radial;
    let py = lutObj.cy + (rho > 1e-6 ? (d.y / rho) : 0) * R * radial;

    let cleftPinch = 1.0;
    if (py > 0.08) {
      const cx = Math.exp(-Math.pow(px / 0.23, 2.0));
      const cyF = THREE.MathUtils.smoothstep(py, 0.08, 0.64);
      const cp = cx * cyF;
      py -= cp * 0.10;
      cleftPinch = 1.0 - cp * 0.44;
    }
    const tipTaper = py < -0.25 ? (1.0 - THREE.MathUtils.smoothstep(-py, 0.25, 1.06) * 0.65) : 1.0;
    let pz = 0;
    if (Math.abs(d.z) >= 1e-6) {
      const dome = Math.sqrt(Math.max(0.0, 1.0 - rho * rho));
      pz = Math.sign(d.z) * Math.pow(dome, 0.84) * 0.52 * cleftPinch * tipTaper;
    }
    return new THREE.Vector3(px, py, pz);
  });

  const origin = new THREE.Vector3(0, 0.08, 0);
  const triangles = [];
  for (let i = 0; i < triIndices.length; i++) {
    const [ia, ib, ic] = triIndices[i];
    const pA = mappedVerts[ia].clone();
    const pB = mappedVerts[ib].clone();
    const pC = mappedVerts[ic].clone();
    const n = new THREE.Vector3().subVectors(pB, pA).cross(new THREE.Vector3().subVectors(pC, pA));
    const mid = new THREE.Vector3().add(pA).add(pB).add(pC).multiplyScalar(1 / 3).sub(origin);
    if (n.dot(mid) < 0) triangles.push([pA, pC, pB]);
    else triangles.push([pA, pB, pC]);
  }
  return triangles;
}

function buildFlatBarycentricGeo(triangles) {
  const count = triangles.length;
  const pos = new Float32Array(count * 9);
  const nor = new Float32Array(count * 9);
  const uvs = new Float32Array(count * 6);
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const [a, b, c] = triangles[i];
    e1.subVectors(b, a);
    e2.subVectors(c, a);
    n.crossVectors(e1, e2).normalize();

    const pOff = i * 9;
    pos[pOff] = a.x; pos[pOff + 1] = a.y; pos[pOff + 2] = a.z;
    pos[pOff + 3] = b.x; pos[pOff + 4] = b.y; pos[pOff + 5] = b.z;
    pos[pOff + 6] = c.x; pos[pOff + 7] = c.y; pos[pOff + 8] = c.z;
    for (let k = 0; k < 3; k++) {
      nor[pOff + k * 3] = n.x;
      nor[pOff + k * 3 + 1] = n.y;
      nor[pOff + k * 3 + 2] = n.z;
    }
    const uOff = i * 6;
    uvs[uOff] = 1; uvs[uOff + 1] = 0;
    uvs[uOff + 2] = 0; uvs[uOff + 3] = 1;
    uvs[uOff + 4] = 0; uvs[uOff + 5] = 0;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

function clipConvexPolyhedronByPlane(faces, planePt, planeNormal, neighborId) {
  const EPS = 1e-6;
  const outFaces = [];
  const capPts = [];

  for (let f = 0; f < faces.length; f++) {
    const face = faces[f];
    const verts = face.verts;
    const n = verts.length;
    if (n < 3) continue;

    const newVerts = [];
    for (let i = 0; i < n; i++) {
      const curr = verts[i];
      const prev = verts[(i + n - 1) % n];
      const dCurr = curr.clone().sub(planePt).dot(planeNormal);
      const dPrev = prev.clone().sub(planePt).dot(planeNormal);
      const currIn = dCurr <= EPS;
      const prevIn = dPrev <= EPS;

      if (currIn) {
        if (!prevIn) {
          const t = dPrev / (dPrev - dCurr);
          const ip = prev.clone().lerp(curr, t);
          newVerts.push(ip);
          capPts.push(ip);
        }
        newVerts.push(curr);
        if (Math.abs(dCurr) <= EPS) capPts.push(curr);
      } else if (prevIn) {
        const t = dPrev / (dPrev - dCurr);
        const ip = prev.clone().lerp(curr, t);
        newVerts.push(ip);
        capPts.push(ip);
      }
    }
    if (newVerts.length >= 3) {
      outFaces.push({ verts: newVerts, tag: face.tag, neighbor: face.neighbor });
    }
  }

  if (outFaces.length === 0) return [];

  if (capPts.length >= 3) {
    const uniqueCap = [];
    for (let i = 0; i < capPts.length; i++) {
      let dup = false;
      for (let j = 0; j < uniqueCap.length; j++) {
        if (capPts[i].distanceToSquared(uniqueCap[j]) < 1e-9) { dup = true; break; }
      }
      if (!dup) uniqueCap.push(capPts[i].clone());
    }
    if (uniqueCap.length >= 3) {
      const center = new THREE.Vector3();
      uniqueCap.forEach(p => center.add(p));
      center.divideScalar(uniqueCap.length);

      const ref = Math.abs(planeNormal.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      const uAxis = new THREE.Vector3().crossVectors(ref, planeNormal).normalize();
      const vAxis = new THREE.Vector3().crossVectors(planeNormal, uAxis).normalize();

      uniqueCap.sort((a, b) => {
        const da = a.clone().sub(center);
        const db = b.clone().sub(center);
        return Math.atan2(da.dot(vAxis), da.dot(uAxis)) - Math.atan2(db.dot(vAxis), db.dot(uAxis));
      });
      outFaces.push({ verts: uniqueCap, tag: 'VORONOI', neighbor: neighborId });
    }
  }
  return outFaces;
}

function computeConvexPolyhedronVolume(faces) {
  if (faces.length < 4) return 0;
  const ref = new THREE.Vector3();
  let cnt = 0;
  faces.forEach(f => f.verts.forEach(v => { ref.add(v); cnt++; }));
  ref.divideScalar(cnt);

  let vol = 0;
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), e3 = new THREE.Vector3();
  for (let i = 0; i < faces.length; i++) {
    const v = faces[i].verts;
    for (let k = 1; k < v.length - 1; k++) {
      e1.subVectors(v[0], ref);
      e2.subVectors(v[k], ref);
      e3.subVectors(v[k + 1], ref);
      vol += Math.abs(e1.dot(e2.clone().cross(e3))) / 6.0;
    }
  }
  return vol;
}

function buildSolidVoronoiCSG(surfaceTriangles) {
  const rand = createSeededRandom(20260422);
  const seeds = [];

  function evalHeartContour(t) {
    const x = (16 * Math.pow(Math.sin(t), 3)) / 14.6;
    const y = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 14.6 + 0.14;
    return { x, y };
  }
  // 克制的局部左颊新月缺口厚度：两端顺滑收零，仅切出 ~6-9% 实体晶块（绝不臃肿破形！）
  function evalStripHalfWidth(u) {
    return 0.040 + 0.068 * Math.pow(Math.sin(u * Math.PI), 1.15);
  }

  // 14 颗实体 Voronoi 碎裂种子：严格限定于用户标定的绿区左外颊 (t ∈ [4.20, 5.00], 8:15 -> 9:55)
  // 左上红区圆冠 (t > 5.02) 90%+ 完整保留，左下腹收尖与底尖 (t < 4.20) 100% 完整保留！
  const steps = 7;
  for (let i = 0; i < steps; i++) {
    const u = i / (steps - 1);
    const t = 4.20 + u * (5.00 - 4.20);
    const pt = evalHeartContour(t);
    const ptNext = evalHeartContour(t + 0.01);
    const tx = ptNext.x - pt.x, ty = ptNext.y - pt.y;
    const tLen = Math.hypot(tx, ty) || 1;
    let nx = -ty / tLen, ny = tx / tLen;
    if (nx * (-pt.x) + ny * (0.08 - pt.y) < 0) { nx = -nx; ny = -ny; }

    const hw = evalStripHalfWidth(u);
    const zSpan = (0.09 + 0.11 * Math.sin(u * Math.PI)) * (0.85 + rand() * 0.25);

    [-1, 1].forEach((zSign) => {
      const inward = hw * (0.38 + (rand() - 0.5) * 0.24);
      seeds.push({
        id: seeds.length,
        pos: new THREE.Vector3(
          pt.x + nx * inward + (rand() - 0.5) * 0.020,
          pt.y + ny * inward + (rand() - 0.5) * 0.020,
          zSign * zSpan * (0.72 + rand() * 0.35)
        ),
        fractured: true,
        u,
        // 实体碎块顺着尖角弯月风道斜向上左剥离（与 C++17 尖角羽流浑然一体！）
        outDir: new THREE.Vector3(-0.58 - (1.0 - u) * 0.16, 0.78 + u * 0.14, zSign * 0.18).normalize()
      });
    });
  }

  // 完整体守护墙：严密守护绿区内壁 + 左上红区头部圆冠 (t=5.06..6.05) + 左下收尖边缘 (t=3.48..4.12)！
  for (let i = 0; i < 9; i++) {
    const u = i / 8;
    const t = 4.14 + u * (5.06 - 4.14);
    const pt = evalHeartContour(t);
    const ptNext = evalHeartContour(t + 0.01);
    const tx = ptNext.x - pt.x, ty = ptNext.y - pt.y;
    const tLen = Math.hypot(tx, ty) || 1;
    let nx = -ty / tLen, ny = tx / tLen;
    if (nx * (-pt.x) + ny * (0.08 - pt.y) < 0) { nx = -nx; ny = -ny; }
    const inward = evalStripHalfWidth(u) * 2.15 + 0.035;
    [-0.14, 0.14].forEach((gz) => {
      seeds.push({ id: seeds.length, pos: new THREE.Vector3(pt.x + nx * inward, pt.y + ny * inward, gz), fractured: false });
    });
  }
  // 紧贴左上红区头部 & 左下边缘的外部守护种子（确保 90%+ 头部圆冠与下腹收尖绝对完整无啃蚀！）
  [3.52, 3.74, 3.94, 4.08, 5.10, 5.26, 5.44, 5.66, 5.92].forEach((tGuard) => {
    const pt = evalHeartContour(tGuard);
    const ptNext = evalHeartContour(tGuard + 0.01);
    const tx = ptNext.x - pt.x, ty = ptNext.y - pt.y;
    const tLen = Math.hypot(tx, ty) || 1;
    let nx = -ty / tLen, ny = tx / tLen;
    if (nx * (-pt.x) + ny * (0.08 - pt.y) < 0) { nx = -nx; ny = -ny; }
    seeds.push({ id: seeds.length, pos: new THREE.Vector3(pt.x + nx * 0.055, pt.y + ny * 0.055,  0.08), fractured: false });
    seeds.push({ id: seeds.length, pos: new THREE.Vector3(pt.x + nx * 0.055, pt.y + ny * 0.055, -0.08), fractured: false });
  });

  // 13 颗核心与底部单尖守护种子
  const coreGuards = [
    [ 0.00, -0.96,  0.00], [-0.14, -0.72,  0.00], [ 0.14, -0.72,  0.00],
    [-0.18,  0.58,  0.00], [-0.16,  0.08,  0.00], [-0.20, -0.36,  0.00],
    [ 0.00,  0.26,  0.24], [ 0.00,  0.26, -0.24],
    [ 0.30,  0.58,  0.00], [ 0.32,  0.08,  0.00], [ 0.28, -0.38,  0.00],
    [ 0.72,  0.46,  0.00], [ 0.72, -0.02,  0.00]
  ];
  coreGuards.forEach(([x, y, z]) => {
    seeds.push({ id: seeds.length, pos: new THREE.Vector3(x, y, z), fractured: false });
  });

  const origin = new THREE.Vector3(0, 0.08, 0);
  const intactOuterTris = [];
  const intactWallTris = [];
  const chunkBuckets = new Map();
  let totalVolume = 0, intactVolume = 0;

  for (let t = 0; t < surfaceTriangles.length; t++) {
    const [a, b, c] = surfaceTriangles[t];
    const tetCenter = new THREE.Vector3().add(origin).add(a).add(b).add(c).multiplyScalar(0.25);
    const tetRadius = Math.max(
      origin.distanceTo(tetCenter), a.distanceTo(tetCenter),
      b.distanceTo(tetCenter), c.distanceTo(tetCenter)
    );
    const baseTetFaces = [
      { verts: [a.clone(), b.clone(), c.clone()], tag: 'OUTER', neighbor: -1 },
      { verts: [origin.clone(), b.clone(), a.clone()], tag: 'INTERNAL', neighbor: -1 },
      { verts: [origin.clone(), c.clone(), b.clone()], tag: 'INTERNAL', neighbor: -1 },
      { verts: [origin.clone(), a.clone(), c.clone()], tag: 'INTERNAL', neighbor: -1 }
    ];

    const minX = Math.min(origin.x, a.x, b.x, c.x);
    const maxY = Math.max(origin.y, a.y, b.y, c.y);
    if (minX > -0.18 || maxY < -0.84) {
      intactOuterTris.push([a.clone(), b.clone(), c.clone()]);
      const vTet = computeConvexPolyhedronVolume(baseTetFaces);
      totalVolume += vTet;
      intactVolume += vTet;
      continue;
    }

    let minSeedDist = Infinity;
    for (let s = 0; s < seeds.length; s++) {
      const d = seeds[s].pos.distanceTo(tetCenter);
      if (d < minSeedDist) minSeedDist = d;
    }

    for (let s = 0; s < seeds.length; s++) {
      const seedA = seeds[s];
      if (seedA.pos.distanceTo(tetCenter) > minSeedDist + tetRadius * 2.05) continue;

      let poly = baseTetFaces;
      for (let j = 0; j < seeds.length; j++) {
        if (j === s) continue;
        const seedB = seeds[j];
        const mid = new THREE.Vector3().addVectors(seedA.pos, seedB.pos).multiplyScalar(0.5);
        const normal = new THREE.Vector3().subVectors(seedB.pos, seedA.pos).normalize();

        let allIn = true, allOut = true;
        for (let fi = 0; fi < poly.length; fi++) {
          const vs = poly[fi].verts;
          for (let vi = 0; vi < vs.length; vi++) {
            const d = vs[vi].clone().sub(mid).dot(normal);
            if (d > 1e-5) allIn = false;
            if (d <= 1e-5) allOut = false;
          }
        }
        if (allIn) continue;
        if (allOut) { poly = []; break; }

        poly = clipConvexPolyhedronByPlane(poly, mid, normal, j);
        if (poly.length < 4) { poly = []; break; }
      }

      if (poly.length < 4) continue;
      const vCell = computeConvexPolyhedronVolume(poly);
      if (vCell < 1e-7) continue;
      totalVolume += vCell;

      if (!seedA.fractured) {
        intactVolume += vCell;
        for (let fi = 0; fi < poly.length; fi++) {
          const f = poly[fi];
          if (f.tag === 'OUTER') {
            for (let k = 1; k < f.verts.length - 1; k++) {
              intactOuterTris.push([f.verts[0].clone(), f.verts[k].clone(), f.verts[k + 1].clone()]);
            }
          } else if (f.tag === 'VORONOI' && f.neighbor >= 0 && seeds[f.neighbor].fractured) {
            for (let k = 1; k < f.verts.length - 1; k++) {
              intactWallTris.push([f.verts[0].clone(), f.verts[k].clone(), f.verts[k + 1].clone()]);
            }
          }
        }
      } else {
        if (!chunkBuckets.has(s)) chunkBuckets.set(s, { seed: seedA, outerTris: [], wallTris: [] });
        const bucket = chunkBuckets.get(s);
        for (let fi = 0; fi < poly.length; fi++) {
          const f = poly[fi];
          if (f.tag === 'OUTER') {
            for (let k = 1; k < f.verts.length - 1; k++) {
              bucket.outerTris.push([f.verts[0].clone(), f.verts[k].clone(), f.verts[k + 1].clone()]);
            }
          } else if (f.tag === 'VORONOI') {
            for (let k = 1; k < f.verts.length - 1; k++) {
              bucket.wallTris.push([f.verts[0].clone(), f.verts[k].clone(), f.verts[k + 1].clone()]);
            }
          }
        }
      }
    }
  }

  const detachedChunks = [];
  chunkBuckets.forEach((bucket) => {
    const allTris = bucket.outerTris.concat(bucket.wallTris);
    if (allTris.length < 4) return;
    const centroid = new THREE.Vector3();
    allTris.forEach(tr => centroid.add(tr[0]).add(tr[1]).add(tr[2]));
    centroid.divideScalar(allTris.length * 3);

    const localOuter = bucket.outerTris.map(tr => [tr[0].clone().sub(centroid), tr[1].clone().sub(centroid), tr[2].clone().sub(centroid)]);
    const localWalls = bucket.wallTris.map(tr => [tr[0].clone().sub(centroid), tr[1].clone().sub(centroid), tr[2].clone().sub(centroid)]);

    const u = bucket.seed.u !== undefined ? bucket.seed.u : 0.5;
    const outDir = bucket.seed.outDir ? bucket.seed.outDir.clone() : new THREE.Vector3(-0.9, 0.3, 0);
    const driftDir = new THREE.Vector3(
      outDir.x * 0.85 - (1.0 - u) * 0.10 + (rand() - 0.5) * 0.14,
      outDir.y * 0.95 + u * 0.22 + rand() * 0.14,
      outDir.z * 0.70 + (rand() - 0.5) * 0.18
    ).normalize();

    detachedChunks.push({
      centroid,
      outerGeo: buildFlatBarycentricGeo(localOuter),
      wallGeo: buildFlatBarycentricGeo(localWalls),
      baseScale: 0.78 + rand() * 0.14,
      driftDir,
      driftDist: 0.050 + Math.pow(rand(), 1.15) * (0.13 + u * 0.09),
      rotAxis: new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(),
      rotAngle: (0.16 + rand() * 0.42) * (rand() > 0.5 ? 1 : -1),
      phase: rand() * Math.PI * 2,
      speed: 0.55 + rand() * 0.65,
      bobAmp: 0.022 + rand() * 0.020,
      swayAmp: 0.012 + rand() * 0.014
    });
  });

  return {
    intactOuterGeo: buildFlatBarycentricGeo(intactOuterTris),
    intactWallGeo: buildFlatBarycentricGeo(intactWallTris),
    intactPct: totalVolume > 1e-6 ? (intactVolume / totalVolume) * 100 : 90.7,
    detachedChunks
  };
}

function createSolidCrystalChipGeo(radius, rand) {
  const baseGeo = new THREE.OctahedronGeometry(radius, 0);
  const posAttr = baseGeo.attributes.position;
  const sx = 0.62 + rand() * 0.55;
  const sy = 0.85 + rand() * 0.95;
  const sz = 0.42 + rand() * 0.45;
  const tris = [];
  for (let i = 0; i < posAttr.count; i += 3) {
    tris.push([
      new THREE.Vector3(posAttr.getX(i) * sx, posAttr.getY(i) * sy, posAttr.getZ(i) * sz),
      new THREE.Vector3(posAttr.getX(i + 1) * sx, posAttr.getY(i + 1) * sy, posAttr.getZ(i + 1) * sz),
      new THREE.Vector3(posAttr.getX(i + 2) * sx, posAttr.getY(i + 2) * sy, posAttr.getZ(i + 2) * sz)
    ]);
  }
  baseGeo.dispose();
  return buildFlatBarycentricGeo(tris);
}

/**
 * ============================================================================
 * 3. 高清程序化贴图工厂（纯净宣纸底纹 + 4 类严格排序星环 + 飘散雾气云团）
 * ============================================================================
 */

/**
 * 3.1 2048x2048 宣纸底纹 + 右上角细坐标网格 + 极淡大号底纹（纯净无多余圆环与墨点）
 */
function buildCleanPaperTexture() {
  const size = 2048;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const rand = createSeededRandom(202605);

  const bg = ctx.createRadialGradient(size * 0.52, size * 0.46, 120, size * 0.5, size * 0.5, size * 0.78);
  bg.addColorStop(0, '#f8f6fd');
  bg.addColorStop(0.60, '#f1edf9');
  bg.addColorStop(1, '#e8e2f3');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // 细腻宣纸纤维
  ctx.lineWidth = 1;
  for (let i = 0; i < 2000; i++) {
    const x = rand() * size, y = rand() * size;
    const len = 12 + rand() * 48, ang = rand() * Math.PI * 2;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(132, 118, 166, 0.036)' : 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  // 右上角极细编辑部坐标纸网格（复刻原片 245 天背后细格）
  ctx.save();
  const gridGrad = ctx.createRadialGradient(size * 0.76, size * 0.26, 30, size * 0.76, size * 0.26, size * 0.26);
  gridGrad.addColorStop(0, 'rgba(116, 98, 162, 0.18)');
  gridGrad.addColorStop(1, 'rgba(116, 98, 162, 0.0)');
  ctx.strokeStyle = gridGrad;
  ctx.lineWidth = 1.0;
  for (let x = size * 0.50; x <= size * 0.98; x += 34) {
    ctx.beginPath(); ctx.moveTo(x, size * 0.04); ctx.lineTo(x, size * 0.52); ctx.stroke();
  }
  for (let y = size * 0.04; y <= size * 0.52; y += 34) {
    ctx.beginPath(); ctx.moveTo(size * 0.50, y); ctx.lineTo(size * 0.98, y); ctx.stroke();
  }
  ctx.restore();

  // 顶部与右侧隐约大号朱雀仿宋与铜版星图底纹
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(112, 94, 152, 0.042)';
  ctx.font = '400 300px ' + S7_ZH_FONT;
  ctx.fillText('星', size * 0.42, size * 0.26);
  ctx.fillText('穹', size * 0.76, size * 0.35);
  ctx.font = '400 128px ' + S7_EN_ENGRAVED;
  ctx.fillStyle = 'rgba(112, 94, 152, 0.030)';
  ctx.fillText('TABULA', size * 0.66, size * 0.72);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 8;
  return tex;
}

/**
 * 3.2 精确核对原视频的 4 类同心星盘环贴图 (2048x2048)
 *     variant 0: 第 1 层 · 最内层紧贴水晶心 360 分度精密白线罗盘环
 *     variant 1: 第 2 层 · 紧贴内环的平面环带法文镌刻环 (LA · AME · SOUL GEM · N'AME ·)
 *     variant 2: 第 4 层 · 夹在双粉紫光环之间的精密白紫罗马数字星盘环
 *     variant 3: 第 6 层 · 最外层大尺幅宣纸淡紫灰经纬刻度与节气星环
 */
function buildOrderedRingTexture(variant) {
  const size = 2048;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2, cy = size / 2;
  ctx.clearRect(0, 0, size, size);

  function drawArcCenteredText(str, radius, centerAng, fontSpec, color, extraGapPx, haloColor) {
    const chars = Array.from(str);
    if (!chars.length) return;
    ctx.save();
    ctx.font = fontSpec;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const gap = extraGapPx || 0;
    const widths = chars.map((ch) => ctx.measureText(ch).width + gap);
    const totalPx = widths.reduce((a, b) => a + b, 0) - gap;
    let curAng = centerAng - (totalPx * 0.5) / radius;
    for (let i = 0; i < chars.length; i++) {
      const chAngCenter = curAng + ((widths[i] - gap) * 0.5) / radius;
      ctx.save();
      ctx.translate(cx + Math.cos(chAngCenter) * radius, cy + Math.sin(chAngCenter) * radius);
      ctx.rotate(chAngCenter + Math.PI / 2);
      if (haloColor) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = haloColor;
        ctx.strokeText(chars[i], 0, 0);
      }
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
      curAng += widths[i] / radius;
    }
    ctx.restore();
  }

  if (variant === 0) {
    // ① 最内层：紧贴水晶心的 360 分度精密白线罗盘环
    const rOut = 965, rMid = 875, rIn = 810;
    ctx.strokeStyle = 'rgba(255, 252, 255, 0.96)';
    ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.arc(cx, cy, rOut, 0, Math.PI * 2); ctx.stroke();

    ctx.strokeStyle = 'rgba(240, 228, 255, 0.76)';
    ctx.lineWidth = 1.6;
    [rOut - 14, rMid, rIn].forEach((r) => {
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    });

    ctx.save();
    ctx.setLineDash([5, 10]);
    ctx.strokeStyle = 'rgba(224, 206, 255, 0.55)';
    ctx.beginPath(); ctx.arc(cx, cy, rIn - 28, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    for (let i = 0; i < 360; i++) {
      const a = (i / 360) * Math.PI * 2;
      const is30 = i % 30 === 0;
      const is10 = i % 10 === 0;
      const is5 = i % 5 === 0;
      const len = is30 ? 74 : (is10 ? 46 : (is5 ? 26 : 14));
      ctx.strokeStyle = is30 ? 'rgba(255, 255, 255, 0.98)' : (is10 ? 'rgba(244, 232, 255, 0.80)' : 'rgba(220, 204, 252, 0.44)');
      ctx.lineWidth = is30 ? 2.6 : (is10 ? 1.6 : 1.0);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (rOut - 14 - len), cy + Math.sin(a) * (rOut - 14 - len));
      ctx.lineTo(cx + Math.cos(a) * (rOut - 14), cy + Math.sin(a) * (rOut - 14));
      ctx.stroke();

      if (is30) {
        ctx.save();
        ctx.translate(cx + Math.cos(a) * (rIn + 24), cy + Math.sin(a) * (rIn + 24));
        ctx.rotate(a);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(11, 0); ctx.lineTo(0, 4.2); ctx.lineTo(-11, 0); ctx.lineTo(0, -4.2);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
  } else if (variant === 1) {
    // ② 第 2 层（表世界专属）：纯正西洋拉丁星盘镌刻环 (Cinzel 碑铭体)
    const rText = 918;
    ctx.strokeStyle = 'rgba(246, 234, 255, 0.52)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(cx, cy, rText + 38, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, rText - 38, 0, Math.PI * 2); ctx.stroke();

    const str = "TABULA STELLARUM  ◆  ORBIS ZODIACI  ◆  ASTRA INCLINANT  ◆  À L'ENDROIT  ◆  ";
    const chars = Array.from(str);
    ctx.fillStyle = 'rgba(255, 252, 255, 0.96)';
    ctx.font = '400 30px ' + S7_EN_ENGRAVED;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const step = (Math.PI * 2) / chars.length;
    chars.forEach((ch, idx) => {
      const a = idx * step - Math.PI / 2;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * rText, cy + Math.sin(a) * rText);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });
  } else if (variant === 2) {
    // ④ 第 4 层（表世界专属）：西洋罗马数字十二宫 + 古典星盘度数 + Esoteric 黄道符环
    const rA = 965, rB = 895, rC = 842;
    ctx.strokeStyle = 'rgba(248, 240, 255, 0.84)';
    ctx.lineWidth = 2.3;
    ctx.beginPath(); ctx.arc(cx, cy, rA, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, rB, 0, Math.PI * 2); ctx.stroke();

    ctx.save();
    ctx.setLineDash([7, 13]);
    ctx.strokeStyle = 'rgba(226, 208, 255, 0.58)';
    ctx.beginPath(); ctx.arc(cx, cy, rC, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 250, 255, 0.90)';
    ctx.lineWidth = 3.2;
    for (let k = 0; k < 4; k++) {
      const a0 = k * (Math.PI / 2) + 0.25;
      ctx.beginPath(); ctx.arc(cx, cy, rA + 10, a0, a0 + 0.65); ctx.stroke();
    }

    const romans = ['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
    const zKeys = ['sign-aries','sign-taurus','sign-gemini','sign-cancer','sign-leo','sign-virgo','sign-libra','sign-scorpio','sign-sagittarius','sign-capricorn','sign-aquarius','sign-pisces'];
    for (let i = 0; i < 180; i++) {
      const a = (i / 180) * Math.PI * 2 - Math.PI / 2;
      const is15 = i % 15 === 0;
      const is5 = i % 5 === 0;
      ctx.strokeStyle = is15 ? 'rgba(255,255,255,0.95)' : 'rgba(235,222,255,0.48)';
      ctx.lineWidth = is15 ? 2.2 : 1.1;
      const len = is15 ? 18 : (is5 ? 12 : 7);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (rA - len), cy + Math.sin(a) * (rA - len));
      ctx.lineTo(cx + Math.cos(a) * rA, cy + Math.sin(a) * rA);
      ctx.stroke();

      if (is15) {
        const idx = (i / 15) | 0;
        ctx.save();
        ctx.translate(cx + Math.cos(a) * 920, cy + Math.sin(a) * 920);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = 'rgba(255, 252, 255, 0.94)';
        ctx.font = '500 24px ' + S7_EN_ENGRAVED;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(romans[idx], 0, 0);
        ctx.restore();
      } else if (i % 15 === 7) {
        const idx = Math.floor(i / 15) % 12;
        const ico = S7_ESOTERIC_PATHS[zKeys[idx]];
        ctx.save();
        ctx.translate(cx + Math.cos(a) * 920, cy + Math.sin(a) * 920);
        ctx.rotate(a + Math.PI / 2);
        if (ico && ico.d && typeof Path2D !== 'undefined') {
          ctx.fillStyle = 'rgba(236, 222, 255, 0.80)';
          ctx.scale(1.02, 1.02);
          ctx.translate(-12, -12);
          ctx.fill(new Path2D(ico.d));
        } else {
          ctx.fillStyle = 'rgba(232, 218, 255, 0.68)';
          ctx.font = '400 18px ' + S7_EN_SC;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${i * 2}°`, 0, 0);
        }
        ctx.restore();
      }
    }
  } else {
    // ⑥ 第 6 层（R1 重构 · 三子轨分室弧排西洋黄道星历环：度数断口让字 / 十二宫弧排居中零压线 / 10°旬度微轨）
    const rOuterRim = 982;
    const rDegMid   = 958;
    const rDegBot   = 934;
    const rSignMid  = 898;
    const rSignBot  = 862;
    const rDecanIn  = 836;
    const rDash     = 812;

    // 1) 同心分界框线（外度数框线 / 宫室中隔线 / 旬度内线 / 内虚线地平轨）
    ctx.strokeStyle = 'rgba(84, 66, 128, 0.34)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(cx, cy, rOuterRim, 0, Math.PI * 2); ctx.stroke();

    ctx.strokeStyle = 'rgba(88, 70, 132, 0.28)';
    ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.arc(cx, cy, rDegBot, 0, Math.PI * 2); ctx.stroke();

    ctx.strokeStyle = 'rgba(94, 76, 138, 0.26)';
    ctx.lineWidth = 1.25;
    ctx.beginPath(); ctx.arc(cx, cy, rSignBot, 0, Math.PI * 2); ctx.stroke();

    ctx.save();
    ctx.setLineDash([6, 11]);
    ctx.strokeStyle = 'rgba(102, 84, 146, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(cx, cy, rDash, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    // 2) 外子轨 rDegMid=958 断口基线：在每 30° 边界度数前后让出 ±0.052 rad 净空，确保数字绝不被环线穿透
    ctx.strokeStyle = 'rgba(94, 76, 138, 0.20)';
    ctx.lineWidth = 1.0;
    for (let k = 0; k < 12; k++) {
      const a0 = (k / 12) * Math.PI * 2 - Math.PI / 2;
      const a1 = ((k + 1) / 12) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.arc(cx, cy, rDegMid, a0 + 0.052, a1 - 0.052);
      ctx.stroke();
    }

    // 3) 内子轨 10° 旬度 (Decan, 36格) 与 2.5° 精密细分刻度 (144格)，严格止步于 rSignBot=862 绝不侵占中轨文字
    for (let i = 0; i < 144; i++) {
      const a = (i / 144) * Math.PI * 2 - Math.PI / 2;
      if (i % 12 === 0) continue; // 整 30° 宫界线单独在下方绘制
      const isDecan = i % 4 === 0;
      ctx.strokeStyle = isDecan ? 'rgba(84, 66, 128, 0.36)' : 'rgba(98, 80, 142, 0.16)';
      ctx.lineWidth = isDecan ? 1.35 : 0.9;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (isDecan ? rDecanIn : rSignBot - 13), cy + Math.sin(a) * (isDecan ? rDecanIn : rSignBot - 13));
      ctx.lineTo(cx + Math.cos(a) * rSignBot, cy + Math.sin(a) * rSignBot);
      ctx.stroke();
    }

    // 4) 十二宫边界经度度数 (0°–330° 位于边界 aBound) & 居中弧排十二宫名 (strictly at k*30°+15°)
    const signs = [
      'ARIES', 'TAURUS', 'GEMINI', 'CANCER', 'LEO', 'VIRGO',
      'LIBRA', 'SCORPIO', 'SAGITTARIUS', 'CAPRICORNUS', 'AQUARIUS', 'PISCES'
    ];
    for (let k = 0; k < 12; k++) {
      const aBound = (k / 12) * Math.PI * 2 - Math.PI / 2;
      const aMid   = ((k + 0.5) / 12) * Math.PI * 2 - Math.PI / 2;

      // 宫界分割墙：仅画至 rDegBot=934（外子轨止步让出度数文字），并在外缘点缀小针尖短标
      ctx.strokeStyle = 'rgba(78, 60, 122, 0.34)';
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(aBound) * rDash, cy + Math.sin(aBound) * rDash);
      ctx.lineTo(cx + Math.cos(aBound) * rDegBot, cy + Math.sin(aBound) * rDegBot);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(aBound) * (rOuterRim - 8), cy + Math.sin(aBound) * (rOuterRim - 8));
      ctx.lineTo(cx + Math.cos(aBound) * rOuterRim, cy + Math.sin(aBound) * rOuterRim);
      ctx.stroke();

      // 宫界星点锚节（仅置于分隔线与 rSignBot=862 交点，不压文字）
      const jx = cx + Math.cos(aBound) * rSignBot;
      const jy = cy + Math.sin(aBound) * rSignBot;
      ctx.fillStyle = 'rgba(248, 245, 255, 0.94)';
      ctx.strokeStyle = 'rgba(62, 46, 102, 0.58)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(jx, jy, 3.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      // 境界度数刻度值（0°, 30°, ... 150°, 180°, ... 330°）严格置于断口净空处（使用原生 500 字重，避免 faux-bold 糊字）
      ctx.save();
      ctx.translate(cx + Math.cos(aBound) * rDegMid, cy + Math.sin(aBound) * rDegMid);
      ctx.rotate(aBound + Math.PI / 2);
      ctx.font = '500 17px ' + S7_EN_SC;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(250, 247, 255, 0.72)';
      ctx.strokeText((k * 30) + '°', 0, 0);
      ctx.fillStyle = 'rgba(42, 28, 78, 0.90)';
      ctx.fillText((k * 30) + '°', 0, 0);
      ctx.restore();

      // 十二宫名：沿圆弧居中排布在两个宫界墙之间（VIRGO 正居 150°–180° 正中 165°，四周宽裕留白）
      const signName = signs[k];
      const gapPx = signName.length >= 10 ? 2.4 : 4.2;
      drawArcCenteredText(
        signName,
        rSignMid,
        aMid,
        '400 22px ' + S7_EN_ENGRAVED,
        'rgba(34, 22, 66, 0.92)',
        gapPx,
        'rgba(250, 247, 255, 0.72)'
      );
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 8;
  return tex;
}

/**
 * 3.3 柔和飘散云雾贴图（用于 3D 裂谷边缘缓慢飘散的烟紫/淡紫雾气层）
 */
function buildMistPuffTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);

  const lobes = [
    [0.50, 0.50, 0.46, 0.42],
    [0.36, 0.46, 0.34, 0.28],
    [0.64, 0.53, 0.34, 0.26],
    [0.48, 0.37, 0.30, 0.24],
    [0.53, 0.62, 0.30, 0.22]
  ];
  lobes.forEach(([lx, ly, lr, alpha]) => {
    const g = ctx.createRadialGradient(lx * s, ly * s, 2, lx * s, ly * s, lr * s);
    g.addColorStop(0.0, `rgba(255, 255, 255, ${alpha})`);
    g.addColorStop(0.5, `rgba(235, 224, 255, ${alpha * 0.45})`);
    g.addColorStop(1.0, 'rgba(220, 206, 248, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
  return new THREE.CanvasTexture(c);
}

/**
 * 3.4 裂谷深处「幽灵线框倒影卡」贴图
 */
function buildGhostCardTexture(idx) {
  const w = 256, h = 384;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, 'rgba(182, 140, 245, 0.14)');
  g.addColorStop(0.5, 'rgba(92, 56, 152, 0.05)');
  g.addColorStop(1, 'rgba(218, 178, 255, 0.12)');
  ctx.fillStyle = g;
  ctx.fillRect(10, 10, w - 20, h - 20);

  ctx.strokeStyle = 'rgba(232, 212, 255, 0.60)';
  ctx.lineWidth = 2.0;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.strokeStyle = 'rgba(202, 168, 248, 0.30)';
  ctx.lineWidth = 1.0;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  const cx = w / 2, cy = h * 0.47, r = 64;
  ctx.strokeStyle = 'rgba(235, 216, 255, 0.42)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.56, 0, Math.PI * 2); ctx.stroke();

  ctx.beginPath();
  if (idx % 2 === 0) {
    ctx.moveTo(cx, cy - r * 0.85); ctx.lineTo(cx + r * 0.52, cy);
    ctx.lineTo(cx, cy + r * 0.85); ctx.lineTo(cx - r * 0.52, cy); ctx.closePath();
  } else {
    ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r);
    ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy);
  }
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

/**
 * 3.5 水晶 6 点钟方向「尘 冕 / Reverie · 23.89614」微标
 */
function buildDustCrownLabelTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 160);

  const lgL = ctx.createLinearGradient(56, 0, 185, 0);
  lgL.addColorStop(0, 'rgba(255,255,255,0)');
  lgL.addColorStop(1, 'rgba(244,230,255,0.75)');
  ctx.strokeStyle = lgL;
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(56, 62); ctx.lineTo(185, 62); ctx.stroke();

  const lgR = ctx.createLinearGradient(327, 0, 456, 0);
  lgR.addColorStop(0, 'rgba(244,230,255,0.75)');
  lgR.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.strokeStyle = lgR;
  ctx.beginPath(); ctx.moveTo(327, 62); ctx.lineTo(456, 62); ctx.stroke();

  ctx.fillStyle = 'rgba(255, 252, 255, 0.96)';
  ctx.font = '400 38px ' + S7_ZH_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('星  核', 256, 60);

  ctx.fillStyle = 'rgba(232, 214, 255, 0.84)';
  ctx.font = 'italic 400 21px ' + S7_EN_SERIF;
  ctx.fillText('Orbis Caelestis · α CMa', 256, 112);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

// Stage 3 Card System Module (spliced cleanly into 3_v1_surface_cards.html on top of locked 2_v3_1v3.html)

/**
 * ============================================================================
 * 3B. 阶段 3 真资产：C++17 编译产出 glass_card_frame.glb 无损内嵌与原生 glTF 2.0 解析器
 * ============================================================================
 */

function parseCardGLBBytes(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const len = bytes.length;

  const dv = new DataView(bytes.buffer);
  const magic = dv.getUint32(0, true);
  const version = dv.getUint32(4, true);
  if (magic !== 0x46546c67 || version !== 2) {
    throw new Error('Invalid GLB header in embedded Stage 3 card asset');
  }

  const jsonLen = dv.getUint32(12, true);
  const jsonType = dv.getUint32(16, true);
  if (jsonType !== 0x4e4f534a) throw new Error('Missing GLB JSON chunk');
  const jsonBytes = bytes.subarray(20, 20 + jsonLen);
  const gltf = JSON.parse(new TextDecoder('utf-8').decode(jsonBytes));

  const binHeaderOff = 20 + jsonLen;
  const binType = dv.getUint32(binHeaderOff + 4, true);
  if (binType !== 0x004e4942) throw new Error('Missing GLB BIN chunk');
  const binStart = binHeaderOff + 8;

  const geos = {};
  let totalTris = 0;
  let totalVerts = 0;

  function readAccessor(accIdx) {
    const acc = gltf.accessors[accIdx];
    const bv = gltf.bufferViews[acc.bufferView];
    const off = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const numComp = acc.type === 'VEC3' ? 3 : (acc.type === 'VEC2' ? 2 : 1);
    const count = acc.count * numComp;
    if (acc.componentType === 5126) {
      return { arr: new Float32Array(bytes.buffer.slice(off, off + count * 4)), itemSize: numComp };
    } else if (acc.componentType === 5123) {
      return { arr: new Uint16Array(bytes.buffer.slice(off, off + count * 2)), itemSize: numComp };
    } else if (acc.componentType === 5125) {
      return { arr: new Uint32Array(bytes.buffer.slice(off, off + count * 4)), itemSize: numComp };
    }
    throw new Error('Unsupported GLB componentType: ' + acc.componentType);
  }

  for (let i = 0; i < gltf.nodes.length; i++) {
    const node = gltf.nodes[i];
    const mesh = gltf.meshes[node.mesh];
    const prim = mesh.primitives[0];
    const pos = readAccessor(prim.attributes.POSITION);
    const nor = readAccessor(prim.attributes.NORMAL);
    const uv  = readAccessor(prim.attributes.TEXCOORD_0);
    const idx = readAccessor(prim.indices);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos.arr, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor.arr, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv.arr, 2));
    geo.setIndex(new THREE.BufferAttribute(idx.arr, 1));
    geo.computeBoundingSphere();

    geos[node.name] = geo;
    totalVerts += pos.arr.length / 3;
    totalTris += idx.arr.length / 3;
  }

  return {
    GlassBevelBody: geos.GlassBevelBody,
    CardFrontFace: geos.CardFrontFace,
    CardBackFace: geos.CardBackFace,
    byteLength: len,
    totalVerts,
    totalTris
  };
}

/**
 * ============================================================================
 * 3C. 表世界卡片高精矢量贴图工厂（1:1 对齐 1080p 原视频排版与 10 枚塔罗杏仁窗线稿）
 * ============================================================================
 */

/**
 * 3C-1. 统一表/里双界卡面高精矢量排版贴图工厂（同构三区锚位，零冲突！）
 *       realm = 'surface' : Cinzel 罗马数字 + 塔罗大阿卡纳 + 西洋星宫中文名 + 拉丁斜体
 *       realm = 'inner'   : 朱雀仿宋 十二地支单字 + 十二星次·二十八宿 + 周易辟卦正名 + 阴阳消长
 */
function buildCardLayoutTexture(spec, isMini, realm) {
  const isInner = realm === 'inner';
  const w = 768, h = 1136;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255, 255, 255, 1.0)';
  ctx.fillStyle = 'rgba(255, 255, 255, 1.0)';

  function traceRoundRect(x, y, rw, rh, rad) {
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + rw - rad, y);
    ctx.quadraticCurveTo(x + rw, y, x + rw, y + rad);
    ctx.lineTo(x + rw, y + rh - rad);
    ctx.quadraticCurveTo(x + rw, y + rh, x + rw - rad, y + rh);
    ctx.lineTo(x + rad, y + rh);
    ctx.quadraticCurveTo(x, y + rh, x, y + rh - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  // 1) 双细圆角边框（完全保留已锁定的高级几何比例）
  ctx.lineWidth = isMini ? 3.2 : 2.5;
  ctx.globalAlpha = 0.88;
  traceRoundRect(22, 22, w - 44, h - 44, 52);
  ctx.stroke();

  ctx.lineWidth = isMini ? 1.8 : 1.5;
  ctx.globalAlpha = 0.56;
  traceRoundRect(38, 38, w - 76, h - 76, 40);
  ctx.stroke();

  // 2) 顶部居中编号（表：Cinzel 罗马数字；里：朱雀仿宋十二地支单字，体量完全等宽协调）
  const numY = h * 0.106;
  const topText = isInner ? spec.cnBranch : spec.numeral;
  ctx.globalAlpha = 0.96;
  ctx.font = isInner
    ? ('400 42px ' + S7_ZH_FONT)
    : ('500 38px ' + S7_EN_ENGRAVED);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(topText, w * 0.5, numY);

  const numW = Math.max(44, ctx.measureText(topText).width * 0.5 + 26);
  ctx.lineWidth = isMini ? 2.0 : 1.6;
  ctx.globalAlpha = 0.62;
  ctx.beginPath();
  ctx.moveTo(w * 0.11, numY);
  ctx.lineTo(w * 0.5 - numW, numY);
  ctx.moveTo(w * 0.5 + numW, numY);
  ctx.lineTo(w * 0.89, numY);
  ctx.stroke();

  // 3) 围绕尖椭圆杏仁窗的放射太阳芒线（与 GLSL mandorlaSDF 参数 100% 同步）
  const cx = w * 0.50;
  const cy = h * 0.465;
  const cxOff = 0.10817 * w;
  const Rc = 0.39317 * w;

  ctx.save();
  ctx.beginPath();
  ctx.rect(52, h * 0.145, w - 104, h * 0.635);
  ctx.clip();

  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  const aHalf = Math.acos((cxOff) / (Rc + 18));
  ctx.moveTo(cx, cy - Math.sqrt(Math.max(0, (Rc + 18) * (Rc + 18) - cxOff * cxOff)));
  ctx.arc(cx - cxOff, cy, Rc + 18, -aHalf, aHalf, false);
  ctx.arc(cx + cxOff, cy, Rc + 18, Math.PI - aHalf, Math.PI + aHalf, false);
  ctx.closePath();
  ctx.clip('evenodd');

  const rayCount = isInner ? 36 : 48;
  for (let i = 0; i < rayCount; i++) {
    const a = (i / rayCount) * Math.PI * 2;
    const isMaj = i % 2 === 0;
    const rLen = isMaj ? w * 0.62 : w * 0.47;
    ctx.lineWidth = isMaj ? 1.35 : 0.95;
    ctx.globalAlpha = isMaj ? 0.36 : 0.22;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (w * 0.20), cy + Math.sin(a) * (w * 0.20));
    ctx.lineTo(cx + Math.cos(a) * rLen, cy + Math.sin(a) * rLen);
    ctx.stroke();
  }
  ctx.restore();

  // 4) 底部三行铭文区（完全复刻原版三行黄金节奏，绝不拥挤冲突）
  const sepY = h * 0.784;
  ctx.lineWidth = 1.25;
  ctx.globalAlpha = 0.44;
  ctx.beginPath();
  ctx.moveTo(w * 0.14, sepY);
  ctx.lineTo(w * 0.86, sepY);
  ctx.stroke();

  if (isInner) {
    // 里世界：第 1 行 星次·星宿 | 第 2 行 周易辟卦正名 | 第 3 行 阴阳消长·地支宫
    ctx.globalAlpha = 0.82;
    ctx.font = '400 24px ' + S7_ZH_FONT;
    ctx.fillText(spec.cnStation + '  ·  ' + spec.cnXiu, w * 0.5, h * 0.822);

    ctx.globalAlpha = 0.99;
    const hexFs = spec.cnHexName.length >= 4 ? 50 : 54;
    ctx.font = '400 ' + hexFs + 'px ' + S7_ZH_FONT;
    ctx.fillText(spec.cnHexName, w * 0.5, h * 0.880);

    ctx.globalAlpha = 0.74;
    ctx.font = '400 22px ' + S7_ZH_FONT;
    ctx.fillText(spec.cnHexPhase, w * 0.5, h * 0.930);
  } else {
    // 表世界：第 1 行 Cinzel 塔罗原名 | 第 2 行 朱雀仿宋 塔罗·星宫 | 第 3 行 Cormorant 斜体拉丁星象
    ctx.globalAlpha = 0.84;
    ctx.font = '500 21px ' + S7_EN_ENGRAVED;
    ctx.fillText(spec.frenchTarot.split('').join(' '), w * 0.5, h * 0.822);

    ctx.globalAlpha = 0.99;
    const titleFs = spec.title.length >= 7 ? 42 : (spec.title.length >= 6 ? 46 : 50);
    ctx.font = '400 ' + titleFs + 'px ' + S7_ZH_FONT;
    ctx.fillText(spec.title, w * 0.5, h * 0.880);

    ctx.globalAlpha = 0.76;
    ctx.font = 'italic 400 24px ' + S7_EN_SERIF;
    ctx.fillText(spec.frenchSub, w * 0.5, h * 0.930);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 8;
  return tex;
}

/**
 * 3C-2. 绘制古典菱形端笔周易六爻卦画（Canvas2D 版，供里世界卡面杏仁窗下部使用）
 *       bits: [初爻(底), 二爻, 三爻, 四爻, 五爻, 上爻(顶)], 1=阳爻, 0=阴爻
 */
function drawCanvasHexagram(ctx, cx, cy, totalW, totalH, bits) {
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  const halfW = totalW * 0.5;
  const gapHalf = totalW * 0.11;
  const barH = Math.max(4.5, totalH * 0.082);
  const tip = barH * 0.72;

  function drawLozengeBar(x0, x1, y) {
    const h2 = barH * 0.5;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x0 + tip, y - h2);
    ctx.lineTo(x1 - tip, y - h2);
    ctx.lineTo(x1, y);
    ctx.lineTo(x1 - tip, y + h2);
    ctx.lineTo(x0 + tip, y + h2);
    ctx.closePath();
    ctx.fill();
  }

  // 下卦 (0,1,2) 与上卦 (3,4,5) 之间留出优雅微隙
  const offsets = [0.50, 0.32, 0.14, -0.14, -0.32, -0.50];
  for (let i = 0; i < 6; i++) {
    const y = cy + offsets[i] * totalH;
    const isYang = bits[i] === 1;
    ctx.globalAlpha = isYang ? 0.98 : 0.90;
    if (isYang) {
      drawLozengeBar(cx - halfW, cx + halfW, y);
    } else {
      drawLozengeBar(cx - halfW, cx - gapHalf, y);
      drawLozengeBar(cx + gapHalf, cx + halfW, y);
    }
  }
  ctx.restore();
}

/**
 * 3C-3. 绘制真实 GitHub d3-celestial 星官/星座连星图（正统古星图圆点连线法）
 */
function drawProjectedStarMap(ctx, starData, cx, cy, rx, ry, alpha, isChineseStyle) {
  if (!starData || !starData.lines) return;
  ctx.save();
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 连星细线（增强古星图连线锐度，确保在浅月白杏仁窗上纤毫毕现）
  ctx.globalAlpha = alpha * (isChineseStyle ? 0.94 : 0.48);
  ctx.lineWidth = isChineseStyle ? 3.2 : 1.65;
  for (let i = 0; i < starData.lines.length; i++) {
    const poly = starData.lines[i];
    if (poly.length < 2) continue;
    ctx.beginPath();
    for (let j = 0; j < poly.length; j++) {
      const px = cx + poly[j][0] * rx;
      const py = cy + poly[j][1] * ry;
      if (j === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // 星点（主星以空/实心同心星圈 + 十字星芒凸显星等）
  const stars = starData.stars || [];
  for (let i = 0; i < stars.length; i++) {
    const [nx, ny, deg] = stars[i];
    const px = cx + nx * rx;
    const py = cy + ny * ry;
    const isBright = deg >= 3 || i === 0;
    const r = isChineseStyle ? (isBright ? 7.2 : (deg >= 2 ? 5.6 : 4.4)) : (isBright ? 4.0 : 2.6);
    ctx.globalAlpha = alpha * (isBright ? 1.0 : 0.92);
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();

    if (isChineseStyle && isBright) {
      ctx.globalAlpha = alpha * 0.72;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.arc(px, py, r + 5.5, 0, Math.PI * 2);
      ctx.stroke();
      const sp = r + 13;
      ctx.beginPath();
      ctx.moveTo(px - sp, py); ctx.lineTo(px + sp, py);
      ctx.moveTo(px, py - sp); ctx.lineTo(px, py + sp);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * 3C-4. 绘制 Rosmaryn-Dev/esoteric-icons 矢量符徽（Canvas2D Path2D）
 */
function drawCanvasEsotericIcon(ctx, iconKey, cx, cy, size, alpha) {
  const ico = S7_ESOTERIC_PATHS[iconKey];
  if (!ico || !ico.d || typeof Path2D === 'undefined') return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#ffffff';
  ctx.translate(cx, cy);
  const sc = size / 24;
  ctx.scale(sc, sc);
  ctx.translate(-12, -12);
  ctx.fill(new Path2D(ico.d));
  ctx.restore();
}

/**
 * 3C-5. 里世界杏仁窗高精图腾工厂：「上观宋代《苏州石刻天文图》真二十八宿星官 · 下演周易六爻辟卦」
 */
function buildInnerCardEmblemHandle(spec) {
  const w = 512, h = 720;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  const cx = w * 0.5;

  // A) 极淡东方盖天星图经纬微圈（克制底纹，留白清雅）
  ctx.save();
  ctx.strokeStyle = '#ffffff';
  ctx.globalAlpha = 0.34;
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(cx, h * 0.355, 146, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([5, 8]);
  ctx.globalAlpha = 0.24;
  ctx.beginPath(); ctx.arc(cx, h * 0.355, 102, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  // 细十字北辰准线
  ctx.globalAlpha = 0.22;
  ctx.beginPath();
  ctx.moveTo(cx, h * 0.11); ctx.lineTo(cx, h * 0.59);
  ctx.moveTo(cx - 158, h * 0.355); ctx.lineTo(cx + 158, h * 0.355);
  ctx.stroke();
  ctx.restore();

  // B) 上部 62%：真实投影自 ofrohn/d3-celestial（《苏州石刻天文图》）的二十八宿星官连星图！
  drawProjectedStarMap(ctx, S7_CN_STARS[spec.id], cx, h * 0.355, 118, 118, 1.00, true);

  // C) 中部极细星弧分隔 + 菱形星标
  ctx.save();
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  const divY = h * 0.618;
  ctx.globalAlpha = 0.48;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - 134, divY); ctx.lineTo(cx - 16, divY);
  ctx.moveTo(cx + 16, divY); ctx.lineTo(cx + 134, divY);
  ctx.stroke();
  ctx.globalAlpha = 0.88;
  ctx.beginPath();
  ctx.moveTo(cx, divY - 7); ctx.lineTo(cx + 7, divY); ctx.lineTo(cx, divY + 7); ctx.lineTo(cx - 7, divY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // D) 下部 28%：严格十二辟卦菱形端笔六爻卦画
  drawCanvasHexagram(ctx, cx, h * 0.775, 168, 128, spec.cnHexBits);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 8;
  return { canvas: c, ctx, tex };
}

/**
 * 3C-6. 为卡片弹窗生成 100% 锐利实时内联 SVG（表：西洋星座+塔罗线稿+Esoteric符；里：真二十八宿+六爻卦画）
 */
function buildModalEmblemSvg(spec, isInner, customTarotSvg) {
  const t22 = (typeof window !== 'undefined' && window.SNC_TAROT_22_DATA) ? window.SNC_TAROT_22_DATA : {};
  if (!isInner) {
    const wData = S7_WEST_STARS[spec.id] || (t22.NEW_ARCANA_WEST_STARS && t22.NEW_ARCANA_WEST_STARS[spec.id]);
    const ico = S7_ESOTERIC_PATHS[spec.esotericIcon];
    let bgLayer = '<g opacity="0.28" stroke="currentColor" fill="currentColor" stroke-linecap="round">';
    bgLayer += '<circle cx="120" cy="166" r="88" fill="none" stroke-width="0.9" stroke-dasharray="3 5"/>';
    if (wData) {
      for (const poly of wData.lines) {
        if (poly.length < 2) continue;
        const pts = poly.map(([x, y]) => (120 + x * 78).toFixed(1) + ',' + (162 + y * 86).toFixed(1)).join(' ');
        bgLayer += '<polyline points="' + pts + '" fill="none" stroke-width="1.0"/>';
      }
      for (const [x, y, deg] of wData.stars) {
        bgLayer += '<circle cx="' + (120 + x * 78).toFixed(1) + '" cy="' + (162 + y * 86).toFixed(1) + '" r="' + (deg >= 2 ? 2.1 : 1.4) + '"/>';
      }
    }
    bgLayer += '</g>';

    // 提取塔罗主线稿内部路径叠加
    const rawSvg = customTarotSvg || GEMINI_VERIFIED_SVGS[spec.id] || (t22.NEW_ARCANA_SVGS && t22.NEW_ARCANA_SVGS[spec.id]) || '';
    const innerContent = rawSvg.replace(/^[\s\S]*?<svg[^>]*>/i, '').replace(/<\/svg>\s*$/i, '');
    const icoSvg = ico ? '<g transform="translate(108,292) scale(1.0)" fill="currentColor" opacity="0.92"><path d="' + ico.d + '"/></g>' : '';
    return '<svg class="tarot-stroke" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">'
      + bgLayer
      + '<g transform="translate(0,-10) scale(0.95) translate(6,8)">' + innerContent + '</g>'
      + icoSvg
      + '</svg>';
  } else {
    const cnData = S7_CN_STARS[spec.cnStarKey || spec.id] || S7_CN_STARS.III;
    let s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340">';
    s += '<g stroke="currentColor" fill="none" opacity="0.24">';
    s += '<circle cx="120" cy="122" r="74" stroke-width="0.9"/>';
    s += '<circle cx="120" cy="122" r="50" stroke-width="0.8" stroke-dasharray="3 5"/>';
    s += '<line x1="120" y1="36" x2="120" y2="202" stroke-width="0.7"/>';
    s += '<line x1="38" y1="122" x2="202" y2="122" stroke-width="0.7"/>';
    s += '</g>';
    if (cnData) {
      s += '<g stroke="currentColor" fill="currentColor" stroke-linecap="round" stroke-linejoin="round">';
      for (const poly of cnData.lines) {
        if (poly.length < 2) continue;
        const pts = poly.map(([x, y]) => (120 + x * 58).toFixed(1) + ',' + (122 + y * 58).toFixed(1)).join(' ');
        s += '<polyline points="' + pts + '" fill="none" stroke-width="1.85" opacity="0.90"/>';
      }
      for (let i = 0; i < cnData.stars.length; i++) {
        const [x, y, deg] = cnData.stars[i];
        const px = (120 + x * 58).toFixed(1), py = (122 + y * 58).toFixed(1);
        const bright = deg >= 3 || i === 0;
        const r = bright ? 3.8 : (deg >= 2 ? 2.9 : 2.2);
        s += '<circle cx="' + px + '" cy="' + py + '" r="' + r + '" opacity="0.98"/>';
        if (bright) s += '<circle cx="' + px + '" cy="' + py + '" r="' + (r + 3.0) + '" fill="none" stroke-width="1.15" opacity="0.65"/>';
      }
      s += '</g>';
    }
    // 分隔星弧
    s += '<g stroke="currentColor" fill="currentColor">';
    s += '<line x1="56" y1="212" x2="112" y2="212" stroke-width="0.9" opacity="0.46"/>';
    s += '<line x1="128" y1="212" x2="184" y2="212" stroke-width="0.9" opacity="0.46"/>';
    s += '<polygon points="120,208 124,212 120,216 116,212" opacity="0.88"/>';
    s += '</g>';
    // 六爻卦画 SVG
    s += buildMiniHexagramSvgInner(120, 268, 86, 66, spec.cnHexBits);
    s += '</svg>';
    return s;
  }
}

function buildMiniHexagramSvgInner(cx, cy, totalW, totalH, bits) {
  const halfW = totalW * 0.5, gapHalf = totalW * 0.11;
  const barH = Math.max(2.2, totalH * 0.088), tip = barH * 0.7;
  const offsets = [0.50, 0.32, 0.14, -0.14, -0.32, -0.50];
  function barPath(x0, x1, y) {
    const h2 = barH * 0.5;
    return 'M' + x0.toFixed(1) + ',' + y.toFixed(1)
      + ' L' + (x0 + tip).toFixed(1) + ',' + (y - h2).toFixed(1)
      + ' L' + (x1 - tip).toFixed(1) + ',' + (y - h2).toFixed(1)
      + ' L' + x1.toFixed(1) + ',' + y.toFixed(1)
      + ' L' + (x1 - tip).toFixed(1) + ',' + (y + h2).toFixed(1)
      + ' L' + (x0 + tip).toFixed(1) + ',' + (y + h2).toFixed(1) + ' Z';
  }
  let out = '<g fill="currentColor">';
  for (let i = 0; i < 6; i++) {
    const y = cy + offsets[i] * totalH;
    if (bits[i] === 1) {
      out += '<path d="' + barPath(cx - halfW, cx + halfW, y) + '" opacity="0.96"/>';
    } else {
      out += '<path d="' + barPath(cx - halfW, cx - gapHalf, y) + '" opacity="0.88"/>';
      out += '<path d="' + barPath(cx + gapHalf, cx + halfW, y) + '" opacity="0.88"/>';
    }
  }
  return out + '</g>';
}


/**
 * 10 枚原视频忠实塔罗杏仁窗几何线稿（+ 5 枚裂谷底层暗卡简约星纹）
 * 绘制于独立 512x720 Canvas，支持 window.AstralCardSlots.setCardSvg(cardId, svgStr) 随时无损热替换！
 */
function drawDefaultTarotEmblem(ctx, w, h, motif) {
  ctx.clearRect(0, 0, w, h);
  const cx = w * 0.5, cy = h * 0.5;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  function drawStar4(x, y, r, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.quadraticCurveTo(x, y, x, y + r);
    ctx.quadraticCurveTo(x, y, x - r, y);
    ctx.quadraticCurveTo(x, y, x, y - r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  if (motif === 'hermit') {
    // IX 书房 · L'ERMITE：几何六角提灯 + 中央发光菱晶 + 斜杖与星珠
    ctx.lineWidth = 2.6;
    // 提灯顶环
    ctx.beginPath();
    ctx.arc(cx, cy - 134, 14, 0, Math.PI * 2);
    ctx.stroke();
    // 提灯梯形顶盖 & 柱身 & 梯形底
    const pts = [
      [cx - 26, cy - 116], [cx + 26, cy - 116],
      [cx + 66, cy - 52],  [cx + 66, cy + 52],
      [cx + 34, cy + 106], [cx - 34, cy + 106],
      [cx - 66, cy + 52],  [cx - 66, cy - 52]
    ];
    ctx.beginPath();
    pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
    ctx.closePath();
    ctx.stroke();

    // 提灯内部棱线
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(cx - 66, cy - 52); ctx.lineTo(cx + 66, cy - 52);
    ctx.moveTo(cx - 66, cy + 52); ctx.lineTo(cx + 66, cy + 52);
    ctx.moveTo(cx - 26, cy - 116); ctx.lineTo(cx - 22, cy - 52); ctx.lineTo(cx - 22, cy + 52); ctx.lineTo(cx - 18, cy + 106);
    ctx.moveTo(cx + 26, cy - 116); ctx.lineTo(cx + 22, cy - 52); ctx.lineTo(cx + 22, cy + 52); ctx.lineTo(cx + 18, cy + 106);
    ctx.stroke();

    // 中央发光六角菱晶
    ctx.globalAlpha = 0.98;
    const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 62);
    glow.addColorStop(0, 'rgba(255,255,255,0.95)');
    glow.addColorStop(0.45, 'rgba(255,255,255,0.34)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, 62, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 30); ctx.lineTo(cx + 24, cy - 12); ctx.lineTo(cx + 24, cy + 12);
    ctx.lineTo(cx, cy + 30); ctx.lineTo(cx - 24, cy + 12); ctx.lineTo(cx - 24, cy - 12);
    ctx.closePath();
    ctx.fill();

    // 斜向细长隐者杖 + 顶端星珠
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(cx - 98, cy + 178);
    ctx.lineTo(cx + 96, cy - 178);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 98, cy - 182, 8.5, 0, Math.PI * 2);
    ctx.fill();

    drawStar4(cx - 88, cy - 14, 15, 0.92);
    drawStar4(cx + 80, cy + 72, 11, 0.78);
    drawStar4(cx - 48, cy - 128, 9, 0.65);
  } else if (motif === 'magician') {
    // I 工作室 · LE BATELEUR：无限符 ∞ + 垂直星芒法杖 + 桌案四元素
    ctx.lineWidth = 3.0;
    // 上方无限符 ∞
    const iy = cy - 130;
    ctx.beginPath();
    for (let t = 0; t <= 64; t++) {
      const a = (t / 64) * Math.PI * 2;
      const denom = 1 + Math.sin(a) * Math.sin(a);
      const x = cx + (58 * Math.cos(a)) / denom;
      const y = iy + (46 * Math.sin(a) * Math.cos(a)) / denom;
      if (t === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();

    // 垂直法杖与顶部光晕星
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 66);
    ctx.lineTo(cx, cy + 104);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy - 66, 9, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy + 104, 5, 0, Math.PI * 2); ctx.fill();
    drawStar4(cx, cy - 66, 22, 0.85);

    // 下方桌案基准线 + 四元素小符（星币圆、权杖十字、五角星、圣剑）
    const ty = cy + 128;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx - 122, ty); ctx.lineTo(cx + 122, ty);
    ctx.moveTo(cx - 94, ty + 14); ctx.lineTo(cx + 94, ty + 14);
    ctx.stroke();

    ctx.lineWidth = 2.2;
    // 1) 圆币
    ctx.beginPath(); ctx.arc(cx - 78, ty - 16, 13, 0, Math.PI * 2); ctx.stroke();
    // 2) 十字权杖
    ctx.beginPath();
    ctx.moveTo(cx - 32, ty - 30); ctx.lineTo(cx - 32, ty - 4);
    ctx.moveTo(cx - 42, ty - 20); ctx.lineTo(cx - 22, ty - 20);
    ctx.stroke();
    // 3) 五角星
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      const r = k % 2 === 0 ? 15 : 6.5;
      const sx = cx + 30 + Math.cos(a) * r, sy = ty - 16 + Math.sin(a) * r;
      if (k === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.closePath(); ctx.stroke();
    // 4) 细剑
    ctx.beginPath();
    ctx.moveTo(cx + 78, ty - 32); ctx.lineTo(cx + 78, ty - 4);
    ctx.moveTo(cx + 68, ty - 10); ctx.lineTo(cx + 88, ty - 10);
    ctx.stroke();
  } else if (motif === 'moon') {
    // XVIII 影厅 · LA LUNE：新月 + 双塔 + 水面涟漪
    ctx.lineWidth = 3.0;
    // 弯月
    ctx.beginPath();
    ctx.arc(cx + 6, cy - 68, 76, -Math.PI * 0.72, Math.PI * 0.62, false);
    ctx.arc(cx - 26, cy - 62, 58, Math.PI * 0.50, -Math.PI * 0.62, true);
    ctx.closePath();
    ctx.stroke();

    // 左右双塔
    ctx.lineWidth = 2.5;
    ctx.strokeRect(cx - 104, cy + 30, 34, 86);
    ctx.beginPath(); ctx.moveTo(cx - 108, cy + 30); ctx.lineTo(cx - 87, cy + 4); ctx.lineTo(cx - 66, cy + 30); ctx.stroke();
    ctx.strokeRect(cx + 70, cy + 30, 34, 86);
    ctx.beginPath(); ctx.moveTo(cx + 66, cy + 30); ctx.lineTo(cx + 87, cy + 4); ctx.lineTo(cx + 108, cy + 30); ctx.stroke();

    // 水面水平波纹与中路
    ctx.lineWidth = 1.9;
    ctx.globalAlpha = 0.78;
    for (let k = 0; k < 5; k++) {
      const y = cy + 122 + k * 16;
      const hw = 112 - k * 14;
      ctx.beginPath(); ctx.moveTo(cx - hw, y); ctx.lineTo(cx + hw, y); ctx.stroke();
    }
    drawStar4(cx - 72, cy - 135, 11, 0.8);
    drawStar4(cx + 88, cy - 115, 13, 0.85);
  } else if (motif === 'star') {
    // XVII 拾光 · L'ÉTOILE：大型锐利八角星芒 + 伴星
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    for (let k = 0; k < 16; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 8;
      const r = k % 4 === 0 ? 148 : (k % 2 === 0 ? 96 : 26);
      const sx = cx + Math.cos(a) * r, sy = cy - 10 + Math.sin(a) * r;
      if (k === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.stroke();

    ctx.lineWidth = 1.5;
    ctx.globalAlpha = 0.65;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 10);
      ctx.lineTo(cx + Math.cos(a) * (k % 2 === 0 ? 148 : 96), cy - 10 + Math.sin(a) * (k % 2 === 0 ? 148 : 96));
      ctx.stroke();
    }
    drawStar4(cx - 88, cy - 122, 14, 0.9);
    drawStar4(cx + 94, cy - 96, 12, 0.82);
    drawStar4(cx - 74, cy + 124, 12, 0.82);
    drawStar4(cx + 76, cy + 130, 15, 0.9);
  } else if (motif === 'world') {
    // XXI 建模室 · LE MONDE：双椭圆轨道环 + 中央 3D 线框八面体
    ctx.lineWidth = 2.2;
    ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.ellipse(cx, cy, 108, 156, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([5, 7]);
    ctx.lineWidth = 2.0;
    ctx.beginPath(); ctx.ellipse(cx, cy, 120, 170, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);

    // 立体线框八面体（旋转视角）
    ctx.globalAlpha = 0.98;
    ctx.lineWidth = 2.6;
    const top = [cx, cy - 78], bot = [cx, cy + 78];
    const mL = [cx - 70, cy - 4], mF = [cx - 8, cy + 28], mR = [cx + 70, cy + 4], mB = [cx + 10, cy - 28];
    const edges = [
      [top, mL], [top, mF], [top, mR], [top, mB],
      [bot, mL], [bot, mF], [bot, mR], [bot, mB],
      [mL, mF], [mF, mR], [mR, mB], [mB, mL]
    ];
    edges.forEach(([p1, p2], idx) => {
      ctx.globalAlpha = (idx === 3 || idx === 7 || idx === 10 || idx === 11) ? 0.48 : 0.96;
      ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
    });
    [top, bot, mL, mF, mR].forEach((p) => {
      ctx.globalAlpha = 0.95;
      ctx.beginPath(); ctx.arc(p[0], p[1], 4.2, 0, Math.PI * 2); ctx.fill();
    });
  } else if (motif === 'chariot') {
    // VII 集市 · LE CHARIOT：几何华盖战车 + 双辐条轮 + 中央星芒
    ctx.lineWidth = 2.6;
    // 车厢华盖
    ctx.beginPath();
    ctx.moveTo(cx - 84, cy - 88); ctx.lineTo(cx + 84, cy - 88);
    ctx.lineTo(cx + 84, cy + 46); ctx.lineTo(cx - 84, cy + 46);
    ctx.closePath();
    ctx.stroke();

    // 华盖顶拱与中柱
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(cx - 98, cy - 88); ctx.lineTo(cx, cy - 134); ctx.lineTo(cx + 98, cy - 88);
    ctx.moveTo(cx - 56, cy - 88); ctx.lineTo(cx - 56, cy + 46);
    ctx.moveTo(cx + 56, cy - 88); ctx.lineTo(cx + 56, cy + 46);
    ctx.stroke();

    // 两个 8 辐条车轮
    [cx - 88, cx + 88].forEach((wx) => {
      const wy = cy + 88, wr = 42;
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(wx, wy, wr, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(wx, wy, 10, 0, Math.PI * 2); ctx.stroke();
      for (let s = 0; s < 8; s++) {
        const a = (s * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(wx + Math.cos(a) * 10, wy + Math.sin(a) * 10);
        ctx.lineTo(wx + Math.cos(a) * wr, wy + Math.sin(a) * wr);
        ctx.stroke();
      }
    });
    // 车轴连线
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(cx - 46, cy + 88); ctx.lineTo(cx + 46, cy + 88); ctx.stroke();

    // 中央明亮星芒
    drawStar4(cx, cy - 22, 34, 0.98);
    drawStar4(cx - 64, cy - 134, 10, 0.78);
    drawStar4(cx + 68, cy - 128, 10, 0.78);
  } else if (motif === 'wheel') {
    // X 游戏厅 · LA ROUE DE FORTUNE：8 辐条命运之轮
    ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.arc(cx, cy, 128, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 2.0;
    ctx.beginPath(); ctx.arc(cx, cy, 92, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 34, 0, Math.PI * 2); ctx.stroke();

    for (let s = 0; s < 8; s++) {
      const a = (s * Math.PI) / 4;
      ctx.lineWidth = s % 2 === 0 ? 2.4 : 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 34, cy + Math.sin(a) * 34);
      ctx.lineTo(cx + Math.cos(a) * 128, cy + Math.sin(a) * 128);
      ctx.stroke();
      // 外圈刻点
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a + Math.PI / 8) * 110, cy + Math.sin(a + Math.PI / 8) * 110, 5.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawStar4(cx, cy, 24, 0.96);
  } else if (motif === 'judgement') {
    // XX 唤起 · LE JUGEMENT：斜向号角与微旗（加粗笔触以在左下迷你卡清晰呈现）
    ctx.lineWidth = 5.2;
    ctx.beginPath();
    ctx.moveTo(cx - 114, cy - 72);
    ctx.lineTo(cx + 68, cy + 40);
    ctx.lineTo(cx + 104, cy + 16);
    ctx.lineTo(cx + 72, cy + 86);
    ctx.lineTo(cx + 52, cy + 54);
    ctx.stroke();
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(cx - 32, cy - 18);
    ctx.lineTo(cx - 60, cy + 68);
    ctx.lineTo(cx + 12, cy + 96);
    ctx.lineTo(cx + 30, cy + 18);
    ctx.stroke();
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 3.2;
    [36, 62].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx + 80, cy + 52, r, -0.35, 1.15);
      ctx.stroke();
    });
    drawStar4(cx - 114, cy - 72, 18, 0.96);
  } else if (motif === 'justice') {
    // VIII 审计 · LA JUSTICE：对称天平与中轴剑（高辨识度迷你卡线稿）
    ctx.lineWidth = 5.0;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 148); ctx.lineTo(cx, cy + 140);
    ctx.moveTo(cx - 46, cy + 96); ctx.lineTo(cx + 46, cy + 96);
    ctx.stroke();
    ctx.lineWidth = 4.8;
    ctx.beginPath();
    ctx.moveTo(cx - 122, cy - 70); ctx.lineTo(cx + 122, cy - 70);
    ctx.stroke();
    [cx - 108, cx + 108].forEach((px) => {
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(px, cy - 70); ctx.lineTo(px - 46, cy + 30);
      ctx.moveTo(px, cy - 70); ctx.lineTo(px + 46, cy + 30);
      ctx.stroke();
      ctx.lineWidth = 4.4;
      ctx.beginPath();
      ctx.arc(px, cy + 30, 46, 0.06 * Math.PI, 0.94 * Math.PI);
      ctx.closePath();
      ctx.stroke();
    });
    ctx.beginPath(); ctx.arc(cx, cy - 70, 11, 0, Math.PI * 2); ctx.fill();
  } else if (motif === 'emperor') {
    // IV 设置 · L'EMPEREUR：精密齿轮环 + 中央等轴立方体（高辨识度迷你卡线稿）
    const rOut = 114, rIn = 88, teeth = 12;
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    for (let i = 0; i < teeth; i++) {
      const a0 = (i / teeth) * Math.PI * 2;
      const a1 = ((i + 0.28) / teeth) * Math.PI * 2;
      const a2 = ((i + 0.52) / teeth) * Math.PI * 2;
      const a3 = ((i + 0.80) / teeth) * Math.PI * 2;
      if (i === 0) ctx.moveTo(cx + Math.cos(a0) * rIn, cy + Math.sin(a0) * rIn);
      ctx.lineTo(cx + Math.cos(a1) * rOut, cy + Math.sin(a1) * rOut);
      ctx.lineTo(cx + Math.cos(a2) * rOut, cy + Math.sin(a2) * rOut);
      ctx.lineTo(cx + Math.cos(a3) * rIn, cy + Math.sin(a3) * rIn);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.lineWidth = 3.0;
    ctx.beginPath(); ctx.arc(cx, cy, 70, 0, Math.PI * 2); ctx.stroke();

    const cr = 50;
    const hex = [];
    for (let k = 0; k < 6; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 3;
      hex.push([cx + Math.cos(a) * cr, cy + Math.sin(a) * cr]);
    }
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    hex.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy); ctx.lineTo(hex[1][0], hex[1][1]);
    ctx.moveTo(cx, cy); ctx.lineTo(hex[3][0], hex[3][1]);
    ctx.moveTo(cx, cy); ctx.lineTo(hex[5][0], hex[5][1]);
    ctx.stroke();
  } else {
    // 裂谷下方 5 张暗卡的精致星盘几何纹
    ctx.lineWidth = 3.2;
    ctx.globalAlpha = 0.88;
    ctx.beginPath(); ctx.arc(cx, cy, 114, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(cx, cy, 70, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - 128); ctx.lineTo(cx, cy + 128);
    ctx.moveTo(cx - 128, cy); ctx.lineTo(cx + 128, cy);
    ctx.stroke();
    drawStar4(cx, cy, 24, 0.92);
  }
  ctx.restore();
}

function createEmblemTextureHandle(motif) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 720;
  const ctx = c.getContext('2d');
  drawDefaultTarotEmblem(ctx, c.width, c.height, motif);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 8;
  return { canvas: c, ctx, tex, motif, isCustomSvg: false };
}

/**
 * 卡框外侧顶部独立悬浮字标（纯白绘制，由背景感知 Shader 自适应宣纸深紫墨/裂谷冷银白）
 */
function buildExternalCardLabelTexture(text) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#ffffff';
  ctx.font = '400 56px "Noto Serif SC", "Songti SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

/**
 * 左下 3 张迷你卡背后的「建筑制图风断线直角取景框」（严格还原 card_mini3.jpg）
 */
function buildMiniDraftingFrameTexture() {
  const w = 768, h = 1024;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(72, 54, 114, 0.52)';
  ctx.fillStyle = 'rgba(72, 54, 114, 0.62)';
  ctx.lineWidth = 2.2;

  const x0 = 56, y0 = 64, x1 = w - 56, y1 = h - 54;
  const bLen = 115;

  // 顶部左右断开折角（中间留给悬浮汉字标签）
  ctx.beginPath();
  ctx.moveTo(x0, y0 + bLen); ctx.lineTo(x0, y0); ctx.lineTo(x0 + 175, y0);
  ctx.moveTo(x1 - 175, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + bLen);
  // 底部左右断开折角
  ctx.moveTo(x0, y1 - bLen); ctx.lineTo(x0, y1); ctx.lineTo(x0 + 185, y1);
  ctx.moveTo(x1 - 185, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 - bLen);
  ctx.stroke();

  // 两侧极细虚线衔接
  ctx.save();
  ctx.setLineDash([14, 18]);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(84, 66, 128, 0.34)';
  ctx.beginPath();
  ctx.moveTo(x0, y0 + bLen + 24); ctx.lineTo(x0, y1 - bLen - 24);
  ctx.moveTo(x1, y0 + bLen + 24); ctx.lineTo(x1, y1 - bLen - 24);
  ctx.stroke();
  ctx.restore();

  // 四角与中点微缩空心菱形角标 ◇
  function drawDiamond(dx, dy, r) {
    ctx.save();
    ctx.fillStyle = '#f3effa';
    ctx.strokeStyle = 'rgba(72, 54, 114, 0.68)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(dx, dy - r); ctx.lineTo(dx + r, dy); ctx.lineTo(dx, dy + r); ctx.lineTo(dx - r, dy);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  drawDiamond(x0, y0 + 28, 8);
  drawDiamond(x1, y0 + 28, 8);
  drawDiamond(x0 + 175, y0, 6);
  drawDiamond(x1 - 175, y0, 6);
  drawDiamond(x1, y1 - 32, 7);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

/**
 * 阶段 8 测试用高精塔罗矢量 SVG 槽位样本（点击设置抽屉「测试注入塔罗 SVG 槽位」即可实时验收！）
 */
const TEST_TAROT_SVGS = {
  IX: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340"><g fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"><circle cx="120" cy="170" r="78" stroke-dasharray="4 5"/><polygon points="120,62 178,170 120,278 62,170"/><polygon points="120,94 156,170 120,246 84,170"/><circle cx="120" cy="170" r="18" fill="#ffffff" fill-opacity="0.35"/><path d="M120 38 L120 302 M46 170 L194 170"/><circle cx="120" cy="38" r="5" fill="#fff"/><circle cx="120" cy="302" r="5" fill="#fff"/></g></svg>`,
  I: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340"><g fill="none" stroke="#ffffff" stroke-width="2.2"><path d="M64 96 C64 70, 108 70, 120 96 C132 122, 176 122, 176 96 C176 70, 132 70, 120 96 C108 122, 64 122, 64 96 Z"/><line x1="120" y1="128" x2="120" y2="262" stroke-width="3"/><polygon points="120,126 138,162 120,198 102,162"/><circle cx="72" cy="240" r="16"/><rect x="152" y="224" width="32" height="32" transform="rotate(45 168 240)"/></g></svg>`,
  XVIII: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340"><g fill="none" stroke="#ffffff" stroke-width="2.2"><path d="M148 76 A62 62 0 1 0 148 196 A48 48 0 1 1 148 76 Z"/><circle cx="120" cy="136" r="82" stroke-dasharray="3 6"/><path d="M56 264 L76 196 L96 264 M144 264 L164 196 L184 264 M48 264 L192 264"/></g></svg>`,
  XVII: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340"><g fill="none" stroke="#ffffff" stroke-width="2"><polygon points="120,44 134,142 214,170 134,198 120,296 106,198 26,170 106,142"/><polygon points="120,96 164,170 120,244 76,170"/><circle cx="120" cy="170" r="88" stroke-dasharray="2 6"/></g></svg>`,
  XXI: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340"><g fill="none" stroke="#ffffff" stroke-width="2.2"><ellipse cx="120" cy="170" rx="74" ry="112"/><ellipse cx="120" cy="170" rx="56" ry="90" stroke-dasharray="6 4"/><polygon points="120,104 176,170 120,236 64,170"/><line x1="64" y1="170" x2="176" y2="170"/><line x1="120" y1="104" x2="120" y2="236"/></g></svg>`,
  VII: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340"><g fill="none" stroke="#ffffff" stroke-width="2.2"><polygon points="120,56 184,116 166,220 74,220 56,116"/><circle cx="72" cy="242" r="26"/><circle cx="168" cy="242" r="26"/><polygon points="120,114 132,146 164,158 132,170 120,202 108,170 76,158 108,146" fill="#fff" fill-opacity="0.3"/></g></svg>`,
  X: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340"><g fill="none" stroke="#ffffff" stroke-width="2.2"><circle cx="120" cy="170" r="86"/><circle cx="120" cy="170" r="56"/><circle cx="120" cy="170" r="22"/><path d="M120 84 V256 M34 170 H206 M59 109 L181 231 M181 109 L59 231"/></g></svg>`,
  XX: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340"><g fill="none" stroke="#ffffff" stroke-width="2.4"><circle cx="120" cy="170" r="76"/><path d="M56 116 L176 200 L194 178 L158 232 Z"/><line x1="120" y1="74" x2="120" y2="266" stroke-dasharray="4 5"/></g></svg>`,
  VIII: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340"><g fill="none" stroke="#ffffff" stroke-width="2.4"><line x1="120" y1="68" x2="120" y2="272"/><line x1="48" y1="124" x2="192" y2="124"/><polygon points="62,124 38,204 86,204"/><polygon points="178,124 154,204 202,204"/></g></svg>`,
  IV: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340"><g fill="none" stroke="#ffffff" stroke-width="2.4"><circle cx="120" cy="170" r="78" stroke-dasharray="14 8"/><polygon points="120,104 178,137 178,203 120,236 62,203 62,137"/><line x1="120" y1="170" x2="120" y2="236"/><line x1="120" y1="170" x2="178" y2="137"/><line x1="120" y1="170" x2="62" y2="137"/></g></svg>`
};


// Stage 4 Helpers: C++17 sanctuary_shards.glb Binary Parser + Sanctuary High-Res Ring & Mist Textures

/**
 * ============================================================================
 * 3D. 阶段 4 真资产：C++17 编译产出 sanctuary_shards.glb 无损内嵌与解析器
 * ============================================================================
 */

function parseShardsGLBBytes(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const len = bytes.length;

  const dv = new DataView(bytes.buffer);
  if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(4, true) !== 2) {
    throw new Error('Invalid GLB header in Stage 4 sanctuary_shards.glb');
  }
  const jsonLen = dv.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder('utf-8').decode(bytes.subarray(20, 20 + jsonLen)));
  const binStart = 20 + jsonLen + 8;

  function readAcc(accIdx) {
    const acc = gltf.accessors[accIdx];
    const bv = gltf.bufferViews[acc.bufferView];
    const off = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const numComp = acc.type === 'VEC3' ? 3 : (acc.type === 'VEC2' ? 2 : 1);
    const count = acc.count * numComp;
    if (acc.componentType === 5126) return new Float32Array(bytes.buffer.slice(off, off + count * 4));
    if (acc.componentType === 5123) return new Uint16Array(bytes.buffer.slice(off, off + count * 2));
    return new Uint32Array(bytes.buffer.slice(off, off + count * 4));
  }

  const map = {};
  const list = [];
  let totalArchetypeTris = 0;

  for (let i = 0; i < gltf.nodes.length; i++) {
    const node = gltf.nodes[i];
    const prim = gltf.meshes[node.mesh].primitives[0];
    const pos = readAcc(prim.attributes.POSITION);
    const nor = readAcc(prim.attributes.NORMAL);
    const uv  = readAcc(prim.attributes.TEXCOORD_0);
    const idx = readAcc(prim.indices);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();

    map[node.name] = geo;
    list.push({ name: node.name, geo, tris: idx.length / 3 });
    totalArchetypeTris += idx.length / 3;
  }

  return { map, list, byteLength: len, totalArchetypeTris };
}

/**
 * 里世界圣殿高精 2048x2048 环带贴图工厂（1:1 对标原片 00:10 圣殿 3 层内法文环 + 圣殿主环刻度菱形 + 3D 斜穿大法文环）
 *   variant 0: 内第 1 层 · 极细法文短句内环 (SOUL GEM · N° 245 · HE KEEPS THE DAY · IL EST LÀ)
 *   variant 1: 内第 2 层 · 主法文镌刻细环 (À L'ENDROIT ◆ À L'ENVERS ◆ QUE L'ÉTOILE S'ÉVEILLE ◆ QUE LA NUIT ME GARDE)
 *   variant 2: 内第 3 层 · 紧贴圣殿光环内侧极细刻度虚线环
 *   variant 3: 圣殿主正圆光环外缘 · 精密短径向刻度 + 24 枚空心菱形节点 ◇
 *   variant 4: 3D 斜穿圣殿大法文双线椭圆环 (SHE KEEPS THE NIGHT ◆ HE KEEPS THE DAY ◆ IL EST LÀ ◆ SOUL GEM ◆ N° 245)
 */
function buildSanctuaryRingTexture(variant) {
  const size = 2048;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2, cy = size / 2;
  ctx.clearRect(0, 0, size, size);

  function drawCurvedText(str, radius, fontSpec, color, charSpacingScale) {
    const chars = Array.from(str);
    ctx.save();
    ctx.fillStyle = color;
    ctx.font = fontSpec;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const step = ((Math.PI * 2) / chars.length) * (charSpacingScale || 1.0);
    for (let i = 0; i < chars.length; i++) {
      const a = i * step - Math.PI / 2;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  if (variant === 1) {
    // 内第 2 层（里世界专属）：中华三垣 · 十二星次 · 十二辟卦朱雀仿宋主细环
    const rOut = 964, rIn = 898, rTxt = 931;
    ctx.strokeStyle = 'rgba(248, 238, 255, 0.68)';
    ctx.lineWidth = 2.0;
    ctx.beginPath(); ctx.arc(cx, cy, rOut, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(228, 214, 255, 0.44)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(cx, cy, rIn, 0, Math.PI * 2); ctx.stroke();

    const str = "星纪复 ◆ 玄枵临 ◆ 娵訾泰 ◆ 降娄壮 ◆ 大梁夬 ◆ 实沈乾 ◆ 鹑首姤 ◆ 鹑火遯 ◆ 鹑尾否 ◆ 寿星观 ◆ 大火剥 ◆ 析木坤 ◆ ";
    drawCurvedText(str, rTxt, '400 31px ' + S7_ZH_FONT, 'rgba(255, 250, 255, 0.96)', 1.0);
  } else if (variant === 3) {
    // 圣殿主正圆光环外缘精密刻度 + 24 枚空心菱形节点 ◇ + 24 节气安全留边（rHalo=856 严格对应正圆主光环）
    const rHalo = 856;
    const rOuterLine = 930;
    ctx.strokeStyle = 'rgba(246, 228, 255, 0.54)';
    ctx.lineWidth = 1.7;
    ctx.beginPath(); ctx.arc(cx, cy, rOuterLine, 0, Math.PI * 2); ctx.stroke();

    for (let i = 0; i < 144; i++) {
      const a = (i / 144) * Math.PI * 2;
      const isNode = i % 6 === 0; // 24 枚空心菱形
      const isHalf = i % 3 === 0;
      if (isNode) {
        const dx = cx + Math.cos(a) * (rHalo + 44);
        const dy = cy + Math.sin(a) * (rHalo + 44);
        ctx.save();
        ctx.translate(dx, dy);
        ctx.rotate(a);
        ctx.strokeStyle = 'rgba(255, 248, 255, 0.98)';
        ctx.fillStyle = 'rgba(248, 210, 255, 0.36)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(13.5, 0); ctx.lineTo(0, 9); ctx.lineTo(-13.5, 0); ctx.lineTo(0, -9);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        const terms24 = ['冬至','小寒','大寒','立春','雨水','惊蛰','春分','清明','谷雨','立夏','小满','芒种','夏至','小暑','大暑','立秋','处暑','白露','秋分','寒露','霜降','立冬','小雪','大雪'];
        const ti = (i / 6) | 0;
        ctx.save();
        ctx.translate(cx + Math.cos(a) * (rOuterLine + 40), cy + Math.sin(a) * (rOuterLine + 40));
        ctx.rotate(a + Math.PI / 2);
        ctx.font = '400 26px ' + S7_ZH_FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(255, 250, 255, 0.94)';
        ctx.fillText(terms24[ti % 24], 0, 0);
        ctx.restore();
      } else {
        ctx.strokeStyle = isHalf ? 'rgba(246, 226, 255, 0.78)' : 'rgba(232, 210, 255, 0.44)';
        ctx.lineWidth = isHalf ? 1.8 : 1.2;
        const len = isHalf ? 24 : 13;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (rHalo + 14), cy + Math.sin(a) * (rHalo + 14));
        ctx.lineTo(cx + Math.cos(a) * (rHalo + 14 + len), cy + Math.sin(a) * (rHalo + 14 + len));
        ctx.stroke();
      }
    }
  } else {
    // variant 4: 3D 斜穿圣殿大法文椭圆双线轨道环（还原原片 00:10 大号法文斜环）
    const rOut = 978, rIn = 890, rTxt = 934;
    ctx.strokeStyle = 'rgba(242, 232, 255, 0.62)';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(cx, cy, rOut, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(226, 212, 255, 0.44)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(cx, cy, rIn, 0, Math.PI * 2); ctx.stroke();

    ctx.save();
    ctx.setLineDash([10, 18]);
    ctx.strokeStyle = 'rgba(218, 200, 252, 0.30)';
    ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.arc(cx, cy, rIn - 24, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    const str = "  东宫苍龙 · 角 亢 氐 房 心 尾 箕  ◆  北宫玄武 · 斗 牛 女 虚 危 室 壁  ◆  西宫白虎 · 奎 娄 胃 昴 毕 觜 参  ◆  南宫朱雀 · 井 鬼 柳 星 张 翼 轸  ◆  ";
    drawCurvedText(str, rTxt, '400 34px ' + S7_ZH_FONT, 'rgba(248, 242, 255, 0.90)', 1.0);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 8;
  return tex;
}

/**
 * 底部 25% 纯白体积云雾海 3D 柔云贴图（高亮度纯白微淡紫云团，零脏灰边）
 */
function buildWhiteCloudPuffTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);

  const lobes = [
    [0.50, 0.54, 0.45, 0.52],
    [0.34, 0.52, 0.36, 0.40],
    [0.66, 0.54, 0.36, 0.38],
    [0.46, 0.40, 0.32, 0.34],
    [0.58, 0.43, 0.30, 0.30]
  ];
  lobes.forEach(([lx, ly, lr, alpha]) => {
    const g = ctx.createRadialGradient(lx * s, ly * s, 2, lx * s, ly * s, lr * s);
    g.addColorStop(0.0, `rgba(255, 254, 255, ${alpha})`);
    g.addColorStop(0.55, `rgba(244, 241, 252, ${alpha * 0.58})`);
    g.addColorStop(1.0, 'rgba(235, 230, 248, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
  return new THREE.CanvasTexture(c);
}

/**
 * ============================================================================
 * 4. 主渲染管线（表/里完全同源统一世界：云雾、6 层星环、渐进碎裂水晶心、12 张真 GLB 卡 + 112 枚碎镜）
 * ============================================================================
 */
async function initStage2v3() {
  const loaderApi = window.__SNC_ARCANA_LOADER_API || null;
  if (loaderApi) loaderApi.setProgress(18);
  const [cardBuf, shardsBuf, plumeBuf, memBuf] = await Promise.all([
    fetch('assets/models/glass_card_frame.glb').then((r) => { if (!r.ok) throw new Error('glass_card_frame.glb ' + r.status); return r.arrayBuffer(); }),
    fetch('assets/models/sanctuary_shards.glb').then((r) => { if (!r.ok) throw new Error('sanctuary_shards.glb ' + r.status); return r.arrayBuffer(); }),
    fetch('assets/models/heart_plume_shards.glb').then((r) => { if (!r.ok) throw new Error('heart_plume_shards.glb ' + r.status); return r.arrayBuffer(); }),
    fetch('assets/models/rift_membrane.glb').then((r) => { if (!r.ok) throw new Error('rift_membrane.glb ' + r.status); return r.arrayBuffer(); })
  ]);
  if (loaderApi) loaderApi.setProgress(62);
  const wrap = document.getElementById('canvas-wrap');
  const loader = document.getElementById('loader');

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false
  });
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.LinearEncoding;
  renderer.toneMapping = THREE.NoToneMapping;
  wrap.appendChild(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 160);

  // 分层场景
  const envBgScene = new THREE.Scene();
  const envBgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const mistGhostScene = new THREE.Scene();  // 裂谷深处幽灵倒影卡 + 飘散雾气层
  const dialRingScene = new THREE.Scene();   // 精确排序的 4 层同心星盘环 + 尘冕微标
  const heartBackScene = new THREE.Scene();  // 1v3 水晶背面内壁（表/里双态）
  const heartFrontScene = new THREE.Scene(); // 1v3 水晶正面真折射实体 + 60 碎晶
  const glowRingScene = new THREE.Scene();   // 2 道纯净无星的粉紫流光椭圆环（深度遮挡！）
  const bloomScene = new THREE.Scene();      // 仅含 2 道粉紫流光环 + 水晶深度遮挡体（表世界零雾化）

  const wPx = Math.floor(window.innerWidth * dpr);
  const hPx = Math.floor(window.innerHeight * dpr);
  const rtOpts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat };
  const rtBg = new THREE.WebGLRenderTarget(Math.max(1, Math.round(wPx * 0.60)), Math.max(1, Math.round(hPx * 0.60)), rtOpts);
  const rtScene = new THREE.WebGLRenderTarget(wPx, hPx, rtOpts);
  const bW = Math.max(1, Math.round(wPx * 0.36)), bH = Math.max(1, Math.round(hPx * 0.36));
  const rtBloomSrc = new THREE.WebGLRenderTarget(bW, bH, rtOpts);
  const rtBlurA = new THREE.WebGLRenderTarget(bW, bH, rtOpts);
  const rtBlurB = new THREE.WebGLRenderTarget(bW, bH, rtOpts);

  // ================= 4.1 构建 1v3 完整 200 面水晶心 + 实心左缘 Voronoi CSG =================
  const baseTris = generate200FacetSingleTipHeart();
  const surfaceHeartGeo = buildFlatBarycentricGeo(baseTris);
  const csg = buildSolidVoronoiCSG(baseTris);

  const _tb = document.getElementById('tel-base'); if (_tb) _tb.textContent = `${baseTris.length} tris (1 tip)`;
  const _tv = document.getElementById('tel-vol'); if (_tv) _tv.textContent = `${csg.intactPct.toFixed(1)}%`;

  // ================= 4.2 环境底景 GLSL：表世界飘散雾气裂谷 / 里世界纯净深紫星空 =================

  // ================= 4.1B 阶段 8 · 10 套博物馆/硬朗工业 3D+HUD 全域配色总线（默认 = 曜石钛铁 obsidian） =================
  const _initPalParam = (() => {
    try { return new URLSearchParams(window.location.search).get('palette') || 'obsidian'; } catch (_e) { return 'obsidian'; }
  })();
  const _initRealm = (() => {
    try {
      if (window.__SNC_INIT_REALM === 'inner' || window.__SNC_INIT_REALM === 'surface') return window.__SNC_INIT_REALM;
      const q = new URLSearchParams(window.location.search).get('realm');
      if (q === 'inner' || q === 'surface') return q;
      const ls = localStorage.getItem('snc.realm.v1');
      if (ls === 'inner' || ls === 'surface') return ls;
    } catch (_e) {}
    return 'surface';
  })();
  const _initModeNum = _initRealm === 'inner' ? 1.0 : 0.0;
  const _initPal = S8_PALETTES[_initPalParam] || S8_PALETTES.obsidian || S8_PALETTES.original;
  const palState = {
    currentId: _initPal.id,
    target: _initPal,
    cPaperTint:    new THREE.Color(..._initPal.paperTint),
    cAmbientMist:  new THREE.Color(..._initPal.ambientMist),
    cTlOuter:      new THREE.Color(..._initPal.tlOuter),
    cTlInner:      new THREE.Color(..._initPal.tlInner),
    cPaleFog:      new THREE.Color(..._initPal.paleFog),
    cSmokyFog:     new THREE.Color(..._initPal.smokyFog),
    cCosmosA:      new THREE.Color(..._initPal.cosmosA),
    cCosmosB:      new THREE.Color(..._initPal.cosmosB),
    cCosmosGlow:   new THREE.Color(..._initPal.cosmosGlow),
    cInnerSkyA:    new THREE.Color(..._initPal.innerSkyA),
    cInnerSkyB:    new THREE.Color(..._initPal.innerSkyB),
    cInnerNebA:    new THREE.Color(..._initPal.innerNebA),
    cInnerNebB:    new THREE.Color(..._initPal.innerNebB),
    cDomeHalo:     new THREE.Color(..._initPal.domeHalo),
    cMistRefl:     new THREE.Color(..._initPal.mistRefl),
    cRingBase0:    new THREE.Color(..._initPal.ringBase0),
    cRingCore0:    new THREE.Color(..._initPal.ringCore0),
    cRingBase1:    new THREE.Color(..._initPal.ringBase1),
    cRingCore1:    new THREE.Color(..._initPal.ringCore1),
    cCrystFilter:  new THREE.Color(..._initPal.crystFilter),
    cCrystCaustic: new THREE.Color(..._initPal.crystCaustic),
    cCrystEnvHi:   new THREE.Color(..._initPal.crystEnvHi),
    tTmp:          new THREE.Color()
  };
  let realmHoverTarget = 0.0;
  let realmHoverSmooth = 0.0;
  let enginePaused = false;
  let powerSaver = false;

  const paperTex = buildCleanPaperTexture();
  const envUniforms = {
    uPaperTex:     { value: paperTex },
    uTime:         { value: 0.0 },
    uAspect:       { value: window.innerWidth / window.innerHeight },
    uParallax:     { value: new THREE.Vector2(0, 0) },
    uMode:         { value: _initModeNum },
    uShowContext:  { value: 1.0 },
    uWashBoost:    { value: 1.00 },
    uRiftWidth:    { value: 1.00 },
    uMistSoft:     { value: 1.00 },
    uMistSeaBoost: { value: 1.00 },
    uPaperTint:    { value: palState.cPaperTint },
    uAmbientMist:  { value: palState.cAmbientMist },
    uTlOuter:      { value: palState.cTlOuter },
    uTlInner:      { value: palState.cTlInner },
    uPaleFog:      { value: palState.cPaleFog },
    uSmokyFog:     { value: palState.cSmokyFog },
    uCosmosA:      { value: palState.cCosmosA },
    uCosmosB:      { value: palState.cCosmosB },
    uCosmosGlow:   { value: palState.cCosmosGlow },
    uInnerSkyA:    { value: palState.cInnerSkyA },
    uInnerSkyB:    { value: palState.cInnerSkyB },
    uInnerNebA:    { value: palState.cInnerNebA },
    uInnerNebB:    { value: palState.cInnerNebB },
    uDomeHalo:     { value: palState.cDomeHalo },
    uMistRefl:     { value: palState.cMistRefl }
  };

  envBgScene.add(new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms: envUniforms,
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        uniform sampler2D uPaperTex;
        uniform float uTime;
        uniform float uAspect;
        uniform vec2 uParallax;
        uniform float uMode;
        uniform float uShowContext;
        uniform float uWashBoost;
        uniform float uRiftWidth;
        uniform float uMistSoft;
        uniform float uMistSeaBoost;
        uniform vec3 uPaperTint;
        uniform vec3 uAmbientMist;
        uniform vec3 uTlOuter;
        uniform vec3 uTlInner;
        uniform vec3 uPaleFog;
        uniform vec3 uSmokyFog;
        uniform vec3 uCosmosA;
        uniform vec3 uCosmosB;
        uniform vec3 uCosmosGlow;
        uniform vec3 uInnerSkyA;
        uniform vec3 uInnerSkyB;
        uniform vec3 uInnerNebA;
        uniform vec3 uInnerNebB;
        uniform vec3 uDomeHalo;
        uniform vec3 uMistRefl;
        varying vec2 vUv;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.5;
          mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 6; i++) {
            v += a * noise(p);
            p = r * p * 2.02;
            a *= 0.5;
          }
          return v;
        }
        vec3 planckStarColor(float h, vec3 themeTint) {
          vec3 col = h < 0.30
            ? vec3(0.80, 0.89, 1.00)
            : (h < 0.74 ? vec3(1.00, 0.99, 0.97) : vec3(1.00, 0.87, 0.68));
          return mix(col, mix(vec3(1.0), themeTint, 0.55), 0.16);
        }
        vec3 sampleAstralStars(vec2 p, vec2 par, float t, vec3 themeTint, float density) {
          // 1) 三等微尘星（高密度亚像素艾里斑圆点，彻底消灭方块颗粒）
          vec2 g3 = (p + par * 0.25) * (64.0 * density);
          vec2 id3 = floor(g3);
          vec2 f3  = fract(g3) - 0.5;
          float r3 = hash(id3);
          vec2 j3  = vec2(hash(id3 + 13.7) - 0.5, hash(id3 + 37.9) - 0.5) * 0.64;
          vec2 d3  = f3 - j3;
          float dust3 = exp(-dot(d3, d3) * 240.0) * smoothstep(0.66, 0.96, r3);
          float tw3   = 0.62 + 0.38 * sin(t * 1.8 + r3 * 62.0);
          vec3 col = mix(vec3(0.92, 0.90, 1.00), themeTint, 0.18) * dust3 * tw3 * 0.58;

          // 2) 二等恒星（柔和光学圆核 + 淡晕 + 普朗克真实星体色温）
          vec2 g2 = (p + par * 0.44) * (29.0 * density) + vec2(11.4, 7.2);
          vec2 id2 = floor(g2);
          vec2 f2  = fract(g2) - 0.5;
          float r2 = hash(id2);
          vec2 j2  = vec2(hash(id2 + 19.3) - 0.5, hash(id2 + 53.1) - 0.5) * 0.62;
          vec2 d2  = f2 - j2;
          float dd2 = dot(d2, d2);
          float star2 = (exp(-dd2 * 190.0) + exp(-dd2 * 28.0) * 0.22) * step(0.84, r2);
          float tw2   = 0.66 + 0.34 * sin(t * 1.45 + r2 * 48.0);
          col += planckStarColor(fract(r2 * 17.3), themeTint) * star2 * tw2 * 0.86;

          // 3) 一等主星（极稀疏锐利圆核 + 纤细光学四芒衍射十字星芒）
          vec2 g1 = (p + par * 0.62) * (14.5 * density) + vec2(23.7, 5.9);
          vec2 id1 = floor(g1);
          vec2 f1  = fract(g1) - 0.5;
          float r1 = hash(id1);
          vec2 j1  = vec2(hash(id1 + 29.1) - 0.5, hash(id1 + 71.7) - 0.5) * 0.58;
          vec2 d1  = f1 - j1;
          float dd1 = dot(d1, d1);
          float cross1 = exp(-abs(d1.x) * 28.0) * exp(-abs(d1.y) * 155.0)
                       + exp(-abs(d1.y) * 28.0) * exp(-abs(d1.x) * 155.0);
          float star1 = (exp(-dd1 * 320.0) + exp(-dd1 * 36.0) * 0.28 + cross1 * 0.46) * step(0.932, r1);
          float tw1   = 0.68 + 0.32 * sin(t * 1.15 + r1 * 39.0);
          col += planckStarColor(fract(r1 * 31.7), themeTint) * star1 * tw1 * 1.05;

          return col;
        }

        void main() {
          vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) + uParallax;
          float rCenter = length(p);

          if (uShowContext < 0.5) {
            vec3 neutral = mix(vec3(0.11, 0.095, 0.15), vec3(0.045, 0.038, 0.068), smoothstep(0.1, 1.0, rCenter));
            gl_FragColor = vec4(neutral, 1.0);
            return;
          }

          // ---------- 表世界：宣纸 + 飘散雾气云团 + 绵密柔和烟紫雾谷（零飞白、零墨滴！） ----------
          vec2 paperUv = clamp(vec2(0.5) + p * 0.54, 0.002, 0.998);
          vec3 paper = texture2D(uPaperTex, paperUv).rgb * uPaperTint;
          paper += (noise((vUv + uParallax) * 980.0) - 0.5) * 0.016;

          // 1) 顶部、右侧与左下角缓慢飘散的淡紫灰水彩雾气
          vec2 driftA = vec2(uTime * 0.012, -uTime * 0.006);
          vec2 driftB = vec2(-uTime * 0.009, uTime * 0.007);
          float mistField1 = fbm(p * 2.4 + driftA);
          float mistField2 = fbm(p * 4.2 + driftB + mistField1 * 0.85);
          float softCloud = smoothstep(0.26, 0.82, mistField1 * 0.6 + mistField2 * 0.4);

          float topMist = smoothstep(0.76, 0.06, length((p - vec2(-0.10, 0.40)) * vec2(0.82, 1.25)));
          float rightMist = smoothstep(0.72, 0.06, length((p - vec2(0.58, 0.24)) * vec2(0.95, 1.20)));
          float botRightMist = smoothstep(0.68, 0.08, length((p - vec2(0.42, -0.40)) * vec2(0.88, 1.28)));
          float botLeftMist = smoothstep(0.62, 0.08, length((p - vec2(-0.58, -0.36)) * vec2(0.95, 1.25)));
          float ambientMist = (topMist * 0.54 + rightMist * 0.42 + botRightMist * 0.36 + botLeftMist * 0.32) * softCloud * uWashBoost;
          paper = mix(paper, uAmbientMist, clamp(ambientMist * 0.56, 0.0, 0.56));

          // 2) 左上角深邃烟紫雾气云团（柔和羽化，托起左上角白色「星图 表」）
          vec2 tlCenter = vec2(-0.54 * max(1.12, uAspect * 0.70), 0.35);
          float tlCloudN = fbm(p * 3.0 + vec2(2.4, -1.1) + driftA * 0.7);
          float tlDist = length((p - tlCenter) * vec2(0.88, 1.32)) + (tlCloudN - 0.5) * 0.32;
          float tlMask = (1.0 - smoothstep(0.10, 0.58, tlDist)) * clamp(uWashBoost, 0.0, 1.35);
          vec3 tlCol = mix(uTlOuter, uTlInner, smoothstep(0.50, 0.08, tlDist));
          tlCol += sampleAstralStars(p, uParallax * 0.45, uTime, uCosmosGlow, 1.05) * 0.82;
          paper = mix(paper, tlCol, clamp(tlMask * 0.88, 0.0, 0.92));

          // 3) 斜向 -20° 深空星云雾谷（全程为飘散烟雾过渡，彻底告别干笔飞白与墨滴！）
          float ang = radians(-20.0);
          mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
          vec2 rp = rot * (p - vec2(0.0, -0.04));

          // 绵密卷曲的飘散雾气场（Domain-Warped Soft FBM）
          vec2 flow1 = vec2(uTime * 0.018, -uTime * 0.008);
          vec2 flow2 = vec2(-uTime * 0.011, uTime * 0.010);
          vec2 q = vec2(
            fbm(rp * vec2(2.8, 3.6) + flow1),
            fbm(rp * vec2(2.8, 3.6) + vec2(4.7, 1.9) + flow2)
          );
          float billow = fbm(rp * vec2(3.6, 4.8) + q * 1.45);
          float wisp   = fbm(rp * vec2(6.5, 8.2) - q * 1.10 + flow1 * 1.3);

          vec2 ell = vec2(rp.x * 0.76, rp.y * (2.45 / max(0.55, uRiftWidth)));
          float dBase = length(ell);
          float dMist = dBase + (billow - 0.50) * 0.38 * uMistSoft + (wisp - 0.50) * 0.16 * uMistSoft;

          // 三层平滑羽化雾带：外层淡紫轻烟 -> 中层烟紫浓雾 -> 内核深空星云
          float outerHaze  = 1.0 - smoothstep(0.42, 0.84 + 0.10 * uMistSoft, dMist);
          float midSmoke   = 1.0 - smoothstep(0.38, 0.64 + 0.06 * uMistSoft, dMist);
          float innerCore  = 1.0 - smoothstep(0.34, 0.50 + 0.04 * uMistSoft, dMist);

          // 内部深空星云与细腻微星
          float neb1 = fbm(rp * 4.8 - vec2(uTime * 0.014, -uTime * 0.008));
          float neb2 = fbm(rp * 9.2 + vec2(2.1, uTime * 0.010));
          vec3 cosmos = mix(uCosmosA, uCosmosB, smoothstep(0.24, 0.82, neb1));
          cosmos += uCosmosGlow * smoothstep(0.56, 0.90, neb2) * 0.42;
          cosmos += (uCosmosB * 1.55) * exp(-length(rp * vec2(1.8, 3.2)) * 1.7) * 0.45;
          cosmos += sampleAstralStars(p, uParallax * 0.60, uTime, uCosmosGlow, 1.15) * 1.12;

          // 柔和飘散的烟紫雾气叠加（完全没有锯齿墨滴与硬笔刷）
          vec3 paleLavenderFog = uPaleFog;
          vec3 smokyPlumFog    = uSmokyFog;
          vec3 surfCol = mix(paper, paleLavenderFog, clamp(outerHaze * (0.45 + 0.40 * wisp) * uWashBoost, 0.0, 0.78));
          surfCol = mix(surfCol, smokyPlumFog, clamp(midSmoke * (0.58 + 0.35 * billow), 0.0, 0.88));
          surfCol = mix(surfCol, cosmos, innerCore);

          // ---------- 统一双界云雾与深空引擎（表世界宣纸雾气 & 里世界底部 25% 纯白雾海共用完全同一套 billow/wisp 云雾素材！） ----------
          vec2 ip = p - vec2(0.0, 0.02);
          float rInner = length(ip);
          float iNeb1 = fbm(ip * 2.6 + vec2(uTime * 0.008, -uTime * 0.005));
          float iNeb2 = fbm(ip * 5.0 - vec2(uTime * 0.006, uTime * 0.007) + iNeb1 * 0.75);

          vec3 innerSky = mix(uInnerSkyA, uInnerSkyB, smoothstep(0.0, 0.88, rInner));
          innerSky += uInnerNebA * smoothstep(0.32, 0.84, iNeb1) * (0.28 + 0.30 * smoothstep(0.85, 0.15, rInner));
          innerSky += uInnerNebB * smoothstep(0.56, 0.90, iNeb2) * 0.20;

          float outerDomeHalo = exp(-pow((rInner - 0.56) * 5.8, 2.0)) * 0.15;
          float outerDomeRim  = exp(-pow((rInner - 0.565) * 55.0, 2.0)) * 0.09;
          innerSky += uDomeHalo * outerDomeHalo + mix(uDomeHalo, vec3(1.0), 0.55) * outerDomeRim;
          innerSky += uInnerNebA * exp(-pow(rInner * 2.55, 2.0)) * 0.14;
          innerSky += sampleAstralStars(p, uParallax * 0.48, uTime, uDomeHalo, 1.02) * 1.06;

          // 复用表世界完全相同的 billow / wisp Domain-Warped FBM 云雾场，仅切换显示范围至底部卷云雾海（克制高度以保障底部刻度文字清晰可读）
          float sideRise = pow(abs(vUv.x - 0.5) * 2.0, 1.7) * 0.064;
          float dBottomMist = vUv.y - (0.095 + sideRise) + (billow - 0.50) * 0.15 * uMistSoft + (wisp - 0.50) * 0.07 * uMistSoft;
          float bOuterHaze = (1.0 - smoothstep(-0.02, 0.13 + 0.035 * uMistSoft, dBottomMist)) * clamp(uMistSeaBoost, 0.0, 1.20);
          float bMidCloud  = (1.0 - smoothstep(-0.05, 0.068 + 0.02 * uMistSoft, dBottomMist)) * clamp(uMistSeaBoost, 0.0, 1.15);
          float bCoreWhite = (1.0 - smoothstep(-0.09, 0.012, dBottomMist)) * clamp(uMistSeaBoost, 0.0, 1.10);
          float navClearX = 1.0 - smoothstep(0.18, 0.34, abs(vUv.x - 0.5));
          float navClearY = 1.0 - smoothstep(0.06, 0.145, vUv.y);
          float navSoften = 1.0 - 0.24 * navClearX * navClearY;

          // 使用与表世界宣纸同源的纯白珍珠云雾色阶（外层淡烟紫过渡 -> 中层柔白云峰 -> 底层纯净白雾）
          vec3 pureSeaPaper = mix(paper, vec3(0.985, 0.980, 0.998), 0.78);
          vec3 innerCol = mix(innerSky, smokyPlumFog, clamp(bOuterHaze * (0.36 + 0.28 * billow), 0.0, 0.50));
          innerCol = mix(innerCol, paleLavenderFog * 1.08, clamp(bMidCloud * (0.42 + 0.24 * wisp), 0.0, 0.50));
          innerCol = mix(innerCol, pureSeaPaper, clamp(bCoreWhite * 0.58 * navSoften, 0.0, 0.58));
          // 圣殿正圆下方在同源白雾中折射出一抹极温柔的粉紫光晕
          float sancRefl = exp(-pow((vUv.x - 0.5) * 4.4, 2.0)) * bMidCloud * (1.0 - smoothstep(0.04, 0.28, vUv.y));
          innerCol = mix(innerCol, uMistRefl, sancRefl * 0.22);

          // 连续平滑过渡：uMode = 0 为 100% 锁定表世界，0 -> 1 裂谷舒展开阔、同源云雾自然汇拢沉降到底部 25%！
          float mEase = smoothstep(0.0, 1.0, uMode);
          gl_FragColor = vec4(mix(surfCol, innerCol, mEase), 1.0);
        }
      `
    })
  ));

  // ================= 4.3 表世界 3D 飘散雾气层 + 裂谷深处幽灵倒影卡 =================
  const surfaceEnvGroup = new THREE.Group();
  mistGhostScene.add(surfaceEnvGroup);

  // 24 团极柔和的 3D 飘散雾气精灵（沿斜裂谷边缘缓慢游走，增强雾气空气感）
  const mistPuffTex = buildMistPuffTexture();
  const mistPuffs = [];
  const randMist = createSeededRandom(30491);
  const riftAngRad = THREE.MathUtils.degToRad(-20.0);
  for (let i = 0; i < 24; i++) {
    const along = (randMist() - 0.5) * 9.2;
    const edgeSign = i % 2 === 0 ? 1 : -1;
    const cross = edgeSign * (1.05 + randMist() * 1.15);
    const wx = along * Math.cos(riftAngRad) - cross * Math.sin(riftAngRad);
    const wy = along * Math.sin(riftAngRad) + cross * Math.cos(riftAngRad) - 0.12;
    const isLightMist = i % 3 !== 0;

    const mat = new THREE.SpriteMaterial({
      map: mistPuffTex,
      color: isLightMist ? new THREE.Color(0xcab9ea) : new THREE.Color(0x52377d),
      transparent: true,
      opacity: isLightMist ? 0.16 : 0.22,
      depthWrite: false
    });
    const sp = new THREE.Sprite(mat);
    const sc = 2.0 + randMist() * 2.4;
    sp.scale.set(sc * 1.35, sc * 0.82, 1);
    sp.position.set(wx, wy, -2.2 + randMist() * 1.1);
    sp.userData = {
      baseX: wx, baseY: wy, baseOp: mat.opacity,
      phase: randMist() * Math.PI * 2,
      driftSpd: 0.14 + randMist() * 0.20,
      ampX: 0.22 + randMist() * 0.26,
      ampY: 0.10 + randMist() * 0.14
    };
    surfaceEnvGroup.add(sp);
    mistPuffs.push(sp);
  }

  // S3 · 115 颗真 3D 视差景深光学散景圆星（零方块！表世界沿裂谷幽浮，里世界全天穹深空纵深透视）
  const bokehCount = 115;
  const bokehPos   = new Float32Array(bokehCount * 3);
  const bokehSeed  = new Float32Array(bokehCount * 4);
  const bokehBias  = new Float32Array(bokehCount);
  const randBokeh  = createSeededRandom(88421);
  for (let i = 0; i < bokehCount; i++) {
    const inCorridor = i < 56;
    if (inCorridor) {
      const along = (randBokeh() - 0.5) * 9.4;
      const cross = (randBokeh() - 0.5) * 1.75;
      bokehPos[i * 3]     = along * Math.cos(riftAngRad) - cross * Math.sin(riftAngRad);
      bokehPos[i * 3 + 1] = along * Math.sin(riftAngRad) + cross * Math.cos(riftAngRad) - 0.08;
      bokehPos[i * 3 + 2] = -2.6 + randBokeh() * 4.4;
      bokehBias[i] = 1.0;
    } else {
      const ang = randBokeh() * Math.PI * 2;
      const rad = 1.65 + randBokeh() * 4.45;
      bokehPos[i * 3]     = Math.cos(ang) * rad;
      bokehPos[i * 3 + 1] = (randBokeh() - 0.42) * 5.2;
      bokehPos[i * 3 + 2] = -3.4 + randBokeh() * 5.0;
      bokehBias[i] = 0.0;
    }
    bokehSeed[i * 4]     = randBokeh() * Math.PI * 2;
    bokehSeed[i * 4 + 1] = 0.55 + randBokeh() * 1.35;
    bokehSeed[i * 4 + 2] = 4.2 + Math.pow(randBokeh(), 2.2) * 11.5;
    bokehSeed[i * 4 + 3] = randBokeh();
  }
  const bokehGeo = new THREE.BufferGeometry();
  bokehGeo.setAttribute('position', new THREE.BufferAttribute(bokehPos, 3));
  bokehGeo.setAttribute('aSeed', new THREE.BufferAttribute(bokehSeed, 4));
  bokehGeo.setAttribute('aRiftBias', new THREE.BufferAttribute(bokehBias, 1));
  const bokehMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: envUniforms.uTime,
      uMode: envUniforms.uMode,
      uDpr:  { value: dpr }
    },
    vertexShader: `
      attribute vec4 aSeed;
      attribute float aRiftBias;
      uniform float uTime;
      uniform float uMode;
      uniform float uDpr;
      varying float vAlpha;
      varying float vDefocus;
      varying float vTemp;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.14 * aSeed.y + aSeed.x) * 0.09;
        p.y += cos(uTime * 0.11 * aSeed.y + aSeed.x * 1.3) * 0.07;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vDefocus = clamp(abs(p.z) / 2.6, 0.0, 1.0);
        gl_PointSize = aSeed.z * uDpr * (1.0 + vDefocus * 0.85) * (6.2 / max(1.4, -mv.z));
        float realmVis = mix(aRiftBias, 1.0, smoothstep(0.15, 0.85, uMode));
        float tw = 0.56 + 0.44 * sin(uTime * aSeed.y * 1.45 + aSeed.x * 5.0);
        vAlpha = realmVis * tw * (0.48 + 0.38 * (1.0 - vDefocus * 0.45));
        vTemp = aSeed.w;
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      varying float vDefocus;
      varying float vTemp;
      void main() {
        if (vAlpha < 0.01) discard;
        float r = length(gl_PointCoord - 0.5) * 2.0;
        if (r > 1.0) discard;
        float sharp = exp(-r * r * 7.8);
        float disk = smoothstep(1.0, 0.18, r) * (0.46 + 0.54 * smoothstep(0.32, 0.76, r));
        float intensity = mix(sharp, disk, vDefocus * 0.68);
        vec3 starCol = vTemp < 0.30
          ? vec3(0.80, 0.89, 1.00)
          : (vTemp < 0.74 ? vec3(1.00, 0.99, 0.97) : vec3(1.00, 0.88, 0.70));
        gl_FragColor = vec4(starCol, intensity * vAlpha * 0.78);
      }
    `
  });
  const bokehStarPoints = new THREE.Points(bokehGeo, bokehMat);
  mistGhostScene.add(bokehStarPoints);

  // 保留 ghostGroup 兼容句柄（原 9 张平面幽灵卡已由统一第 5 环 12 卡公转下弧暗态自然接管）
  const ghostGroup = new THREE.Group();
  surfaceEnvGroup.add(ghostGroup);

  // ================= 4.4 精确核对排序与大小关系的 4 层同心星盘环（共面斜倾，极慢舒展旋转） =================
  const dialRoot = new THREE.Group();
  dialRingScene.add(dialRoot);

  // 主星盘基准平面倾角（已按原视频核查修正为 -62°：后缘抬高于水晶心后上方、前缘从水晶心前下方扫过）
  const BASE_TILT_X = THREE.MathUtils.degToRad(-62);
  const BASE_TILT_Y = THREE.MathUtils.degToRad(-4);
  const BASE_TILT_Z = THREE.MathUtils.degToRad(-17);

  // 严格由内到外单调排序（①② 位于内光环 ③ 内侧；④ 夹在双光环 ③ 与 ⑤ 之间；⑥ 位于外光环 ⑤ 外侧）
  const dialSpecs = [
    // ① 最内层：紧贴水晶心 360 分度精密白线罗盘 (R ∈ [1.23, 1.52] -> plane 3.22)
    { variant: 0, size: 3.22, zLift:  0.00, speed:  0.016, baseOpacity: 0.94 },
    // ② 第 2 层：紧贴内环的 LA · AME · SOUL GEM · N'AME 弧形法文字环 (R ∈ [1.68, 1.82] -> plane 3.90)
    { variant: 1, size: 3.90, zLift:  0.02, speed: -0.012, baseOpacity: 0.96 },
    // ④ 第 4 层：夹在内/外粉紫流光环之间的精密白紫罗马数字星盘环 (R ∈ [2.41, 2.79] -> plane 5.86)
    { variant: 2, size: 5.86, zLift: -0.02, speed:  0.009, baseOpacity: 0.80 },
    // ⑥ 第 6 层：最外层大尺幅宣纸淡紫灰经纬与节气星环 (R ∈ [3.79, 4.43] -> plane 9.40)
    { variant: 3, size: 9.40, zLift: -0.04, speed: -0.006, baseOpacity: 0.72 }
  ];

  const dialPlaneGroup = new THREE.Group();
  dialPlaneGroup.rotation.set(BASE_TILT_X, BASE_TILT_Y, BASE_TILT_Z);
  dialRoot.add(dialPlaneGroup);

  const dialRings = dialSpecs.map((sp) => {
    const mat = new THREE.MeshBasicMaterial({
      map: buildOrderedRingTexture(sp.variant),
      transparent: true,
      opacity: sp.baseOpacity,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sp.size, sp.size), mat);
    mesh.position.z = sp.zLift;
    dialPlaneGroup.add(mesh);
    return { mesh, mat, speed: sp.speed, baseOpacity: sp.baseOpacity };
  });

  // 水晶 6 点钟方向正下方「尘 冕 / Reverie · 23.89614」微标
  const dustLabelMat = new THREE.MeshBasicMaterial({
    map: buildDustCrownLabelTexture(),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    depthTest: true
  });
  const dustLabelMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.58, 0.50), dustLabelMat);
  dustLabelMesh.position.set(0.0, -1.56, 1.32);
  dialRoot.add(dustLabelMesh);

  // ================= 4.5 第 3 & 5 层：2 道纯净粉紫流光椭圆光环（完全取消星星，夹抱第 4 层罗马星盘环！） =================
  const glowRingUniforms = {
    uPhase1:     { value: 0.0 },
    uPhase2:     { value: 0.0 },
    uIntensity:  { value: 1.00 },
    uRealmBlend: { value: _initModeNum },
    uHaloBoost:  { value: 1.00 },
    uMistBoost:  { value: 1.00 },
    uRingBase0:  { value: palState.cRingBase0 },
    uRingCore0:  { value: palState.cRingCore0 },
    uRingBase1:  { value: palState.cRingBase1 },
    uRingCore1:  { value: palState.cRingCore1 }
  };

  /**
   * 纯净无星的丝滑流光环材质：
   * - isAura = false: 细亮白粉光芯（平滑流动亮弧，无尖锐星点）
   * - isAura = true : 外包裹羽化粉紫光晕鞘（靠视线夹角平滑边缘衰减，毫无硬边）
   */
  function createPureGlowRingMat(ringIdx, isAura) {
    const phaseName = ringIdx === 0 ? 'uPhase1' : 'uPhase2';
    const baseHue = ringIdx === 0 ? 'uRingBase0' : 'uRingBase1';
    const coreHue = ringIdx === 0 ? 'uRingCore0' : 'uRingCore1';
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      uniforms: glowRingUniforms,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalV;
        varying vec3 vViewDir;
        varying vec3 vWorldPos;
        varying vec2 vScreenUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vec4 mv = viewMatrix * wp;
          vNormalV = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
          vScreenUv = (gl_Position.xy / max(0.0001, gl_Position.w)) * 0.5 + 0.5;
        }
      `,
      fragmentShader: `
        uniform float ${phaseName};
        uniform float uIntensity;
        uniform float uRealmBlend;
        uniform float uHaloBoost;
        uniform float uMistBoost;
        uniform vec3 uRingBase0;
        uniform vec3 uRingCore0;
        uniform vec3 uRingBase1;
        uniform vec3 uRingCore1;
        varying vec2 vUv;
        varying vec3 vNormalV;
        varying vec3 vViewDir;
        varying vec3 vWorldPos;
        varying vec2 vScreenUv;
        void main() {
          float ang = (vUv.x - ${phaseName}) * 6.2831853;
          float wave = 0.5 + 0.5 * cos(ang * 2.0);
          float swell = pow(wave, 1.85);
          float topSancArc = pow(0.5 + 0.5 * sin(ang + 0.2), 2.4);
          float effSwell = mix(swell, clamp(0.32 + topSancArc * 0.52 + swell * 0.40, 0.0, 1.25), uRealmBlend);

          float ndv = abs(dot(normalize(vNormalV), normalize(vViewDir)));
          float feather = ${isAura ? 'pow(ndv, 2.2) * 0.44' : 'smoothstep(0.12, 0.85, ndv)'};
          vec3 col = mix(${baseHue}, ${coreHue}, ${isAura ? 'effSwell * 0.44' : 'mix(0.42 + effSwell * 0.58, 0.72 + effSwell * 0.28, uRealmBlend)'});

          float baseAlpha = ${isAura ? (ringIdx === 0 ? '0.26' : '0.21') : (ringIdx === 0 ? '0.58' : '0.48')};
          float swellAlpha = ${isAura ? (ringIdx === 0 ? '0.36' : '0.30') : (ringIdx === 0 ? '0.42' : '0.38')};

          // 里世界时：第 3 层内光环 (ringIdx=0) 化作锐利圣殿正圆主光环（底弧柔化沉入纯白雾海），第 5 层外光环 (ringIdx=1) 转为精致暗紫斜环丝光！
          float realmScale = ${ringIdx === 0
            ? 'mix(1.0, 1.26 * uHaloBoost, uRealmBlend)'
            : 'mix(1.0, 0.24 * uHaloBoost, uRealmBlend)'};
          float mistAtten = mix(1.0, 0.14 + 0.86 * smoothstep(-2.05, -0.82, vWorldPos.y), uRealmBlend * clamp(uMistBoost, 0.0, 1.0));
          // 昼仪下柔化穿过底部输入胶囊区及两侧外翼的亮星环光晕
          vec2 capD = (vScreenUv - vec2(0.50, 0.165)) / vec2(0.32, 0.115);
          float capMask = 1.0 - smoothstep(0.45, 1.25, length(capD));
          float capsuleAtten = mix(1.0, 1.0 - 0.86 * capMask, 1.0 - uRealmBlend);
          float alpha = (baseAlpha + effSwell * swellAlpha) * feather * mix(uIntensity, 1.0, uRealmBlend * 0.5) * realmScale * mistAtten * capsuleAtten;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
        }
      `
    });
  }

  const glowRootMain = new THREE.Group();
  const glowRootBloom = new THREE.Group();
  glowRingScene.add(glowRootMain);
  bloomScene.add(glowRootBloom);

  // 光环 1（第 3 层 · 内粉紫主光环，R ∈ [2.03, 2.31]，位于 ② 外侧、④ 内侧）
  const glowRing1Spec = {
    r: 2.14, sx: 1.06, sy: 0.97,
    tilt: [-61, -4, -18],
    coreTube: 0.013, auraTube: 0.044
  };
  // 光环 2（第 5 层 · 外粉紫交错副光环，R ∈ [3.04, 3.51]，包于 ④ 罗马星盘外侧、⑥ 节气星环内侧）
  const glowRing2Spec = {
    r: 3.24, sx: 1.07, sy: 0.95,
    tilt: [-62, 5, -15],
    coreTube: 0.011, auraTube: 0.042
  };

  function buildDualGlowRing(spec, idx) {
    const gMain = new THREE.Group();
    gMain.rotation.set(
      THREE.MathUtils.degToRad(spec.tilt[0]),
      THREE.MathUtils.degToRad(spec.tilt[1]),
      THREE.MathUtils.degToRad(spec.tilt[2])
    );
    const gBloom = new THREE.Group();
    gBloom.rotation.copy(gMain.rotation);

    const coreGeo = new THREE.TorusGeometry(spec.r, spec.coreTube, 14, 180);
    const auraGeo = new THREE.TorusGeometry(spec.r, spec.auraTube, 14, 180);
    const coreMat = createPureGlowRingMat(idx, false);
    const auraMat = createPureGlowRingMat(idx, true);

    [gMain, gBloom].forEach((parent) => {
      const mCore = new THREE.Mesh(coreGeo, coreMat);
      mCore.scale.set(spec.sx, spec.sy, 1);
      const mAura = new THREE.Mesh(auraGeo, auraMat);
      mAura.scale.set(spec.sx, spec.sy, 1);
      parent.add(mAura, mCore);
    });

    glowRootMain.add(gMain);
    glowRootBloom.add(gBloom);
    return { gMain, gBloom, baseTilt: gMain.rotation.clone() };
  }

  const glowRing1 = buildDualGlowRing(glowRing1Spec, 0);
  const glowRing2 = buildDualGlowRing(glowRing2Spec, 1);

  // 阶段 3 卡片预留锚点（默认隐藏，可在设置内打开核对卡片接驳位置）
  const anchorGroup = new THREE.Group();
  anchorGroup.visible = false;
  glowRing2.gMain.add(anchorGroup);
  const anchorGeo = new THREE.OctahedronGeometry(0.055, 0);
  const anchorMat = new THREE.MeshBasicMaterial({ color: 0xf8b4ff });
  for (let i = 0; i < 12; i++) {
    const a = THREE.MathUtils.degToRad(105 - i * 30);
    const m = new THREE.Mesh(anchorGeo, anchorMat);
    m.position.set(Math.cos(a) * glowRing2Spec.r * glowRing2Spec.sx, Math.sin(a) * glowRing2Spec.r * glowRing2Spec.sy, 0);
    anchorGroup.add(m);
  }

  // ================= 4.6 锁定 1v3 光学材质与表/里双态主水晶 + ~60 枚实心漂浮碎晶 =================
  const sharedUniforms = {
    tBg:         { value: rtBg.texture },
    uResolution: { value: new THREE.Vector2(wPx, hPx) },
    uTrans:      { value: 0.86 },
    uRefl:       { value: 0.36 },
    uRefr:       { value: 0.55 },
    uEdgeBoost:  { value: 0.46 },
    uMode:       { value: _initModeNum },
    uShatter:    { value: 0.0 },
    uDrift:        { value: 1.0 },
    uTime:         { value: 0.0 },
    uCrystFilter:  { value: palState.cCrystFilter },
    uCrystCaustic: { value: palState.cCrystCaustic },
    uCrystEnvHi:   { value: palState.cCrystEnvHi },
    uHoverWarm:    { value: 0.0 }
  };

  // 实体水晶背面材质（在 Pass 0 渲染进 rtBg：让正面折射清晰透见真实 3D 背面晶格与深紫星空的通透玻璃纵深！）
  const crystalBackMat = new THREE.ShaderMaterial({
    uniforms: sharedUniforms,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 vWorldPos; varying vec3 vWorldNormal; varying vec2 vBary;
      void main() {
        vBary = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uMode;
      varying vec3 vWorldPos; varying vec3 vWorldNormal; varying vec2 vBary;
      void main() {
        vec3 N = -normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float b3 = 1.0 - vBary.x - vBary.y;
        float edge = 1.0 - smoothstep(0.0, 0.024, min(min(vBary.x, vBary.y), b3));

        // 背面内部钻石刻面反射（形成原片透明水晶内部层层叠叠的冰白/淡紫折射切面，精准克制防过曝！）
        vec3 R = reflect(-V, N);
        float backGlintA = smoothstep(0.76, 0.96, dot(R, normalize(vec3(-0.52, 0.64, 0.56))));
        float backGlintB = smoothstep(0.78, 0.96, dot(R, normalize(vec3( 0.62, 0.46, 0.63))));
        float backCaustic = smoothstep(0.12, -0.72, vWorldPos.y) * max(dot(N, normalize(vec3(0.05, -0.75, 0.65))), 0.0);

        vec3 surfBack = mix(vec3(0.46, 0.41, 0.62), vec3(0.92, 0.90, 0.98), edge * 0.65);
        vec3 innerBack = mix(vec3(0.28, 0.21, 0.48), vec3(0.88, 0.84, 0.98), clamp(backGlintA * 0.72 + backGlintB * 0.62 + edge * 0.64, 0.0, 1.0));
        innerBack += vec3(0.78, 0.50, 0.96) * backCaustic * 0.30;

        vec3 col = mix(surfBack, innerBack, uMode);
        float alpha = mix(
          clamp(0.11 + (1.0 - ndv) * 0.14 + edge * 0.16, 0.10, 0.34),
          clamp(0.14 + (1.0 - ndv) * 0.20 + (backGlintA + backGlintB) * 0.24 + edge * 0.20, 0.11, 0.48),
          uMode
        );
        gl_FragColor = vec4(col, alpha);
      }
    `
  });

  // 实体水晶正面材质（高通透真玻璃折射 + 原片级暗透/亮白锐利宝石反差，彻底摆脱不透明粉紫塑料感！）
  const crystalFrontMat = new THREE.ShaderMaterial({
    uniforms: sharedUniforms,
    side: THREE.FrontSide,
    vertexShader: `
      varying vec3 vWorldPos; varying vec3 vWorldNormal; varying vec3 vViewNormal;
      varying vec3 vLocalPos; varying vec2 vBary;
      void main() {
        vLocalPos = position; vBary = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D tBg;
      uniform vec2 uResolution;
      uniform float uTrans;
      uniform float uRefl;
      uniform float uRefr;
      uniform float uEdgeBoost;
      uniform float uMode;
      uniform float uShatter;
      uniform vec3 uCrystFilter;
      uniform vec3 uCrystCaustic;
      uniform vec3 uCrystEnvHi;
      uniform float uHoverWarm;
      varying vec3 vWorldPos; varying vec3 vWorldNormal; varying vec3 vViewNormal;
      varying vec3 vLocalPos; varying vec2 vBary;

      vec3 sampleGlassStudio(vec3 dir) {
        vec3 d = normalize(dir);
        vec3 env = mix(vec3(0.06, 0.045, 0.105), vec3(0.86, 0.84, 0.94), smoothstep(-0.45, 0.65, d.y));
        float boxTL = smoothstep(0.76, 0.94, dot(d, normalize(vec3(-0.58, 0.72, 0.45))));
        float boxTR = smoothstep(0.80, 0.95, dot(d, normalize(vec3(0.68, 0.56, 0.44))));
        env += vec3(1.15, 1.13, 1.24) * boxTL + vec3(0.95, 0.93, 1.04) * boxTR;
        return env;
      }

      // 高通透真白紫水晶光学：以 75%+ 真实折射 bgRefr 为底（清晰透见背后星空、内法文环与内部 3D 背面刻面！），
      // 仅在菲涅耳掠射角与少数锐利切面爆发清澈纯白钻石闪光，完美复刻原片「清透冰晶」质感！
      vec3 sampleTransparentCrystal(vec3 N, vec3 V, vec3 localPos, vec3 bgRefr, float thinBevel, float NdotV, float fresnel) {
        vec3 R = reflect(-V, N);
        vec3 T = refract(-V, N, 1.0 / 1.544);

        // 1) 真实透明吸收滤色（高透明！仅按厚度添一丝极清淡的冰紫水晶色散，绝不发白遮糊背景！）
        float pathThick = clamp(0.20 + (1.0 - NdotV) * 0.55 + smoothstep(0.55, -0.85, localPos.y) * 0.22, 0.0, 1.0);
        vec3 clearFilter = mix(vec3(0.98, 0.97, 1.01), uCrystFilter, pathThick * (1.0 - uTrans * 0.48));
        vec3 transmitted = bgRefr * clearFilter * 1.12;

        // 2) 选择性离散镜面切面反光（极窄锐利柔光角，彻底避免大片死白过曝！全心保持高透明通透玻璃感，仅 1-2 个高角度棱面闪钻石银光）
        float facetFlashA = smoothstep(0.86, 0.985, dot(R, normalize(vec3(-0.56, 0.68, 0.47))));
        float facetFlashB = smoothstep(0.88, 0.985, dot(R, normalize(vec3( 0.66, 0.56, 0.50))));
        float facetRimC   = smoothstep(0.76, 0.95,  dot(R, normalize(vec3(-0.74, -0.32, 0.59))));
        float innerCaust  = smoothstep(0.62, 0.95,  dot(normalize(T), normalize(vec3(-0.30, 0.46, -0.84))));

        vec3 envRefl = mix(uCrystEnvHi * 0.16, uCrystEnvHi, smoothstep(-0.30, 0.82, R.y));
        envRefl += vec3(0.78, 0.75, 0.88) * facetFlashA + vec3(0.68, 0.64, 0.80) * facetFlashB + vec3(0.62, 0.54, 0.86) * facetRimC * 0.55;

        // 严格物理菲涅耳反射权重：正视面高度透明 (reflW ≈ 0.12~0.24)，掠射边缘与极少数锐角棱面清澈反光，绝不死白！
        float reflW = clamp(fresnel * (0.50 + uRefl * 0.72) + (facetFlashA * 0.42 + facetFlashB * 0.36) + (1.0 - uTrans) * 0.16, 0.0, 0.64);
        vec3 col = mix(transmitted, envRefl, reflW);

        // 3) 内部透明冰紫折射微芒 + 克制的下腹粉紫透光焦散（纯加法玻璃辉光，完全不降透明度！）
        float bellyMask = smoothstep(0.08, -0.46, localPos.y) * smoothstep(-0.96, -0.52, localPos.y);
        col += vec3(0.58, 0.48, 0.88) * innerCaust * 0.12;
        col += uCrystCaustic * bellyMask * (0.12 + 0.18 * (1.0 - NdotV));

        // 4) 尖锐纯白钻石微高光 + 极细冰银切面棱线
        vec3 L1 = normalize(vec3(-0.58, 0.74, 0.34));
        vec3 L2 = normalize(vec3( 0.68, 0.50, 0.53));
        float sp1 = pow(max(dot(N, normalize(L1 + V)), 0.0), 180.0);
        float sp2 = pow(max(dot(N, normalize(L2 + V)), 0.0), 120.0);
        col += vec3(0.96, 0.94, 1.04) * sp1 * (0.48 + uRefl * 0.52) + vec3(0.84, 0.80, 0.96) * sp2 * (0.28 + uRefl * 0.36);
        col += vec3(0.94, 0.91, 1.02) * thinBevel * (0.22 + uEdgeBoost * 0.46) * (0.40 + 0.60 * (1.0 - NdotV));

        // 紧邻左颊实心崩口处带一丝极轻的内部应力冰晶微闪（绝不乱切空心）
        float cheekNear = smoothstep(-0.56, -0.96, localPos.x) * smoothstep(-0.32, -0.05, localPos.y) * smoothstep(0.56, 0.34, localPos.y);
        col += vec3(1.06, 1.02, 1.18) * thinBevel * cheekNear * uShatter * 0.48;
        return col;
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 VN = normalize(vViewNormal);
        float NdotV = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.038 + 0.962 * pow(1.0 - NdotV, 4.0);

        vec2 screenUv = gl_FragCoord.xy / uResolution;
        vec2 refrOffset = VN.xy * mix(0.068, 0.082, uMode) * uRefr;
        vec2 dispOff = VN.xy * mix(0.009, 0.015, uMode) * uRefr;

        vec3 bgRefr = vec3(
          texture2D(tBg, clamp(screenUv + refrOffset + dispOff, 0.002, 0.998)).r,
          texture2D(tBg, clamp(screenUv + refrOffset,           0.002, 0.998)).g,
          texture2D(tBg, clamp(screenUv + refrOffset - dispOff, 0.002, 0.998)).b
        );

        float b3 = 1.0 - vBary.x - vBary.y;
        float triEdge = min(min(vBary.x, vBary.y), b3);
        float bevel     = 1.0 - smoothstep(0.0, 0.032, triEdge);
        float thinBevel = 1.0 - smoothstep(0.0, 0.016, triEdge);

        // 1) 表世界严格锁定光学（uMode = 0 时 100% 原封不动！）
        float thickness = clamp(0.35 + (1.0 - NdotV) * 0.45 + smoothstep(0.6, -0.9, vLocalPos.y) * 0.25, 0.0, 1.0);
        vec3 glassTint = mix(vec3(0.97, 0.965, 0.995), vec3(0.78, 0.74, 0.90), thickness * (1.0 - uTrans * 0.55));
        vec3 transmitted = bgRefr * glassTint;
        vec3 reflCol = sampleGlassStudio(reflect(-V, N));
        float reflWeight = clamp(fresnel * uRefl * 1.45 + (1.0 - uTrans) * 0.35, 0.0, 0.85);
        vec3 colSurf = mix(transmitted, reflCol, reflWeight);

        vec3 L1 = normalize(vec3(-0.55, 0.78, 0.62));
        float spec1 = pow(max(dot(N, normalize(L1 + V)), 0.0), 120.0);
        vec3 L2 = normalize(vec3(0.68, 0.48, 0.55));
        float spec2 = pow(max(dot(N, normalize(L2 + V)), 0.0), 90.0);
        colSurf += vec3(1.0, 0.99, 1.04) * spec1 * (0.65 + uRefl * 0.85) + vec3(0.88, 0.86, 0.96) * spec2 * (0.35 + uRefl * 0.45);
        colSurf += vec3(0.90, 0.88, 0.98) * bevel * uEdgeBoost * (0.28 + 0.52 * (1.0 - NdotV));

        // 2) 里世界高通透实心切割水晶光学
        vec3 colInner = sampleTransparentCrystal(N, V, vLocalPos, bgRefr, thinBevel, NdotV, fresnel);
        vec3 outCrystal = mix(colSurf, colInner, uMode);
        // 左上角悬停穿界预热呼吸微辉
        outCrystal += uCrystCaustic * (0.06 + 0.14 * fresnel) * uHoverWarm;
        gl_FragColor = vec4(outCrystal, 1.0);
      }
    `
  });

  // 实体 3D 破损内裂面材质（intactWallGeo + 实心碎块切口面：清透冰裂石英折射 + 锐利纯白解理棱，绝不发灰发闷！）
  const fractureSolidMat = new THREE.ShaderMaterial({
    uniforms: sharedUniforms,
    side: THREE.FrontSide,
    vertexShader: `
      varying vec3 vWorldPos; varying vec3 vWorldNormal; varying vec3 vViewNormal; varying vec2 vBary;
      void main() {
        vBary = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D tBg; uniform vec2 uResolution; uniform float uRefr; uniform float uRefl; uniform float uEdgeBoost;
      varying vec3 vWorldPos; varying vec3 vWorldNormal; varying vec3 vViewNormal; varying vec2 vBary;
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 VN = normalize(vViewNormal);
        float NdotV = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.06 + 0.94 * pow(1.0 - NdotV, 2.8);

        // 72% 真实透明石英折射（微磨砂感裂面，依然清晰透光，立体感极强！）
        vec2 uv0 = clamp(gl_FragCoord.xy / uResolution + VN.xy * 0.048 * uRefr, 0.005, 0.995);
        vec2 px = 3.2 / uResolution;
        vec3 refrBg = texture2D(tBg, uv0).rgb * 0.44;
        refrBg += texture2D(tBg, clamp(uv0 + vec2( px.x,  px.y), 0.005, 0.995)).rgb * 0.14;
        refrBg += texture2D(tBg, clamp(uv0 + vec2(-px.x,  px.y), 0.005, 0.995)).rgb * 0.14;
        refrBg += texture2D(tBg, clamp(uv0 + vec2( px.x, -px.y), 0.005, 0.995)).rgb * 0.14;
        refrBg += texture2D(tBg, clamp(uv0 + vec2(-px.x, -px.y), 0.005, 0.995)).rgb * 0.14;

        vec3 L1 = normalize(vec3(-0.50, 0.76, 0.58));
        float diff = max(dot(N, L1), 0.0);
        float spec = pow(max(dot(N, normalize(L1 + V)), 0.0), 72.0);

        vec3 clearWall = refrBg * vec3(0.96, 0.93, 1.04) * 1.15;
        vec3 frostGlint = mix(vec3(0.54, 0.46, 0.80), vec3(0.98, 0.96, 1.04), 0.35 + diff * 0.65);
        vec3 col = mix(clearWall, frostGlint, clamp(0.24 + fresnel * 0.48 + diff * 0.14, 0.0, 0.74));
        col += vec3(1.15, 1.12, 1.24) * spec * (0.65 + uRefl * 0.70);

        float b3 = 1.0 - vBary.x - vBary.y;
        float edge = 1.0 - smoothstep(0.0, 0.036, min(min(vBary.x, vBary.y), b3));
        col += vec3(1.12, 1.08, 1.22) * edge * (0.34 + uEdgeBoost * 0.48);

        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  const wireMat = new THREE.MeshBasicMaterial({ color: 0xd8cff0, wireframe: true, transparent: true, opacity: 0.34 });
  const depthOccluderMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true });

  const pivotBack = new THREE.Group();
  const pivotFront = new THREE.Group();
  const pivotBloomOcc = new THREE.Group();
  heartBackScene.add(pivotBack);
  heartFrontScene.add(pivotFront);
  bloomScene.add(pivotBloomOcc);

  // 表世界完整心
  const surfBackGroup = new THREE.Group();
  const surfFrontGroup = new THREE.Group();
  const surfOccGroup = new THREE.Group();
  surfBackGroup.add(new THREE.Mesh(surfaceHeartGeo, crystalBackMat));
  surfFrontGroup.add(new THREE.Mesh(surfaceHeartGeo, crystalFrontMat));
  surfOccGroup.add(new THREE.Mesh(surfaceHeartGeo, depthOccluderMat));
  const surfWireMesh = new THREE.Mesh(surfaceHeartGeo, wireMat);
  surfWireMesh.scale.setScalar(1.004);
  surfWireMesh.visible = false;
  surfFrontGroup.add(surfWireMesh);
  pivotBack.add(surfBackGroup);
  pivotFront.add(surfFrontGroup);
  pivotBloomOcc.add(surfOccGroup);

  // 里世界 1v3 左缘细碎心 + ~60 枚独立实心漂浮碎晶
  const innerBackGroup = new THREE.Group();
  const innerFrontGroup = new THREE.Group();
  innerBackGroup.visible = false;
  innerFrontGroup.visible = false;

  innerBackGroup.add(new THREE.Mesh(csg.intactOuterGeo, crystalBackMat));
  innerBackGroup.add(new THREE.Mesh(csg.intactWallGeo, crystalBackMat));
  innerFrontGroup.add(new THREE.Mesh(csg.intactOuterGeo, crystalFrontMat));
  innerFrontGroup.add(new THREE.Mesh(csg.intactWallGeo, fractureSolidMat));

  const innerWireOuter = new THREE.Mesh(csg.intactOuterGeo, wireMat);
  const innerWireWall = new THREE.Mesh(csg.intactWallGeo, wireMat);
  innerWireOuter.scale.setScalar(1.004);
  innerWireWall.scale.setScalar(1.004);
  innerWireOuter.visible = false;
  innerWireWall.visible = false;
  innerFrontGroup.add(innerWireOuter, innerWireWall);

  const chunkPairs = [];
  csg.detachedChunks.forEach((ch) => {
    const gBack = new THREE.Group();
    gBack.add(new THREE.Mesh(ch.outerGeo, crystalBackMat));
    gBack.position.copy(ch.centroid);
    gBack.scale.setScalar(ch.baseScale);
    innerBackGroup.add(gBack);

    const gFront = new THREE.Group();
    gFront.add(new THREE.Mesh(ch.outerGeo, crystalFrontMat));
    gFront.add(new THREE.Mesh(ch.wallGeo, fractureSolidMat));
    const wOuter = new THREE.Mesh(ch.outerGeo, wireMat);
    const wWall = new THREE.Mesh(ch.wallGeo, wireMat);
    wOuter.scale.setScalar(1.005);
    wWall.scale.setScalar(1.005);
    wOuter.visible = false;
    wWall.visible = false;
    gFront.add(wOuter, wWall);
    gFront.position.copy(ch.centroid);
    gFront.scale.setScalar(ch.baseScale);
    innerFrontGroup.add(gFront);

    chunkPairs.push({ gBack, gFront, wOuter, wWall, data: ch });
  });

  // 禁用旧版散乱 22 枚外围石屑（已由 16 枚 C++17 真 GLB 厚实体尖角弯月晶屑替代！）
  const randFx = createSeededRandom(551212);
  for (let i = 0; i < 0; i++) {
    const isShoulderTrail = i >= 10;
    const u = isShoulderTrail ? (0.68 + randFx() * 0.32) : (randFx() * 0.85);
    const tAng = 3.55 + u * (5.52 - 3.55);
    const cx = (16 * Math.pow(Math.sin(tAng), 3)) / 14.6;
    const cy = (13 * Math.cos(tAng) - 5 * Math.cos(2 * tAng) - 2 * Math.cos(3 * tAng) - Math.cos(4 * tAng)) / 14.6 + 0.14;
    const rad = isShoulderTrail ? (0.028 + randFx() * 0.028) : (0.032 + randFx() * 0.028);
    const chipGeo = createSolidCrystalChipGeo(rad, randFx);

    const centroid = new THREE.Vector3(
      cx - (0.04 + randFx() * 0.12),
      cy + (isShoulderTrail ? (0.04 + randFx() * 0.16) : (randFx() - 0.5) * 0.08),
      (randFx() - 0.5) * 0.34
    );
    const driftDir = new THREE.Vector3(
      -0.78 - randFx() * 0.35,
      isShoulderTrail ? (0.55 + randFx() * 0.45) : (0.18 + randFx() * 0.32),
      (randFx() - 0.5) * 0.35
    ).normalize();

    const gBack = new THREE.Group();
    gBack.add(new THREE.Mesh(chipGeo, crystalBackMat));
    gBack.position.copy(centroid);
    innerBackGroup.add(gBack);

    const gFront = new THREE.Group();
    gFront.add(new THREE.Mesh(chipGeo, crystalFrontMat));
    const wOuter = new THREE.Mesh(chipGeo, wireMat);
    wOuter.scale.setScalar(1.006);
    wOuter.visible = false;
    gFront.add(wOuter);
    gFront.position.copy(centroid);
    innerFrontGroup.add(gFront);

    chunkPairs.push({
      gBack, gFront, wOuter, wWall: null,
      data: {
        centroid, baseScale: 1.0, driftDir,
        driftDist: isShoulderTrail ? (0.14 + randFx() * 0.28) : (0.08 + randFx() * 0.18),
        rotAxis: new THREE.Vector3(randFx() - 0.5, randFx() - 0.5, randFx() - 0.5).normalize(),
        rotAngle: (0.4 + randFx() * 1.4) * (randFx() > 0.5 ? 1 : -1),
        phase: randFx() * Math.PI * 2,
        speed: 0.50 + randFx() * 0.70,
        bobAmp: 0.026 + randFx() * 0.024,
        swayAmp: 0.015 + randFx() * 0.016
      }
    });
  }
  const _tc = document.getElementById('tel-chunks'); if (_tc) _tc.textContent = `${chunkPairs.length} solid`;

  // 里世界 80 颗细腻微尘
  const dustCount = 80;
  const dustPos = new Float32Array(dustCount * 3);
  const dustSeed = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const u = randFx();
    const tAng = 3.6 + u * 1.92;
    const cx = (16 * Math.pow(Math.sin(tAng), 3)) / 14.6;
    const cy = (13 * Math.cos(tAng) - 5 * Math.cos(2 * tAng) - 2 * Math.cos(3 * tAng) - Math.cos(4 * tAng)) / 14.6 + 0.14;
    dustPos[i * 3] = cx - randFx() * 0.16;
    dustPos[i * 3 + 1] = cy + (randFx() - 0.5) * 0.12;
    dustPos[i * 3 + 2] = (randFx() - 0.5) * 0.38;
    dustSeed[i * 3] = randFx();
    dustSeed[i * 3 + 1] = 0.35 + randFx() * 0.75;
    dustSeed[i * 3 + 2] = 3.2 + randFx() * 6.0;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dustSeed, 3));
  const dustMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: sharedUniforms.uTime, uDrift: { value: 1.00 } },
    vertexShader: `
      attribute vec3 aSeed; uniform float uTime; uniform float uDrift; varying float vAlpha;
      void main() {
        float life = fract(aSeed.x + uTime * 0.12 * aSeed.y);
        vec3 p = position;
        p.x -= life * 0.55 * (0.35 + 0.65 * uDrift);
        p.y += life * 0.48 * (0.35 + 0.65 * uDrift) + sin(uTime * 1.3 + aSeed.x * 12.0) * 0.025;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSeed.z * (1.0 - life * 0.45) * (4.8 / max(1.0, -mv.z));
        vAlpha = sin(life * 3.14159);
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      void main() {
        vec2 uv = abs(gl_PointCoord - 0.5);
        float d = uv.x + uv.y;
        if (d > 0.46) discard;
        gl_FragColor = vec4(vec3(0.92, 0.89, 1.0), smoothstep(0.46, 0.05, d) * vAlpha * 0.62);
      }
    `
  });
  // 旧版散乱微尘已由尖角弯月晶尘 plumeDustPoints 替代

  pivotBack.add(innerBackGroup);
  pivotFront.add(innerFrontGroup);

// Stage 3 Unified 12-Card Ring-5 Clockwise Orbit System (C++17 Real GLB + Gemini Web SVGs + No Bottom-Left Mini Cards)

  // ================= 4.5B 阶段 3 · C++17 真 GLB 12 卡片系统（中心严格锚定第 5 环 · 顺时针公转） =================
  const cardGlb = parseCardGLBBytes(cardBuf);
  const telGlbEl = document.getElementById('tel-glb');
  if (telGlbEl) {
    telGlbEl.textContent = `C++17 .glb (${cardGlb.totalTris} tris · ${(cardGlb.byteLength / 1024).toFixed(1)} KB)`;
  }

  const cardScene = new THREE.Scene();
  const cardRoot = new THREE.Group();
  cardScene.add(cardRoot);

  const cardSharedUniforms = {
    tBg:          { value: rtBg.texture },
    uResolution:  { value: new THREE.Vector2(wPx, hPx) },
    uTime:        { value: 0.0 },
    uGlassBoost:  { value: 1.00 },
    uPortalBoost: { value: 1.00 },
    uCardRealm:   { value: 1.0 }
  };

  function createGlassBevelMat() {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.FrontSide,
      uniforms: {
        tBg:         cardSharedUniforms.tBg,
        uResolution: cardSharedUniforms.uResolution,
        uTime:       cardSharedUniforms.uTime,
        uGlassBoost: cardSharedUniforms.uGlassBoost,
        uFocus:      { value: 0.0 },
        uSweep:      { value: -0.6 },
        uOpacity:    { value: 1.0 },
        uDimFactor:  { value: 0.0 }
      },
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec3 vViewNormal;
        varying vec3 vLocalNormal;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vLocalNormal = normal;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vViewNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D tBg;
        uniform vec2 uResolution;
        uniform float uGlassBoost;
        uniform float uFocus;
        uniform float uSweep;
        uniform float uOpacity;
        uniform float uDimFactor;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec3 vViewNormal;
        varying vec3 vLocalNormal;
        varying vec2 vUv;

        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 VN = normalize(vViewNormal);
          float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);

          vec2 screenUv = gl_FragCoord.xy / uResolution;
          vec3 bgRaw = texture2D(tBg, clamp(screenUv, 0.002, 0.998)).rgb;
          float bgLum = dot(bgRaw, vec3(0.299, 0.587, 0.114));
          float overPaper = smoothstep(0.40, 0.62, bgLum);

          // 3D 真斜切倒角与侧面厚度检测
          float bevelAmt = smoothstep(0.05, 0.78, 1.0 - abs(vLocalNormal.z));
          float sideEdge = smoothstep(0.72, 0.98, 1.0 - abs(vLocalNormal.z));

          vec2 refrOff = VN.xy * (0.018 * bevelAmt + 0.004) * uGlassBoost;
          vec3 bgRefr = texture2D(tBg, clamp(screenUv + refrOff, 0.002, 0.998)).rgb;

          float fresnel = pow(1.0 - ndv, 2.5);
          vec3 L1 = normalize(vec3(-0.48, 0.76, 0.65));
          vec3 L2 = normalize(vec3(0.62, -0.35, 0.70));
          float spec1 = pow(max(dot(N, normalize(L1 + V)), 0.0), 48.0);
          float spec2 = pow(max(dot(N, normalize(L2 + V)), 0.0), 36.0);

          float diag = vUv.x * 0.78 + vUv.y * 0.62;
          float sweep = exp(-pow((diag - uSweep) * 6.5, 2.0)) * uFocus;

          // 上弧玻璃棱边（宣纸冷紫银 / 裂谷冷银白）与下弧暗态丝滑过渡
          vec3 rimDark  = vec3(0.44, 0.36, 0.66);
          vec3 rimLight = vec3(0.95, 0.93, 1.00);
          vec3 rimCol = mix(rimLight, rimDark, overPaper * (1.0 - uDimFactor) * 0.74);
          rimCol = mix(rimCol, vec3(0.99, 0.98, 1.00), clamp(spec1 * 0.95 + spec2 * 0.45 + uFocus * 0.50 + sideEdge * 0.38, 0.0, 1.0));

          vec3 flatTint = mix(vec3(0.86, 0.82, 0.97), vec3(0.98, 0.97, 1.00), overPaper);
          vec3 litBody = mix(bgRefr * mix(vec3(0.96, 0.95, 1.0), flatTint, 0.18), rimCol, clamp(bevelAmt * 0.82 + fresnel * 0.42, 0.0, 0.94));
          litBody += vec3(0.97, 0.96, 1.00) * (spec1 * 0.65 + sweep * 0.58);

          vec3 dimBody = mix(
            mix(vec3(0.58, 0.50, 0.86), vec3(0.94, 0.90, 1.00), bevelAmt),
            mix(vec3(0.54, 0.46, 0.76), vec3(0.36, 0.28, 0.56), bevelAmt),
            overPaper
          );
          vec3 finalCol = mix(litBody, dimBody, uDimFactor);

          float litAlpha = mix(0.04 + fresnel * 0.13 + sweep * 0.28, (0.52 + bevelAmt * 0.34 + spec1 * 0.25 + uFocus * 0.22) * (0.68 + 0.32 * uGlassBoost), bevelAmt);
          float dimAlpha = mix(0.05, 0.68, bevelAmt);
          float alpha = clamp(mix(litAlpha, dimAlpha, uDimFactor) * uOpacity, 0.0, 0.92);

          if (alpha < 0.005) discard;
          gl_FragColor = vec4(finalCol, alpha);
        }
      `
    });
  }

  function createCardFaceMat(layoutSurfTex, emblemSurfTex, layoutInnerTex, emblemInnerTex) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.FrontSide,
      uniforms: {
        tBg:           cardSharedUniforms.tBg,
        tLayout:       { value: layoutSurfTex },
        tEmblem:       { value: emblemSurfTex },
        tLayoutInner:  { value: layoutInnerTex },
        tEmblemInner:  { value: emblemInnerTex },
        uCardRealm:    cardSharedUniforms.uCardRealm,
        uResolution:   cardSharedUniforms.uResolution,
        uTime:         cardSharedUniforms.uTime,
        uGlassBoost:   cardSharedUniforms.uGlassBoost,
        uPortalBoost:  cardSharedUniforms.uPortalBoost,
        uFocus:        { value: 0.0 },
        uSweep:        { value: -0.6 },
        uOpacity:      { value: 1.0 },
        uDimFactor:    { value: 0.0 }
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D tBg;
        uniform sampler2D tLayout;
        uniform sampler2D tEmblem;
        uniform sampler2D tLayoutInner;
        uniform sampler2D tEmblemInner;
        uniform float uCardRealm;
        uniform vec2 uResolution;
        uniform float uTime;
        uniform float uGlassBoost;
        uniform float uPortalBoost;
        uniform float uFocus;
        uniform float uSweep;
        uniform float uOpacity;
        uniform float uDimFactor;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        float hash2(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float noise2(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
            mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm2(vec2 p) {
          float v = 0.0, a = 0.5;
          mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += a * noise2(p);
            p = r * p * 2.04;
            a *= 0.5;
          }
          return v;
        }

        // 精确双圆交尖椭圆杏仁窗 SDF（与 Canvas2D 放射线镂空参数 100% 同步）
        float mandorlaSDF(vec2 uv) {
          vec2 p = vec2((uv.x - 0.50) * 1.00, (uv.y - 0.535) * 1.48);
          float d1 = length(p - vec2(-0.10817, 0.0)) - 0.39317;
          float d2 = length(p - vec2(+0.10817, 0.0)) - 0.39317;
          return max(d1, d2);
        }
        vec3 sampleCardAlmondStars(vec2 uv, float t) {
          vec2 p = uv * vec2(1.0, 1.48);
          vec2 g1 = p * 26.0;
          vec2 id1 = floor(g1), f1 = fract(g1) - 0.5;
          float r1 = hash2(id1);
          vec2 d1 = f1 - vec2(hash2(id1 + 13.1) - 0.5, hash2(id1 + 37.3) - 0.5) * 0.62;
          float s1 = exp(-dot(d1, d1) * 175.0) * step(0.76, r1);
          float tw1 = 0.62 + 0.38 * sin(t * 2.1 + r1 * 48.0);

          vec2 g2 = p * 13.5 + vec2(7.4, 3.2);
          vec2 id2 = floor(g2), f2 = fract(g2) - 0.5;
          float r2 = hash2(id2);
          vec2 d2 = f2 - vec2(hash2(id2 + 21.7) - 0.5, hash2(id2 + 53.9) - 0.5) * 0.58;
          float s2 = (exp(-dot(d2, d2) * 145.0) + exp(-dot(d2, d2) * 28.0) * 0.28) * step(0.87, r2);
          float tw2 = 0.68 + 0.32 * sin(t * 1.5 + r2 * 41.0);
          return vec3(0.97, 0.94, 1.00) * s1 * tw1 * 0.95 + vec3(0.90, 0.84, 1.00) * s2 * tw2 * 1.15;
        }

        void main() {
          vec2 screenUv = gl_FragCoord.xy / uResolution;
          vec3 bgCol = texture2D(tBg, clamp(screenUv, 0.002, 0.998)).rgb;
          float bgLum = dot(bgCol, vec3(0.299, 0.587, 0.114));
          // 实时检测背后像素是亮宣纸(1) 还是深空裂谷(0)
          float overPaper = smoothstep(0.42, 0.64, bgLum);
          float inkOverPaper = smoothstep(0.46, 0.54, bgLum);

          float md = mandorlaSDF(vUv);
          float inAlmond = 1.0 - smoothstep(-0.0045, 0.0040, md);
          float rimInner = 1.0 - smoothstep(0.0, 0.0055, abs(md));
          float rimOuter = 1.0 - smoothstep(0.0, 0.0062, abs(md - 0.0175));
          float almondRim = clamp(rimInner * 0.95 + rimOuter * 0.68, 0.0, 1.0);

          float layoutA = mix(texture2D(tLayout, vUv).a, texture2D(tLayoutInner, vUv).a, uCardRealm);
          vec3 litInk = mix(vec3(0.98, 0.96, 1.00), vec3(0.18, 0.12, 0.34), inkOverPaper);
          vec3 dimInk = mix(vec3(0.84, 0.78, 0.99), vec3(0.34, 0.26, 0.56), inkOverPaper);
          vec3 outerInk = mix(litInk, dimInk, uDimFactor);

          float diag = vUv.x * 0.76 + vUv.y * 0.64;
          float sweepBand = exp(-pow((diag - uSweep) * 6.2, 2.0)) * uFocus;

          // 1) 窗外区域：极清透玻璃卡面 + 背景自适应文字/边框/放射芒线
          float outerAlpha = clamp(layoutA * (0.94 + uFocus * 0.06) + almondRim * 0.88 + sweepBand * 0.36, 0.0, 1.0);
          vec3 outerCol = mix(outerInk, vec3(1.0, 0.99, 1.0), clamp(uFocus * 0.25 + sweepBand * 0.75, 0.0, 1.0));

          // 2) 杏仁窗内部：公转全程实时表↔里反相透视（下弧暗卡自动渐入深紫星空态）
          float darkPortal = mix(overPaper, 1.0, uDimFactor * 0.88);
          /* 里世界（玄穹）统一霜白杏仁窗：下方亮雾区不再把个别卡片反相成深紫星空，避免同排颜色不一致 */
          darkPortal = mix(darkPortal, 0.0, clamp(uCardRealm, 0.0, 1.0) * 0.96);

          vec2 cp = (vUv - vec2(0.5, 0.535)) * vec2(3.6, 5.2);
          float neb1 = fbm2(cp + vec2(uTime * 0.04, -uTime * 0.025));
          float neb2 = fbm2(cp * 1.9 - vec2(uTime * 0.03, uTime * 0.02) + 3.1);
          vec3 cosmos = mix(vec3(0.042, 0.026, 0.095), vec3(0.21, 0.13, 0.37), smoothstep(0.24, 0.82, neb1));
          cosmos += vec3(0.45, 0.28, 0.72) * smoothstep(0.54, 0.88, neb2) * 0.46;
          cosmos += sampleCardAlmondStars(vUv, uTime);
          cosmos = mix(cosmos, bgCol * vec3(0.32, 0.24, 0.48), 0.14);

          float frostN = fbm2(cp * 1.4 + vec2(-uTime * 0.02, uTime * 0.015));
          vec3 frost = mix(vec3(0.84, 0.81, 0.94), vec3(0.96, 0.95, 0.99), 0.42 + 0.48 * frostN);
          float rimShade = smoothstep(-0.24, 0.0, md);
          frost = mix(frost, vec3(0.70, 0.66, 0.85), rimShade * 0.34);
          frost = mix(frost, bgCol + vec3(0.55, 0.52, 0.66), 0.18);

          vec3 portalBg = mix(frost, cosmos, darkPortal);

          vec2 eUv = (vUv - vec2(0.18, 0.235)) / vec2(0.64, 0.60);
          float emMask = 0.0;
          if (eUv.x >= 0.0 && eUv.x <= 1.0 && eUv.y >= 0.0 && eUv.y <= 1.0) {
            vec4 emS = texture2D(tEmblem, eUv);
            vec4 emI = texture2D(tEmblemInner, eUv);
            float mS = emS.a * max(max(emS.r, emS.g), emS.b);
            float mI = emI.a * max(max(emI.r, emI.g), emI.b);
            emMask = mix(mS, mI, uCardRealm);
          }

          vec3 emblemCol = mix(vec3(0.30, 0.23, 0.50), vec3(0.97, 0.95, 1.00), darkPortal);
          vec3 almondCol = mix(portalBg, emblemCol, clamp(emMask * (0.96 + uFocus * 0.22), 0.0, 1.0));
          almondCol += vec3(0.98, 0.96, 1.00) * sweepBand * 0.32;
          float almondAlpha = mix(0.90 * clamp(uPortalBoost, 0.25, 1.25), 0.42, uDimFactor);

          vec3 finalCol = mix(outerCol, almondCol, inAlmond);
          finalCol = mix(finalCol, mix(outerInk, vec3(1.0), uFocus * 0.35), almondRim * 0.86);
          float finalAlpha = mix(outerAlpha, max(almondAlpha, emMask * 0.96), inAlmond);
          finalAlpha = max(finalAlpha, almondRim * 0.88);
          finalAlpha = clamp(finalAlpha * uOpacity, 0.0, 1.0);

          if (finalAlpha < 0.008) discard;
          gl_FragColor = vec4(finalCol, finalAlpha);
        }
      `
    });
  }

  function createAdaptiveLabelMat(labelTex) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      uniforms: {
        tBg:         cardSharedUniforms.tBg,
        tLabel:      { value: labelTex },
        uResolution: cardSharedUniforms.uResolution,
        uFocus:      { value: 0.0 },
        uOpacity:    { value: 0.94 }
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tBg;
        uniform sampler2D tLabel;
        uniform vec2 uResolution;
        uniform float uFocus;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float a = texture2D(tLabel, vUv).a;
          if (a < 0.01) discard;
          vec2 screenUv = gl_FragCoord.xy / uResolution;
          vec3 bg = texture2D(tBg, clamp(screenUv, 0.002, 0.998)).rgb;
          float lum = dot(bg, vec3(0.299, 0.587, 0.114));
          float overPaper = smoothstep(0.46, 0.56, lum);
          vec3 col = mix(vec3(0.98, 0.96, 1.00), vec3(0.20, 0.14, 0.36), overPaper);
          col = mix(col, vec3(1.0, 0.96, 1.0), uFocus * (1.0 - overPaper) * 0.45);
          float alpha = a * uOpacity * (0.90 + uFocus * 0.10);
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `
    });
  }

  // ---- 完整 12 张表世界主环卡片（按顺时针每 30° 均匀锚定在第 5 环 glowRing2 轨道中心！） ----
  // 初始角度 00:00 时：IX 书房位于正顶 12:00（补偿 -15° 环滚转角 => +105°），随后全部 12 卡平滑顺时针公转
  const RING5_CARD_SPECS = [
    { id: 'IX',    numeral: 'IX',    title: '隐者 · 处女',     frenchTarot: "L'ERMITE",           frenchSub: 'Virgo · Lucerna',       motif: 'hermit',   esotericIcon: 'sign-virgo',        cnBranch: '午', cnStation: '鹑首', cnXiu: '井 鬼',    cnHexName: '天风姤',   cnHexPhase: '一阴初生 · 午宫', cnHexBits: [0,1,1,1,1,1], initDeg: 105 },
    { id: 'XXI',   numeral: 'XXI',   title: '世界 · 土星',     frenchTarot: 'LE MONDE',           frenchSub: 'Saturnus · Corona',     motif: 'world',    esotericIcon: 'planet-saturn',     cnBranch: '未', cnStation: '鹑火', cnXiu: '柳 星 张', cnHexName: '天山遯',   cnHexPhase: '二阴浸长 · 未宫', cnHexBits: [0,0,1,1,1,1], initDeg:  75 },
    { id: 'VII',   numeral: 'VII',   title: '战车 · 巨蟹',     frenchTarot: 'LE CHARIOT',         frenchSub: 'Cancer · Currus',       motif: 'chariot',  esotericIcon: 'sign-cancer',       cnBranch: '申', cnStation: '鹑尾', cnXiu: '翼 轸',    cnHexName: '天地否',   cnHexPhase: '三阴内积 · 申宫', cnHexBits: [0,0,0,1,1,1], initDeg:  45 },
    { id: 'X',     numeral: 'X',     title: '命运之轮 · 木星', frenchTarot: 'LA ROUE DE FORTUNE', frenchSub: 'Iuppiter · Rota',       motif: 'wheel',    esotericIcon: 'planet-jupiter',    cnBranch: '酉', cnStation: '寿星', cnXiu: '角 亢',    cnHexName: '风地观',   cnHexPhase: '四阴渐盛 · 酉宫', cnHexBits: [0,0,0,0,1,1], initDeg:  15 },
    { id: 'II',    numeral: 'II',    title: '女祭司 · 太阴',   frenchTarot: 'LA PAPESSE',         frenchSub: 'Luna · Velum',          motif: 'rift',     esotericIcon: 'planet-moon',       cnBranch: '戌', cnStation: '大火', cnXiu: '氐 房 心', cnHexName: '山地剥',   cnHexPhase: '五阴剥蚀 · 戌宫', cnHexBits: [0,0,0,0,0,1], initDeg: -15 },
    { id: 'III',   numeral: 'III',   title: '皇后 · 金星',     frenchTarot: "L'IMPÉRATRICE",      frenchSub: 'Venus · Flora',         motif: 'rift',     esotericIcon: 'planet-venus',      cnBranch: '亥', cnStation: '析木', cnXiu: '尾 箕',    cnHexName: '坤为地',   cnHexPhase: '六阴纯坤 · 亥宫', cnHexBits: [0,0,0,0,0,0], initDeg: -45 },
    { id: 'VI',    numeral: 'VI',    title: '恋人 · 双子',     frenchTarot: "L'AMOUREUX",         frenchSub: 'Gemini · Foedus',       motif: 'rift',     esotericIcon: 'sign-gemini',       cnBranch: '子', cnStation: '星纪', cnXiu: '斗 牛',    cnHexName: '地雷复',   cnHexPhase: '一阳初动 · 子宫', cnHexBits: [1,0,0,0,0,0], initDeg: -75 },
    { id: 'XI',    numeral: 'XI',    title: '力量 · 狮子',     frenchTarot: 'LA FORCE',           frenchSub: 'Leo · Vis',             motif: 'rift',     esotericIcon: 'sign-leo',          cnBranch: '丑', cnStation: '玄枵', cnXiu: '女 虚 危', cnHexName: '地泽临',   cnHexPhase: '二阳浸长 · 丑宫', cnHexBits: [1,1,0,0,0,0], initDeg: -105 },
    { id: 'XIV',   numeral: 'XIV',   title: '节制 · 射手',     frenchTarot: 'TEMPÉRANCE',         frenchSub: 'Sagittarius · Modus',   motif: 'rift',     esotericIcon: 'sign-sagittarius',  cnBranch: '寅', cnStation: '娵訾', cnXiu: '室 壁',    cnHexName: '地天泰',   cnHexPhase: '三阳开泰 · 寅宫', cnHexBits: [1,1,1,0,0,0], initDeg: -135 },
    { id: 'XVII',  numeral: 'XVII',  title: '星星 · 水瓶',     frenchTarot: "L'ÉTOILE",           frenchSub: 'Aquarius · Stella',     motif: 'star',     esotericIcon: 'sign-aquarius',     cnBranch: '卯', cnStation: '降娄', cnXiu: '奎 娄',    cnHexName: '雷天大壮', cnHexPhase: '四阳贞壮 · 卯宫', cnHexBits: [1,1,1,1,0,0], initDeg: 195 },
    { id: 'XVIII', numeral: 'XVIII', title: '月亮 · 双鱼',     frenchTarot: 'LA LUNE',            frenchSub: 'Pisces · Nox',          motif: 'moon',     esotericIcon: 'sign-pisces',       cnBranch: '辰', cnStation: '大梁', cnXiu: '胃 昴 毕', cnHexName: '泽天夬',   cnHexPhase: '五阳决阴 · 辰宫', cnHexBits: [1,1,1,1,1,0], initDeg: 165 },
    { id: 'I',     numeral: 'I',     title: '魔术师 · 水星',   frenchTarot: 'LE BATELEUR',        frenchSub: 'Mercurius · Initium',   motif: 'magician', esotericIcon: 'planet-mercury',    cnBranch: '巳', cnStation: '实沈', cnXiu: '觜 参',    cnHexName: '乾为天',   cnHexPhase: '六阳纯乾 · 巳宫', cnHexBits: [1,1,1,1,1,1], initDeg: 135 }
  ];

  const allCardRecords = [];
  const cardSlotMap = new Map();
  const cardHitMeshes = [];
  const cardWireMeshes = [];

  function assembleRing5GLBCard(spec) {
    const group = new THREE.Group();
    const layoutSurfTex = buildCardLayoutTexture(spec, false, 'surface');
    const layoutInnerTex = buildCardLayoutTexture(spec, false, 'inner');
    const emblemHandle = createEmblemTextureHandle(spec.motif);
    const innerEmblemHandle = buildInnerCardEmblemHandle(spec);

    const bevelMat = createGlassBevelMat();
    const frontMat = createCardFaceMat(layoutSurfTex, emblemHandle.tex, layoutInnerTex, innerEmblemHandle.tex);
    const backMat  = createCardFaceMat(layoutSurfTex, emblemHandle.tex, layoutInnerTex, innerEmblemHandle.tex);

    const bodyMesh  = new THREE.Mesh(cardGlb.GlassBevelBody, bevelMat);
    const frontMesh = new THREE.Mesh(cardGlb.CardFrontFace, frontMat);
    const backMesh  = new THREE.Mesh(cardGlb.CardBackFace, backMat);
    group.add(bodyMesh, frontMesh, backMesh);

    const wMesh = new THREE.Mesh(cardGlb.GlassBevelBody, wireMat);
    wMesh.scale.setScalar(1.005);
    wMesh.visible = false;
    group.add(wMesh);
    cardWireMeshes.push(wMesh);

    const hitMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.04, 1.54),
      new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
    );
    hitMesh.position.z = 0.03;
    group.add(hitMesh);

    const rec = {
      spec,
      group,
      bevelMat,
      frontMat,
      backMat,
      emblemHandle,
      innerEmblemHandle,
      layoutSurfTex,
      layoutInnerTex,
      hitMesh,
      initRad: THREE.MathUtils.degToRad(spec.initDeg),
      hoverAmt: 0,
      sweepPos: -0.65,
      wasFocused: false,
      pulse: 0,
      phase: allCardRecords.length * 0.52
    };

    hitMesh.userData.cardRec = rec;
    cardHitMeshes.push(hitMesh);
    allCardRecords.push(rec);
    cardSlotMap.set(spec.id, rec);
    cardSlotMap.set(spec.numeral, rec);
    cardSlotMap.set(spec.title, rec);
    cardSlotMap.set(spec.cnHexName, rec);
    cardSlotMap.set(spec.cnStation, rec);
    cardRoot.add(group);
    return rec;
  }

  RING5_CARD_SPECS.forEach((sp) => assembleRing5GLBCard(sp));

  // ---- 预留阶段 8 塔罗 SVG 热替换接口：window.AstralCardSlots ----
  function resolveCardRecord(cardId) {
    if (!cardId) return null;
    if (cardSlotMap.has(cardId)) return cardSlotMap.get(cardId);
    const up = String(cardId).trim().toUpperCase();
    if (cardSlotMap.has(up)) return cardSlotMap.get(up);
    return null;
  }

  function injectSvgIntoCard(rec, svgStr) {
    return new Promise((resolve, reject) => {
      try {
        const cleanSvg = svgStr.includes('xmlns=')
          ? svgStr
          : svgStr.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
        const blob = new Blob([cleanSvg], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => {
          const { canvas, ctx, tex } = rec.emblemHandle;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          const pad = 28;
          const maxW = canvas.width - pad * 2;
          const maxH = canvas.height - pad * 2;
          const iw = img.naturalWidth || 240;
          const ih = img.naturalHeight || 340;
          const scale = Math.min(maxW / iw, maxH / ih);
          const dw = iw * scale * 0.92, dh = ih * scale * 0.92;
          ctx.drawImage(img, (canvas.width - dw) * 0.5, (canvas.height - dh) * 0.45, dw, dh);
          // 统一转为纯白透明蒙版
          ctx.save();
          ctx.globalCompositeOperation = 'source-in';
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.restore();
          // 底层叠加 GitHub d3-celestial 真实西方黄道星座连星图（28% 呼吸底纹）
          ctx.save();
          ctx.globalCompositeOperation = 'destination-over';
          drawProjectedStarMap(ctx, S7_WEST_STARS[rec.spec.id], canvas.width * 0.5, canvas.height * 0.46, 178, 200, 0.56, false);
          ctx.restore();
          // 下尖顶镶嵌 GitHub Rosmaryn-Dev/esoteric-icons 古手稿菱形端笔行星/黄道徽标
          drawCanvasEsotericIcon(ctx, rec.spec.esotericIcon, canvas.width * 0.5, canvas.height * 0.875, 48, 0.92);
          tex.needsUpdate = true;
          rec.emblemHandle.isCustomSvg = true;
          rec.emblemHandle.lastSvgStr = cleanSvg;
          URL.revokeObjectURL(url);
          resolve(true);
        };
        img.onerror = (err) => {
          URL.revokeObjectURL(url);
          reject(err);
        };
        img.src = url;
      } catch (e) {
        reject(e);
      }
    });
  }

  function restoreDefaultEmblem(rec) {
    const geminiSvg = GEMINI_VERIFIED_SVGS[rec.spec.id];
    if (geminiSvg) {
      injectSvgIntoCard(rec, geminiSvg).catch(() => {
        const { canvas, ctx, tex, motif } = rec.emblemHandle;
        drawDefaultTarotEmblem(ctx, canvas.width, canvas.height, motif);
        tex.needsUpdate = true;
      });
      return;
    }
    const { canvas, ctx, tex, motif } = rec.emblemHandle;
    drawDefaultTarotEmblem(ctx, canvas.width, canvas.height, motif);
    tex.needsUpdate = true;
    rec.emblemHandle.isCustomSvg = false;
  }

  // 启动即加载 Gemini 网页版精绘回传的 3 枚塔罗徽章（IX 隐者 / I 魔术师 / XVIII 月亮）
  Object.entries(GEMINI_VERIFIED_SVGS).forEach(([id, svg]) => {
    const rec = resolveCardRecord(id);
    if (rec) injectSvgIntoCard(rec, svg).catch(() => {});
  });

  let hoveredCard = null;
  let selectedCard = null;
  let cardOrbitAngle = 0; // 顺时针公转累积角（弧度）
  const _ring5LocalPos = new THREE.Vector3();
  const _ring5WorldPos = new THREE.Vector3();

  window.AstralCardSlots = {
    setCardSvg(cardId, svgStr) {
      const rec = resolveCardRecord(cardId);
      if (!rec) {
        console.warn('[AstralCardSlots] Unknown cardId:', cardId);
        return Promise.resolve(false);
      }
      return injectSvgIntoCard(rec, svgStr);
    },
    resetCardSvg(cardId) {
      if (cardId) {
        const rec = resolveCardRecord(cardId);
        if (rec) restoreDefaultEmblem(rec);
        return;
      }
      allCardRecords.forEach(restoreDefaultEmblem);
    },
    listCards() {
      return allCardRecords.map((r) => ({
        id: r.spec.id,
        numeral: r.spec.numeral,
        title: r.spec.title,
        frenchTarot: r.spec.frenchTarot,
        initDeg: r.spec.initDeg
      }));
    },
    focusCard(cardId) {
      const rec = resolveCardRecord(cardId);
      selectedCard = rec || null;
      if (rec) rec.pulse = 1.0;
    },
    getGlbStats() {
      return { byteLength: cardGlb.byteLength, verts: cardGlb.totalVerts, tris: cardGlb.totalTris };
    }
  };

// Unified Stage 4 + 5 Module (v2 Refined):
// 1. Unified 6-Ring System (same Stage 2 rings smoothly rotate -62° -> 0° into Sanctuary Halo + Inner Compass + Oblique Ring)
// 2. Unified Mist System (same Stage 2 FBM cloud shader + same 24 3D mistPuffs morph into bottom 25% pure-white mist sea)
// 3. Unified Crystal Heart (progressive left-edge Voronoi shatter/heal driven by realmBlend 0 <-> 1 — fracture redesign pending user confirmation)
// 4. Unified 12 C++17 .glb Cards:
//    - Surface: Ring 5 CW orbit
//    - Inner: 10 exact original-video slots + 2 red-box mist slots strictly BEHIND transparent foreground shards,
//      arranged on a 3-Tier Concave Sanctuary Amphitheater (Golden-Ratio φ depth & scale hierarchy, zero trajectory crossings!)
// 5. 76 Real C++17 .glb Transparent Crystal Glass Shards (no solid black fill; curated to original video shapes/sizes/positions)
// 6. Zero extra scanlines / sliding dots / spiderweb lines; Gemini Web 12.md poetic dual-world lore integrated in Glass Detail Modal

  // ================= 4.5C 阶段 4+5 统一单源资产：76 枚 C++17 透明水晶碎镜 + 圣殿环饰 + 10+2 剧场环廊 + 双主题弹窗 =================
  const shardsGlb = parseShardsGLBBytes(shardsBuf);
  const telShardsEl = document.getElementById('tel-sanc-shards');
  if (telShardsEl) {
    telShardsEl.textContent = `C++17 .glb (76 glass shards · ${(shardsGlb.byteLength / 1024).toFixed(1)} KB)`;
  }

  const innerShardBackScene = new THREE.Scene();  // 远景透明晶屑
  const innerShardFrontScene = new THREE.Scene(); // 中景 + 红框前透叠英雄碎镜 + 近景景深虚化碎镜

  const unifiedUniforms = {
    uRealmBlend: { value: 1.0 },
    uTime:       { value: 0.0 },
    uHaloBoost:  { value: 1.00 },
    uMistBoost:  { value: 1.00 },
    uDofBoost:   { value: 1.00 }
  };

  // ---- 1) 复用第 3 层 glowRing1（圣殿正圆主光环）与第 5 层 glowRing2（斜穿大法文环）的统一附着装饰 ----
  function createUnifiedRingDecoMat(tex, baseOp, isOblique) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      uniforms: {
        tMap:        { value: tex },
        uOpacity:    { value: baseOp },
        uRealmBlend: unifiedUniforms.uRealmBlend,
        uHaloBoost:  unifiedUniforms.uHaloBoost,
        uMistBoost:  unifiedUniforms.uMistBoost,
        uIsOblique:  { value: isOblique ? 1.0 : 0.0 }
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec4 vClipPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vClipPos = projectionMatrix * viewMatrix * wp;
          gl_Position = vClipPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D tMap;
        uniform float uOpacity;
        uniform float uRealmBlend;
        uniform float uHaloBoost;
        uniform float uMistBoost;
        uniform float uIsOblique;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec4 vClipPos;
        void main() {
          float show = smoothstep(0.32, 0.96, uRealmBlend);
          if (show < 0.005) discard;
          vec4 s = texture2D(tMap, vUv);
          if (s.a < 0.01) discard;
          float mistSub = smoothstep(-1.05, -0.42, vWorldPos.y);
          vec3 darkOverMist = vec3(0.09, 0.05, 0.20);
          float inkMix = clamp(uMistBoost, 0.0, 1.0);
          vec3 col = mix(s.rgb, mix(darkOverMist, s.rgb, mistSub), inkMix);
          float alphaBoost = mix(1.22, 1.0, mistSub);
          vec2 screenUv = (vClipPos.xy / max(0.0001, vClipPos.w)) * 0.5 + 0.5;
          float navClearX = 1.0 - smoothstep(0.28, 0.45, abs(screenUv.x - 0.5));
          float navClearY = 1.0 - smoothstep(0.11, 0.19, screenUv.y);
          float navFade = 1.0 - navClearX * navClearY;
          gl_FragColor = vec4(col, clamp(s.a * alphaBoost * uOpacity * show * uHaloBoost * navFade, 0.0, 1.0));
        }
      `
    });
  }

  const haloTickMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(5.12, 5.12),
    createUnifiedRingDecoMat(buildSanctuaryRingTexture(3), 0.90, false)
  );
  haloTickMesh.scale.set(glowRing1Spec.sx, glowRing1Spec.sy, 1);
  haloTickMesh.position.z = -0.01;
  glowRing1.gMain.add(haloTickMesh);

  const obliqueTextMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(6.84, 6.84),
    createUnifiedRingDecoMat(buildSanctuaryRingTexture(4), 0.86, true)
  );
  obliqueTextMesh.position.z = -0.01;
  glowRing2.gMain.add(obliqueTextMesh);

  const innerFrenchExtraMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(3.62, 3.62),
    createUnifiedRingDecoMat(buildSanctuaryRingTexture(1), 0.92, false)
  );
  innerFrenchExtraMesh.position.z = 0.035;
  dialPlaneGroup.add(innerFrenchExtraMesh);

  const innerHeartBloomOcc = new THREE.Group();
  innerHeartBloomOcc.add(new THREE.Mesh(csg.intactOuterGeo, depthOccluderMat));
  innerHeartBloomOcc.add(new THREE.Mesh(csg.intactWallGeo, depthOccluderMat));
  innerHeartBloomOcc.visible = false;
  pivotBloomOcc.add(innerHeartBloomOcc);

  // ---- 2) 76 枚真实 C++17 .glb 透明水晶玻璃碎镜（无死黑实底！清透折射紫晶玻璃体 + 锐利白银倒角边 + 原片形态/大小/落位） ----
  const farShardsGroup = new THREE.Group();
  innerShardBackScene.add(farShardsGroup);
  const frontShardsGroup = new THREE.Group();
  innerShardFrontScene.add(frontShardsGroup);

  const shardWireMeshes = [];
  const sanctuaryShards = [];

  function createSanctuaryShardMat(blurAmt, isHaloShell, tintDepth) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.FrontSide,
      uniforms: {
        uRealmBlend: unifiedUniforms.uRealmBlend,
        uDofBoost:   unifiedUniforms.uDofBoost,
        uMistBoost:  unifiedUniforms.uMistBoost,
        uBlur:       { value: blurAmt },
        uIsShell:    { value: isHaloShell ? 1.0 : 0.0 },
        uToneSeed:   { value: 0.5 },
        uTintDepth:  { value: tintDepth || 0.45 }
      },
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uRealmBlend;
        uniform float uDofBoost;
        uniform float uMistBoost;
        uniform float uBlur;
        uniform float uIsShell;
        uniform float uToneSeed;
        uniform float uTintDepth;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec2 vUv;

        void main() {
          float realmAlpha = smoothstep(0.26, 0.94, uRealmBlend);
          if (realmAlpha < 0.006) discard;

          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);

          // C++17 GLB uv.x 编码：0.0=水晶透面，0.5=斜切倒角棱，1.0=外侧切面；uv.y=径向距中心(0..1)
          float isBevel = smoothstep(0.32, 0.72, vUv.x);
          float isSide  = smoothstep(0.78, 0.99, vUv.x);

          vec3 L1 = normalize(vec3(-0.42, 0.80, 0.62));
          vec3 L2 = normalize(vec3(0.68, -0.28, 0.68));
          vec3 L3 = normalize(vec3(0.0, -0.92, 0.40));
          float diff1  = max(dot(N, L1), 0.0);
          float diff2  = max(dot(N, L2), 0.0);
          float diffUp = max(dot(N, L3), 0.0);
          float spec1  = pow(max(dot(N, normalize(L1 + V)), 0.0), 48.0);
          float spec2  = pow(max(dot(N, normalize(L2 + V)), 0.0), 30.0);
          float fresnel = pow(1.0 - ndv, 2.2);

          float effBlur = clamp(uBlur * uDofBoost, 0.0, 1.2);
          float sharpFactor = 1.0 - smoothstep(0.14, 0.86, effBlur);

          // 透明晶紫玻璃着色（彻底杜绝实心死黑底！薄玻璃中心清透，仅在掠射与倒角折射微薰衣草暗紫/冰白高光）
          float mistZone = 1.0 - smoothstep(-2.35, -0.70, vWorldPos.y);
          vec3 clearQuartz = mix(vec3(0.58, 0.50, 0.80), vec3(0.86, 0.80, 0.98), diff1 * 0.55 + uToneSeed * 0.45);
          vec3 smokyTint   = mix(vec3(0.16, 0.11, 0.30), vec3(0.34, 0.26, 0.56), diff1 * 0.45 + diff2 * 0.25 + uToneSeed * 0.30);
          // 靠近纯白雾海时保留淡淡烟紫水晶折射感，绝不黑死，透过镜片仍能清晰看到后方红框卡与白雾
          vec3 bodyCol = mix(clearQuartz, smokyTint, clamp(uTintDepth * (0.65 + 0.35 * mistZone), 0.15, 0.82));

          // 锐利切面棱边与色散冷银白高光
          vec3 bevelCol = mix(vec3(0.76, 0.70, 0.96), vec3(1.00, 0.98, 1.00), clamp(0.45 + diff1 * 0.40 + diffUp * 0.28, 0.0, 1.0));
          vec3 col = mix(bodyCol, bevelCol, (isBevel * 0.68 + isSide * 0.52) * (0.45 + 0.55 * sharpFactor));
          col += vec3(0.96, 0.93, 1.00) * (spec1 * 0.92 + spec2 * 0.38 + fresnel * 0.58) * (0.45 + 0.55 * sharpFactor);
          // 底部白雾向上映照到玻璃底棱的柔白反光
          col += vec3(0.92, 0.88, 1.00) * diffUp * (0.18 + isBevel * 0.22 + isSide * 0.26) * clamp(uMistBoost, 0.0, 1.0) * sharpFactor;

          // 玻璃物理透明度：面心通透 (0.20~0.42)，倒角棱与菲涅耳掠射角清脆显形 (0.62~0.88)
          float baseGlassAlpha = mix(0.20, 0.44, uTintDepth) + fresnel * 0.30 + isBevel * 0.34 + isSide * 0.26 + spec1 * 0.38;
          // 在深紫星空区略增银白透光感，让细碎透明晶屑优雅可见
          baseGlassAlpha = clamp(baseGlassAlpha, 0.18, 0.88);

          float alpha = baseGlassAlpha;
          if (uIsShell > 0.5) {
            if (effBlur < 0.08) discard;
            float gauss = exp(-vUv.y * vUv.y * 2.4) * smoothstep(0.02, 0.68, ndv);
            col = mix(clearQuartz * 1.15, vec3(0.92, 0.88, 1.00), 0.48 * uToneSeed + fresnel * 0.35);
            alpha = gauss * 0.22 * effBlur;
          } else if (effBlur > 0.05) {
            float gaussCore = exp(-pow(vUv.y * (0.62 + 0.72 * effBlur), 2.3));
            float edgeSoft = smoothstep(1.02, 0.16, vUv.y * effBlur + (1.0 - ndv) * 0.38 * effBlur);
            alpha = mix(baseGlassAlpha, clamp(gaussCore * 0.54 * edgeSoft, 0.0, 0.56), clamp(effBlur, 0.0, 1.0));
          }

          alpha *= realmAlpha;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `
    });
  }

  const randS = createSeededRandom(20260409);
  const shardGeos = shardsGlb.list.map((x) => x.geo);

  function spawnSanctuaryShard(cfg) {
    const geo = shardGeos[cfg.geoIdx % shardGeos.length];
    const group = new THREE.Group();
    const tintDepth = cfg.tint !== undefined ? cfg.tint : 0.45;

    const mat = createSanctuaryShardMat(cfg.blurAmt, false, tintDepth);
    mat.uniforms.uToneSeed.value = cfg.toneSeed;
    const mainMesh = new THREE.Mesh(geo, mat);
    mainMesh.renderOrder = cfg.tier === 'far' ? 120 : (cfg.tier === 'mid' ? 1240 : 1280);
    group.add(mainMesh);

    if (cfg.blurAmt > 0.32) {
      [1.15, 1.32].forEach((scMul) => {
        const sm = new THREE.Mesh(geo, createSanctuaryShardMat(cfg.blurAmt, true, tintDepth * 0.6));
        sm.material.uniforms.uToneSeed.value = cfg.toneSeed;
        sm.scale.setScalar(scMul);
        sm.renderOrder = 1270;
        group.add(sm);
      });
    }

    const wMesh = new THREE.Mesh(geo, wireMat);
    wMesh.scale.setScalar(1.01);
    wMesh.visible = false;
    group.add(wMesh);
    shardWireMeshes.push(wMesh);

    const basePos = new THREE.Vector3(cfg.x, cfg.y, cfg.z);
    const outVec = basePos.clone().normalize().multiplyScalar(1.45);

    group.position.copy(basePos);
    group.rotation.set(cfg.rx, cfg.ry, cfg.rz);
    group.scale.set(cfg.sx, cfg.sy, cfg.sz);

    (cfg.tier === 'far' ? farShardsGroup : frontShardsGroup).add(group);
    sanctuaryShards.push({
      group,
      basePos,
      outVec,
      baseRot: new THREE.Euler(cfg.rx, cfg.ry, cfg.rz),
      baseScale: new THREE.Vector3(cfg.sx, cfg.sy, cfg.sz),
      tier: cfg.tier,
      phase: randS() * Math.PI * 2,
      driftSpd: 0.14 + randS() * 0.18,
      bobAmp: cfg.tier === 'near' ? 0.036 : (cfg.tier === 'mid' ? 0.024 : 0.016),
      rotSpd: (randS() - 0.5) * (cfg.tier === 'near' ? 0.024 : 0.040)
    });
  }

  // A) 精标原片核心英雄透明碎镜（严格还原原片形态、比例与位置，其中左下/右下红框碎镜严密压在 XI / VI 两张卡正前方！）
  const heroShardSpecs = [
    // === 左下红框核心碎镜群（z ∈ [+1.55, +1.96]，严格遮叠在左下红框卡 XI [z=-0.22] 正前方！） ===
    { tier: 'mid', geo: 0, x: -1.88, y: -1.36, z:  1.96, sx: 0.20, sy: 0.27, sz: 0.15, rot: [ 0.24, -0.42,  0.58], blur: 0.00, tone: 0.42, tint: 0.62 }, // 红框中央标志性三角晶块
    { tier: 'mid', geo: 1, x: -2.06, y: -1.04, z:  1.58, sx: 0.09, sy: 0.26, sz: 0.09, rot: [ 0.16,  0.34,  0.48], blur: 0.00, tone: 0.55, tint: 0.56 }, // 红框左上方细长玻璃刃
    { tier: 'mid', geo: 4, x: -1.44, y: -1.52, z:  1.72, sx: 0.05, sy: 0.15, sz: 0.06, rot: [-0.20,  0.48, -0.35], blur: 0.00, tone: 0.68, tint: 0.42 }, // 红框右小晶屑
    { tier: 'mid', geo: 3, x: -2.26, y: -1.62, z:  1.66, sx: 0.07, sy: 0.12, sz: 0.07, rot: [ 0.35, -0.25,  1.10], blur: 0.14, tone: 0.72, tint: 0.36 }, // 左下雾缘微透明小片

    // === 右下红框核心碎镜群（z ∈ [+1.60, +2.02]，严格遮叠在右下红框卡 VI [z=-0.22] 正前方！） ===
    // 原片右下红框标志性 V 形折角透明玻璃片（两片窄长晶棱成锐角折面）
    { tier: 'mid', geo: 1, x:  1.62, y: -1.30, z:  1.96, sx: 0.11, sy: 0.27, sz: 0.10, rot: [ 0.18, -0.35, -0.68], blur: 0.00, tone: 0.76, tint: 0.48 },
    { tier: 'mid', geo: 4, x:  1.74, y: -1.36, z:  1.98, sx: 0.08, sy: 0.23, sz: 0.08, rot: [-0.14,  0.28,  1.24], blur: 0.00, tone: 0.82, tint: 0.44 },
    { tier: 'mid', geo: 3, x:  1.42, y: -1.48, z:  1.76, sx: 0.06, sy: 0.14, sz: 0.06, rot: [ 0.28, -0.52, -0.82], blur: 0.00, tone: 0.58, tint: 0.52 },
    { tier: 'mid', geo: 2, x:  2.18, y: -1.56, z:  1.62, sx: 0.10, sy: 0.19, sz: 0.09, rot: [-0.22,  0.40,  0.42], blur: 0.12, tone: 0.74, tint: 0.38 },

    // === 原片下雾海中央至右翼标志性大/中透明玻璃三角（清透冰紫描边，绝不盖住底部 5 节点文字） ===
    { tier: 'mid', geo: 2, x:  0.86, y: -1.72, z:  1.65, sx: 0.20, sy: 0.26, sz: 0.14, rot: [ 0.12, -0.28,  0.22], blur: 0.00, tone: 0.86, tint: 0.28 }, // 原片 0.61/0.85 清透大三角玻片
    { tier: 'mid', geo: 0, x: -0.96, y: -1.24, z:  1.52, sx: 0.12, sy: 0.18, sz: 0.10, rot: [-0.24,  0.38, -0.64], blur: 0.00, tone: 0.64, tint: 0.46 }, // 左下内环外晶块
    { tier: 'mid', geo: 4, x: -0.74, y: -1.46, z:  1.48, sx: 0.07, sy: 0.14, sz: 0.06, rot: [ 0.32, -0.45,  0.88], blur: 0.00, tone: 0.70, tint: 0.38 },
    { tier: 'mid', geo: 1, x:  1.42, y: -0.88, z:  1.38, sx: 0.08, sy: 0.22, sz: 0.08, rot: [ 0.18,  0.52, -0.46], blur: 0.00, tone: 0.66, tint: 0.44 },
    { tier: 'mid', geo: 0, x:  2.78, y: -1.40, z:  1.72, sx: 0.14, sy: 0.24, sz: 0.12, rot: [-0.18, -0.42,  0.32], blur: 0.08, tone: 0.60, tint: 0.48 },
    { tier: 'mid', geo: 1, x:  3.38, y: -1.10, z:  1.60, sx: 0.13, sy: 0.28, sz: 0.10, rot: [ 0.26,  0.36, -0.28], blur: 0.05, tone: 0.56, tint: 0.50 },
    { tier: 'mid', geo: 3, x: -3.28, y: -1.24, z:  1.64, sx: 0.11, sy: 0.22, sz: 0.10, rot: [-0.26, -0.34,  0.55], blur: 0.08, tone: 0.62, tint: 0.46 },

    // === 原片环周细长透明晶针与高光星片（精准复刻原片 00:10 散落的细锐亮晶） ===
    { tier: 'mid', geo: 4, x: -1.26, y:  0.86, z:  1.15, sx: 0.06, sy: 0.15, sz: 0.06, rot: [ 0.22, -0.48,  0.74], blur: 0.00, tone: 0.88, tint: 0.32 },
    { tier: 'mid', geo: 3, x:  0.86, y: -0.06, z:  1.28, sx: 0.06, sy: 0.11, sz: 0.06, rot: [ 0.14,  0.22, -0.32], blur: 0.00, tone: 0.96, tint: 0.22 }, // 原片 0.61/0.51 亮白高光小晶
    { tier: 'mid', geo: 4, x: -0.94, y:  0.14, z:  1.10, sx: 0.05, sy: 0.13, sz: 0.05, rot: [-0.30,  0.50,  1.15], blur: 0.00, tone: 0.84, tint: 0.30 },
    { tier: 'mid', geo: 1, x:  1.88, y:  0.36, z:  1.18, sx: 0.07, sy: 0.20, sz: 0.07, rot: [ 0.34, -0.28, -0.52], blur: 0.00, tone: 0.78, tint: 0.36 },
    { tier: 'mid', geo: 4, x: -2.04, y: -0.32, z:  1.22, sx: 0.06, sy: 0.17, sz: 0.06, rot: [-0.24,  0.42,  0.66], blur: 0.00, tone: 0.82, tint: 0.34 },
    { tier: 'mid', geo: 3, x:  2.36, y: -0.48, z:  1.32, sx: 0.08, sy: 0.16, sz: 0.07, rot: [ 0.20, -0.56,  0.44], blur: 0.00, tone: 0.72, tint: 0.40 },
    { tier: 'mid', geo: 4, x:  0.42, y:  1.44, z:  1.05, sx: 0.05, sy: 0.14, sz: 0.05, rot: [ 0.28,  0.35, -0.90], blur: 0.00, tone: 0.90, tint: 0.28 },
    { tier: 'mid', geo: 4, x: -2.86, y:  0.54, z:  1.12, sx: 0.07, sy: 0.18, sz: 0.06, rot: [-0.18,  0.48,  0.84], blur: 0.00, tone: 0.78, tint: 0.36 },
    { tier: 'mid', geo: 1, x:  3.04, y:  0.44, z:  1.16, sx: 0.07, sy: 0.19, sz: 0.06, rot: [ 0.30, -0.42, -0.72], blur: 0.00, tone: 0.76, tint: 0.36 },

    // === 原片四角近景光学景深虚化透明棱镜（10 枚，轻盈冰透 bokeh，精准对应原片右上大亮片与左右下虚焦棱镜） ===
    { tier: 'near', geo: 5, x:  2.08, y:  1.42, z:  3.28, sx: 0.28, sy: 0.34, sz: 0.22, rot: [ 0.32, -0.52, -0.44], blur: 0.92, tone: 0.95, tint: 0.22 }, // 原片右上标志性白紫虚焦大片
    { tier: 'near', geo: 1, x:  2.36, y:  1.22, z:  3.12, sx: 0.16, sy: 0.24, sz: 0.14, rot: [ 0.22, -0.36,  0.62], blur: 0.78, tone: 0.88, tint: 0.26 },
    { tier: 'near', geo: 2, x:  2.52, y: -1.16, z:  3.36, sx: 0.24, sy: 0.30, sz: 0.20, rot: [-0.26,  0.44,  0.48], blur: 0.86, tone: 0.62, tint: 0.38 }, // 右下虚焦透明棱镜
    { tier: 'near', geo: 0, x:  2.84, y: -0.68, z:  3.08, sx: 0.15, sy: 0.28, sz: 0.14, rot: [ 0.38,  0.28,  1.08], blur: 0.74, tone: 0.70, tint: 0.34 },
    { tier: 'near', geo: 5, x: -2.42, y: -1.24, z:  3.32, sx: 0.22, sy: 0.28, sz: 0.18, rot: [-0.22, -0.48, -0.58], blur: 0.88, tone: 0.68, tint: 0.34 }, // 左下虚焦透明棱镜
    { tier: 'near', geo: 1, x: -2.02, y: -1.52, z:  3.18, sx: 0.11, sy: 0.32, sz: 0.10, rot: [ 0.14,  0.22,  0.16], blur: 0.84, tone: 0.74, tint: 0.30 }, // 原片左下 0.13/0.94 垂直虚焦玻璃条
    { tier: 'near', geo: 0, x: -2.86, y: -0.52, z:  3.10, sx: 0.14, sy: 0.26, sz: 0.12, rot: [-0.36,  0.24, -1.02], blur: 0.76, tone: 0.72, tint: 0.32 },
    { tier: 'near', geo: 1, x: -2.46, y:  1.30, z:  3.22, sx: 0.18, sy: 0.26, sz: 0.15, rot: [ 0.26,  0.58,  0.74], blur: 0.86, tone: 0.82, tint: 0.28 },
    { tier: 'near', geo: 4, x:  2.76, y:  0.56, z:  3.00, sx: 0.12, sy: 0.24, sz: 0.11, rot: [ 0.22, -0.46,  1.24], blur: 0.68, tone: 0.80, tint: 0.30 },
    { tier: 'near', geo: 4, x: -2.74, y:  0.60, z:  3.00, sx: 0.12, sy: 0.22, sz: 0.11, rot: [-0.24,  0.44, -1.16], blur: 0.68, tone: 0.78, tint: 0.30 }
  ];
  heroShardSpecs.forEach((hs) => {
    spawnSanctuaryShard({
      tier: hs.tier, geoIdx: hs.geo, blurAmt: hs.blur, toneSeed: hs.tone, tint: hs.tint,
      x: hs.x, y: hs.y, z: hs.z, rx: hs.rot[0], ry: hs.rot[1], rz: hs.rot[2],
      sx: hs.sx, sy: hs.sy, sz: hs.sz
    });
  });

  // B) 远景星空 30 枚轻盈细锐透明晶屑（衬托深紫宇宙纵深，不抢主体）
  for (let i = 0; i < 30; i++) {
    const a = randS() * Math.PI * 2;
    const rad = 2.15 + randS() * 3.10;
    const x = Math.cos(a) * rad * 1.48;
    const y = Math.sin(a) * rad * 0.92 - 0.12;
    const z = -3.7 + randS() * 2.1;
    const s = 0.055 + randS() * 0.095;
    spawnSanctuaryShard({
      tier: 'far', geoIdx: i % 5, blurAmt: 0.0, toneSeed: 0.55 + randS() * 0.45, tint: 0.30 + randS() * 0.25,
      x, y, z, rx: randS() * 6.28, ry: randS() * 6.28, rz: randS() * 6.28,
      sx: s * (0.55 + randS() * 0.40), sy: s * (1.15 + randS() * 0.75), sz: s * 0.8
    });
  }

  // C) 底部白雾海边缘 12 枚细长透明碎玻璃点缀（严格避让底部 5 节点刻度文字）
  for (let i = 0; i < 12; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const frac = Math.floor(i / 2) / 5;
    const x = side * (1.75 + frac * 2.55) + (randS() - 0.5) * 0.28;
    const y = -2.05 + frac * 0.72 + (randS() - 0.5) * 0.32;
    const z = 0.75 + randS() * 1.05;
    const s = 0.070 + randS() * 0.095;
    spawnSanctuaryShard({
      tier: 'mid', geoIdx: i % 5, blurAmt: 0.0, toneSeed: 0.58 + randS() * 0.35, tint: 0.36 + randS() * 0.22,
      x, y, z, rx: (randS() - 0.5) * 1.8, ry: (randS() - 0.5) * 2.2, rz: randS() * 6.28,
      sx: s * (0.58 + randS() * 0.36), sy: s * (1.20 + randS() * 0.65), sz: s * 0.85
    });
  }

  // ---- 3) 阶段 5：同一套 12 张 C++17 .glb 卡在里世界的「三层向心剧场环廊（10 原片精位 + 2 红框碎镜后补位）」----
  // 美学与几何规律：
  //   1. 同心三层凹面环廊（俯视平滑三弧，零锯齿错乱）：
  //      - Tier 1 前景英雄弧 (z ∈ [+0.58, +0.86], scale ∈ [0.80, 0.94])：黄金四角 + 左上 I ↔ 右中 X 对角主轴 (XIV, XVII, I, X, III)
  //      - Tier 2 中景红框雾隐层 (z = -0.22, scale = 0.72)：左下红框 XI + 右下红框 VI，严格位于透明英雄碎镜 (z ≈ +1.9) 正后方，形成三层透叠纵深
  //      - Tier 3 后景穹顶星廊 (z ∈ [-0.88, -1.16], scale ∈ [0.62, 0.66])：光滑对称半圆拱顶 (XVIII, IX, XXI, VII, II)
  //   2. 黄金比例缩放阶梯：Hero(0.94) / Far(0.62) ≈ 1.52~1.618 (φ)，物理纵深与视觉体量同向强化
  //   3. 严格保持表世界第 5 环顺时针次序 (IX->XXI->VII->X->II->III->VI->XI->XIV->XVII->XVIII->I)，双界过渡时 12 卡径向展开零交叉碰撞！
  const INNER_CARD_SLOTS = {
    // Tier 1：前景英雄凹弧（5 张，严格对应原片 5 张近/中大主卡）
    XIV:   { pos: [-3.27, -0.79,  0.76], rot: [-0.03,  0.26,  0.04], scale: 0.88, tier: 'fg'  }, // 原片左底主卡 (XX 唤起位)
    XVII:  { pos: [-2.56,  0.05,  0.58], rot: [ 0.00,  0.21, -0.02], scale: 0.80, tier: 'fg'  }, // 原片左中主卡 (XVII 拾光原位!)
    I:     { pos: [-1.74,  1.60,  0.80], rot: [ 0.05,  0.14, -0.02], scale: 0.88, tier: 'fg'  }, // 原片左上英雄主卡 (XIX 杂谈位)
    X:     { pos: [ 2.52,  0.93,  0.86], rot: [ 0.03, -0.20,  0.04], scale: 0.94, tier: 'fg'  }, // 原片右侧最大英雄卡 (X 游戏厅原位!)
    III:   { pos: [ 2.99, -0.93,  0.64], rot: [-0.03, -0.24,  0.10], scale: 0.80, tier: 'fg'  }, // 原片右底次主卡 (IV 设置位)

    // Tier 2：中景红框雾隐双翼（2 张新增补位，严格落于用户红框坐标、透明碎镜 [z≈+1.9] 正后方！）
    XI:    { pos: [-2.28, -1.72, -0.22], rot: [-0.05,  0.19,  0.22], scale: 0.72, tier: 'mid' }, // 左下红框位（在左下透明三角碎镜之后）
    VI:    { pos: [ 2.09, -1.74, -0.22], rot: [-0.05, -0.17, -0.24], scale: 0.72, tier: 'mid' }, // 右下红框位（在右下透明 V 形碎镜之后）

    // Tier 3：后景穹顶星廊（5 张，严格对应原片 5 张上/侧远景卡，俯视呈光滑对称圆弧）
    XVIII: { pos: [-3.71,  1.12, -0.88], rot: [ 0.04,  0.28, -0.24], scale: 0.64, tier: 'bg'  }, // 原片左中上远翼 (XI 剧团位)
    IX:    { pos: [-1.11,  2.41, -1.10], rot: [ 0.07,  0.09, -0.10], scale: 0.62, tier: 'bg'  }, // 原片顶左 11:15 远景卡 (书室/书房原位!)
    XXI:   { pos: [ 0.81,  2.55, -1.16], rot: [ 0.07, -0.07,  0.05], scale: 0.66, tier: 'bg'  }, // 原片顶右 12:30 远景卡
    VII:   { pos: [ 2.07,  1.87, -1.04], rot: [ 0.05, -0.17, -0.02], scale: 0.66, tier: 'bg'  }, // 原片右上 1:45 远景卡 (杂谈·新建位)
    II:    { pos: [ 4.10,  0.22, -0.88], rot: [ 0.01, -0.30, -0.02], scale: 0.64, tier: 'bg'  }  // 原片右中远翼 (审计位)
  };

  allCardRecords.forEach((rec) => {
    const slot = INNER_CARD_SLOTS[rec.spec.id] || { pos: [0, 2, -1], rot: [0, 0, 0], scale: 0.64, tier: 'bg' };
    rec.innerPos = new THREE.Vector3(...slot.pos);
    rec.innerRot = new THREE.Euler(...slot.rot);
    rec.innerScale = slot.scale;
    rec.innerTier = slot.tier;
  });

  // ---- 4) 阶段 7 + D2 双界解耦全牌库（22 大阿卡纳正/逆位 + 64 卦《周易》 + C1/C2/C3 典藏雕花） ----
  const DEFAULT_CARD_LORE = S7_DUAL_ORACLE;
  const TAROT_22_DATA = window.SNC_TAROT_22_DATA || {};
  const YIJING_64_DATA = window.SNC_YIJING_64_DATA || {};

  const ARCANA_ORDER_22 = ['0','I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX','XXI'];
  const SURFACE_SPEC_MAP = new Map();
  RING5_CARD_SPECS.forEach((s) => SURFACE_SPEC_MAP.set(s.id, s));
  (TAROT_22_DATA.NEW_ARCANA_SPECS || []).forEach((s) => {
    SURFACE_SPEC_MAP.set(s.id, {
      id: s.id,
      numeral: s.numeral || s.id,
      title: s.title || s.name || s.id,
      frenchTarot: s.frenchTarot || s.fr || '',
      frenchSub: s.frenchSub || s.latin || '',
      esotericIcon: s.esotericIcon || 'planet-sun'
    });
  });
  const SURFACE_DECK_22 = ARCANA_ORDER_22.map((id) => SURFACE_SPEC_MAP.get(id)).filter(Boolean);

  const STATION_TO_CN_STAR = {
    '实沈': 'I', '大火': 'II', '析木': 'III', '星纪': 'VI',
    '鹑尾': 'VII', '鹑首': 'IX', '寿星': 'X', '玄枵': 'XI',
    '娵訾': 'XIV', '降娄': 'XVII', '大梁': 'XVIII', '鹑火': 'XXI'
  };
  const HEXAGRAM_DECK_64 = (YIJING_64_DATA.BY_NUM || []).map((h) => ({
    id: 'hex-' + h.num,
    num: h.num,
    binKey: h.binKey,
    fullName: h.fullName,
    palace: h.palace,
    upperTrigram: h.upperTrigram,
    lowerTrigram: h.lowerTrigram,
    cnStation: h.cnStation,
    cnXiu: h.cnXiu,
    cnHexBits: h.bits,
    cnStarKey: STATION_TO_CN_STAR[h.cnStation] || 'III',
    judgmentCn: h.judgmentCn,
    tuanSummary: h.tuanSummary,
    yaoLines: h.yaoLines || [],
    innerKeywords: h.innerKeywords,
    innerVerse: h.innerVerse,
    innerOracle: h.innerOracle
  }));

  const CDM_PALETTE_TOKENS = {
    obsidian: {
      foilSurf: ['#854114', '#b85a1c', '#df7d3e', '#f5c39c'],
      foilInner: ['#8f4d20', '#d6783a', '#f4bd92', '#fff0e2'],
      bgSurf: 'linear-gradient(165deg, #f8f9fc 0%, #eff2f7 100%)',
      bgInner: 'linear-gradient(165deg, #11151d 0%, #090b10 100%)',
      accentSurf: '#934112', accentInner: '#f0b689',
      mandorla: 'radial-gradient(circle at 50% 38%, #1d2432 0%, #0d1118 72%, #06080c 100%)'
    },
    bronze: {
      foilSurf: ['#195b54', '#7a5a24', '#bd954c', '#ebd39e'],
      foilInner: ['#2c7d73', '#b88f46', '#e6c883', '#fff5d8'],
      bgSurf: 'linear-gradient(165deg, #faf8f2 0%, #efece2 100%)',
      bgInner: 'linear-gradient(165deg, #0d1b1b 0%, #071010 100%)',
      accentSurf: '#195c55', accentInner: '#e4c47d',
      mandorla: 'radial-gradient(circle at 50% 38%, #122c2a 0%, #091817 72%, #040b0b 100%)'
    },
    cobalt: {
      foilSurf: ['#1b4299', '#2b5cc9', '#6692ea', '#bdd5ff'],
      foilInner: ['#2b54b8', '#5685ec', '#a6c4ff', '#eef4ff'],
      bgSurf: 'linear-gradient(165deg, #f5f8fd 0%, #eaf0fb 100%)',
      bgInner: 'linear-gradient(165deg, #0b142b 0%, #050914 100%)',
      accentSurf: '#1d46a8', accentInner: '#9dc0ff',
      mandorla: 'radial-gradient(circle at 50% 38%, #142654 0%, #0a142e 72%, #050a18 100%)'
    },
    basalt: {
      foilSurf: ['#8e2416', '#b83524', '#de6a58', '#f5b3a8'],
      foilInner: ['#8c2b1f', '#cf503e', '#f29e90', '#ffe6e2'],
      bgSurf: 'linear-gradient(165deg, #faf9f7 0%, #efedeb 100%)',
      bgInner: 'linear-gradient(165deg, #161418 0%, #09090b 100%)',
      accentSurf: '#932617', accentInner: '#f09c8e',
      mandorla: 'radial-gradient(circle at 50% 38%, #261a1d 0%, #130e10 72%, #080608 100%)'
    },
    inkslate: {
      foilSurf: ['#1f5042', '#2f6d5a', '#63a38f', '#b5dfd1'],
      foilInner: ['#265c4c', '#4b8f7a', '#95cfc0', '#e2f7f0'],
      bgSurf: 'linear-gradient(165deg, #f6f8f7 0%, #ecf1ef 100%)',
      bgInner: 'linear-gradient(165deg, #0d1614 0%, #060a09 100%)',
      accentSurf: '#1e5243', accentInner: '#9ad3c1',
      mandorla: 'radial-gradient(circle at 50% 38%, #162b26 0%, #0b1614 72%, #050b0a 100%)'
    },
    original: {
      foilSurf: ['#5e2791', '#8940bd', '#c783ee', '#efd6ff'],
      foilInner: ['#7038a8', '#b868e8', '#e2b2ff', '#faf0ff'],
      bgSurf: 'linear-gradient(165deg, #faf8fe 0%, #f1ecf9 100%)',
      bgInner: 'linear-gradient(165deg, #18102b 0%, #0b0716 100%)',
      accentSurf: '#652699', accentInner: '#dfb0ff',
      mandorla: 'radial-gradient(circle at 50% 38%, #2b194d 0%, #150c29 72%, #090514 100%)'
    },
    celadon: {
      foilSurf: ['#6e5628', '#8f7238', '#bfa367', '#ecdfb9'],
      foilInner: ['#2e6678', '#a68b52', '#dec58c', '#faf1d8'],
      bgSurf: 'linear-gradient(165deg, #f8f7f1 0%, #edf1f0 100%)',
      bgInner: 'linear-gradient(165deg, #0e2029 0%, #071117 100%)',
      accentSurf: '#205161', accentInner: '#dec68f',
      mandorla: 'radial-gradient(circle at 50% 38%, #173440 0%, #0b1b22 72%, #050d11 100%)'
    },
    parchment: {
      foilSurf: ['#6b4c1f', '#936a2e', '#c69b5c', '#f0d8ab'],
      foilInner: ['#7c5826', '#bd8e48', '#e9ca8f', '#fff4dc'],
      bgSurf: 'linear-gradient(165deg, #fcf8f0 0%, #f3ead9 100%)',
      bgInner: 'linear-gradient(165deg, #1b140e 0%, #0c0906 100%)',
      accentSurf: '#744f1c', accentInner: '#e7c688',
      mandorla: 'radial-gradient(circle at 50% 38%, #2c2015 0%, #16100a 72%, #0a0704 100%)'
    },
    dunhuang: {
      foilSurf: ['#8f3327', '#b5493b', '#d97a6c', '#f5c2b9'],
      foilInner: ['#2f579e', '#c95e4e', '#f0a697', '#fde9e5'],
      bgSurf: 'linear-gradient(165deg, #f9f7f2 0%, #edf0f7 100%)',
      bgInner: 'linear-gradient(165deg, #0f1b38 0%, #060b1a 100%)',
      accentSurf: '#963226', accentInner: '#f0a294',
      mandorla: 'radial-gradient(circle at 50% 38%, #162957 0%, #0a142e 72%, #040917 100%)'
    },
    jade: {
      foilSurf: ['#1c5c4e', '#2c7e6c', '#5eb39f', '#b8eadc'],
      foilInner: ['#256e5d', '#49a38d', '#93dec9', '#e3faf3'],
      bgSurf: 'linear-gradient(165deg, #f5faf8 0%, #e9f3f0 100%)',
      bgInner: 'linear-gradient(165deg, #0b1d19 0%, #050d0b 100%)',
      accentSurf: '#195a4c', accentInner: '#8cdbc5',
      mandorla: 'radial-gradient(circle at 50% 38%, #13332c 0%, #091a16 72%, #040c0a 100%)'
    },
    frost: {
      foilSurf: ['#245282', '#326ca8', '#7aa4cf', '#dceaf3'],
      foilInner: ['#35507a', '#7cc4fa', '#b8dcff', '#f7fefe'],
      bgSurf: 'linear-gradient(165deg, #f4f7fb 0%, #e9eef5 52%, #cfd9e6 100%)',
      bgInner: 'linear-gradient(165deg, #0b2146 0%, #06183d 52%, #030b26 100%)',
      accentSurf: '#326ca8', accentInner: '#7cc4fa',
      mandorla: 'radial-gradient(circle at 50% 38%, #182b4e 0%, #06183d 68%, #030b26 100%)'
    }
  };

  let activeModalIndex = -1;
  let activeTarotIdx = 0;
  let activeHexIdx = 0;
  let activeTarotReversed = false;
  let enableReversedCast = true;
  try {
    const savedRev = localStorage.getItem('snc_allow_reversed');
    if (savedRev === 'false') enableReversedCast = false;
  } catch (_e) {}

  let cardFrameScheme = 'c3';
  try {
    const savedFrame = localStorage.getItem('snc.card.frame.scheme') || localStorage.getItem('snc_card_frame_scheme');
    if (savedFrame === 'c1' || savedFrame === 'c2' || savedFrame === 'c3') cardFrameScheme = savedFrame;
  } catch (_e) {}

  let activeModalRealm = null; // null = 跟随当前场景，也可在弹窗内切换对比表/里
  let activeOracleQuestion = '';
  let activeModalFx = 'b'; // 'a' 流光真翻牌 | 'b' 多层视差星龛
  const modalBackdrop = document.getElementById('card-detail-modal');
  const modalCardEl   = document.getElementById('cdm-card');
  const modalFoilEl   = document.getElementById('cdm-foil-layer');
  const modalMandorla = document.getElementById('cdm-mandorla');
  const modalStarEl   = document.getElementById('cdm-starfield');
  const modalSvgWrap  = document.getElementById('cdm-svg-wrap');
  const modalRealmTag = document.getElementById('cdm-realm-tag');
  const modalNumEl    = document.getElementById('cdm-numeral-text') || document.getElementById('cdm-numeral');
  const modalTitleEl  = document.getElementById('cdm-title');
  const modalSubEl    = document.getElementById('cdm-sub');
  const modalKwEl     = document.getElementById('cdm-kw');
  const modalPoemEl   = document.getElementById('cdm-poem');
  const modalOracleEl = document.getElementById('cdm-oracle');
  const modalQBarEl   = document.getElementById('cdm-question-bar');
  const btnCdmSurf    = document.getElementById('cdm-view-surf');
  const btnCdmInner   = document.getElementById('cdm-view-inner');
  const btnCdmOri     = document.getElementById('cdm-ori-btn');
  const btnCdmYao     = document.getElementById('cdm-yao-btn');
  const cdmYaoDrawer  = document.getElementById('cdm-yao-drawer');
  const cdmYaoTitle   = document.getElementById('cdm-yao-title');
  const cdmYaoList    = document.getElementById('cdm-yao-list');
  const btnCdmYaoClose = document.getElementById('cdm-yao-close');
  const btnCdmPrev    = document.getElementById('cdm-prev');
  const btnCdmNext    = document.getElementById('cdm-next');

  function syncModalPaletteVars(paletteId, isInner) {
    if (!modalCardEl) return;
    const t = CDM_PALETTE_TOKENS[paletteId] || CDM_PALETTE_TOKENS.obsidian;
    const foil = isInner ? t.foilInner : t.foilSurf;
    const st = modalCardEl.style;
    st.setProperty('--foil-a', foil[0]);
    st.setProperty('--foil-b', foil[1]);
    st.setProperty('--foil-c', foil[2]);
    st.setProperty('--foil-d', foil[3]);
    st.setProperty('--card-bg', isInner ? t.bgInner : t.bgSurf);
    st.setProperty('--card-edge', isInner ? 'rgba(255,255,255,0.16)' : 'rgba(24,30,42,0.14)');
    st.setProperty('--ink-main', isInner ? '#eff3fa' : '#141923');
    st.setProperty('--ink-sub', isInner ? '#c2cde0' : '#353e50');
    st.setProperty('--ink-accent', isInner ? t.accentInner : t.accentSurf);
    st.setProperty('--rev-fg', isInner ? '#0b0e15' : '#ffffff');
    st.setProperty('--pill-bg', isInner ? 'rgba(255,255,255,0.07)' : 'rgba(20,26,38,0.055)');
    st.setProperty('--pill-track', isInner ? 'rgba(255,255,255,0.08)' : 'rgba(20,26,38,0.065)');
    st.setProperty('--pill-border', isInner ? 'rgba(255,255,255,0.19)' : 'rgba(20,26,38,0.18)');
    st.setProperty('--btn-active-bg', isInner ? foil[2] : '#192130');
    st.setProperty('--btn-active-fg', isInner ? '#0b0e15' : '#ffffff');
    st.setProperty('--oracle-bg', isInner ? 'rgba(255,255,255,0.045)' : 'rgba(20,26,38,0.04)');
    st.setProperty('--mandorla-bg', t.mandorla);
    if (window.SNC_ORACLE_CLOSURE && typeof window.SNC_ORACLE_CLOSURE.syncPalette === 'function') {
      window.SNC_ORACLE_CLOSURE.syncPalette(paletteId, isInner);
    }
  }

  function renderModalFrameLayer(isInner) {
    if (!modalFoilEl || !window.SNC_CARD_FRAMES) return;
    modalFoilEl.innerHTML = window.SNC_CARD_FRAMES.renderFrameSvg(cardFrameScheme, isInner ? 'inner' : 'surface', 'cdm-home');
    if (modalBackdrop) modalBackdrop.setAttribute('data-frame', cardFrameScheme);
  }

  // 预播撒方案 B 椭圆星龛 14 颗微浮星尘
  if (modalStarEl && modalStarEl.children.length === 0) {
    const _randStar = createSeededRandom(20261218);
    for (let i = 0; i < 14; i++) {
      const dot = document.createElement('i');
      dot.className = 'cdm-star-dot';
      const sz = (1.6 + _randStar() * 2.2).toFixed(1);
      dot.style.width = sz + 'px';
      dot.style.height = sz + 'px';
      dot.style.left = (12 + _randStar() * 76).toFixed(1) + '%';
      dot.style.top = (10 + _randStar() * 80).toFixed(1) + '%';
      dot.style.setProperty('--tw-dur', (2.6 + _randStar() * 3.0).toFixed(2) + 's');
      dot.style.setProperty('--tw-del', (-_randStar() * 3.0).toFixed(2) + 's');
      modalStarEl.appendChild(dot);
    }
  }

  // 弹簧阻尼 3D 倾角 + Apple Card 金属扫光（静止后自动停表零开销）
  const cdmTilt = { rx: 0, ry: 0, tx: 0, ty: 0, sx: 50, sy: 50, tsx: 50, tsy: 50, op: 0, top: 0, raf: 0 };
  const cdmReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let cdmFlipBusy = false;
  let cdmFlipTimer = null;

  function tickModalTilt() {
    cdmTilt.raf = 0;
    if (!modalCardEl || !modalBackdrop || !modalBackdrop.classList.contains('open')) return;
    const k = 0.18;
    cdmTilt.rx += (cdmTilt.tx - cdmTilt.rx) * k;
    cdmTilt.ry += (cdmTilt.ty - cdmTilt.ry) * k;
    cdmTilt.sx += (cdmTilt.tsx - cdmTilt.sx) * k;
    cdmTilt.sy += (cdmTilt.tsy - cdmTilt.sy) * k;
    cdmTilt.op += (cdmTilt.top - cdmTilt.op) * 0.22;

    modalCardEl.style.setProperty('--cdm-rx', cdmTilt.rx.toFixed(2) + 'deg');
    modalCardEl.style.setProperty('--cdm-ry', cdmTilt.ry.toFixed(2) + 'deg');
    modalCardEl.style.setProperty('--cdm-sx', cdmTilt.sx.toFixed(1) + '%');
    modalCardEl.style.setProperty('--cdm-sy', cdmTilt.sy.toFixed(1) + '%');
    modalCardEl.style.setProperty('--cdm-gx', (100 - cdmTilt.sx).toFixed(1) + '%');
    modalCardEl.style.setProperty('--cdm-gy', (100 - cdmTilt.sy).toFixed(1) + '%');
    modalCardEl.style.setProperty('--cdm-sheen-op', cdmTilt.op.toFixed(3));
    modalCardEl.style.setProperty('--cdm-px', ((cdmTilt.ry / 9) * 8).toFixed(2) + 'px');
    modalCardEl.style.setProperty('--cdm-py', ((-cdmTilt.rx / 9) * 8).toFixed(2) + 'px');
    modalCardEl.style.setProperty('--cdm-shx', ((-cdmTilt.ry / 9) * 14).toFixed(1) + 'px');
    modalCardEl.style.setProperty('--cdm-shy', (28 + (cdmTilt.rx / 9) * 10).toFixed(1) + 'px');

    const delta = Math.abs(cdmTilt.tx - cdmTilt.rx) + Math.abs(cdmTilt.ty - cdmTilt.ry) + Math.abs(cdmTilt.top - cdmTilt.op);
    if (delta > 0.015) {
      cdmTilt.raf = requestAnimationFrame(tickModalTilt);
    }
  }
  function kickModalTilt() {
    if (cdmReducedMotion) return;
    if (!cdmTilt.raf) cdmTilt.raf = requestAnimationFrame(tickModalTilt);
  }
  if (modalCardEl) {
    modalCardEl.addEventListener('pointermove', (e) => {
      if (cdmReducedMotion || cdmFlipBusy || !modalBackdrop.classList.contains('open')) return;
      const r = modalCardEl.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const nx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
      cdmTilt.tx = -ny * 8.5;
      cdmTilt.ty = nx * 8.5;
      cdmTilt.tsx = 50 - nx * 42;
      cdmTilt.tsy = 50 - ny * 42;
      cdmTilt.top = 0.92;
      modalCardEl.classList.remove('is-resting');
      if (modalFoilEl && window.SNC_CARD_FRAMES) {
        const foilSvg = modalFoilEl.querySelector('.cdm-foil-svg');
        if (foilSvg) window.SNC_CARD_FRAMES.updateFoilAngle(foilSvg, nx, ny);
      }
      kickModalTilt();
    });
    modalCardEl.addEventListener('pointerleave', () => {
      cdmTilt.tx = 0; cdmTilt.ty = 0; cdmTilt.tsx = 50; cdmTilt.tsy = 50; cdmTilt.top = 0;
      modalCardEl.classList.add('is-resting');
      if (modalFoilEl && window.SNC_CARD_FRAMES) {
        const foilSvg = modalFoilEl.querySelector('.cdm-foil-svg');
        if (foilSvg) window.SNC_CARD_FRAMES.updateFoilAngle(foilSvg, 0, 0);
      }
      kickModalTilt();
    });
  }

  // 铜版蚀刻星象纹章描线入场
  function runEtchReveal() {
    if (!modalSvgWrap || !modalCardEl) return;
    modalCardEl.classList.remove('is-etching');
    if (cdmReducedMotion) return;
    const svg = modalSvgWrap.querySelector('svg');
    if (!svg) return;
    const els = svg.querySelectorAll('path, polyline, line, circle, polygon');
    els.forEach((el) => {
      if (el.getAttribute('stroke-dasharray')) return;
      if (typeof el.getTotalLength !== 'function') return;
      try {
        const len = el.getTotalLength();
        if (!isFinite(len) || len <= 0) return;
        el.setAttribute('data-etch', '1');
        el.style.strokeDasharray = String(len.toFixed(1));
        el.style.strokeDashoffset = String(len.toFixed(1));
      } catch (_e) {}
    });
    void modalSvgWrap.offsetWidth;
    modalCardEl.classList.add('is-etching');
    requestAnimationFrame(() => {
      svg.querySelectorAll('[data-etch="1"]').forEach((el) => {
        el.style.strokeDashoffset = '0';
      });
    });
    setTimeout(() => {
      svg.querySelectorAll('[data-etch="1"]').forEach((el) => {
        el.style.strokeDasharray = '';
        el.style.strokeDashoffset = '';
        el.removeAttribute('data-etch');
      });
    }, 560);
  }

  function setModalFxMode() {
    activeModalFx = 'b';
    if (modalBackdrop) modalBackdrop.setAttribute('data-fx', 'b');
  }
  setModalFxMode();

  function renderModalCard(idx, questionText, forcedRealm, opts) {
    const cfg = opts || {};
    if (!cfg.fromDeck && typeof idx === 'number' && idx >= 0 && idx < allCardRecords.length) {
      activeModalIndex = idx;
      const rec = allCardRecords[idx];
      const tIdx = SURFACE_DECK_22.findIndex((s) => s.id === rec.spec.id);
      if (tIdx >= 0) activeTarotIdx = tIdx;
      const hIdx = HEXAGRAM_DECK_64.findIndex((h) => h.fullName === rec.spec.cnHexName);
      if (hIdx >= 0) activeHexIdx = hIdx;
      if (cfg.reversed === undefined) activeTarotReversed = false;
    } else if (cfg.fromDeck) {
      if (typeof idx === 'number' && activeModalIndex < 0) activeModalIndex = 0;
    } else {
      if (idx < 0 || idx >= allCardRecords.length) return;
      activeModalIndex = idx;
    }

    if (typeof cfg.tarotIdx === 'number' && SURFACE_DECK_22.length) {
      activeTarotIdx = ((cfg.tarotIdx % SURFACE_DECK_22.length) + SURFACE_DECK_22.length) % SURFACE_DECK_22.length;
    }
    if (typeof cfg.hexIdx === 'number' && HEXAGRAM_DECK_64.length) {
      activeHexIdx = ((cfg.hexIdx % HEXAGRAM_DECK_64.length) + HEXAGRAM_DECK_64.length) % HEXAGRAM_DECK_64.length;
    }
    if (typeof cfg.reversed === 'boolean') activeTarotReversed = cfg.reversed;
    if (typeof questionText === 'string') activeOracleQuestion = questionText;
    if (forcedRealm !== undefined) activeModalRealm = forcedRealm;

    const isInner = activeModalRealm !== null ? (activeModalRealm === 'inner') : (state.mode === 'inner');
    const isRev = !isInner && activeTarotReversed;

    modalBackdrop.classList.toggle('inner-theme', isInner);
    modalBackdrop.classList.toggle('is-reversed', isRev);
    if (btnCdmSurf) btnCdmSurf.classList.toggle('on', !isInner);
    if (btnCdmInner) btnCdmInner.classList.toggle('on', isInner);
    if (cdmYaoDrawer) cdmYaoDrawer.hidden = true;

    syncModalPaletteVars(palState.currentId, isInner);
    renderModalFrameLayer(isInner);
    const _zhUi = !window.SNC_HOME_I18N || window.SNC_HOME_I18N.isZh();
    const _lang = (window.SNC_HOME_I18N && window.SNC_HOME_I18N.getLang && window.SNC_HOME_I18N.getLang()) || 'zh-CN';
    /* 牌面「逆位」角标：原来默认文本写死中文，英文界面翻到逆位会露中文 */
    const _cdmRevTag = document.getElementById('cdm-rev-tag');
    if (_cdmRevTag) _cdmRevTag.textContent = _zhUi ? '逆位' : 'Reversed';

    if (modalQBarEl) {
      if (activeOracleQuestion) {
        modalQBarEl.textContent = (isInner ? (_zhUi ? '所问 · ' : 'QUESTION · ') : 'QUÆSTIO · ') + (_zhUi ? '「' + activeOracleQuestion + '」' : '"' + activeOracleQuestion + '"');
        modalQBarEl.classList.add('show');
      } else {
        modalQBarEl.classList.remove('show');
      }
    }

    if (isInner && HEXAGRAM_DECK_64.length) {
      const _hexBase = HEXAGRAM_DECK_64[activeHexIdx] || HEXAGRAM_DECK_64[0];
      let hex = _hexBase;
      if (_lang !== 'zh-CN' && typeof YIJING_64_DATA.forLang === 'function') {
        const _locHex = YIJING_64_DATA.forLang(_lang);
        hex = _locHex[_hexBase.num - 1] || _hexBase;
      }
      modalRealmTag.textContent = _zhUi ? ('第' + hex.num + '卦 · ' + hex.palace)
        : ('HEX ' + hex.num + ' · ' + (hex.palaceEn || hex.palace));
      modalNumEl.textContent = hex.fullName;
      modalTitleEl.textContent = _zhUi ? (hex.fullName + ' · ' + hex.cnXiu) : hex.fullName;
      modalSubEl.textContent = _zhUi
        ? (hex.cnStation + ' · ' + hex.upperTrigram + '上' + hex.lowerTrigram + '下（' + (activeHexIdx + 1) + '/64）')
        : ((hex.cnStationEn || hex.cnStation) + ' · ' + (hex.upperTrigramEn || hex.upperTrigram) + ' above · ' + (hex.lowerTrigramEn || hex.lowerTrigram) + ' below (' + (activeHexIdx + 1) + '/64)');
      modalKwEl.textContent = hex.innerKeywords || (_zhUi ? '周易演卦' : 'I Ching Reading');
      modalPoemEl.textContent = hex.innerVerse || hex.judgmentCn || '';
      if (modalOracleEl) modalOracleEl.textContent = (_zhUi ? '占断：' : 'Reading: ') + (hex.innerOracle || hex.tuanSummary || '');
      if (btnCdmOri) btnCdmOri.hidden = true;
      if (btnCdmYao) {
        btnCdmYao.hidden = false;
        btnCdmYao.classList.remove('on');
      }
      if (cdmYaoTitle) cdmYaoTitle.textContent = hex.fullName + (_zhUi ? ' · 六爻爻辞（自下而上）' : ' · Six Lines (bottom to top)');
      if (cdmYaoList) {
        cdmYaoList.innerHTML = (hex.yaoLines || []).map((line) => '<div class="cdm-yao-item">' + line + '</div>').join('');
      }
      if (btnCdmPrev) btnCdmPrev.textContent = _zhUi ? '‹ 上一卦' : '‹ Prev';
      if (btnCdmNext) btnCdmNext.textContent = _zhUi ? '下一卦 ›' : 'Next ›';
      /* 本地化卦象（forLang）只带译文，cnHexBits / cnStarKey 仍取基础数据，否则非中文界面点卡片会抛错 */
      modalSvgWrap.innerHTML = buildModalEmblemSvg(Object.assign({}, _hexBase, hex), true, null);
    } else {
      const sp = SURFACE_DECK_22[activeTarotIdx] || SURFACE_DECK_22[0] || allCardRecords[0].spec;
      const _o22All = (_lang !== 'zh-CN' && typeof TAROT_22_DATA.forLang === 'function') ? TAROT_22_DATA.forLang(_lang) : (TAROT_22_DATA.ARCANA_22_ORACLES || {});
      const _names22 = (_lang !== 'zh-CN' && typeof TAROT_22_DATA.namesForLang === 'function') ? TAROT_22_DATA.namesForLang(_lang) : {};
      const o22 = _o22All[sp.id] || {};
      const o12 = DEFAULT_CARD_LORE[sp.id] || {};
      const ringRec = cardSlotMap.get(sp.id);
      const customSvg = (ringRec && ringRec.emblemHandle && ringRec.emblemHandle.isCustomSvg) ? ringRec.emblemHandle.lastSvgStr : null;

      modalRealmTag.textContent = 'NO. ' + String(activeTarotIdx + 1).padStart(2, '0') + '/22';
      modalNumEl.textContent = sp.numeral;
      modalTitleEl.textContent = _names22[sp.id] || sp.title;
      modalSubEl.textContent = sp.frenchTarot + ' · ' + sp.frenchSub;
      modalKwEl.textContent = isRev
        ? (o22.reversedKeywords || o12.surfaceKeywords || sp.frenchTarot)
        : (o22.uprightKeywords || o12.surfaceKeywords || sp.frenchTarot);
      modalPoemEl.textContent = isRev
        ? (o22.reversedVerse || o12.surfaceVerse || '')
        : (o22.uprightVerse || o12.surfaceVerse || '');
      if (modalOracleEl) {
        modalOracleEl.textContent = (_zhUi ? '星谕：' : 'Oracle: ') + (isRev
          ? (o22.reversedOracle || o12.surfaceOracle || '')
          : (o22.uprightOracle || o12.surfaceOracle || ''));
      }
      if (btnCdmOri) {
        btnCdmOri.hidden = false;
        btnCdmOri.textContent = isRev ? (_zhUi ? '切回正位' : 'Switch to Upright') : (_zhUi ? '切换逆位' : 'Switch to Reversed');
        btnCdmOri.classList.toggle('on', isRev);
      }
      if (btnCdmYao) btnCdmYao.hidden = true;
      if (btnCdmPrev) btnCdmPrev.textContent = _zhUi ? '‹ 上一牌' : '‹ Prev';
      if (btnCdmNext) btnCdmNext.textContent = _zhUi ? '下一牌 ›' : 'Next ›';
      modalSvgWrap.innerHTML = buildModalEmblemSvg(sp, false, customSvg);
    }

    modalBackdrop.classList.add('open');
    runEtchReveal();

    if (window.SNC_ORACLE_CLOSURE && typeof window.SNC_ORACLE_CLOSURE.attach === 'function') {
      const wantRealm = modalBackdrop.classList.contains('inner-theme') ? 'inner' : 'surface';
      let cardBits = null;
      let cid = '';
      try {
        if (wantRealm === 'inner') {
          const hx = HEXAGRAM_DECK_64[activeHexIdx] || HEXAGRAM_DECK_64[0];
          cid = hx ? String(hx.binKey || hx.num || '') : '';
          cardBits = hx ? (Array.isArray(hx.bits) ? hx.bits : (Array.isArray(hx.cnHexBits) ? hx.cnHexBits : null)) : null;
        } else {
          const sp0 = SURFACE_DECK_22[activeTarotIdx] || SURFACE_DECK_22[0];
          cid = sp0 ? String(sp0.id || '') : '';
        }
      } catch (_) {}
      const zhNow = !window.SNC_HOME_I18N || window.SNC_HOME_I18N.isZh();
      window.SNC_ORACLE_CLOSURE.attach({
        world: 'astral',
        realm: wantRealm,
        deck: wantRealm === 'inner' ? 'yijing64' : 'tarot22',
        cardId: cid,
        numeral: modalNumEl ? modalNumEl.textContent : '',
        title: modalTitleEl ? modalTitleEl.textContent : '',
        sub: modalSubEl ? modalSubEl.textContent : '',
        orientation: wantRealm === 'surface' ? (activeTarotReversed ? (zhNow ? '逆位' : 'Reversed') : (zhNow ? '正位' : 'Upright')) : '',
        keywords: modalKwEl ? modalKwEl.textContent : '',
        verse: modalPoemEl ? modalPoemEl.textContent : '',
        omen: modalOracleEl ? modalOracleEl.textContent : '',
        question: activeOracleQuestion || '',
        bits: cardBits
      });
    }
  }

  function flipModalRealm(targetRealm) {
    if (!modalBackdrop.classList.contains('open')) return;
    const currentlyInner = modalBackdrop.classList.contains('inner-theme');
    const wantInner = targetRealm === 'inner';
    if (currentlyInner === wantInner) return;
    if (cdmReducedMotion || !modalCardEl) {
      renderModalCard(undefined, undefined, targetRealm, { fromDeck: true });
      if (window._s7Audio) window._s7Audio.playCardHover(activeTarotIdx % 12, wantInner ? 0.25 : -0.25, wantInner);
      return;
    }
    if (cdmFlipBusy) return;
    cdmFlipBusy = true;
    clearTimeout(cdmFlipTimer);
    modalCardEl.classList.remove('is-flip-in', 'is-resting');
    modalCardEl.style.setProperty('--cdm-flip-y', '90deg');
    modalCardEl.classList.add('is-flip-out');
    if (window._s7Audio) window._s7Audio.playCardHover(activeTarotIdx % 12, wantInner ? 0.25 : -0.25, wantInner);

    cdmFlipTimer = setTimeout(() => {
      modalCardEl.classList.remove('is-flip-out');
      modalCardEl.style.transition = 'none';
      modalCardEl.style.setProperty('--cdm-flip-y', '-90deg');
      modalCardEl.style.setProperty('--cdm-scale', '0.96');
      renderModalCard(undefined, undefined, targetRealm, { fromDeck: true });
      void modalCardEl.offsetWidth;
      modalCardEl.style.transition = '';
      modalCardEl.classList.add('is-flip-in');
      modalCardEl.style.setProperty('--cdm-flip-y', '0deg');
      modalCardEl.style.setProperty('--cdm-scale', '1');
      cdmFlipTimer = setTimeout(() => {
        modalCardEl.classList.remove('is-flip-in');
        cdmFlipBusy = false;
      }, 360);
    }, 205);
  }

  function slideModalCard(dir) {
    if (!modalBackdrop.classList.contains('open')) return;
    const isInner = modalBackdrop.classList.contains('inner-theme');
    const stepNext = () => {
      if (isInner && HEXAGRAM_DECK_64.length) {
        activeHexIdx = (activeHexIdx + dir + HEXAGRAM_DECK_64.length) % HEXAGRAM_DECK_64.length;
      } else if (SURFACE_DECK_22.length) {
        activeTarotIdx = (activeTarotIdx + dir + SURFACE_DECK_22.length) % SURFACE_DECK_22.length;
      }
      renderModalCard(undefined, undefined, undefined, { fromDeck: true });
    };
    if (window._s7Audio) window._s7Audio.playCardHover((isInner ? activeHexIdx : activeTarotIdx) % 12, dir > 0 ? 0.35 : -0.35, isInner);
    if (cdmReducedMotion || !modalCardEl) {
      stepNext();
      return;
    }
    modalCardEl.classList.remove('is-slide-in', 'is-resting');
    modalCardEl.classList.add('is-slide-out');
    modalCardEl.style.setProperty('--cdm-slide-x', (dir > 0 ? -28 : 28) + 'px');
    setTimeout(() => {
      modalCardEl.classList.remove('is-slide-out');
      modalCardEl.style.transition = 'none';
      modalCardEl.style.setProperty('--cdm-slide-x', (dir > 0 ? 28 : -28) + 'px');
      stepNext();
      void modalCardEl.offsetWidth;
      modalCardEl.style.transition = '';
      modalCardEl.classList.add('is-slide-in');
      modalCardEl.style.setProperty('--cdm-slide-x', '0px');
      setTimeout(() => modalCardEl.classList.remove('is-slide-in'), 280);
    }, 135);
  }

  function closeCardModal() {
    clearTimeout(cdmFlipTimer);
    cdmFlipBusy = false;
    if (cdmTilt.raf) { cancelAnimationFrame(cdmTilt.raf); cdmTilt.raf = 0; }
    if (modalCardEl) {
      modalCardEl.classList.remove('is-flip-out', 'is-flip-in', 'is-slide-out', 'is-slide-in', 'is-resonating');
      modalCardEl.style.setProperty('--cdm-flip-y', '0deg');
      modalCardEl.style.setProperty('--cdm-rx', '0deg');
      modalCardEl.style.setProperty('--cdm-ry', '0deg');
      modalCardEl.style.setProperty('--cdm-slide-x', '0px');
      modalCardEl.style.setProperty('--cdm-sheen-op', '0');
    }
    if (cdmYaoDrawer) cdmYaoDrawer.hidden = true;
    modalBackdrop.classList.remove('open');
    if (window.SNC_ORACLE_CLOSURE && typeof window.SNC_ORACLE_CLOSURE.detach === 'function') {
      window.SNC_ORACLE_CLOSURE.detach();
    }
    activeModalIndex = -1;
    activeModalRealm = null;
    activeOracleQuestion = '';
  }

  document.getElementById('cdm-close').addEventListener('click', closeCardModal);
  if (btnCdmSurf) btnCdmSurf.addEventListener('click', (e) => { e.stopPropagation(); flipModalRealm('surface'); });
  if (btnCdmInner) btnCdmInner.addEventListener('click', (e) => { e.stopPropagation(); flipModalRealm('inner'); });
  if (btnCdmOri) btnCdmOri.addEventListener('click', (e) => {
    e.stopPropagation();
    activeTarotReversed = !activeTarotReversed;
    renderModalCard(undefined, undefined, 'surface', { fromDeck: true, reversed: activeTarotReversed });
  });
  if (btnCdmYao && cdmYaoDrawer) {
    btnCdmYao.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = cdmYaoDrawer.hidden;
      cdmYaoDrawer.hidden = !willOpen;
      btnCdmYao.classList.toggle('on', willOpen);
    });
  }
  if (btnCdmYaoClose && cdmYaoDrawer) {
    btnCdmYaoClose.addEventListener('click', (e) => {
      e.stopPropagation();
      cdmYaoDrawer.hidden = true;
      if (btnCdmYao) btnCdmYao.classList.remove('on');
    });
  }
  if (modalMandorla) modalMandorla.addEventListener('click', (e) => {
    e.stopPropagation();
    const isInnerNow = modalBackdrop.classList.contains('inner-theme');
    flipModalRealm(isInnerNow ? 'surface' : 'inner');
  });
  if (modalKwEl && modalCardEl) {
    modalKwEl.addEventListener('pointerenter', () => {
      if (activeModalFx === 'b') modalCardEl.classList.add('is-resonating');
    });
    modalKwEl.addEventListener('pointerleave', () => {
      modalCardEl.classList.remove('is-resonating');
    });
    modalKwEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (activeModalFx !== 'b') return;
      modalCardEl.classList.toggle('is-resonating');
      if (window._s7Audio) window._s7Audio.playOracleChime(modalBackdrop.classList.contains('inner-theme'));
    });
  }
  document.getElementById('cdm-prev').addEventListener('click', (e) => { e.stopPropagation(); slideModalCard(-1); });
  document.getElementById('cdm-next').addEventListener('click', (e) => { e.stopPropagation(); slideModalCard(1); });
  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop || e.target.classList.contains('cdm-stage')) closeCardModal();
  });

  window.AstralCardSlots.setCardLore = function (loreMap) {
    if (!loreMap || typeof loreMap !== 'object') return;
    Object.entries(loreMap).forEach(([id, entry]) => {
      const key = String(id).trim().toUpperCase();
      if (DEFAULT_CARD_LORE[key] && entry && typeof entry === 'object') {
        Object.assign(DEFAULT_CARD_LORE[key], entry);
      } else if (entry && typeof entry === 'object') {
        DEFAULT_CARD_LORE[key] = entry;
      }
    });
    if (modalBackdrop && modalBackdrop.classList.contains('open')) {
      renderModalCard(undefined, undefined, undefined, { fromDeck: true });
    }
  };
  window.AstralCardSlots.openModal = function (cardId, opts) {
    const cfg = opts || {};
    const q = typeof cfg.question === 'string' ? cfg.question : undefined;
    if (cardId && typeof cardId === 'object') {
      const key = String(cardId.binKey || cardId.fullName || cardId.id || cardId.num || '').trim();
      const hObjIdx = HEXAGRAM_DECK_64.findIndex((h) => h.binKey === key || h.id === key || h.fullName === key || String(h.num) === key);
      if (hObjIdx >= 0) {
        renderModalCard(undefined, q, 'inner', { fromDeck: true, hexIdx: hObjIdx });
        return;
      }
    }
    const str = String(cardId || '').trim();
    if (cfg.realm === 'inner' || cfg.binKey || /^[01]{6}$/.test(str)) {
      const bin = String(cfg.binKey || str).trim();
      const hIdx = HEXAGRAM_DECK_64.findIndex((h) => h.binKey === bin || h.id === str || h.fullName === str || String(h.num) === str);
      if (hIdx >= 0) {
        renderModalCard(undefined, q, 'inner', { fromDeck: true, hexIdx: hIdx });
        return;
      }
    }
    if (cfg.realm === 'surface' || typeof cfg.reversed === 'boolean' || cfg.fromRitual) {
      const tIdx = SURFACE_DECK_22.findIndex((s) => s.id === str || s.numeral === str || s.title === str);
      if (tIdx >= 0) {
        renderModalCard(undefined, q, 'surface', { fromDeck: true, tarotIdx: tIdx, reversed: !!cfg.reversed });
        return;
      }
    }
    const rec = resolveCardRecord(str);
    if (rec) {
      const idx = allCardRecords.indexOf(rec);
      if (idx >= 0) { renderModalCard(idx, q, undefined, cfg); return; }
    }
    const tIdx = SURFACE_DECK_22.findIndex((s) => s.id === str || s.numeral === str || s.title === str);
    if (tIdx >= 0) {
      renderModalCard(undefined, q, 'surface', { fromDeck: true, tarotIdx: tIdx, reversed: !!cfg.reversed });
      return;
    }
    const hIdx = HEXAGRAM_DECK_64.findIndex((h) => h.binKey === str || h.id === str || h.fullName === str || String(h.num) === str);
    if (hIdx >= 0) {
      renderModalCard(undefined, q, 'inner', { fromDeck: true, hexIdx: hIdx });
    }
  };
  window.AstralCardSlots.getSurfaceDeck22 = function () {
    return SURFACE_DECK_22.map((s) => ({
      id: s.id,
      numeral: s.numeral,
      name: s.title,
      en: s.frenchTarot || s.frenchSub || '',
      glyph: s.esotericIcon || '✦'
    }));
  };
  window.AstralCardSlots.closeModal = closeCardModal;
  window.AstralCardSlots.setRealmBlend = function (v) {
    realmAnim.manual = true;
    realmAnim.current = THREE.MathUtils.clamp(v, 0, 1);
    realmAnim.target = realmAnim.current;
    const sl = document.getElementById('sl-realm-blend');
    const vl = document.getElementById('val-realm-blend');
    if (sl) sl.value = realmAnim.current.toFixed(2);
    if (vl) vl.textContent = realmAnim.current.toFixed(2);
  };
  window.AstralCardSlots.openOracleCapsule = function (open) {
    if (oracleCapsuleEl) oracleCapsuleEl.classList.toggle('open', open !== false);
  };
  window.AstralCardSlots.castOracle = performDivinationCast;
  window.AstralCardSlots.openEphemeris = function (open) {
    if (ephPopoverEl) {
      lastAstroSnap = computeAstronomicalSnapshot(new Date());
      syncDualHudText(state.mode === 'inner');
      ephPopoverEl.classList.toggle('open', open !== false);
    }
  };
  window.AstralCardSlots.toggleAudio = function () { s7Audio.toggle(); return s7Audio.isEnabled(); };
  window.AstralCardSlots.setCameraView = function (yaw, pitch, dist) {
    orbit.yaw = orbit.targetYaw = yaw;
    orbit.pitch = orbit.targetPitch = pitch;
    orbit.dist = orbit.targetDist = dist;
  };

  // ---- 5) 平滑连续双界过渡控制器 ----
  const realmAnim = {
    current: _initModeNum,
    target: _initModeNum,
    manual: false,
    mouseX: 0,
    mouseY: 0,
    smoothMouseX: 0,
    smoothMouseY: 0
  };
  const _ring5Pos = new THREE.Vector3();
  const _surfPos = new THREE.Vector3();
  const _surfRot = new THREE.Euler();

// Stage 6 Module (v2 High-Impact 60-120fps):
// - Zero shader-compile stutter: 2 shared ShaderMaterials for all 48 shatter panes + pre-compile at startup!
// - Zero GC hitching: all scratch vectors/quaternions/eulers pre-allocated outside animate()!
// - True C1 Catmull-Rom continuous camera spline (ZERO robotic stops at keyframes!) + cinematic Slow-In / Blistering Whip-Middle / Elastic Slow-Out time-warp!
// - Visceral Impact Suite: FOV whip (36° -> 58° -> 36°), expanding crystalline Shockwave Ring, damped impact camera trauma kick, and vortex card banking!

  // ================= 4.5D 阶段 6 · 4 拍电影级高冲击穿面转场（共享材质零卡顿 + 连续样条甩镜 + 结界冲击波） =================
  const membraneGlb = parseShardsGLBBytes(memBuf);

  const stage6MembraneScene = new THREE.Scene();
  const stage6BurstScene = new THREE.Scene();
  const stage6Uniforms = {
    uTime:     sharedUniforms.uTime,
    uMemAlpha: { value: 0.0 },
    uMemPulse: { value: 0.0 },
    uBurstT:   { value: 0.0 },
    uBurstOp:  { value: 0.0 },
    uShockT:   { value: 0.0 },
    uShockOp:  { value: 0.0 }
  };

  // 1) 水平裂谷低多边形紫白三角晶格结界膜（C++17 真 GLB，1:1 复刻原片 00:06.0 穿膜瞬间！）
  const riftMemGeo = membraneGlb.map.RiftWireframeMembrane || membraneGlb.list[0].geo;
  const riftMemMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    uniforms: {
      uTime:     stage6Uniforms.uTime,
      uMemAlpha: stage6Uniforms.uMemAlpha,
      uMemPulse: stage6Uniforms.uMemPulse
    },
    vertexShader: `
      varying vec2 vBary;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      void main() {
        vBary = uv;
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uMemAlpha;
      uniform float uMemPulse;
      varying vec2 vBary;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;

      void main() {
        if (uMemAlpha < 0.005) discard;
        float b3 = 1.0 - vBary.x - vBary.y;
        float minB = min(min(vBary.x, vBary.y), b3);

        float wireCore = 1.0 - smoothstep(0.0, 0.025, minB);
        float wireGlow = 1.0 - smoothstep(0.0, 0.088, minB);

        float r = length(vLocalPos.xz);
        float innerFade = smoothstep(1.42, 2.15, r);
        float outerFade = 1.0 - smoothstep(4.80, 6.95, r);
        float camClear  = smoothstep(1.35, 2.75, length(cameraPosition - vWorldPos));
        float scanWave  = 0.5 + 0.5 * sin(r * 2.8 - uTime * 3.8);

        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - abs(dot(N, V)), 1.8);

        vec3 facetFill = mix(vec3(0.32, 0.24, 0.56), vec3(0.86, 0.80, 1.00), fresnel * 0.55 + uMemPulse * 0.35);
        vec3 wireCol   = mix(vec3(0.76, 0.62, 0.98), vec3(1.12, 1.08, 1.24), wireCore * 0.78 + scanWave * 0.22);

        vec3 col = mix(facetFill, wireCol, clamp(wireGlow * 0.84 + wireCore * 0.45, 0.0, 1.0));
        float fillOp = (0.06 + fresnel * 0.12 + uMemPulse * 0.09) * (1.0 - wireGlow * 0.5);
        float alpha = (fillOp + wireGlow * 0.28 + wireCore * 0.58) * innerFade * outerFade * camClear * uMemAlpha;
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.90));
      }
    `
  });

  const riftMemMesh = new THREE.Mesh(riftMemGeo, riftMemMat);
  riftMemMesh.rotation.set(THREE.MathUtils.degToRad(24), 0, THREE.MathUtils.degToRad(-15));
  riftMemMesh.position.set(0, 0.34, -0.35);
  stage6MembraneScene.add(riftMemMesh);

  // 2) 爆发冲击波环（Shockwave Ring：在 Beat 3 碎心爆发瞬间自心核急剧扩张，极具力量冲击感且零全屏闪白！）
  const shockRingGeo = new THREE.PlaneGeometry(16.0, 16.0);
  const shockRingMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uShockT:  stage6Uniforms.uShockT,
      uShockOp: stage6Uniforms.uShockOp
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uShockT;
      uniform float uShockOp;
      varying vec2 vUv;
      void main() {
        if (uShockOp < 0.005) discard;
        float r = length(vUv);
        // 指数扩张主波峰 + 紧随细双环回波
        float waveR = 0.06 + pow(uShockT, 0.62) * 0.86;
        float mainRing = exp(-pow((r - waveR) / (0.022 + uShockT * 0.036), 2.0));
        float echoRing = exp(-pow((r - waveR * 0.82) / 0.018, 2.0)) * 0.45;
        float angularShimmer = 0.82 + 0.18 * cos(atan(vUv.y, vUv.x) * 6.0 + uShockT * 5.0);
        vec3 col = mix(vec3(0.74, 0.46, 1.00), vec3(1.10, 1.04, 1.22), mainRing) * angularShimmer;
        float alpha = (mainRing * 0.82 + echoRing * 0.42) * uShockOp * (1.0 - smoothstep(0.84, 1.0, r));
        if (alpha < 0.006) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
      }
    `
  });
  const shockRingMesh = new THREE.Mesh(shockRingGeo, shockRingMat);
  shockRingMesh.renderOrder = 1235;
  stage6BurstScene.add(shockRingMesh);

  // 3) 第 3 拍 48 枚碎裂玻璃幕（仅用 2 个共享 ShaderMaterial 彻底消灭 48 次编译卡顿！）
  const paneGeos = [
    membraneGlb.map.MemPaneA,
    membraneGlb.map.MemPaneB,
    membraneGlb.map.MemPaneC,
    membraneGlb.map.MemPaneD
  ].filter(Boolean);
  const randS6 = createSeededRandom(20260606);
  const shatterPanes = [];
  const shatterPaneGroup = new THREE.Group();
  stage6BurstScene.add(shatterPaneGroup);

  function createSharedBurstPaneMat(isPalePaper) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.FrontSide,
      uniforms: {
        uBurstOp: stage6Uniforms.uBurstOp,
        uPale:    { value: isPalePaper ? 1.0 : 0.0 }
      },
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uBurstOp;
        uniform float uPale;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec2 vUv;
        void main() {
          if (uBurstOp < 0.008) discard;
          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
          float fresnel = pow(1.0 - ndv, 2.0);
          float isBevel = smoothstep(0.32, 0.72, vUv.x);
          float isSide  = smoothstep(0.80, 0.99, vUv.x);

          vec3 L1 = normalize(vec3(-0.45, 0.78, 0.62));
          float diff = max(dot(N, L1), 0.0);
          float spec = pow(max(dot(N, normalize(L1 + V)), 0.0), 42.0);
          float posTint = fract(sin(dot(floor(vWorldPos * 2.0), vec3(12.9, 78.2, 37.7))) * 4375.5);

          vec3 darkGlass = mix(vec3(0.20, 0.14, 0.36), vec3(0.72, 0.64, 0.94), diff * 0.65 + posTint * 0.30);
          vec3 paleGlass = mix(vec3(0.80, 0.76, 0.94), vec3(0.98, 0.96, 1.00), diff * 0.50 + 0.42);
          vec3 bodyCol = mix(darkGlass, paleGlass, uPale * 0.76);
          vec3 bevelCol = vec3(1.06, 1.02, 1.16);

          vec3 col = mix(bodyCol, bevelCol, clamp(isBevel * 0.68 + isSide * 0.55 + fresnel * 0.45, 0.0, 1.0));
          col += vec3(1.18, 1.14, 1.28) * spec * 0.88;

          float baseAlpha = mix(0.30, 0.60, uPale) + isBevel * 0.34 + fresnel * 0.28 + spec * 0.26;
          gl_FragColor = vec4(col, clamp(baseAlpha * uBurstOp, 0.0, 0.92));
        }
      `
    });
  }

  const sharedBurstDarkMat = createSharedBurstPaneMat(false);
  const sharedBurstPaleMat = createSharedBurstPaneMat(true);

  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2 + (randS6() - 0.5) * 0.18;
    const isUpperLeft = Math.cos(a) < 0.15 && Math.sin(a) > -0.10;
    const r0 = 1.10 + randS6() * 0.95;
    const startPos = new THREE.Vector3(
      Math.cos(a) * r0 * 1.25,
      Math.sin(a) * r0 * 0.82 + (randS6() - 0.5) * 0.30,
      (randS6() - 0.5) * 1.25
    );
    const outDir = new THREE.Vector3(
      Math.cos(a) * (1.55 + randS6() * 0.72),
      Math.sin(a) * (1.12 + randS6() * 0.55) - 0.10,
      (randS6() - 0.25) * 2.10
    );
    const geo = paneGeos[i % paneGeos.length];
    const mesh = new THREE.Mesh(geo, (isUpperLeft && (i % 3 !== 0)) ? sharedBurstPaleMat : sharedBurstDarkMat);
    mesh.renderOrder = 1220;
    const s = (isUpperLeft ? 0.26 : 0.18) + randS6() * 0.24;
    mesh.scale.set(s * (0.75 + randS6() * 0.55), s * (0.85 + randS6() * 0.65), s);
    shatterPaneGroup.add(mesh);

    shatterPanes.push({
      mesh,
      startPos,
      outDir,
      baseRot: new THREE.Euler(randS6() * 6.28, randS6() * 6.28, randS6() * 6.28),
      rotVel: new THREE.Vector3((randS6() - 0.5) * 5.2, (randS6() - 0.5) * 5.6, (randS6() - 0.5) * 4.8),
      distMul: 2.05 + randS6() * 2.65,
      baseScale: mesh.scale.clone()
    });
  }

  // 4) 连续 C1 Catmull-Rom 电影运镜样条（彻底消除关键帧间「刹停-再启动」机械感！全程动能贯通 + 58° 广角冲击！）
  const STAGE6_KEYFRAMES = [
    { t: 0.00, yaw:  0.00, pitch:  0.10, dist: 8.60, roll:  0.00, fov: 36.0 },
    { t: 0.18, yaw: -0.18, pitch: -0.14, dist: 5.35, roll:  0.15, fov: 44.0 },
    { t: 0.39, yaw:  0.26, pitch: -0.46, dist: 3.35, roll:  0.38, fov: 57.5 }, // 穿膜最深低点 + 57.5° IMAX 广角冲击！
    { t: 0.50, yaw:  0.16, pitch: -0.16, dist: 4.10, roll:  0.20, fov: 52.0 }, // 爆发瞬间急甩回正！
    { t: 0.63, yaw: -0.07, pitch:  0.05, dist: 10.25, roll: -0.09, fov: 42.5 }, // 爆发拉远冲过头 (10.25！) 制造强烈惯性弹性！
    { t: 0.84, yaw: -0.01, pitch:  0.01, dist: 8.58, roll: -0.01, fov: 36.6 }, // 弹簧阻尼回弹减速
    { t: 1.00, yaw:  0.00, pitch:  0.00, dist: 8.30, roll:  0.00, fov: 36.0 }
  ];

  // 非均匀 Catmull-Rom 切线连续插值：保证跨关键帧速度连续、绝不顿挫停顿！
  function catmull1D(p0, p1, p2, p3, u) {
    const u2 = u * u, u3 = u2 * u;
    return 0.5 * (
      (2.0 * p1) +
      (-p0 + p2) * u +
      (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * u2 +
      (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * u3
    );
  }

  function evalStage6Camera(t) {
    const tc = THREE.MathUtils.clamp(t, 0, 1);
    let i = 0;
    while (i < STAGE6_KEYFRAMES.length - 2 && tc > STAGE6_KEYFRAMES[i + 1].t) i++;
    const n = STAGE6_KEYFRAMES.length;
    const k0 = STAGE6_KEYFRAMES[Math.max(0, i - 1)];
    const k1 = STAGE6_KEYFRAMES[i];
    const k2 = STAGE6_KEYFRAMES[i + 1];
    const k3 = STAGE6_KEYFRAMES[Math.min(n - 1, i + 2)];
    const u = THREE.MathUtils.clamp((tc - k1.t) / Math.max(1e-5, k2.t - k1.t), 0, 1);
    return {
      yaw:   catmull1D(k0.yaw,   k1.yaw,   k2.yaw,   k3.yaw,   u),
      pitch: catmull1D(k0.pitch, k1.pitch, k2.pitch, k3.pitch, u),
      dist:  Math.max(2.6, catmull1D(k0.dist, k1.dist, k2.dist, k3.dist, u)),
      roll:  catmull1D(k0.roll,  k1.roll,  k2.roll,  k3.roll,  u),
      fov:   THREE.MathUtils.clamp(catmull1D(k0.fov, k1.fov, k2.fov, k3.fov, u), 32.0, 62.0)
    };
  }

  // 电影级变速节奏（慢入蓄力 -> 中段穿膜/爆发极速甩击 -> 末段零重力超长丝滑缓停！）
  // 导数曲线：两端平缓，0.28..0.66 中段速度提升 2.3×，彻底告别匀速电梯机械感！
  function evalCinemaTimeWarp(p) {
    const x = THREE.MathUtils.clamp(p, 0, 1);
    // 组合 S 曲线与中段加速冲量：在 x=0.45 附近速度最快，x=0.68..1.00 舒展滑行定格！
    const sCurve = x * x * (3.0 - 2.0 * x);
    const whipPush = Math.sin(x * Math.PI) * Math.sin(x * Math.PI * 0.85) * 0.16;
    return THREE.MathUtils.clamp(sCurve + whipPush * (1.0 - x), 0, 1);
  }

  function formatBeatLabel(t) {
    if (t <= 0.01) return '0.00 · 昼仪静帧';
    if (t >= 0.99) return '1.00 · 宵仪圣殿';
    if (t < 0.28)  return `${t.toFixed(2)} · 00:05.4 俯冲蓄力`;
    if (t < 0.50)  return `${t.toFixed(2)} · 00:06.0 极速穿膜`;
    if (t < 0.76)  return `${t.toFixed(2)} · 00:06.5 爆发冲击`;
    return `${t.toFixed(2)} · 00:07.5 圣殿回弹`;
  }

  // 全部预分配复用对象（animate 循环内 0 次堆内存分配，彻底消除 GC 卡顿！）
  const s6Inspect = {
    yawOff: 0,
    pitchOff: 0,
    distOff: 0,
    slowMo: false,
    radialBlurOn: true,
    wasInTransition: false,
    rawProgress: 1.0,
    rawTarget: 1.0,
    lastDomTick: -1,
    lastVel: 0,
    prevRb: 1.0
  };
  const _s6CamFwd = new THREE.Vector3();
  const _s6CamRight = new THREE.Vector3();
  const _s6CamUp = new THREE.Vector3();
  const _s6FlyPos = new THREE.Vector3();
  const _s6FlyQuat = new THREE.Quaternion();
  const _s6CardQuat = new THREE.Quaternion();
  const _s6InvQuat = new THREE.Quaternion();
  const _s6TmpEuler = new THREE.Euler();
  const _s6TmpMat = new THREE.Matrix4();
  const _s6TmpColorA = new THREE.Color();
  const _s6TmpColorB = new THREE.Color();

  const telS6El = document.getElementById('tel-s6-mem');
  if (telS6El) {
    telS6El.textContent = `C++17 .glb (${(membraneGlb.byteLength / 1024).toFixed(1)} KB · 2 shared mats)`;
  }

  // 启动加载阶段强制预编译全部分层 Shader，按下 Space 第一帧绝对 0ms 卡顿！
  try {
    riftMemMesh.visible = true;
    shatterPaneGroup.visible = true;
    shockRingMesh.visible = true;
    heartPlumeGroup.visible = true;
    renderer.compile(stage6MembraneScene, camera);
    renderer.compile(stage6BurstScene, camera);
    renderer.compile(heartFrontScene, camera);
    renderer.compile(innerShardFrontScene, camera);
    riftMemMesh.visible = false;
    shatterPaneGroup.visible = false;
    shockRingMesh.visible = false;
  } catch (_e) {}



// Solid 3D Pointed-Apex Crescent Crystal Plume (C++17 Real GLB: heart_plume_shards.glb)
// - 16 Watertight Thick Solid 3D Faceted Crystal Polyhedra (real tBg glass refraction + Fresnel diamond fire!)
// - Sculpted strictly to the Tapered Pointed-Apex Crescent Envelope (尖角分布: narrow base -> mid belly -> sharp pointed tip at 10:45)
// - Complements the ~14 carved watertight solid 3D Voronoi cheek chunks for ~30 total solid crystal shards (zero hollow shells!)

  const heartPlumeGlb = parseShardsGLBBytes(plumeBuf);
  const plumeGeos = heartPlumeGlb.list.map((x) => x.geo);

  const heartPlumeGroup = new THREE.Group();
  pivotFront.add(heartPlumeGroup);

  function createSolidPlumeShardMat(seedVal, isBack) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: !isBack,
      depthTest: true,
      side: isBack ? THREE.BackSide : THREE.FrontSide,
      uniforms: {
        tBg:         sharedUniforms.tBg,
        uResolution: sharedUniforms.uResolution,
        uRefr:       sharedUniforms.uRefr,
        uRefl:       sharedUniforms.uRefl,
        uTime:       sharedUniforms.uTime,
        uShatter:    sharedUniforms.uShatter,
        uSeed:       { value: seedVal },
        uIsBack:     { value: isBack ? 1.0 : 0.0 }
      },
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec3 vViewNormal;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vViewNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D tBg;
        uniform vec2 uResolution;
        uniform float uRefr;
        uniform float uRefl;
        uniform float uTime;
        uniform float uShatter;
        uniform float uSeed;
        uniform float uIsBack;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec3 vViewNormal;
        varying vec2 vUv;

        void main() {
          if (uShatter < 0.01) discard;
          vec3 N = normalize(vWorldNormal) * (uIsBack > 0.5 ? -1.0 : 1.0);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 VN = normalize(vViewNormal);
          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float fresnel = 0.06 + 0.94 * pow(1.0 - ndv, 3.0);

          float isBevel = smoothstep(0.32, 0.72, vUv.x);
          float isEdge  = smoothstep(0.82, 0.99, vUv.x);

          if (uIsBack > 0.5) {
            vec3 bCol = mix(vec3(0.45, 0.36, 0.72), vec3(0.95, 0.92, 1.00), isBevel * 0.75 + fresnel * 0.45);
            float bAlpha = clamp((0.26 + isBevel * 0.34 + fresnel * 0.25) * smoothstep(0.02, 0.28, uShatter), 0.0, 0.72);
            gl_FragColor = vec4(bCol, bAlpha);
            return;
          }

          // 真实背景玻璃折射 + 色散（确保每颗实体 3D 碎晶都像水晶心本身一样晶莹透亮！）
          vec2 screenUv = gl_FragCoord.xy / uResolution;
          vec2 rOff = VN.xy * 0.055 * uRefr;
          vec2 dOff = VN.xy * 0.010 * uRefr;
          vec3 bgRefr = vec3(
            texture2D(tBg, clamp(screenUv + rOff + dOff, 0.002, 0.998)).r,
            texture2D(tBg, clamp(screenUv + rOff,        0.002, 0.998)).g,
            texture2D(tBg, clamp(screenUv + rOff - dOff, 0.002, 0.998)).b
          );

          vec3 L1 = normalize(vec3(-0.48, 0.80, 0.64));
          vec3 L2 = normalize(vec3( 0.66, 0.42, 0.62));
          float diff1 = max(dot(N, L1), 0.0);
          float spec1 = pow(max(dot(N, normalize(L1 + V)), 0.0), 64.0);
          float spec2 = pow(max(dot(N, normalize(L2 + V)), 0.0), 42.0);
          float twinkle = 0.88 + 0.12 * sin(uTime * (1.6 + uSeed * 2.0) + uSeed * 17.0);

          // 高通透水晶透射体 + 清晰宝石明暗反射（切面清亮反光，透面见深紫星空，尖角端碎晶在夜空中熠熠生辉！）
          vec3 transmitted = bgRefr * vec3(0.94, 0.90, 1.02) + vec3(0.24, 0.18, 0.42) * (0.34 + 0.42 * diff1);
          vec3 crystalRefl = mix(vec3(0.72, 0.66, 0.96), vec3(1.12, 1.08, 1.22), smoothstep(0.15, 0.76, diff1 * 0.74 + uSeed * 0.36));
          vec3 col = mix(transmitted, crystalRefl, clamp(0.28 + fresnel * (0.58 + uRefl * 0.45) + isBevel * 0.64, 0.0, 0.94));
          col += vec3(1.25, 1.22, 1.36) * (spec1 * 0.98 + spec2 * 0.52 + isEdge * 0.78);
          col *= twinkle;

          float alpha = clamp((0.76 + fresnel * 0.20 + isBevel * 0.20 + spec1 * 0.24) * smoothstep(0.02, 0.26, uShatter), 0.0, 0.97);
          gl_FragColor = vec4(col, alpha);
        }
      `
    });
  }

  const randPlume = createSeededRandom(20260422);
  const heartPlumeFlakes = [];
  const plumeWireMeshes = [];

  // 18 枚厚实体 3D C++17 尖角弯月晶屑（严格沿「底窄 -> 腹微展 -> 顶收尖角 (-0.98, +1.14)」优雅收束！）
  // 绝不遮盖左上完整红区头部，绝不向下乱散至心尖，与右下心尖形成对角双尖美学呼应！
  for (let i = 0; i < 18; i++) {
    const s = i / 17; // 0 = 绿区外侧中腹 (y ≈ +0.08), 1 = 10:45 锐利尖角顶点 (-0.98, +1.14)

    // 弯月箭羽脊线：中段外弓护颊 (-1.24)，上段向内优雅收敛成锐利尖角 (-0.98, +1.14)！
    const spineX = -1.14 + 0.16 * s - 0.15 * Math.sin(s * Math.PI * 0.92);
    const spineY = 0.08 + 1.06 * Math.pow(s, 0.92);

    // 包络半宽严格按尖角曲线收敛：中腹微展 (0.14) -> 顶点 (s->1) 收束至近零 (0.014)！
    const envHalfW = 0.14 * Math.sin(s * Math.PI * 0.82 + 0.25) * Math.pow(Math.max(0.02, 1.0 - s), 0.68);
    const latSign = (i % 2 === 0 ? 1 : -1) * (0.24 + randPlume() * 0.72);
    const targetPos = new THREE.Vector3(
      spineX + latSign * envHalfW,
      spineY + (randPlume() - 0.5) * 0.040 * (1.0 - s * 0.68),
      (randPlume() - 0.5) * (0.24 * (1.0 - s * 0.50))
    );

    // 起飞锚点紧贴绿区实心崩口 (x ≈ -0.96, y ∈ [-0.08, +0.44])，表世界时 100% 藏入实心体，切里世界平滑飞出成形！
    const originPos = new THREE.Vector3(
      -0.96 + (randPlume() - 0.5) * 0.06,
      -0.06 + Math.min(0.48, s * 0.54) + (randPlume() - 0.5) * 0.06,
      targetPos.z * 0.55
    );
    const driftVec = targetPos.clone().sub(originPos);

    // 体量黄金递减律：中腹饱满实体棱晶 (0.078) -> 上段修长晶针 (0.050) -> 尖角顶端星点微晶 (0.028)
    const baseSc = THREE.MathUtils.lerp(0.078, 0.028, Math.pow(s, 0.82)) * (0.86 + randPlume() * 0.28);
    const geoIdx = s < 0.32 ? (i % 2 === 0 ? 2 : 1) : (s < 0.72 ? (i % 2 === 0 ? 0 : 3) : 4);
    const geo = plumeGeos[geoIdx % plumeGeos.length];

    const grp = new THREE.Group();
    if (!heartPlumeGroup._sharedFrontMat) {
      heartPlumeGroup._sharedBackMat  = createSolidPlumeShardMat(0.55, true);
      heartPlumeGroup._sharedFrontMat = createSolidPlumeShardMat(0.62, false);
    }
    const mBack = new THREE.Mesh(geo, heartPlumeGroup._sharedBackMat);
    const mFront = new THREE.Mesh(geo, heartPlumeGroup._sharedFrontMat);
    mBack.renderOrder = 355;
    mFront.renderOrder = 360;
    grp.add(mBack, mFront);

    const wm = new THREE.Mesh(geo, wireMat);
    wm.scale.setScalar(1.03);
    wm.visible = false;
    grp.add(wm);
    plumeWireMeshes.push(wm);

    heartPlumeGroup.add(grp);
    heartPlumeFlakes.push({
      group: grp,
      originPos,
      driftVec,
      delay: 0.06 + s * 0.36,
      baseScale: new THREE.Vector3(baseSc * (0.85 + randPlume() * 0.30), baseSc * (1.05 + randPlume() * 0.42), baseSc * (0.95 + randPlume() * 0.25)),
      // 朝向自然顺着尖角弯月切线微微上扬
      baseRot: new THREE.Euler((randPlume() - 0.5) * 1.1, (randPlume() - 0.5) * 1.3, 0.22 - s * 0.28 + (randPlume() - 0.5) * 0.55),
      rotSpd: new THREE.Vector3((randPlume() - 0.5) * 0.18, (randPlume() - 0.5) * 0.24, (randPlume() - 0.5) * 0.18),
      phase: randPlume() * Math.PI * 2,
      bobAmp: 0.010 + s * 0.018,
      isPlume: true
    });
  }

  // 36 颗极克制尖角风道晶尘（严格收敛于弯月尖角弧线，点睛而非杂乱）
  const pDustCount = 36;
  const pDustPos = new Float32Array(pDustCount * 3);
  const pDustSeed = new Float32Array(pDustCount * 3);
  for (let i = 0; i < pDustCount; i++) {
    const s = randPlume();
    pDustPos[i * 3]     = -1.04 + 0.08 * s + (randPlume() - 0.5) * 0.09;
    pDustPos[i * 3 + 1] = -0.06 + 0.52 * s + (randPlume() - 0.5) * 0.08;
    pDustPos[i * 3 + 2] = (randPlume() - 0.5) * 0.20;
    pDustSeed[i * 3]     = randPlume();
    pDustSeed[i * 3 + 1] = 0.38 + randPlume() * 0.65;
    pDustSeed[i * 3 + 2] = 2.4 + randPlume() * 3.8;
  }
  const pDustGeo = new THREE.BufferGeometry();
  pDustGeo.setAttribute('position', new THREE.BufferAttribute(pDustPos, 3));
  pDustGeo.setAttribute('aSeed', new THREE.BufferAttribute(pDustSeed, 3));
  const pDustMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime:    sharedUniforms.uTime,
      uShatter: sharedUniforms.uShatter,
      uDrift:   sharedUniforms.uDrift
    },
    vertexShader: `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uShatter;
      uniform float uDrift;
      varying float vAlpha;
      void main() {
        float life = fract(aSeed.x + uTime * 0.10 * aSeed.y);
        vec3 p = position;
        float reach = (0.35 + 0.65 * uDrift) * uShatter;
        // 顺着弯月尖角弧线收敛上浮，绝不四散
        p.x += (0.14 * life - 0.12 * sin(life * 3.14159)) * reach;
        p.y += life * 0.72 * reach;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSeed.z * (1.0 - life * 0.55) * (4.5 / max(1.0, -mv.z));
        vAlpha = sin(life * 3.14159) * smoothstep(0.10, 0.65, uShatter);
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      void main() {
        if (vAlpha < 0.01) discard;
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.48) discard;
        float glow = exp(-d * d * 20.0) * smoothstep(0.48, 0.12, d);
        gl_FragColor = vec4(vec3(0.98, 0.96, 1.0), glow * vAlpha * 0.82);
      }
    `
  });
  const plumeDustPoints = new THREE.Points(pDustGeo, pDustMat);
  heartPlumeGroup.add(plumeDustPoints);

  const telVolEl = document.getElementById('tel-vol');
  if (telVolEl) telVolEl.textContent = `${csg.intactPct.toFixed(1)}% solid intact`;
  const telChunksEl = document.getElementById('tel-chunks');
  if (telChunksEl) telChunksEl.textContent = `${csg.detachedChunks.length} Voronoi + 18 C++17 solid`;


  // ---- 指针射线拾取（区分拖拽 360° 与卡片悬停/点选） ----
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2(99, 99);
  let pointerDownX = 0, pointerDownY = 0, pointerMoved = 0;

  function updateCardHoverRaycast(clientX, clientY) {
    if (!state.showCards || orbit.dragging || modalBackdrop.classList.contains('open')) {
      hoveredCard = null;
      wrap.classList.remove('card-hover');
      return;
    }
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(cardHitMeshes, false);
    const prevHover = hoveredCard;
    hoveredCard = hits.length > 0 ? hits[0].object.userData.cardRec : null;
    wrap.classList.toggle('card-hover', !!hoveredCard);
    if (hoveredCard && hoveredCard !== prevHover) {
      const hIdx = allCardRecords.indexOf(hoveredCard);
      s7Audio.playCardHover(hIdx >= 0 ? hIdx : 0, pointerNdc.x * 0.72, state.mode === 'inner');
    }
  }


  // ============================================================================
  // 4.6B 阶段 7 · 方案 A：5 组纯 Web Audio API 本地合成空间音效引擎 + 静音控制
  // ============================================================================
  const s7Audio = (function createSpatialAudioAdapter() {
    function api() { return window.SNC_AUDIO || null; }
    const BGM_SHORT = { 0: '静谧展厅', 1: '星穹钢琴', 2: '古玉编磬', 3: '弦乐潮汐' };
    const BGM_SHORT_EN = { 0: 'Silent Hall', 1: 'Felt Piano', 2: 'Jade Chimes', 3: 'Warm Strings' };
    function updateAudioIcon() {
      const a = api();
      const on = a ? a.isEnabled() : false;
      const bgmId = (a && typeof a.getBgmPreset === 'function') ? a.getBgmPreset() : 1;
      const btn = document.getElementById('btn-toggle-audio');
      const svg = document.getElementById('audio-icon-svg');
      if (btn) btn.classList.toggle('active', on);
      if (svg) {
        svg.innerHTML = on
          ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>'
          : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="22" y1="9" x2="16" y2="15"></line><line x1="16" y1="9" x2="22" y2="15"></line>';
      }
      const isZhL = window.SNC_HOME_I18N ? window.SNC_HOME_I18N.isZh() : false;
      const pillLabel = document.getElementById('bgm-pill-label');
      if (pillLabel) pillLabel.textContent = (isZhL ? BGM_SHORT[bgmId] : BGM_SHORT_EN[bgmId]) || (isZhL ? '星穹钢琴' : 'Felt Piano');
      document.querySelectorAll('[data-bgm]').forEach((el) => {
        const match = Number(el.getAttribute('data-bgm')) === Number(bgmId);
        el.classList.toggle('on', match);
        if (el.hasAttribute('aria-checked')) el.setAttribute('aria-checked', match ? 'true' : 'false');
      });
    }
    if (api() && typeof api().onChange === 'function') {
      api().onChange(updateAudioIcon);
    }
    updateAudioIcon();
    return {
      isEnabled: () => (api() ? api().isEnabled() : false),
      toggle: () => { const a = api(); const r = a ? a.toggle() : false; updateAudioIcon(); return r; },
      setEnabled: (on) => { const a = api(); if (a) a.setEnabled(on); updateAudioIcon(); },
      getBgmPreset: () => (api() && typeof api().getBgmPreset === 'function' ? api().getBgmPreset() : 0),
      setBgmPreset: (id) => { const a = api(); const r = (a && typeof a.setBgmPreset === 'function') ? a.setBgmPreset(id) : 0; updateAudioIcon(); return r; },
      playCardHover: (cardIdx, panX, isInner) => { const a = api(); if (a) a.playCardHover(cardIdx, panX, isInner); },
      playTransitionCinema: (toInner, slowMo) => { const a = api(); if (a) a.playTransitionCinema(toInner, slowMo); },
      playOracleChime: (isInner) => { const a = api(); if (a) a.playOracleChime(isInner); },
      playClockTick: () => { const a = api(); if (a) a.playClockTick(); },
      syncRealmMix: (rb) => { const a = api(); if (a) a.syncRealmMix(rb); }
    };
  })();
  window._s7Audio = s7Audio;

  const btnBgmPicker = document.getElementById('btn-bgm-picker');
  const bgmPopover   = document.getElementById('bgm-popover');
  if (btnBgmPicker && bgmPopover) {
    btnBgmPicker.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !bgmPopover.classList.contains('open');
      closeFloatingPopovers('bgm');
      bgmPopover.classList.toggle('open', willOpen);
      btnBgmPicker.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    document.addEventListener('click', (e) => {
      if (!bgmPopover.classList.contains('open')) return;
      if (!bgmPopover.contains(e.target) && e.target !== btnBgmPicker && !btnBgmPicker.contains(e.target)) {
        bgmPopover.classList.remove('open');
        btnBgmPicker.setAttribute('aria-expanded', 'false');
      }
    });
  }
  document.querySelectorAll('[data-bgm]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const nextId = Number(btn.getAttribute('data-bgm'));
      s7Audio.setBgmPreset(nextId);
      if (bgmPopover && btnBgmPicker) {
        bgmPopover.classList.remove('open');
        btnBgmPicker.setAttribute('aria-expanded', 'false');
      }
    });
  });

  const btnToggleAudio = document.getElementById('btn-toggle-audio');
  if (btnToggleAudio) {
    btnToggleAudio.addEventListener('click', () => {
      s7Audio.toggle();
      if (s7Audio.isEnabled()) s7Audio.playOracleChime(state.mode === 'inner');
    });
  }

  // ============================================================================
  // 4.6C 阶段 7 · 实时双界天文历法引擎（西洋黄道+月相+恒星时 ↔ 6tail/lunar-javascript 干支节气二十八宿十二辟卦）
  // ============================================================================
  const ZODIAC_DATA = [
    { zh: '白羊座', la: 'ARIETE',      icon: 'sign-aries' },
    { zh: '金牛座', la: 'TAURO',       icon: 'sign-taurus' },
    { zh: '双子座', la: 'GEMINIS',     icon: 'sign-gemini' },
    { zh: '巨蟹座', la: 'CANCRO',      icon: 'sign-cancer' },
    { zh: '狮子座', la: 'LEONE',       icon: 'sign-leo' },
    { zh: '处女座', la: 'VIRGINE',     icon: 'sign-virgo' },
    { zh: '天秤座', la: 'LIBRA',       icon: 'sign-libra' },
    { zh: '天蝎座', la: 'SCORPIO',     icon: 'sign-scorpio' },
    { zh: '射手座', la: 'SAGITTARIO',  icon: 'sign-sagittarius' },
    { zh: '摩羯座', la: 'CAPRICORNO',  icon: 'sign-capricorn' },
    { zh: '水瓶座', la: 'AQUARIO',     icon: 'sign-aquarius' },
    { zh: '双鱼座', la: 'PISCIBUS',    icon: 'sign-pisces' }
  ];
  // 按太阳黄经推算当令十二辟卦（270°冬至=子·地雷复，每 30° 一宫）
  const SOVEREIGN_HEX_CYCLE = [
    { branch: '子', station: '星纪', name: '地雷复',   bits: [1,0,0,0,0,0] },
    { branch: '丑', station: '玄枵', name: '地泽临',   bits: [1,1,0,0,0,0] },
    { branch: '寅', station: '娵訾', name: '地天泰',   bits: [1,1,1,0,0,0] },
    { branch: '卯', station: '降娄', name: '雷天大壮', bits: [1,1,1,1,0,0] },
    { branch: '辰', station: '大梁', name: '泽天夬',   bits: [1,1,1,1,1,0] },
    { branch: '巳', station: '实沈', name: '乾为天',   bits: [1,1,1,1,1,1] },
    { branch: '午', station: '鹑首', name: '天风姤',   bits: [0,1,1,1,1,1] },
    { branch: '未', station: '鹑火', name: '天山遯',   bits: [0,0,1,1,1,1] },
    { branch: '申', station: '鹑尾', name: '天地否',   bits: [0,0,0,1,1,1] },
    { branch: '酉', station: '寿星', name: '风地观',   bits: [0,0,0,0,1,1] },
    { branch: '戌', station: '大火', name: '山地剥',   bits: [0,0,0,0,0,1] },
    { branch: '亥', station: '析木', name: '坤为地',   bits: [0,0,0,0,0,0] }
  ];
  const SHICHEN_NAMES = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
  const KE_CN = ['一刻','二刻','三刻','四刻'];

  function computeAstronomicalSnapshot(now) {
    // 1) Julian Day & Western Solar Ecliptic Longitude (Meeus low-precision, accurate to 0.01°)
    const jd = now.getTime() / 86400000 + 2440587.5;
    const n = jd - 2451545.0;
    const L = ((280.460 + 0.9856474 * n) % 360 + 360) % 360;
    const g = (((357.528 + 0.9856003 * n) % 360 + 360) % 360) * Math.PI / 180;
    const sunLon = ((L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) % 360 + 360) % 360;
    const zIdx = Math.floor(sunLon / 30) % 12;
    const zDeg = (sunLon % 30);
    const zodiac = ZODIAC_DATA[zIdx];

    // 2) Moon Phase (synodic month 29.530588853 days from J2000 known New Moon 2451550.1)
    const syn = 29.530588853;
    const age = (((jd - 2451550.1) % syn) + syn) % syn;
    const phaseFrac = age / syn;
    const illum = Math.round((1 - Math.cos(phaseFrac * Math.PI * 2)) * 50);
    const phaseNames = ['朔月','蛾眉月','上弦月','盈凸月','望月','亏凸月','下弦月','残月'];
    const moonName = phaseNames[Math.floor(((phaseFrac + 0.0625) % 1.0) * 8)];

    // 3) Local Sidereal Time (approx longitude from timezone offset)
    const lonDeg = -(now.getTimezoneOffset() / 60) * 15;
    const gmstDeg = ((280.46061837 + 360.98564736629 * (jd - 2451545.0)) % 360 + 360) % 360;
    const lstHours = (((gmstDeg + lonDeg) % 360 + 360) % 360) / 15;
    const lh = Math.floor(lstHours);
    const lm = Math.floor((lstHours - lh) * 60);
    const ls = Math.floor(((lstHours - lh) * 60 - lm) * 60);
    const pad2 = (v) => String(v).padStart(2, '0');
    const lstStr = pad2(lh) + 'h' + pad2(lm) + 'm' + pad2(ls) + 's';

    // 4) Day of year
    const startYear = new Date(now.getFullYear(), 0, 1);
    const dayOfYear = Math.floor((now - startYear) / 86400000) + 1;

    // 5) Chinese Double-Hour (十二时辰 + 初/正刻)
    const hr = now.getHours(), mn = now.getMinutes();
    const scIdx = Math.floor(((hr + 1) % 24) / 2);
    const isZheng = (hr % 2 === 0);
    const keIdx = Math.min(3, Math.floor(mn / 15));
    const shichenStr = SHICHEN_NAMES[scIdx] + (isZheng ? '正' : '初') + KE_CN[keIdx];
    const shichenShort = SHICHEN_NAMES[scIdx] + '时' + KE_CN[keIdx];

    // 6) Sovereign Hexagram from Solar Ecliptic Longitude (严格依汉书十二星次节气界：大雪 255°起入子月星纪·地雷复，冬至 270°为中气!)
    const hexIdx = Math.floor((((sunLon - 255) % 360 + 360) % 360) / 30) % 12;
    const sovHex = SOVEREIGN_HEX_CYCLE[hexIdx];

    // 7) Chinese Calendar via 6tail/lunar-javascript (exact GanZhi / 24 Solar Terms / 72 Pentads / 28 Mansions!)
    let cnYearGz = '', cnMonthDay = '', cnJieQi = '', cnXiu = '', cnGanZhiFull = '';
    if (window.Lunar && typeof window.Lunar.fromDate === 'function') {
      try {
        const l = window.Lunar.fromDate(now);
        cnYearGz = l.getYearInGanZhi() + '年';
        cnMonthDay = l.getMonthInChinese() + '月' + l.getDayInChinese();
        cnGanZhiFull = l.getYearInGanZhi() + ' · ' + l.getMonthInGanZhi() + ' · ' + l.getDayInGanZhi();
        const prevJq = l.getPrevJieQi(true);
        const wuHou = typeof l.getWuHou === 'function' ? l.getWuHou() : '';
        cnJieQi = (prevJq ? prevJq.getName() : '') + (wuHou ? (' · ' + wuHou) : '');
        cnXiu = l.getXiu() + l.getZheng() + l.getAnimal();
      } catch (e) {}
    }
    if (!cnYearGz) {
      const stems = '甲乙丙丁戊己庚辛壬癸', branches = '子丑寅卯辰巳午未申酉戌亥';
      const yOff = (now.getFullYear() - 4) % 60;
      cnYearGz = stems[yOff % 10] + branches[yOff % 12] + '年';
      cnMonthDay = (now.getMonth() + 1) + '月' + now.getDate() + '日';
      cnGanZhiFull = cnYearGz + ' · ' + sovHex.branch + '月';
      cnJieQi = sovHex.station + '次';
      cnXiu = sovHex.station + '值星';
    }

    return {
      sunLon, zodiac, zDeg, moonName, illum, lstStr, dayOfYear, year: now.getFullYear(),
      shichenStr, shichenShort, sovHex, cnYearGz, cnMonthDay, cnJieQi, cnXiu, cnGanZhiFull
    };
  }

  function makeEsotericSvgHtml(iconKey) {
    const ico = S7_ESOTERIC_PATHS[iconKey];
    if (!ico || !ico.d) return '';
    return '<svg viewBox="0 0 24 24"><path d="' + ico.d + '"/></svg>';
  }

  const hudDom = {
    title:       document.getElementById('hud-title'),
    realmChar:   document.getElementById('hud-realm-char'),
    sub:         document.getElementById('hud-realm-sub'),
    coordsWrap:  document.getElementById('hud-coords'),
    coordGlyph:  document.getElementById('hud-coord-glyph'),
    coordText:   document.getElementById('hud-coord-text'),
    leftRail:    document.getElementById('hud-left-rail'),
    trSurf:      document.getElementById('hud-tr-surface'),
    trInner:     document.getElementById('hud-tr-inner'),
    sunIcon:     document.getElementById('hud-sun-sign-icon'),
    surfSignTxt: document.getElementById('hud-surf-sign-text'),
    surfMeta:    document.getElementById('hud-surf-meta'),
    surfTime:    document.getElementById('hud-surf-live-time'),
    surfDay:     document.getElementById('hud-surf-day'),
    inDateTop:   document.getElementById('hud-inner-date-top'),
    inHexSvg:    document.getElementById('hud-inner-hex-svg'),
    inDateBot:   document.getElementById('hud-inner-date-bot'),
    clockBox:    document.getElementById('hud-inner-clock'),
    icStatusZh:  document.getElementById('ic-status-zh'),
    icStatusEn:  document.getElementById('ic-status-en'),
    icHms:       document.getElementById('ic-hms'),
    icCs:        document.getElementById('ic-cs'),
    icFoot:      document.getElementById('ic-foot'),
    ephSunLon:   document.getElementById('eph-sun-lon'),
    ephSunSign:  document.getElementById('eph-sun-sign'),
    ephMoon:     document.getElementById('eph-moon-phase'),
    ephLst:      document.getElementById('eph-lst'),
    ephGanZhi:   document.getElementById('eph-ganzhi'),
    ephJieQi:    document.getElementById('eph-jieqi'),
    ephXiu:      document.getElementById('eph-xiu'),
    ephHex:      document.getElementById('eph-hex')
  };

  let lastAstroSnap = null;
  let clockPaused = false;
  let frozenClockMs = Date.now();
  let timeOffsetDays = 0; // 默认严格 0 = 本机实时系统时间；设置抽屉支持日期/节气漫游测试
  let lastClockSec = -1;
  let lastClockDomTick = 0;

  function getActiveSystemDate() {
    const baseMs = clockPaused ? frozenClockMs : Date.now();
    return new Date(baseMs + timeOffsetDays * 86400000);
  }
  function getNightWatchStr(hr) {
    if (hr >= 19 && hr < 21) return ' · 初更';
    if (hr >= 21 && hr < 23) return ' · 二更';
    if (hr >= 23 || hr < 1)  return ' · 三更';
    if (hr >= 1 && hr < 3)   return ' · 四更';
    if (hr >= 3 && hr < 5)   return ' · 五更';
    return '';
  }

  function syncDualHudText(isInner) {
    const nowD = getActiveSystemDate();
    const snap = lastAstroSnap || computeAstronomicalSnapshot(nowD);
    lastAstroSnap = snap;
    const pad2 = (v) => String(v).padStart(2, '0');
    const dateDot = nowD.getFullYear() + '.' + pad2(nowD.getMonth() + 1) + '.' + pad2(nowD.getDate());
    const hmsNow = pad2(nowD.getHours()) + ':' + pad2(nowD.getMinutes()) + ':' + pad2(nowD.getSeconds());

    if (hudDom.title) hudDom.title.textContent = isInner ? '玄 穹' : '星 穹';
    if (hudDom.realmChar) hudDom.realmChar.textContent = isInner ? '宵' : '昼';
    if (hudDom.sub) {
      hudDom.sub.textContent = isInner ? '紫微垣 · 周易观象 · 宵仪' : 'TABULA CAELESTIS · DIURNUM';
      hudDom.sub.classList.toggle('zh-mode', isInner);
    }
    if (hudDom.coordsWrap) hudDom.coordsWrap.classList.toggle('zh-mode', isInner);
    if (hudDom.coordGlyph) {
      hudDom.coordGlyph.innerHTML = makeEsotericSvgHtml(isInner ? 'trigram-heaven' : 'planet-sun');
    }
    if (hudDom.coordText) {
      hudDom.coordText.textContent = isInner
        ? ('北辰枢极 · ' + snap.sovHex.station + '次 · 值宿 ' + snap.cnXiu)
        : ('LST ' + snap.lstStr + ' · λ ' + snap.sunLon.toFixed(1) + '° · α CMa');
    }
    if (hudDom.leftRail) {
      hudDom.leftRail.textContent = isInner ? '周 天 星 次 · 观 象 演 卦' : 'DIURNUM · ORBIS ZODIACI';
      hudDom.leftRail.classList.toggle('zh-mode', isInner);
    }

    if (hudDom.trSurf) hudDom.trSurf.classList.toggle('hud-tr-hidden', isInner);
    if (hudDom.trInner) hudDom.trInner.classList.toggle('hud-tr-hidden', !isInner);

    if (hudDom.sunIcon) hudDom.sunIcon.innerHTML = makeEsotericSvgHtml(snap.zodiac.icon);
    const degWhole = Math.floor(snap.zDeg);
    const degMin = Math.floor((snap.zDeg - degWhole) * 60);
    if (hudDom.surfSignTxt) hudDom.surfSignTxt.textContent = (window.SNC_HOME_I18N && !window.SNC_HOME_I18N.isZh() ? snap.zodiac.la : snap.zodiac.zh) + ' ' + degWhole + '°' + pad2(degMin) + "'" + (window.SNC_HOME_I18N && !window.SNC_HOME_I18N.isZh() ? '' : (' · ' + snap.moonName));
    if (hudDom.surfMeta) hudDom.surfMeta.textContent = 'SOL IN ' + snap.zodiac.la + (timeOffsetDays !== 0 ? (' · ' + (timeOffsetDays > 0 ? '+' : '') + timeOffsetDays + 'd') : '');
    if (hudDom.surfTime) hudDom.surfTime.textContent = dateDot + '  ·  ' + hmsNow;
    if (hudDom.surfDay) hudDom.surfDay.textContent = String(snap.dayOfYear);

    if (hudDom.inDateTop) hudDom.inDateTop.textContent = (window.SNC_HOME_I18N && !window.SNC_HOME_I18N.isZh()) ? dateDot : (snap.cnYearGz + ' · ' + snap.cnMonthDay + (snap.cnJieQi ? (' · ' + snap.cnJieQi.split(' · ')[0]) : ''));
    if (hudDom.inHexSvg) hudDom.inHexSvg.innerHTML = '<svg viewBox="0 0 24 28">' + buildMiniHexagramSvgInner(12, 14, 18, 22, snap.sovHex.bits) + '</svg>';
    if (hudDom.inDateBot) hudDom.inDateBot.textContent = (window.SNC_HOME_I18N && !window.SNC_HOME_I18N.isZh()) ? ('NOCTURNAL WATCH · ' + hmsNow) : ('当令 ' + snap.sovHex.name + ' · ' + snap.shichenShort + getNightWatchStr(nowD.getHours()));
    const whisperEl = document.getElementById('hud-switch-whisper');
    if (whisperEl) whisperEl.textContent = (window.SNC_HOME_I18N && !window.SNC_HOME_I18N.isZh()) ? (isInner ? 'Click to shift · Return to Astral Day' : 'Click to shift · Enter Arcana Night') : (isInner ? '点击归昼 · 返星穹昼仪' : '点击穿膜 · 入玄穹宵仪');

    // 同步底部 5 节点双界文字（上中文/主名，下英文/拉丁）
    document.querySelectorAll('.scale-nav-node').forEach((btn) => {
      const zh = btn.querySelector('.scale-nav-zh');
      const fr = btn.querySelector('.scale-nav-fr');
      if (zh) zh.textContent = isInner ? zh.dataset.inner : zh.dataset.surf;
      if (fr) {
        fr.textContent = isInner ? fr.dataset.inner : fr.dataset.surf;
        fr.style.fontStyle = 'italic';
        fr.style.fontFamily = 'var(--serif-en)';
      }
    });

    // 同步星历/历象总览浮窗（月相与光照度统一复用共享天文算核 SNC_ASTRO，消除与顶栏/弹窗小数偏差）
    if (hudDom.ephSunLon) hudDom.ephSunLon.textContent = snap.sunLon.toFixed(2) + '°';
    if (hudDom.ephSunSign) hudDom.ephSunSign.textContent = snap.zodiac.zh + ' ' + snap.zDeg.toFixed(1) + '°';
    if (hudDom.ephMoon) {
      if (window.SNC_ASTRO && typeof window.SNC_ASTRO.getMoonPhase === 'function') {
        const mLive = window.SNC_ASTRO.getMoonPhase(nowD);
        const isZhNow = !window.SNC_HOME_I18N || window.SNC_HOME_I18N.isZh();
        hudDom.ephMoon.textContent = (isZhNow ? mLive.nameZh : mLive.nameEn) + ' (' + mLive.illuminationPct + '%)';
      } else {
        hudDom.ephMoon.textContent = snap.moonName + ' (' + snap.illum + '%)';
      }
    }
    if (hudDom.ephLst) hudDom.ephLst.textContent = snap.lstStr;
    if (hudDom.ephGanZhi) hudDom.ephGanZhi.textContent = snap.cnGanZhiFull;
    if (hudDom.ephJieQi) hudDom.ephJieQi.textContent = snap.cnJieQi;
    if (hudDom.ephXiu) hudDom.ephXiu.textContent = snap.cnXiu;
    if (hudDom.ephHex) hudDom.ephHex.textContent = snap.sovHex.station + ' · ' + snap.sovHex.name;
    if (window.SNC_HOME_I18N && typeof window.SNC_HOME_I18N.apply === 'function') {
      window.SNC_HOME_I18N.apply();
    }
  }

  function updateInnerClockTick(nowMs, isInnerVisible) {
    if (hudDom.clockBox) hudDom.clockBox.classList.toggle('visible', isInnerVisible);
    if (!isInnerVisible) return;
    if (nowMs - lastClockDomTick < 48) return;
    lastClockDomTick = nowMs;

    const d = new Date((clockPaused ? frozenClockMs : nowMs) + timeOffsetDays * 86400000);
    const pad2 = (v) => String(v).padStart(2, '0');
    const hms = pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
    const cs = '.' + pad2(Math.floor(d.getMilliseconds() / 10));
    if (hudDom.icHms) hudDom.icHms.textContent = hms;
    if (hudDom.icCs) hudDom.icCs.textContent = cs;

    const sec = d.getSeconds();
    if (!clockPaused && sec !== lastClockSec) {
      lastClockSec = sec;
      s7Audio.playClockTick();
    }
    if (hudDom.icFoot && lastAstroSnap) {
      const isZhClock = !window.SNC_HOME_I18N || window.SNC_HOME_I18N.isZh();
      hudDom.icFoot.textContent = isZhClock
        ? (lastAstroSnap.shichenStr + getNightWatchStr(d.getHours()) + (clockPaused ? ' · 星汉凝滞，更漏暂歇' : ' · 星汉西流，更漏清响'))
        : (clockPaused ? 'LOCAL TIME · CLEPSYDRA PAUSED' : 'LOCAL TIME · LIVE CLEPSYDRA');
    }
  }

  if (hudDom.clockBox) {
    hudDom.clockBox.addEventListener('click', () => {
      clockPaused = !clockPaused;
      if (clockPaused) frozenClockMs = Date.now();
      const isZhClock = !window.SNC_HOME_I18N || window.SNC_HOME_I18N.isZh();
      if (hudDom.icStatusZh) {
        hudDom.icStatusZh.textContent = isZhClock
          ? (clockPaused ? '‖ 更 漏 凝 滞' : '▶ 更 漏 清 流')
          : (clockPaused ? '‖ CLEPSYDRA HELD' : '▶ CLEPSYDRA');
      }
      if (hudDom.icStatusEn) hudDom.icStatusEn.textContent = clockPaused ? '· TEMPS SUSPENDU' : '· TEMPS EN COURS';
      s7Audio.playCardHover(clockPaused ? 4 : 9, -0.45, true);
    });
  }

  // 每秒刷新一次全动态本机系统时间、表世界走时与干支节气二十八宿
  setInterval(() => {
    if (enginePaused) return;
    lastAstroSnap = computeAstronomicalSnapshot(getActiveSystemDate());
    syncDualHudText(state.mode === 'inner');
  }, 1000);

  // ============================================================================
  // 4.6D 阶段 7 · 问卜胶囊 & 启牌演卦仪式 & 星历浮窗
  // ============================================================================
  const oracleCapsuleEl   = document.getElementById('oracle-capsule');
  const oracleInputEl     = document.getElementById('oracle-input');
  const oracleAttachBtn   = document.getElementById('oracle-attach-btn');
  const oracleFileInput   = document.getElementById('oracle-file-input');
  const oracleAttachStrip = document.getElementById('oracle-attach-strip');
  const oracleToCanvasBtn = document.getElementById('oracle-to-canvas');
  const ephPopoverEl      = document.getElementById('ephemeris-popover');
  const oracleAttached    = [];

  function renderOracleAttach() {
    if (!oracleAttachStrip) return;
    oracleAttachStrip.innerHTML = '';
    oracleAttachStrip.classList.toggle('has-items', oracleAttached.length > 0);
    oracleAttached.forEach((it, idx) => {
      const chip = document.createElement('div');
      chip.className = 'oracle-attach-chip';
      const img = document.createElement('img');
      img.src = it.url;
      img.alt = '';
      const sp = document.createElement('span');
      const _h = (k, v, fb) => (window.SNC_HOME_I18N && typeof window.SNC_HOME_I18N.h === 'function') ? window.SNC_HOME_I18N.h(k, v) : fb;
      sp.textContent = (it.name || _h('astral.refImg', null, '参考图')).slice(0, 12);
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.setAttribute('aria-label', _h('astral.removeRef', null, '移除'));
      rm.textContent = '×';
      rm.addEventListener('click', () => {
        URL.revokeObjectURL(it.url);
        oracleAttached.splice(idx, 1);
        renderOracleAttach();
      });
      chip.appendChild(img);
      chip.appendChild(sp);
      chip.appendChild(rm);
      oracleAttachStrip.appendChild(chip);
    });
  }
  function addOracleFiles(list) {
    let added = 0;
    Array.from(list || []).forEach((f) => {
      if (f && ((f.type && f.type.startsWith('image/')) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name || '')) && oracleAttached.length < 6) {
        oracleAttached.push({ name: f.name || 'image', url: URL.createObjectURL(f), file: f });
        added++;
      }
    });
    if (added) {
      renderOracleAttach();
      if (oracleCapsuleEl && !oracleCapsuleEl.classList.contains('open')) {
        oracleCapsuleEl.classList.add('open');
        setBottomNavActive('salon');
      }
      const msg = (window.SNC_HOME_I18N && typeof window.SNC_HOME_I18N.h === 'function')
        ? window.SNC_HOME_I18N.h('astral.toastAttach', { n: added })
        : ('已附 ' + added + ' 张参考图 · 点「发往画布」即可开工');
      if (window.s8Toast) window.s8Toast(msg);
    }
  }
  function submitOracleToCanvas() {
    const q = oracleInputEl ? oracleInputEl.value.trim() : '';
    const files = oracleAttached.map((x) => x.file);
    const _h = (k, v, fb) => (window.SNC_HOME_I18N && typeof window.SNC_HOME_I18N.h === 'function') ? window.SNC_HOME_I18N.h(k, v) : fb;
    if (!q && !files.length) {
      if (oracleInputEl) oracleInputEl.focus();
      if (window.s8Toast) window.s8Toast(_h('astral.toastEmpty', null, '请先输入绘图词，或点 + 附上参考图'));
      return;
    }
    if (typeof window.SNC_SUBMIT_TO_HOST === 'function') {
      window.SNC_SUBMIT_TO_HOST(q, files);
    } else if (window.s8Toast) {
      const lbl = (q || _h('astral.refEdit', null, '参考图修改')).slice(0, 18);
      window.s8Toast(_h('astral.toastReady', { q: lbl }, '已备好画布指令：「' + lbl + '」'));
    }
    if (oracleInputEl) oracleInputEl.value = '';
    while (oracleAttached.length) {
      const it = oracleAttached.pop();
      if (it && it.url) URL.revokeObjectURL(it.url);
    }
    renderOracleAttach();
    closeFloatingPopovers();
    setBottomNavActive('map');
  }
  if (oracleAttachBtn && oracleFileInput) {
    oracleAttachBtn.addEventListener('click', () => oracleFileInput.click());
    oracleFileInput.addEventListener('change', () => {
      if (oracleFileInput.files && oracleFileInput.files.length) addOracleFiles(oracleFileInput.files);
      oracleFileInput.value = '';
    });
  }
  if (oracleToCanvasBtn) {
    oracleToCanvasBtn.addEventListener('click', submitOracleToCanvas);
  }
  if (oracleInputEl) {
    oracleInputEl.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        submitOracleToCanvas();
      }
    });
  }

  function closeFloatingPopovers(except) {
    if (except !== 'oracle' && oracleCapsuleEl) oracleCapsuleEl.classList.remove('open');
    if (except !== 'eph' && ephPopoverEl) ephPopoverEl.classList.remove('open');
    if (except !== 'bgm' && bgmPopover) {
      bgmPopover.classList.remove('open');
      if (btnBgmPicker) btnBgmPicker.setAttribute('aria-expanded', 'false');
    }
  }

  function performDivinationCast(questionText, opts) {
    const q = String(questionText || '').trim();
    const forceDirect = !!(opts && opts.direct);
    if (!forceDirect && window.SNC_DRAW_RITUAL && typeof window.SNC_DRAW_RITUAL.open === 'function') {
      closeFloatingPopovers();
      s7Audio.playCardHover(6, 0, state.mode === 'inner');
      window.SNC_DRAW_RITUAL.open({
        realm: state.mode,
        question: q,
        allowReversed: enableReversedCast,
        frameScheme: cardFrameScheme,
        spread: (opts && opts.spread === 3) ? 3 : 1
      });
      return;
    }
    const isInner = state.mode === 'inner';
    let seedVal;
    if (q.length > 0) {
      let h = 2166136261;
      for (let i = 0; i < q.length; i++) {
        h ^= q.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      const tSeed = Math.floor(Date.now() / 60000);
      seedVal = Math.abs((h ^ (tSeed * 2654435761)) | 0);
    } else {
      seedVal = Math.floor(Math.random() * 999983);
    }

    const tIdx = SURFACE_DECK_22.length ? (seedVal % SURFACE_DECK_22.length) : 0;
    const hIdx = HEXAGRAM_DECK_64.length ? ((seedVal >> 3) % HEXAGRAM_DECK_64.length) : 0;
    const rev = !isInner && enableReversedCast && (Math.random() < 0.30);

    const recIdx = seedVal % allCardRecords.length;
    const rec = allCardRecords[recIdx];
    selectedCard = rec;
    rec.pulse = 1.0;
    rec.sweepPos = -0.35;
    s7Audio.playOracleChime(isInner);
    closeFloatingPopovers();
    setTimeout(() => {
      renderModalCard(recIdx, q, isInner ? 'inner' : 'surface', {
        fromDeck: true,
        tarotIdx: tIdx,
        hexIdx: hIdx,
        reversed: rev
      });
    }, 320);
  }

  if (oracleCapsuleEl) {
    oracleCapsuleEl.addEventListener('submit', (e) => {
      e.preventDefault();
      if (oracleAttached.length > 0) {
        submitOracleToCanvas();
        return;
      }
      const q = oracleInputEl ? oracleInputEl.value.trim() : '';
      performDivinationCast(q);
      if (oracleInputEl) oracleInputEl.value = '';
    });
  }
  const ephCloseBtn = document.getElementById('eph-close');
  if (ephCloseBtn) {
    ephCloseBtn.addEventListener('click', () => {
      if (ephPopoverEl) ephPopoverEl.classList.remove('open');
      setBottomNavActive('map');
    });
  }

  // 当朱雀仿宋 / Cinzel / Cormorant 网络字体加载就绪后，刷新所有 3D 卡面与星环贴图，彻底消灭系统字体残留！
  function refreshAll3DFontTextures() {
    allCardRecords.forEach((rec) => {
      const oldS = rec.layoutSurfTex;
      const oldI = rec.layoutInnerTex;
      rec.layoutSurfTex = buildCardLayoutTexture(rec.spec, false, 'surface');
      rec.layoutInnerTex = buildCardLayoutTexture(rec.spec, false, 'inner');
      rec.frontMat.uniforms.tLayout.value = rec.layoutSurfTex;
      rec.backMat.uniforms.tLayout.value = rec.layoutSurfTex;
      rec.frontMat.uniforms.tLayoutInner.value = rec.layoutInnerTex;
      rec.backMat.uniforms.tLayoutInner.value = rec.layoutInnerTex;
      if (oldS) oldS.dispose();
      if (oldI) oldI.dispose();
    });
    dialRings.forEach((dr, idx) => {
      const oldMap = dr.mat.map;
      dr.mat.map = buildOrderedRingTexture(dialSpecs[idx].variant);
      dr.mat.needsUpdate = true;
      if (oldMap) oldMap.dispose();
    });
    const oldDust = dustLabelMat.map;
    dustLabelMat.map = buildDustCrownLabelTexture();
    dustLabelMat.needsUpdate = true;
    if (oldDust) oldDust.dispose();

    const oldInF = innerFrenchExtraMesh.material.uniforms.tMap.value;
    innerFrenchExtraMesh.material.uniforms.tMap.value = buildSanctuaryRingTexture(1);
    if (oldInF) oldInF.dispose();

    const oldObl = obliqueTextMesh.material.uniforms.tMap.value;
    obliqueTextMesh.material.uniforms.tMap.value = buildSanctuaryRingTexture(4);
    if (oldObl) oldObl.dispose();

    const oldHaloT = haloTickMesh.material.uniforms.tMap.value;
    haloTickMesh.material.uniforms.tMap.value = buildSanctuaryRingTexture(3);
    if (oldHaloT) oldHaloT.dispose();
  }
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      refreshAll3DFontTextures();
      setTimeout(refreshAll3DFontTextures, 1100);
    });
  }


  // ---- 底部 5 节点微凹弧形刻度轴完整交互（星穹/玄穹 · 启牌/演卦 · 占问/问卜 · 星历/历象 · 仪象/浑仪） ----
  const bottomNavEl = document.getElementById('bottom-scale-nav');
  const navNodes = Array.from(document.querySelectorAll('.scale-nav-node'));

  function setBottomNavActive(key) {
    navNodes.forEach((btn) => btn.classList.toggle('active', btn.dataset.nav === key));
  }

  function toggleSettingsDrawer() {
    closeFloatingPopovers();
    const panel = document.getElementById('tuning-panel');
    panel.classList.toggle('collapsed');
    const isOpen = !panel.classList.contains('collapsed');
    setBottomNavActive(isOpen ? 'settings' : 'map');
  }

  navNodes.forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.nav;
      if (k === 'settings') {
        toggleSettingsDrawer();
      } else if (k === 'salon') {
        closeFloatingPopovers('oracle');
        const opening = oracleCapsuleEl && !oracleCapsuleEl.classList.contains('open');
        if (oracleCapsuleEl) oracleCapsuleEl.classList.toggle('open', opening);
        setBottomNavActive(opening ? 'salon' : 'map');
        if (opening && oracleInputEl) {
          oracleInputEl.placeholder = state.mode === 'inner'
            ? '存念回车以周易起卦，或输绘图词点「发往画布」…'
            : '写下所问回车启塔罗占，或输绘图词点「发往画布」…';
          setTimeout(() => oracleInputEl.focus(), 80);
        }
        s7Audio.playCardHover(6, 0, state.mode === 'inner');
      } else if (k === 'map') {
        closeFloatingPopovers();
        selectedCard = null;
        if (state.camKey === 'hero' && !orbit.dragging && Math.abs(orbit.yaw) < 0.08) {
          applyMode(state.mode === 'surface' ? 'inner' : 'surface', true);
        } else {
          setCameraPreset('hero');
        }
        setBottomNavActive('map');
      } else if (k === 'wake') {
        closeFloatingPopovers();
        setBottomNavActive('wake');
        performDivinationCast('');
      } else if (k === 'audit') {
        closeFloatingPopovers('eph');
        const opening = ephPopoverEl && !ephPopoverEl.classList.contains('open');
        if (ephPopoverEl) {
          lastAstroSnap = computeAstronomicalSnapshot(new Date());
          syncDualHudText(state.mode === 'inner');
          ephPopoverEl.classList.toggle('open', opening);
        }
        setBottomNavActive(opening ? 'audit' : 'map');
        s7Audio.playCardHover(9, 0.25, state.mode === 'inner');
      }
    });
  });

  // 自动绘制底部弧形细刻度线（48 道微刻 + 5 道主刻）
  (function buildBottomArcTicks() {
    const g = document.getElementById('scale-arc-ticks');
    if (!g) return;
    const ns = 'http://www.w3.org/2000/svg';
    const p0 = { x: 40, y: 26 }, p1 = { x: 480, y: 74 }, p2 = { x: 920, y: 26 };
    const total = 48;
    const majors = new Set([6, 15, 24, 33, 42]);
    for (let i = 0; i <= total; i++) {
      const t = i / total;
      const omt = 1 - t;
      const x = omt * omt * p0.x + 2 * omt * t * p1.x + t * t * p2.x;
      const y = omt * omt * p0.y + 2 * omt * t * p1.y + t * t * p2.y;
      const tx = 2 * omt * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
      const ty = 2 * omt * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
      const tLen = Math.hypot(tx, ty) || 1;
      const nx = -ty / tLen;
      const ny = tx / tLen;
      const isMaj = majors.has(i);
      const len = isMaj ? 10 : (i % 3 === 0 ? 6 : 3.5);
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', x.toFixed(1));
      line.setAttribute('y1', y.toFixed(1));
      line.setAttribute('x2', (x + nx * len).toFixed(1));
      line.setAttribute('y2', (y + ny * len).toFixed(1));
      line.setAttribute('stroke', isMaj ? 'rgba(84, 66, 128, 0.56)' : 'rgba(98, 82, 140, 0.34)');
      line.setAttribute('stroke-width', isMaj ? '1.3' : '0.9');
      g.appendChild(line);
    }
  })();


  // ================= 4.7 双模式 Selective Bloom 后处理管线 =================
  const postScene = new THREE.Scene();
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const fsQuad = new THREE.PlaneGeometry(2, 2);

  const brightMat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: rtScene.texture }, uThreshold: { value: 0.88 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float uThreshold; varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        float lum = dot(c, vec3(0.299, 0.587, 0.114));
        gl_FragColor = vec4(c * smoothstep(uThreshold, uThreshold + 0.24, lum), 1.0);
      }
    `
  });

  const blurMat = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      uDir: { value: new THREE.Vector2(1, 0) },
      uRes: { value: new THREE.Vector2(bW, bH) }
    },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform vec2 uDir; uniform vec2 uRes; varying vec2 vUv;
      void main() {
        vec2 stepUv = uDir / uRes * 1.75;
        vec3 s = texture2D(tDiffuse, vUv).rgb * 0.227027;
        s += texture2D(tDiffuse, vUv + stepUv * 1.0).rgb * 0.1945946;
        s += texture2D(tDiffuse, vUv - stepUv * 1.0).rgb * 0.1945946;
        s += texture2D(tDiffuse, vUv + stepUv * 2.0).rgb * 0.1216216;
        s += texture2D(tDiffuse, vUv - stepUv * 2.0).rgb * 0.1216216;
        s += texture2D(tDiffuse, vUv + stepUv * 3.0).rgb * 0.054054;
        s += texture2D(tDiffuse, vUv - stepUv * 3.0).rgb * 0.054054;
        s += texture2D(tDiffuse, vUv + stepUv * 4.0).rgb * 0.016216;
        s += texture2D(tDiffuse, vUv - stepUv * 4.0).rgb * 0.016216;
        gl_FragColor = vec4(s, 1.0);
      }
    `
  });

  const compMat = new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: rtScene.texture },
      tBloom: { value: rtBlurA.texture },
      uBloomStrength: { value: 0.55 },
      uRadialBlur: { value: 0.0 }
    },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tScene;
      uniform sampler2D tBloom;
      uniform float uBloomStrength;
      uniform float uRadialBlur;
      varying vec2 vUv;

      void main() {
        vec3 baseCol = texture2D(tScene, vUv).rgb;
        if (uRadialBlur > 0.004) {
          // 6-tap 高性能边缘加权径向动态模糊 + 2-tap 速度色散（仅 8 次采样替代 25 次，GPU 提速 3× 且丝滑冲刺感更强，绝对零闪白！）
          vec2 dir = vUv - vec2(0.5);
          float rDist = length(dir);
          float edgeMask = smoothstep(0.06, 0.58, rDist);
          vec2 stepUv = dir * (uRadialBlur * 0.058 * edgeMask);

          vec3 acc = baseCol * 0.28;
          acc += texture2D(tScene, clamp(vUv - stepUv * 0.20, 0.002, 0.998)).rgb * 0.20;
          acc += texture2D(tScene, clamp(vUv - stepUv * 0.42, 0.002, 0.998)).rgb * 0.17;
          acc += texture2D(tScene, clamp(vUv - stepUv * 0.66, 0.002, 0.998)).rgb * 0.14;
          acc += texture2D(tScene, clamp(vUv - stepUv * 0.90, 0.002, 0.998)).rgb * 0.11;
          acc += texture2D(tScene, clamp(vUv - stepUv * 1.18, 0.002, 0.998)).rgb * 0.10;

          // 轻度外缘红蓝速度色散（2 次额外采样，零过曝）
          vec2 cOff = stepUv * 0.34;
          acc.r = mix(acc.r, texture2D(tScene, clamp(vUv - stepUv * 0.55 + cOff, 0.002, 0.998)).r, 0.42 * edgeMask);
          acc.b = mix(acc.b, texture2D(tScene, clamp(vUv - stepUv * 0.55 - cOff, 0.002, 0.998)).b, 0.42 * edgeMask);
          baseCol = acc;
        }
        vec3 bloomCol = texture2D(tBloom, vUv).rgb * uBloomStrength;
        gl_FragColor = vec4(baseCol + bloomCol, 1.0);
      }
    `
  });

  const postQuad = new THREE.Mesh(fsQuad, compMat);
  postScene.add(postQuad);

  // ================= 4.8 状态机与设置抽屉交互 =================
  const CAM_PRESETS = {
    surface: {
      hero:  { yaw: 0.00, pitch: 0.10, dist: 8.60, roll: 0.00 },
      close: { yaw: 0.05, pitch: 0.14, dist: 5.90, roll: -0.14 },
      side:  { yaw: 0.78, pitch: 0.22, dist: 8.80, roll: 0.00 }
    },
    inner: {
      hero:  { yaw: 0.00, pitch: 0.00, dist: 8.30, roll: 0.00 },
      close: { yaw: 0.14, pitch: 0.04, dist: 4.55, roll: 0.00 },
      side:  { yaw: 0.72, pitch: 0.08, dist: 8.60, roll: 0.00 }
    }
  };

  const state = {
    mode: _initRealm,
    camKey: 'hero',
    contextualBg: true,
    showHeart: true,
    breathe: true,
    showGhosts: true,
    showAnchors: false,
    wireframe: false,
    showTel: false,
    driftAmp: 1.00,
    shardScale: 1.00,
    bloomStrength: 0.55,
    washBoost: 1.00,
    astroBoost: 1.00,
    glowBoost: 1.00,
    ghostBoost: 0.72,
    speedScale: 1.00,
    showCards: true,
    showAxis: true,
    testTarotSvg: false,
    cardGlassBoost: 1.00,
    cardPortalBoost: 1.00,
    cardOrbitScale: 1.00,
    showShards: true,
    mouseParallax: true,
    sancHaloBoost: 1.00,
    sancMistBoost: 1.00,
    sancDofBoost: 1.00
  };

  const orbit = {
    yaw: 0, pitch: 0.10, dist: 8.60, roll: 0,
    targetYaw: 0, targetPitch: 0.10, targetDist: 8.60, targetRoll: 0,
    dragging: false, lastX: 0, lastY: 0
  };

  function updateHudTheme() {
    const useDark = state.mode === 'inner' || !state.contextualBg;
    document.body.classList.toggle('dark-hud', useDark);
    document.body.classList.toggle('light-hud', !useDark);
    document.body.classList.toggle('neutral-bg-hud', !state.contextualBg);
    document.body.classList.toggle('inner-mode', state.mode === 'inner');
  }

  function setCameraPreset(key) {
    state.camKey = key;
    const p = CAM_PRESETS[state.mode][key];
    orbit.targetYaw = p.yaw;
    orbit.targetPitch = p.pitch;
    orbit.targetDist = p.dist;
    orbit.targetRoll = p.roll;

    const _bh = document.getElementById('btn-cam-hero'); if (_bh) _bh.classList.toggle('on', key === 'hero');
    const _bc = document.getElementById('btn-cam-close'); if (_bc) _bc.classList.toggle('on', key === 'close');
    const _bs = document.getElementById('btn-cam-side'); if (_bs) _bs.classList.toggle('on', key === 'side');
  }

  function applyMode(mode, resetCam, instant, fromHost) {
    state.mode = mode;
    const isInner = mode === 'inner';
    try { localStorage.setItem('snc.realm.v1', mode); } catch (_e) {}

    // 全部场景资产统一常驻，由 realmAnim.current (0 -> 1) 驱动丝滑连续 3D 变形与渐进碎心！
    surfaceEnvGroup.visible = true;
    dialRoot.visible = true;
    glowRootMain.visible = true;
    glowRootBloom.visible = true;
    cardRoot.visible = state.showCards;
    if (bottomNavEl) bottomNavEl.classList.toggle('hidden', !state.showAxis);

    realmAnim.manual = false;
    realmAnim.target = isInner ? 1.0 : 0.0;
    if (instant) realmAnim.current = realmAnim.target;

    syncDualHudText(isInner);
    if (!instant) s7Audio.playTransitionCinema(isInner, s6Inspect.slowMo);
    const _bms = document.getElementById('btn-mode-surface'); if (_bms) _bms.classList.toggle('on', !isInner);
    const _bmi = document.getElementById('btn-mode-inner'); if (_bmi) _bmi.classList.toggle('on', isInner);

    const bHero = document.getElementById('btn-cam-hero');
    const bClose = document.getElementById('btn-cam-close');
    const bSide = document.getElementById('btn-cam-side');
    if (bHero)  bHero.textContent  = isInner ? '00:10 广角' : '00:02 原片';
    if (bClose) bClose.textContent = isInner ? '1v3 特写'   : '00:05 推近';
    if (bSide)  bSide.textContent  = isInner ? '侧视圣殿'   : '侧视星环';

    const telMode = document.getElementById('tel-card-mode');
    if (telMode) telMode.textContent = isInner ? '12 Dual-Depth Arch' : '12 Ring-5 CW Orbit';

    if (modalBackdrop && modalBackdrop.classList.contains('open')) {
      renderModalCard(undefined, undefined, undefined, { fromDeck: true });
    }
    updateHudTheme();
    if (window.SNC_HOME_I18N && typeof window.SNC_HOME_I18N.apply === 'function') {
      window.SNC_HOME_I18N.apply();
    }
    if (!fromHost) {
      try {
        if (window.parent && window.parent !== window && typeof window.parent.SNC_SYNC_REALM === 'function') {
          window.parent.SNC_SYNC_REALM(mode);
        }
      } catch (_e) {}
    }
    if (instant) {
      s6Inspect.rawProgress = realmAnim.target;
      s6Inspect.rawTarget = realmAnim.target;
      if (resetCam) setCameraPreset(state.camKey);
    } else {
      // 同步自动播放起点 rawProgress，让 Space 正/反向切换立刻丝滑起步！
      s6Inspect.rawProgress = realmAnim.current;
      s6Inspect.rawTarget = realmAnim.target;
    }
  }


  // ================= 4.8B 阶段 8 · 左上角点击穿界 + 5 套高级配色 + 时间漫游 + WebGPU 探测 =================
  const realmTriggerBtn = document.getElementById('hud-realm-trigger');
  if (realmTriggerBtn) {
    realmTriggerBtn.addEventListener('mouseenter', () => { realmHoverTarget = 1.0; });
    realmTriggerBtn.addEventListener('mouseleave', () => { realmHoverTarget = 0.0; });
    /* 左上角题标不再承担切换世界（点击穿透给画布卡片；切换世界只保留底部星盘入口） */
  }

  function setCardFrameScheme(scheme, fromHost) {
    const next = (scheme === 'c1' || scheme === 'c2' || scheme === 'c3') ? scheme : 'c3';
    cardFrameScheme = next;
    try {
      localStorage.setItem('snc.card.frame.scheme', next);
      localStorage.setItem('snc_card_frame_scheme', next);
    } catch (_e) {}
    document.querySelectorAll('[data-card-frame]').forEach((btn) => {
      btn.classList.toggle('on', btn.dataset.cardFrame === next);
    });
    const isModalInner = modalBackdrop && modalBackdrop.classList.contains('open')
      ? modalBackdrop.classList.contains('inner-theme')
      : (state.mode === 'inner');
    renderModalFrameLayer(isModalInner);
    if (window.SNC_ORACLE_CLOSURE && typeof window.SNC_ORACLE_CLOSURE.syncScheme === 'function') {
      window.SNC_ORACLE_CLOSURE.syncScheme(next);
    }
    if (!fromHost) {
      try {
        if (window.parent && window.parent !== window && typeof window.parent.SNC_SYNC_CARD_FRAME === 'function') {
          window.parent.SNC_SYNC_CARD_FRAME(next);
        }
      } catch (_e) {}
    }
    return next;
  }

  /* Apple Liquid Glass 通透度联动（星穹抽屉 ↔ 画布完整设置 ↔ 天工抽屉） */
  function syncGlassAlphaUI(pct, fromHost) {
    const bc = window.SNC_BRIDGE_CORE;
    const safe = bc && typeof bc.applyGlassAlpha === 'function' ? bc.applyGlassAlpha(pct, !fromHost) : Math.max(56, Math.min(94, Math.round(Number(pct) || 72)));
    const sl = document.getElementById('sl-glass-alpha');
    const vl = document.getElementById('val-glass-alpha');
    if (sl && String(sl.value) !== String(safe)) sl.value = String(safe);
    if (vl) vl.textContent = safe + '%';
    document.querySelectorAll('#tuning-panel [data-glass-preset]').forEach((b) => {
      b.classList.toggle('on', Math.abs(Number(b.dataset.glassPreset) - safe) <= 2);
    });
    if (!fromHost) {
      try {
        if (window.parent && window.parent !== window && typeof window.parent.SNC_SYNC_GLASS_ALPHA === 'function') {
          window.parent.SNC_SYNC_GLASS_ALPHA(safe);
        }
      } catch (_e) {}
    }
    return safe;
  }
  const slGlassAlpha = document.getElementById('sl-glass-alpha');
  if (slGlassAlpha) {
    slGlassAlpha.addEventListener('input', () => syncGlassAlphaUI(slGlassAlpha.value, false));
  }
  document.querySelectorAll('#tuning-panel [data-glass-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      syncGlassAlphaUI(btn.dataset.glassPreset, false);
      s7Audio.playCardHover(1, 0.0, state.mode === 'inner');
    });
  });
  window.addEventListener('storage', (ev) => {
    if (ev && ev.key === 'snc.glassAlpha.v1' && ev.newValue != null) syncGlassAlphaUI(ev.newValue, true);
  });
  window.addEventListener('message', (ev) => {
    if (ev && ev.origin === window.location.origin && ev.data && ev.data.type === 'snc:glass-alpha') {
      syncGlassAlphaUI(ev.data.value, true);
    }
  });
  syncGlassAlphaUI(window.SNC_BRIDGE_CORE ? window.SNC_BRIDGE_CORE.getGlassAlpha() : 72, true);
  window.AstralCardSlots.setGlassAlpha = (v) => syncGlassAlphaUI(v, true);

  document.querySelectorAll('[data-card-frame]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setCardFrameScheme(btn.dataset.cardFrame, false);
      s7Audio.playCardHover(3, 0.0, state.mode === 'inner');
    });
  });

  const btnToggleReversed = document.getElementById('btn-toggle-reversed');
  function syncReversedToggleBtn() {
    if (!btnToggleReversed) return;
    btnToggleReversed.classList.toggle('on', enableReversedCast);
    btnToggleReversed.setAttribute('aria-pressed', enableReversedCast ? 'true' : 'false');
    const isZhL = window.SNC_HOME_I18N ? window.SNC_HOME_I18N.isZh() : false;
    btnToggleReversed.textContent = isZhL
      ? (enableReversedCast ? '启占逆位概率（30% 已开启）' : '启占逆位概率（已关闭 · 全正位）')
      : (enableReversedCast ? 'Reversed Cards (30% ON)' : 'Reversed Cards (OFF · Upright Only)');
  }
  if (btnToggleReversed) {
    syncReversedToggleBtn();
    btnToggleReversed.addEventListener('click', () => {
      enableReversedCast = !enableReversedCast;
      try { localStorage.setItem('snc_allow_reversed', String(enableReversedCast)); } catch (_e) {}
      syncReversedToggleBtn();
      s7Audio.playCardHover(2, 0.0, state.mode === 'inner');
    });
  }

  setCardFrameScheme(cardFrameScheme, true);
  window.AstralCardSlots.setCardFrame = setCardFrameScheme;
  window.AstralCardSlots.getCardFrame = () => cardFrameScheme;

  function applyStage8Palette(paletteId, fromHost) {
    const p = S8_PALETTES[paletteId] || S8_PALETTES.obsidian || S8_PALETTES.original;
    palState.currentId = p.id;
    palState.target = p;
    try { localStorage.setItem('snc.palette.v1', p.id); } catch (_e) {}
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--s8-accent', p.cssAccent);
    rootStyle.setProperty('--s8-accent-glow', p.cssGlow);
    rootStyle.setProperty('--s8-ink-surf', p.cssInkSurf);
    rootStyle.setProperty('--s8-ink-mist', p.cssInkMist);
    document.querySelectorAll('.theme-chip').forEach((btn) => {
      btn.classList.toggle('on', btn.dataset.palette === p.id);
    });
    if (modalBackdrop && modalBackdrop.classList.contains('open')) {
      syncModalPaletteVars(p.id, modalBackdrop.classList.contains('inner-theme'));
    } else {
      syncModalPaletteVars(p.id, state.mode === 'inner');
    }
    if (!fromHost) {
      try {
        if (window.parent && window.parent !== window && typeof window.parent.SNC_SYNC_PALETTE === 'function') {
          window.parent.SNC_SYNC_PALETTE(p.id);
        }
      } catch (_e) {}
    }
  }
  document.querySelectorAll('.theme-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyStage8Palette(btn.dataset.palette, false);
      s7Audio.playCardHover(5, 0.1, state.mode === 'inner');
    });
  });
  applyStage8Palette(_initPal.id, true);
  window.AstralCardSlots.setPalette = applyStage8Palette;
  window.AstralCardSlots.getPalette = () => palState.currentId;
  window.AstralCardSlots.setMode = (m, instant) => applyMode(m === 'inner' ? 'inner' : 'surface', true, !!instant, true);
  window.AstralCardSlots.getState = () => ({ mode: state.mode, palette: palState.currentId, cardFrame: cardFrameScheme });
  window.AstralCardSlots.listPalettes = () => Object.keys(S8_PALETTES);

  // 跳转画布完整设置（首页主题已统一为星穹昼宵）
  const btnOpenHostSet = document.getElementById('btn-open-host-settings');
  if (btnOpenHostSet) {
    if (window.parent === window) {
      btnOpenHostSet.style.display = 'none';
    } else {
      btnOpenHostSet.addEventListener('click', () => {
        try { window.parent.SNC_OPEN_SETTINGS?.('theme'); } catch (_e) {}
      });
    }
  }

  // 设置内时间漫游预览（默认锁死 0 = 本机实时系统时间）
  const slTimeTravel = document.getElementById('sl-time-travel');
  const valTimeTravel = document.getElementById('val-time-travel');
  const btnTimeNow = document.getElementById('btn-time-now');
  function setTimeOffsetDays(days) {
    timeOffsetDays = Math.round(days || 0);
    if (slTimeTravel) slTimeTravel.value = String(timeOffsetDays);
    if (valTimeTravel) valTimeTravel.textContent = timeOffsetDays === 0 ? '本机实时' : ((timeOffsetDays > 0 ? '+' : '') + timeOffsetDays + ' 天');
    lastAstroSnap = computeAstronomicalSnapshot(getActiveSystemDate());
    syncDualHudText(state.mode === 'inner');
  }
  if (slTimeTravel) slTimeTravel.addEventListener('input', () => setTimeOffsetDays(parseInt(slTimeTravel.value, 10)));
  if (btnTimeNow) btnTimeNow.addEventListener('click', () => setTimeOffsetDays(0));
  window.AstralCardSlots.setTimeOffsetDays = setTimeOffsetDays;

  // WebGPU 硬件能力透明自检 & 省电轻效切换
  const gpuInfoEl = document.getElementById('gpu-backend-info');
  const btnRenderFull = document.getElementById('btn-render-full');
  const btnRenderEco  = document.getElementById('btn-render-eco');
  (async function probeWebGPU() {
    let wgpuText = '浏览器未启用 WebGPU（WebGL2 满血稳定运行中）';
    try {
      if (navigator.gpu) {
        const adp = await navigator.gpu.requestAdapter();
        if (adp) {
          const info = adp.info || (adp.requestAdapterInfo ? await adp.requestAdapterInfo() : null);
          const desc = (info && (info.description || info.architecture || info.vendor)) || '硬件适配器就绪';
          wgpuText = '检测到 WebGPU 就绪 (' + desc + ') · 当前运行 WebGL2 8-Shader 全特配管线（100% 稳定无黑屏）';
        }
      }
    } catch {}
    if (gpuInfoEl) gpuInfoEl.innerHTML = '<b>渲染管线：</b>WebGL2 物理折射 + 多 Pass Bloom<br><span style="opacity:.74">' + wgpuText + '</span>';
  })();

  function setPowerMode(eco) {
    powerSaver = !!eco;
    if (btnRenderFull) btnRenderFull.classList.toggle('on', !powerSaver);
    if (btnRenderEco) btnRenderEco.classList.toggle('on', powerSaver);
    dpr = powerSaver ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(dpr);
    window.dispatchEvent(new Event('resize'));
  }
  if (btnRenderFull) btnRenderFull.addEventListener('click', () => setPowerMode(false));
  if (btnRenderEco) btnRenderEco.addEventListener('click', () => setPowerMode(true));

  let rafHandle = 0;
  let docHidden = Boolean(document.hidden);
  function ensureAnimLoop() {
    if (!enginePaused && !docHidden && !rafHandle) {
      clock.getDelta();
      rafHandle = requestAnimationFrame(animate);
    }
  }
  document.addEventListener('visibilitychange', () => {
    docHidden = Boolean(document.hidden);
    if (docHidden) {
      if (rafHandle) { cancelAnimationFrame(rafHandle); rafHandle = 0; }
    } else {
      ensureAnimLoop();
    }
  });
  window.AstralCardSlots.setPaused = function (paused) {
    enginePaused = !!paused;
    if (enginePaused) {
      if (rafHandle) { cancelAnimationFrame(rafHandle); rafHandle = 0; }
      if (s7Audio.isEnabled()) s7Audio.syncRealmMix(0);
    } else {
      window.dispatchEvent(new Event('resize'));
      ensureAnimLoop();
    }
  };
  window.AstralCardSlots.hasOpenOverlay = function () {
    const modal = document.getElementById('card-detail-modal');
    const panel = document.getElementById('tuning-panel');
    return Boolean(
      (modal && modal.classList.contains('open')) ||
      (window.SNC_DRAW_RITUAL && typeof window.SNC_DRAW_RITUAL.isOpen === 'function' && window.SNC_DRAW_RITUAL.isOpen()) ||
      (oracleCapsuleEl && oracleCapsuleEl.classList.contains('open')) ||
      (ephPopoverEl && ephPopoverEl.classList.contains('open')) ||
      (panel && !panel.classList.contains('collapsed'))
    );
  };

  const _bPanel = document.getElementById('btn-toggle-panel');
  if (_bPanel) _bPanel.addEventListener('click', toggleSettingsDrawer);

  const _bMS = document.getElementById('btn-mode-surface');
  if (_bMS) _bMS.addEventListener('click', () => applyMode('surface', true));
  const _bMI = document.getElementById('btn-mode-inner');
  if (_bMI) _bMI.addEventListener('click', () => applyMode('inner', true));
  const _bCH = document.getElementById('btn-cam-hero');
  if (_bCH) _bCH.addEventListener('click', () => setCameraPreset('hero'));
  const _bCC = document.getElementById('btn-cam-close');
  if (_bCC) _bCC.addEventListener('click', () => setCameraPreset('close'));
  const _bCS = document.getElementById('btn-cam-side');
  if (_bCS) _bCS.addEventListener('click', () => setCameraPreset('side'));
  const _bCR = document.getElementById('btn-reset-cam');
  if (_bCR) _bCR.addEventListener('click', () => setCameraPreset(state.camKey));

  function bindSlider(id, valId, cb) {
    const el = document.getElementById(id), vl = document.getElementById(valId);
    if (!el || !vl) return;
    el.addEventListener('input', () => {
      const v = parseFloat(el.value);
      vl.textContent = v.toFixed(2);
      cb(v);
    });
  }

  // 1v3 全部 7 项滑杆
  bindSlider('sl-trans',       'val-trans',       (v) => { sharedUniforms.uTrans.value = v; });
  bindSlider('sl-refl',        'val-refl',        (v) => { sharedUniforms.uRefl.value = v; });
  bindSlider('sl-refr',        'val-refr',        (v) => { sharedUniforms.uRefr.value = v; });
  bindSlider('sl-edge',        'val-edge',        (v) => { sharedUniforms.uEdgeBoost.value = v; });
  bindSlider('sl-drift',       'val-drift',       (v) => { state.driftAmp = v; dustMat.uniforms.uDrift.value = v; });
  bindSlider('sl-shard-scale', 'val-shard-scale', (v) => { state.shardScale = v; });
  bindSlider('sl-bloom',       'val-bloom',       (v) => { state.bloomStrength = v; });

  // 阶段 2 v3 全部 7 项滑杆
  bindSlider('sl-wash',      'val-wash',      (v) => { state.washBoost = v; envUniforms.uWashBoost.value = v; });
  bindSlider('sl-rift-w',    'val-rift-w',    (v) => { envUniforms.uRiftWidth.value = v; });
  bindSlider('sl-mist-soft', 'val-mist-soft', (v) => { envUniforms.uMistSoft.value = v; });
  bindSlider('sl-astro',     'val-astro',     (v) => { state.astroBoost = v; });
  bindSlider('sl-glow',      'val-glow',      (v) => { state.glowBoost = v; glowRingUniforms.uIntensity.value = v; });
  bindSlider('sl-ghost',     'val-ghost',     (v) => { state.ghostBoost = v; });
  bindSlider('sl-speed',     'val-speed',     (v) => { state.speedScale = v; });
  bindSlider('sl-card-glass',  'val-card-glass',  (v) => { state.cardGlassBoost = v; cardSharedUniforms.uGlassBoost.value = v; });
  bindSlider('sl-card-portal', 'val-card-portal', (v) => { state.cardPortalBoost = v; cardSharedUniforms.uPortalBoost.value = v; });
  bindSlider('sl-card-orbit',  'val-card-orbit',  (v) => { state.cardOrbitScale = v; });
  const beatBtns = [
    { el: document.getElementById('btn-beat-1'), t: 0.18 },
    { el: document.getElementById('btn-beat-2'), t: 0.39 },
    { el: document.getElementById('btn-beat-3'), t: 0.61 },
    { el: document.getElementById('btn-beat-4'), t: 0.84 }
  ];
  const _domSlRb = document.getElementById('sl-realm-blend');
  const _domVlRb = document.getElementById('val-realm-blend');
  const _domHudChar = document.getElementById('hud-realm-char');
  const _domHudSub  = document.getElementById('hud-realm-sub');
  const _domBtnSurf = document.getElementById('btn-mode-surface');
  const _domBtnInnr = document.getElementById('btn-mode-inner');
  function syncBeatButtons(tVal) {
    if (_domVlRb) _domVlRb.textContent = formatBeatLabel(tVal);
    beatBtns.forEach((b) => {
      if (b.el) b.el.classList.toggle('on', Math.abs(tVal - b.t) < 0.025);
    });
  }
  function jumpToTransitionT(tVal) {
    realmAnim.manual = true;
    realmAnim.current = THREE.MathUtils.clamp(tVal, 0, 1);
    realmAnim.target = realmAnim.current;
    s6Inspect.rawProgress = realmAnim.current;
    s6Inspect.rawTarget = realmAnim.current;
    s6Inspect.yawOff = 0; s6Inspect.pitchOff = 0; s6Inspect.distOff = 0;
    if (_domSlRb) _domSlRb.value = realmAnim.current.toFixed(3);
    const isDarkNow = realmAnim.current >= 0.36;
    state.mode = isDarkNow ? 'inner' : 'surface';
    syncDualHudText(isDarkNow);
    if (_domBtnSurf) _domBtnSurf.classList.toggle('on', !isDarkNow);
    if (_domBtnInnr) _domBtnInnr.classList.toggle('on', isDarkNow);
    updateHudTheme();
    if (realmAnim.current <= 0.002) {
      const p = CAM_PRESETS.surface.hero;
      orbit.yaw = orbit.targetYaw = p.yaw; orbit.pitch = orbit.targetPitch = p.pitch;
      orbit.dist = orbit.targetDist = p.dist; orbit.roll = orbit.targetRoll = p.roll;
    } else if (realmAnim.current >= 0.998) {
      const p = CAM_PRESETS.inner.hero;
      orbit.yaw = orbit.targetYaw = p.yaw; orbit.pitch = orbit.targetPitch = p.pitch;
      orbit.dist = orbit.targetDist = p.dist; orbit.roll = orbit.targetRoll = p.roll;
    }
    syncBeatButtons(realmAnim.current);
  }
  window.AstralCardSlots.setRealmBlend = jumpToTransitionT;
  window.AstralCardSlots.setTimeline = jumpToTransitionT;

  const slRealmEl = document.getElementById('sl-realm-blend');
  if (slRealmEl) {
    slRealmEl.addEventListener('input', () => jumpToTransitionT(parseFloat(slRealmEl.value)));
  }
  beatBtns.forEach((b) => {
    if (b.el) b.el.addEventListener('click', () => jumpToTransitionT(b.t));
  });

  const btnSlowMo = document.getElementById('btn-s6-slowmo');
  if (btnSlowMo) {
    btnSlowMo.addEventListener('click', () => {
      s6Inspect.slowMo = !s6Inspect.slowMo;
      btnSlowMo.classList.toggle('on', s6Inspect.slowMo);
    });
  }
  const btnRadial = document.getElementById('btn-s6-radial');
  if (btnRadial) {
    btnRadial.addEventListener('click', () => {
      s6Inspect.radialBlurOn = !s6Inspect.radialBlurOn;
      btnRadial.classList.toggle('on', s6Inspect.radialBlurOn);
    });
  }
  bindSlider('sl-sanc-halo',   'val-sanc-halo',   (v) => { state.sancHaloBoost = v; unifiedUniforms.uHaloBoost.value = v; glowRingUniforms.uHaloBoost.value = v; });
  bindSlider('sl-sanc-mist',   'val-sanc-mist',   (v) => { state.sancMistBoost = v; unifiedUniforms.uMistBoost.value = v; glowRingUniforms.uMistBoost.value = v; envUniforms.uMistSeaBoost.value = v; });
  bindSlider('sl-sanc-dof',    'val-sanc-dof',    (v) => { state.sancDofBoost = v;  unifiedUniforms.uDofBoost.value = v; });

  const btnShowShards = document.getElementById('btn-show-shards');
  function toggleSanctuaryShards() {
    state.showShards = !state.showShards;
    if (btnShowShards) btnShowShards.classList.toggle('on', state.showShards);
    farShardsGroup.visible = state.showShards;
    frontShardsGroup.visible = state.showShards;
  }
  if (btnShowShards) btnShowShards.addEventListener('click', toggleSanctuaryShards);

  const btnParallax = document.getElementById('btn-mouse-parallax');
  if (btnParallax) {
    btnParallax.addEventListener('click', () => {
      state.mouseParallax = !state.mouseParallax;
      btnParallax.classList.toggle('on', state.mouseParallax);
    });
  }

  const btnFocus0010 = document.getElementById('btn-focus-0010');
  if (btnFocus0010) {
    btnFocus0010.addEventListener('click', () => {
      applyMode('inner', false);
      setCameraPreset('hero');
    });
  }

  const btnShowCards = document.getElementById('btn-show-cards');
  function toggleCards() {
    state.showCards = !state.showCards;
    if (btnShowCards) btnShowCards.classList.toggle('on', state.showCards);
    cardRoot.visible = state.showCards;
  }
  if (btnShowCards) btnShowCards.addEventListener('click', toggleCards);

  const btnShowAxis = document.getElementById('btn-show-axis');
  if (btnShowAxis) {
    btnShowAxis.addEventListener('click', () => {
      state.showAxis = !state.showAxis;
      btnShowAxis.classList.toggle('on', state.showAxis);
      if (bottomNavEl) bottomNavEl.classList.toggle('hidden', !state.showAxis);
    });
  }

  const btnResetFocus = document.getElementById('btn-reset-card-focus');
  if (btnResetFocus) {
    btnResetFocus.addEventListener('click', () => {
      selectedCard = null;
      hoveredCard = null;
    });
  }

  const btnTestSvg = document.getElementById('btn-test-tarot-svg');
  if (btnTestSvg) {
    btnTestSvg.addEventListener('click', () => {
      state.testTarotSvg = !state.testTarotSvg;
      btnTestSvg.classList.toggle('on', state.testTarotSvg);
      if (state.testTarotSvg) {
        Object.entries(TEST_TAROT_SVGS).forEach(([id, svg]) => {
          window.AstralCardSlots.setCardSvg(id, svg);
        });
      } else {
        window.AstralCardSlots.resetCardSvg();
      }
    });
  }

  const btnHeart = document.getElementById('btn-show-heart');
  function toggleHeart() {
    state.showHeart = !state.showHeart;
    if (btnHeart) btnHeart.classList.toggle('on', state.showHeart);
    pivotBack.visible = state.showHeart;
    pivotFront.visible = state.showHeart;
    pivotBloomOcc.visible = state.showHeart;
  }
  if (btnHeart) btnHeart.addEventListener('click', toggleHeart);

  const btnBreathe = document.getElementById('btn-breathe');
  if (btnBreathe) {
    btnBreathe.addEventListener('click', () => {
      state.breathe = !state.breathe;
      btnBreathe.classList.toggle('on', state.breathe);
    });
  }

  const btnGhosts = document.getElementById('btn-show-ghosts');
  if (btnGhosts) {
    btnGhosts.addEventListener('click', () => {
      state.showGhosts = !state.showGhosts;
      btnGhosts.classList.toggle('on', state.showGhosts);
      ghostGroup.visible = state.showGhosts;
    });
  }

  const btnAnchors = document.getElementById('btn-show-anchors');
  if (btnAnchors) {
    btnAnchors.addEventListener('click', () => {
      state.showAnchors = !state.showAnchors;
      btnAnchors.classList.toggle('on', state.showAnchors);
      anchorGroup.visible = state.showAnchors;
    });
  }

  const btnWire = document.getElementById('btn-wireframe');
  if (btnWire) {
    btnWire.addEventListener('click', () => {
      state.wireframe = !state.wireframe;
      btnWire.classList.toggle('on', state.wireframe);
      surfWireMesh.visible = state.wireframe;
      innerWireOuter.visible = state.wireframe;
      innerWireWall.visible = state.wireframe;
      chunkPairs.forEach(c => {
        c.wOuter.visible = state.wireframe;
        if (c.wWall) c.wWall.visible = state.wireframe;
      });
      cardWireMeshes.forEach(wm => { wm.visible = state.wireframe; });
      shardWireMeshes.forEach(wm => { wm.visible = state.wireframe; });
      plumeWireMeshes.forEach(wm => { wm.visible = state.wireframe; });
    });
  }

  const btnTel = document.getElementById('btn-show-tel');
  if (btnTel) {
    btnTel.addEventListener('click', () => {
      state.showTel = !state.showTel;
      btnTel.classList.toggle('on', state.showTel);
      const tb = document.getElementById('telemetry-box');
      if (tb) tb.classList.toggle('hidden', !state.showTel);
    });
  }

  const btnCtx = document.getElementById('btn-ctx-bg');
  if (btnCtx) {
    btnCtx.addEventListener('click', () => {
      state.contextualBg = !state.contextualBg;
      envUniforms.uShowContext.value = state.contextualBg ? 1.0 : 0.0;
      btnCtx.classList.toggle('on', state.contextualBg);
      updateHudTheme();
    });
  }

  window.addEventListener('keydown', (e) => {
    const viewEl = document.getElementById('viewStart');
    if (viewEl && viewEl.dataset.style !== 'gallery') return;
    if (document.activeElement && /input|textarea/i.test(document.activeElement.tagName)) {
      if (e.key === 'Escape') { closeFloatingPopovers(); document.activeElement.blur(); setBottomNavActive('map'); }
      return;
    }
    if (e.code === 'Space') { e.preventDefault(); applyMode(state.mode === 'surface' ? 'inner' : 'surface', true); }
    else if (e.key === 't' || e.key === 'T') {
      const keys = Object.keys(S8_PALETTES);
      const nextId = keys[(keys.indexOf(palState.currentId) + 1) % keys.length];
      applyStage8Palette(nextId);
    }
    else if (e.key === 'h' || e.key === 'H') toggleHeart();
    else if (e.key === 'c' || e.key === 'C') toggleCards();
    else if (e.key === 'm' || e.key === 'M') toggleSanctuaryShards();
    else if (e.key === 'Escape') {
      const hadOverlay = window.AstralCardSlots && window.AstralCardSlots.hasOpenOverlay && window.AstralCardSlots.hasOpenOverlay();
      if (hadOverlay) {
        closeCardModal();
        closeFloatingPopovers();
        const panel = document.getElementById('tuning-panel');
        if (panel && !panel.classList.contains('collapsed')) panel.classList.add('collapsed');
        setBottomNavActive('map');
      } else if (typeof window.SNC_ENTER_HOST_CANVAS === 'function') {
        window.SNC_ENTER_HOST_CANVAS();
      }
    }
  });

  // 360° 拖拽 + 卡片悬停聚焦 + 点击交互（< 5.5px 视为点击，>= 5.5px 为 360° 旋转）
  wrap.addEventListener('pointerdown', (e) => {
    orbit.dragging = true;
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;
    pointerDownX = e.clientX;
    pointerDownY = e.clientY;
    pointerMoved = 0;
    wrap.classList.add('dragging');
  });
  window.addEventListener('pointermove', (e) => {
    if (orbit.dragging) {
      const dx = e.clientX - orbit.lastX;
      const dy = e.clientY - orbit.lastY;
      pointerMoved += Math.hypot(dx, dy);
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
      const inMid = realmAnim.current > 0.002 && realmAnim.current < 0.998;
      if (inMid) {
        s6Inspect.yawOff = THREE.MathUtils.clamp(s6Inspect.yawOff - dx * 0.0065, -1.2, 1.2);
        s6Inspect.pitchOff = THREE.MathUtils.clamp(s6Inspect.pitchOff + dy * 0.0055, -0.75, 0.95);
      } else {
        orbit.targetYaw -= dx * 0.0078;
        orbit.targetPitch = THREE.MathUtils.clamp(orbit.targetPitch + dy * 0.0070, -1.20, 1.20);
      }
    } else {
      realmAnim.mouseX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      realmAnim.mouseY = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      updateCardHoverRaycast(e.clientX, e.clientY);
    }
  });
  window.addEventListener('pointerup', (e) => {
    const wasDragging = orbit.dragging;
    orbit.dragging = false;
    wrap.classList.remove('dragging');
    if (wasDragging && pointerMoved < 5.5 && state.showCards && !modalBackdrop.classList.contains('open')) {
      updateCardHoverRaycast(e.clientX, e.clientY);
      if (hoveredCard) {
        hoveredCard.pulse = 1.0;
        selectedCard = hoveredCard;
        const idx = allCardRecords.indexOf(hoveredCard);
        if (idx >= 0) {
          s7Audio.playOracleChime(state.mode === 'inner');
          renderModalCard(idx, '', null);
        }
      } else {
        selectedCard = null;
      }
    }
  });
  wrap.addEventListener('wheel', (e) => {
    e.preventDefault();
    orbit.targetDist = THREE.MathUtils.clamp(orbit.targetDist + e.deltaY * 0.0040, 2.4, 15.0);
  }, { passive: false });

  window.addEventListener('resize', () => {
    const w = window.innerWidth, h = window.innerHeight;
    const nw = Math.floor(w * dpr), nh = Math.floor(h * dpr);
    const hw = Math.max(1, Math.round(nw * 0.36)), hh = Math.max(1, Math.round(nh * 0.36));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    rtBg.setSize(Math.max(1, Math.round(nw * 0.60)), Math.max(1, Math.round(nh * 0.60)));
    rtScene.setSize(nw, nh);
    rtBloomSrc.setSize(hw, hh);
    rtBlurA.setSize(hw, hh);
    rtBlurB.setSize(hw, hh);
    envUniforms.uAspect.value = w / h;
    sharedUniforms.uResolution.value.set(nw, nh);
    cardSharedUniforms.uResolution.value.set(nw, nh);
    blurMat.uniforms.uRes.value.set(hw, hh);
  });

  lastAstroSnap = computeAstronomicalSnapshot(new Date());
  orbit.yaw = 0.00; orbit.pitch = 0.10; orbit.dist = 8.60; orbit.roll = 0.00;
  applyMode(_initRealm, true, true);

  // ================= 4.9 主渲染循环 =================
  const clock = new THREE.Clock();
  const fpsEl = document.getElementById('tel-fps');
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let fpsFrames = 0, fpsAcc = 0, simTime = 0, firstFrame = false;

  function animate() {
    rafHandle = 0;
    if (enginePaused || docHidden) return;
    rafHandle = requestAnimationFrame(animate);
    const rawDt = Math.min(clock.getDelta(), 0.05);
    const dt = reducedMotion ? 0.0 : rawDt;
    // 左上角悬停穿界预热 + 5 套博物馆级 3D 配色 600ms 丝滑溶墨插值（零 GC 堆分配！）
    realmHoverSmooth += (realmHoverTarget - realmHoverSmooth) * Math.min(1.0, dt * 6.5);
    sharedUniforms.uHoverWarm.value = realmHoverSmooth;
    const pAlpha = 1.0 - Math.exp(-dt * 4.8);
    const pt = palState.target;
    const lerpC = (dst, arr) => { palState.tTmp.setRGB(arr[0], arr[1], arr[2]); dst.lerp(palState.tTmp, pAlpha); };
    lerpC(palState.cPaperTint, pt.paperTint);
    lerpC(palState.cAmbientMist, pt.ambientMist);
    lerpC(palState.cTlOuter, pt.tlOuter);
    lerpC(palState.cTlInner, pt.tlInner);
    lerpC(palState.cPaleFog, pt.paleFog);
    lerpC(palState.cSmokyFog, pt.smokyFog);
    lerpC(palState.cCosmosA, pt.cosmosA);
    lerpC(palState.cCosmosB, pt.cosmosB);
    lerpC(palState.cCosmosGlow, pt.cosmosGlow);
    lerpC(palState.cInnerSkyA, pt.innerSkyA);
    lerpC(palState.cInnerSkyB, pt.innerSkyB);
    lerpC(palState.cInnerNebA, pt.innerNebA);
    lerpC(palState.cInnerNebB, pt.innerNebB);
    lerpC(palState.cDomeHalo, pt.domeHalo);
    lerpC(palState.cMistRefl, pt.mistRefl);
    lerpC(palState.cRingBase0, pt.ringBase0);
    lerpC(palState.cRingCore0, pt.ringCore0);
    lerpC(palState.cRingBase1, pt.ringBase1);
    lerpC(palState.cRingCore1, pt.ringCore1);
    lerpC(palState.cCrystFilter, pt.crystFilter);
    lerpC(palState.cCrystCaustic, pt.crystCaustic);
    lerpC(palState.cCrystEnvHi, pt.crystEnvHi);

    simTime += dt * state.speedScale * (1.0 + realmHoverSmooth * 0.35);
    const t = clock.getElapsedTime();

    fpsFrames++;
    fpsAcc += dt;
    if (fpsAcc >= 0.45) {
      if (fpsEl) fpsEl.textContent = `${Math.round(fpsFrames / fpsAcc)} fps`;
      fpsFrames = 0; fpsAcc = 0;
    }

    orbit.yaw += (orbit.targetYaw - orbit.yaw) * 0.095;
    orbit.pitch += (orbit.targetPitch - orbit.pitch) * 0.095;
    orbit.dist += (orbit.targetDist - orbit.dist) * 0.095;
    orbit.roll += (orbit.targetRoll - orbit.roll) * 0.095;

    // 1) 阶段 6：高冲击 4 拍电影级穿面时间轴（慢入蓄力 -> 极速穿膜爆发 -> 弹簧阻尼缓停，~2.15s 全程零卡顿！）
    if (!realmAnim.manual) {
      s6Inspect.rawTarget = realmAnim.target;
      const diff = s6Inspect.rawTarget - s6Inspect.rawProgress;
      if (Math.abs(diff) < 0.001) {
        s6Inspect.rawProgress = s6Inspect.rawTarget;
        realmAnim.current = s6Inspect.rawTarget;
      } else {
        // 自动播放走电影级变速曲线（总时长 ~2.10s，慢放 0.35× 约 6.0s），正向/反向均极具冲刺张力！
        const dur = s6Inspect.slowMo ? 6.0 : 2.10;
        const step = Math.sign(diff) * Math.min(Math.abs(diff), dt / dur);
        s6Inspect.rawProgress = THREE.MathUtils.clamp(s6Inspect.rawProgress + step, 0, 1);
        realmAnim.current = evalCinemaTimeWarp(s6Inspect.rawProgress);
      }
      // 节流更新抽屉滑杆 DOM（15Hz），彻底杜绝 60fps 下的强制 Layout 抖动！
      if (t - s6Inspect.lastDomTick > 0.065 || realmAnim.current <= 0.001 || realmAnim.current >= 0.999) {
        s6Inspect.lastDomTick = t;
        if (_domSlRb) _domSlRb.value = realmAnim.current.toFixed(3);
        syncBeatButtons(realmAnim.current);
      }
    }
    const rb = realmAnim.current;
    const rbVel = Math.min(3.0, Math.abs(rb - s6Inspect.prevRb) / Math.max(0.004, dt));
    s6Inspect.lastVel += (rbVel - s6Inspect.lastVel) * 0.25;
    s6Inspect.prevRb = rb;
    const inTransition = rb > 0.002 && rb < 0.998;

    // 各子系统按电影冲击节拍精准错峰联动：
    const envModeT  = THREE.MathUtils.smoothstep(rb, 0.20, 0.40);
    const ringMorph = THREE.MathUtils.smoothstep(rb, 0.44, 0.80);
    const cardMorph = THREE.MathUtils.smoothstep(rb, 0.46, 0.85);
    const mistSeaT  = THREE.MathUtils.smoothstep(rb, 0.52, 0.92);
    const shatterT  = THREE.MathUtils.smoothstep(rb, 0.47, 0.82);
    const shatterEase = 1.0 - Math.pow(1.0 - shatterT, 2.5);
    const rbEase = ringMorph;

    // 4 拍连续 Catmull-Rom 运镜 + 碎心瞬间微震动冲击（仅播放且经过 0.48-0.60 爆发点时触发！）
    let effYaw, effPitch, effDist, effRoll, effFov;
    if (inTransition) {
      const c6 = evalStage6Camera(rb);
      const impactEnv = (!realmAnim.manual) ? Math.exp(-Math.pow((rb - 0.52) / 0.055, 2.0)) : 0.0;
      const shakeYaw   = impactEnv * Math.sin(t * 78.0) * 0.022;
      const shakePitch = impactEnv * Math.cos(t * 64.0) * 0.018;
      const shakeRoll  = impactEnv * Math.sin(t * 52.0) * 0.026;

      effYaw   = c6.yaw   + s6Inspect.yawOff + shakeYaw;
      effPitch = c6.pitch + s6Inspect.pitchOff + shakePitch;
      effDist  = Math.max(2.6, c6.dist + s6Inspect.distOff);
      effRoll  = c6.roll  + shakeRoll;
      effFov   = c6.fov;
      s6Inspect.wasInTransition = true;
    } else {
      if (s6Inspect.wasInTransition) {
        const endPreset = CAM_PRESETS[rb >= 0.5 ? 'inner' : 'surface'].hero;
        orbit.yaw = orbit.targetYaw = endPreset.yaw;
        orbit.pitch = orbit.targetPitch = endPreset.pitch;
        orbit.dist = orbit.targetDist = endPreset.dist;
        orbit.roll = orbit.targetRoll = endPreset.roll;
        s6Inspect.yawOff = 0; s6Inspect.pitchOff = 0; s6Inspect.distOff = 0;
        s6Inspect.wasInTransition = false;
      }
      const pTargetX = (state.mouseParallax && !orbit.dragging && rb > 0.95) ? realmAnim.mouseX : 0;
      const pTargetY = (state.mouseParallax && !orbit.dragging && rb > 0.95) ? realmAnim.mouseY : 0;
      realmAnim.smoothMouseX += (pTargetX - realmAnim.smoothMouseX) * 0.06;
      realmAnim.smoothMouseY += (pTargetY - realmAnim.smoothMouseY) * 0.06;
      effYaw   = orbit.yaw   + realmAnim.smoothMouseX * 0.11;
      effPitch = orbit.pitch - realmAnim.smoothMouseY * 0.065;
      effDist  = orbit.dist;
      effRoll  = orbit.roll;
      effFov   = 36.0;
    }

    if (Math.abs(camera.fov - effFov) > 0.04) {
      camera.fov = effFov;
      camera.updateProjectionMatrix();
    }
    const cp = Math.cos(effPitch);
    camera.position.set(
      Math.sin(effYaw) * cp * effDist,
      Math.sin(effPitch) * effDist,
      Math.cos(effYaw) * cp * effDist
    );
    camera.lookAt(0, 0.02, 0);
    if (Math.abs(effRoll) > 1e-4) camera.rotation.z += effRoll;
    camera.updateMatrixWorld(true);

    // 同步全部全局 Uniforms
    envUniforms.uTime.value = simTime;
    envUniforms.uMode.value = envModeT;
    envUniforms.uMistSeaBoost.value = state.sancMistBoost * (0.28 + 0.72 * mistSeaT);
    envUniforms.uParallax.value.set(Math.sin(effYaw) * 0.055, Math.sin(effPitch) * 0.045);
    sharedUniforms.uTime.value = t;
    sharedUniforms.uMode.value = envModeT;
    cardSharedUniforms.uTime.value = simTime;
    cardSharedUniforms.uCardRealm.value = THREE.MathUtils.smoothstep(rb, 0.34, 0.66);
    glowRingUniforms.uRealmBlend.value = ringMorph;
    unifiedUniforms.uRealmBlend.value = mistSeaT;
    unifiedUniforms.uTime.value = simTime;
    s7Audio.syncRealmMix(rb);
    updateInnerClockTick(Date.now(), rb > 0.62 && state.showAxis);

    // 更新阶段 6 低多边形紫白结界膜
    const memIn  = THREE.MathUtils.smoothstep(rb, 0.14, 0.32);
    const memOut = 1.0 - THREE.MathUtils.smoothstep(rb, 0.46, 0.58);
    const memVis = memIn * memOut;
    stage6Uniforms.uMemAlpha.value = memVis * 0.96;
    stage6Uniforms.uMemPulse.value = Math.exp(-Math.pow((rb - 0.39) / 0.08, 2.0));
    riftMemMesh.visible = memVis > 0.005;
    if (riftMemMesh.visible) {
      riftMemMesh.rotation.set(
        THREE.MathUtils.lerp(THREE.MathUtils.degToRad(24), THREE.MathUtils.degToRad(12), THREE.MathUtils.smoothstep(rb, 0.15, 0.54)),
        simTime * 0.035,
        THREE.MathUtils.degToRad(-15)
      );
      riftMemMesh.scale.setScalar(1.0 + THREE.MathUtils.smoothstep(rb, 0.40, 0.58) * 0.45);
    }

    // 更新第 3 拍爆发冲击波环（0.47 -> 0.78，爆发瞬间极具冲击力且绝不闪白！）
    const shockT = THREE.MathUtils.smoothstep(rb, 0.47, 0.78);
    const shockOp = THREE.MathUtils.smoothstep(rb, 0.46, 0.51) * (1.0 - THREE.MathUtils.smoothstep(rb, 0.60, 0.78));
    stage6Uniforms.uShockT.value = shockT;
    stage6Uniforms.uShockOp.value = shockOp;
    shockRingMesh.visible = shockOp > 0.006;
    if (shockRingMesh.visible) shockRingMesh.lookAt(camera.position);

    // 更新阶段 6 第 3 拍 48 枚碎裂玻璃幕爆发（更迅猛的炸裂初速度！）
    const burstProgress = THREE.MathUtils.smoothstep(rb, 0.47, 0.84);
    const burstEnv = THREE.MathUtils.smoothstep(rb, 0.46, 0.53) * (1.0 - THREE.MathUtils.smoothstep(rb, 0.70, 0.84));
    stage6Uniforms.uBurstT.value = burstProgress;
    stage6Uniforms.uBurstOp.value = burstEnv;
    shatterPaneGroup.visible = burstEnv > 0.008;
    if (shatterPaneGroup.visible) {
      const bEase = 1.0 - Math.pow(1.0 - burstProgress, 2.75);
      for (let i = 0; i < shatterPanes.length; i++) {
        const sp = shatterPanes[i];
        sp.mesh.position.set(
          sp.startPos.x + sp.outDir.x * sp.distMul * bEase,
          sp.startPos.y + sp.outDir.y * sp.distMul * bEase,
          sp.startPos.z + sp.outDir.z * sp.distMul * bEase
        );
        sp.mesh.rotation.set(
          sp.baseRot.x + sp.rotVel.x * bEase,
          sp.baseRot.y + sp.rotVel.y * bEase,
          sp.baseRot.z + sp.rotVel.z * bEase
        );
        const scGrow = THREE.MathUtils.smoothstep(rb, 0.46, 0.54) * (1.0 - THREE.MathUtils.smoothstep(rb, 0.72, 0.84) * 0.35);
        sp.mesh.scale.copy(sp.baseScale).multiplyScalar(Math.max(0.01, scGrow));
      }
    }

    // 相机基向量用于第 2 拍（00:06.0）精准引导同源真 VI 卡极速倒置掠过镜头！
    camera.getWorldDirection(_s6CamFwd);
    _s6CamRight.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
    _s6CamUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
    const viFlyWeight = Math.exp(-Math.pow((rb - 0.39) / 0.082, 2.0));
    const viFlySweep  = THREE.MathUtils.clamp((rb - 0.29) / 0.20, 0, 1) * 2.0 - 1.0;

    // 2) 统一云雾精灵（同一组 24 团 3D 云雾：表世界沿 -20° 裂谷飘散 <-> 里世界汇拢沉降至底部 25% 纯白雾海！）
    for (let i = 0; i < mistPuffs.length; i++) {
      const sp = mistPuffs[i];
      const d = sp.userData;
      const sx = d.baseX + Math.sin(simTime * d.driftSpd + d.phase) * d.ampX;
      const sy = d.baseY + Math.cos(simTime * d.driftSpd * 0.78 + d.phase) * d.ampY;
      const sz = -1.6 + (i % 5) * 0.25;

      // 里世界底部 25% 体积纯白雾海锚位
      const u = i / 23;
      const ix = -5.6 + u * 11.2 + Math.sin(simTime * 0.10 + d.phase) * 0.32;
      const sideLift = Math.pow(Math.abs(u - 0.5) * 2.0, 1.5) * 0.42;
      const iy = -2.35 + sideLift + Math.cos(simTime * 0.08 + d.phase) * 0.08;
      const iz = -1.15 + (i % 6) * 0.38;

      sp.position.set(
        THREE.MathUtils.lerp(sx, ix, rbEase),
        THREE.MathUtils.lerp(sy, iy, rbEase),
        THREE.MathUtils.lerp(sz, iz, rbEase)
      );
      const surfCol = (i % 3 !== 0) ? palState.target.puffSurfA : palState.target.puffSurfB;
      const innerCol = (i % 3 === 0) ? palState.target.puffInA : 0xffffff;
      _s6TmpColorA.setHex(surfCol); _s6TmpColorB.setHex(innerCol);
      sp.material.color.copy(_s6TmpColorA).lerp(_s6TmpColorB, envModeT);
      const surfOp = Math.min(0.65, d.baseOp * state.washBoost * (0.82 + 0.18 * Math.sin(simTime * 0.45 + d.phase)));
      const innerOp = Math.min(0.88, (0.48 + (i % 4) * 0.08) * state.sancMistBoost * (0.88 + 0.12 * Math.sin(simTime * 0.35 + d.phase)));
      sp.material.opacity = THREE.MathUtils.lerp(surfOp, innerOp, rbEase);
    }

    // 3) 统一 6 层星环系统（同一个 4 层星盘 + 同一个 2 道粉紫流光环，仅丝滑改变视角倾角与比例！）
    // 3.1 同心 4 层星盘环：从表世界 -62° 俯视平盘平滑抬头转正至 0° 圣殿内法文罗盘！
    dialPlaneGroup.rotation.set(
      THREE.MathUtils.lerp(BASE_TILT_X, 0.0, rbEase),
      THREE.MathUtils.lerp(BASE_TILT_Y, 0.0, rbEase),
      THREE.MathUtils.lerp(BASE_TILT_Z, 0.0, rbEase)
    );
    dialPlaneGroup.position.z = THREE.MathUtils.lerp(0.0, -0.32, rbEase);
    for (let i = 0; i < dialRings.length; i++) {
      const dr = dialRings[i];
      dr.mesh.rotation.z = simTime * dr.speed;
      // 3.A 双界星环纯净切换：①(360°通用精密刻度环)两界留存；②(西洋拉丁环)、④(西洋罗马黄道环)、⑥(西洋外环)在进入里世界时平滑淡出，让位给中华三垣·二十八宿·十二星次·八卦环！
      const innerSc = i === 0 ? 0.90 : (i === 1 ? 0.88 : (i === 2 ? 0.64 : 0.84));
      const innerOp = i === 0 ? 0.66 : 0.0;
      dr.mesh.scale.setScalar(THREE.MathUtils.lerp(1.0, innerSc, rbEase));
      dr.mat.opacity = Math.min(1.0, THREE.MathUtils.lerp(dr.baseOpacity * state.astroBoost, innerOp * state.sancHaloBoost, rbEase));
      dr.mesh.visible = dr.mat.opacity > 0.008;
    }
    innerFrenchExtraMesh.rotation.z = -simTime * 0.009;
    dustLabelMesh.lookAt(camera.position);
    dustLabelMat.opacity = Math.min(1.0, 0.95 * state.astroBoost * (1.0 - THREE.MathUtils.smoothstep(rb, 0.05, 0.45)));
    dustLabelMesh.visible = dustLabelMat.opacity > 0.01;

    // 3.2 同一个双粉紫流光环（第 3 层 glowRing1 -> 抬头 0° 化为圣殿正圆霓虹主光环；第 5 层 glowRing2 -> 保持斜穿 3D 大法文环！）
    glowRingUniforms.uPhase1.value = (simTime * 0.042) % 1.0;
    glowRingUniforms.uPhase2.value = (-simTime * 0.028) % 1.0;

    // glowRing1 (表世界内粉紫环 -> 里世界圣殿正圆主光环)
    const g1Rx = THREE.MathUtils.lerp(glowRing1.baseTilt.x, 0.0, rbEase);
    const g1Ry = THREE.MathUtils.lerp(glowRing1.baseTilt.y + Math.sin(simTime * 0.12) * 0.035, 0.0, rbEase);
    const g1Rz = THREE.MathUtils.lerp(glowRing1.baseTilt.z, 0.0, rbEase);
    glowRing1.gMain.rotation.set(g1Rx, g1Ry, g1Rz);
    glowRing1.gMain.position.set(0, THREE.MathUtils.lerp(0.0, 0.04, rbEase), THREE.MathUtils.lerp(0.0, -0.08, rbEase));
    // 表世界保持原本椭圆比例 (1.0)，里世界平滑归一化为正圆 R ≈ 1.94 (2.14 * 0.906 = 1.94)
    const g1ScX = THREE.MathUtils.lerp(1.0, 0.906 / glowRing1Spec.sx, rbEase);
    const g1ScY = THREE.MathUtils.lerp(1.0, 0.906 / glowRing1Spec.sy, rbEase);
    glowRing1.gMain.scale.set(g1ScX, g1ScY, 1.0);
    glowRing1.gBloom.position.copy(glowRing1.gMain.position);
    glowRing1.gBloom.rotation.copy(glowRing1.gMain.rotation);
    glowRing1.gBloom.scale.copy(glowRing1.gMain.scale);
    haloTickMesh.rotation.z = -simTime * 0.004;

    // glowRing2 (表世界第 5 环 12 卡轨道 -> 里世界 3D 斜穿大法文椭圆环！)
    const g2Rx = THREE.MathUtils.lerp(glowRing2.baseTilt.x, THREE.MathUtils.degToRad(-54), rbEase);
    const g2Ry = THREE.MathUtils.lerp(glowRing2.baseTilt.y + Math.cos(simTime * 0.10) * 0.042, THREE.MathUtils.degToRad(19), rbEase);
    const g2Rz = THREE.MathUtils.lerp(glowRing2.baseTilt.z, THREE.MathUtils.degToRad(-25), rbEase);
    glowRing2.gMain.rotation.set(g2Rx, g2Ry, g2Rz);
    glowRing2.gMain.position.set(THREE.MathUtils.lerp(0.0, 0.05, rbEase), THREE.MathUtils.lerp(0.0, 0.06, rbEase), THREE.MathUtils.lerp(0.0, -0.10, rbEase));
    glowRing2.gMain.scale.setScalar(THREE.MathUtils.lerp(1.0, 0.93, rbEase));
    glowRing2.gBloom.position.copy(glowRing2.gMain.position);
    glowRing2.gBloom.rotation.copy(glowRing2.gMain.rotation);
    glowRing2.gBloom.scale.copy(glowRing2.gMain.scale);
    glowRing2.gMain.updateMatrixWorld(true);
    obliqueTextMesh.rotation.z = simTime * 0.011;

    // 4) 统一实体水晶心（100% 实心非空心！表世界完整 200 面 -> 里世界严格于绿区左颊剥离 ~14 枚实心 Voronoi 晶块 + 16 枚 C++17 厚实体尖角弯月晶屑！）
    const targetTilt = THREE.MathUtils.lerp(THREE.MathUtils.degToRad(-9.5), THREE.MathUtils.degToRad(5.0), rbEase);
    pivotFront.rotation.z += (targetTilt - pivotFront.rotation.z) * 0.12;
    if (state.breathe) {
      pivotFront.position.y = THREE.MathUtils.lerp(0.04, 0.02, rbEase) + Math.sin(t * 1.32) * 0.040;
      pivotFront.rotation.y = Math.sin(t * 0.48) * 0.095;
      pivotFront.rotation.x = Math.cos(t * 0.42) * 0.028;
    } else {
      pivotFront.position.y *= 0.88;
      pivotFront.rotation.y *= 0.88;
      pivotFront.rotation.x *= 0.88;
    }
    pivotFront.scale.setScalar(THREE.MathUtils.lerp(1.04, 1.00, rbEase));
    pivotBack.position.copy(pivotFront.position);
    pivotBack.rotation.copy(pivotFront.rotation);
    pivotBack.scale.copy(pivotFront.scale);
    pivotBloomOcc.position.copy(pivotFront.position);
    pivotBloomOcc.rotation.copy(pivotFront.rotation);
    pivotBloomOcc.scale.copy(pivotFront.scale);

    // 严丝合缝实体切换：shatterEase = 0 时为表世界完整心；> 0.002 时由实心核 + 实心 Voronoi 碎块在 0 偏移处无缝接棒慢慢剥离！
    const isShattering = shatterEase > 0.002;
    surfBackGroup.visible = !isShattering;
    surfFrontGroup.visible = !isShattering;
    surfOccGroup.visible = !isShattering;
    innerBackGroup.visible = isShattering;
    innerFrontGroup.visible = isShattering;
    innerHeartBloomOcc.visible = isShattering;

    sharedUniforms.uShatter.value = shatterEase;
    sharedUniforms.uDrift.value = state.driftAmp;

    if (isShattering) {
      const amp = state.driftAmp * shatterEase;
      const scMul = state.shardScale;
      for (let i = 0; i < chunkPairs.length; i++) {
        const { gBack, gFront, data } = chunkPairs[i];
        const bob = state.breathe ? Math.sin(t * data.speed + data.phase) * data.bobAmp * shatterEase : 0;
        const sway = state.breathe ? Math.cos(t * data.speed * 0.8 + data.phase) * data.swayAmp * shatterEase : 0;
        const d = data.driftDist * amp;
        const px = data.centroid.x + data.driftDir.x * d + sway;
        const py = data.centroid.y + data.driftDir.y * d + bob;
        const pz = data.centroid.z + data.driftDir.z * d;
        gFront.position.set(px, py, pz);
        gBack.position.set(px, py, pz);

        // 在 shatterEase=0 时严格保持 1.00 严丝合缝嵌合进水晶心，随后渐变为精致实心碎块！
        const targetSc = THREE.MathUtils.lerp(1.0, data.baseScale * scMul, shatterEase);
        gFront.scale.setScalar(Math.max(0.001, targetSc));
        gBack.scale.setScalar(Math.max(0.001, targetSc));
        gFront.visible = true;
        gBack.visible = true;

        const ang = (data.rotAngle * (0.45 + 0.55 * state.driftAmp) + (state.breathe ? Math.sin(t * data.speed * 0.55 + data.phase) * 0.08 : 0)) * shatterEase;
        gFront.quaternion.setFromAxisAngle(data.rotAxis, ang);
        gBack.quaternion.copy(gFront.quaternion);
      }
    }

    const showPlume = shatterEase > 0.01;
    heartPlumeGroup.visible = showPlume;
    if (showPlume) {
      const reachMul = state.driftAmp;
      const scMul = state.shardScale;
      for (let i = 0; i < heartPlumeFlakes.length; i++) {
        const fl = heartPlumeFlakes[i];
        const localT = THREE.MathUtils.clamp((shatterEase - fl.delay) / Math.max(0.15, 1.0 - fl.delay), 0, 1);
        const easeOut = 1.0 - Math.pow(1.0 - localT, 2.3);
        fl.group.visible = localT > 0.01;
        if (!fl.group.visible) continue;

        const bob = state.breathe ? Math.sin(t * 0.88 + fl.phase) * fl.bobAmp * easeOut : 0;
        const sway = state.breathe ? Math.cos(t * 0.72 + fl.phase) * (fl.bobAmp * 0.60) * easeOut : 0;
        const dScale = easeOut * reachMul;
        fl.group.position.set(
          fl.originPos.x + fl.driftVec.x * dScale + sway,
          fl.originPos.y + fl.driftVec.y * dScale + bob,
          fl.originPos.z + fl.driftVec.z * dScale
        );
        const sFactor = THREE.MathUtils.smoothstep(localT, 0.0, 0.34) * scMul;
        fl.group.scale.set(
          fl.baseScale.x * sFactor,
          fl.baseScale.y * sFactor,
          fl.baseScale.z * sFactor
        );
        const rt = state.breathe ? simTime : 0;
        fl.group.rotation.set(
          fl.baseRot.x + rt * fl.rotSpd.x + easeOut * 0.28,
          fl.baseRot.y + rt * fl.rotSpd.y + easeOut * 0.34,
          fl.baseRot.z + rt * fl.rotSpd.z
        );
      }
    }

    // 5) 统一 12 张 C++17 .glb 玻璃卡（表世界：中心锁第 5 环顺时针公转 <-> 里世界：平滑飞位至前后双层 3D 纵深拱形阵！）
    const orbitActiveMul = (hoveredCard ? 0.22 : 1.0) * (1.0 - rbEase * 0.96);
    const cwAngularSpeed = 0.058 * state.speedScale * state.cardOrbitScale * orbitActiveMul;
    cardOrbitAngle -= dt * cwAngularSpeed;

    const TOP_OFFSET_RAD = THREE.MathUtils.degToRad(105);
    for (let i = 0; i < allCardRecords.length; i++) {
      const rec = allCardRecords[i];
      const theta = rec.initRad + cardOrbitAngle;

      // A) 表世界第 5 环实时坐标与姿态
      _ring5Pos.set(
        Math.cos(theta) * glowRing2Spec.r * glowRing2Spec.sx,
        Math.sin(theta) * glowRing2Spec.r * glowRing2Spec.sy,
        0
      );
      if (anchorGroup.children[i]) anchorGroup.children[i].position.copy(_ring5Pos);
      _surfPos.copy(_ring5Pos).applyMatrix4(glowRing2.gMain.matrixWorld);

      const relAng = theta - TOP_OFFSET_RAD;
      const relTop = Math.cos(relAng);
      const relSide = -Math.sin(relAng);
      const surfDim = THREE.MathUtils.smoothstep(-relTop, 0.08, 0.62);
      const upperHeroWeight = Math.pow(Math.max(0, (relTop + 1.0) * 0.5), 1.65);

      const surfPitch = THREE.MathUtils.lerp(0.05, -0.82, surfDim);
      const surfYaw   = -relSide * 0.34 * (1.0 - surfDim * 0.45);
      const surfRoll  = -relSide * (0.44 + surfDim * 0.12) - 0.08 * (1.0 - Math.abs(relSide));
      const surfScale = THREE.MathUtils.lerp(0.50, 1.24, upperHeroWeight);

      // B) 悬停与聚焦状态
      const isFocused = (rec === hoveredCard || rec === selectedCard);
      const isSeasonalActive = !!(lastAstroSnap && lastAstroSnap.sovHex && rec.spec.cnBranch === lastAstroSnap.sovHex.branch);
      const targetFocus = isFocused ? 1.0 : (isSeasonalActive ? 0.16 : 0.0);
      rec.hoverAmt += (targetFocus - rec.hoverAmt) * 0.12;
      rec.pulse *= 0.90;
      if (isFocused && !rec.wasFocused) rec.sweepPos = -0.35;
      rec.wasFocused = isFocused;
      if (rec.hoverAmt > 0.01) {
        rec.sweepPos += dt * 1.45;
        if (rec.sweepPos > 1.85) rec.sweepPos = isFocused ? -0.55 : 1.85;
      } else {
        rec.sweepPos = -0.65;
      }
      const f = rec.hoverAmt;

      // C) 12 卡涡旋甩出 + 零 GC 堆分配（Beat 2 真 VI 极速贴脸掠过 -> Beat 3 切向涡旋展开落位三层环廊！）
      const breatheY = state.breathe ? Math.sin(t * (rec.innerTier === 'fg' ? 0.95 : 0.78) + rec.phase) * (rec.innerTier === 'fg' ? 0.032 : 0.020) : 0;
      const diveFlatten = Math.sin(THREE.MathUtils.clamp(rb / 0.46, 0, 1) * Math.PI);
      const burstSpin   = Math.sin(cardMorph * Math.PI);
      // 爆发期切向涡旋偏摆，赋予卡片强烈离心甩出张力（零直线死板平移！）
      const swirlAng = burstSpin * 0.34;
      const cs = Math.cos(swirlAng), sn = Math.sin(swirlAng);
      const rawX = THREE.MathUtils.lerp(_surfPos.x, rec.innerPos.x, cardMorph);
      const rawY = THREE.MathUtils.lerp(_surfPos.y, rec.innerPos.y, cardMorph);
      let baseX = rawX * cs - rawY * sn;
      let baseY = rawX * sn + rawY * cs + breatheY + burstSpin * 0.26;
      let baseZ = THREE.MathUtils.lerp(_surfPos.z, rec.innerPos.z, cardMorph) + burstSpin * 0.72;

      let bPitch = THREE.MathUtils.lerp(surfPitch - diveFlatten * 0.58, rec.innerRot.x, cardMorph);
      let bYaw   = THREE.MathUtils.lerp(surfYaw,                        rec.innerRot.y, cardMorph) + burstSpin * 0.28;
      let bRoll  = THREE.MathUtils.lerp(surfRoll,                       rec.innerRot.z, cardMorph) - burstSpin * 0.22;
      let baseSc = THREE.MathUtils.lerp(surfScale,                      rec.innerScale, cardMorph);
      let flyFocusBoost = 0.0;

      const flySlot = rec.spec.id === 'VI' ? 0 : (rec.spec.id === 'III' ? -1 : (rec.spec.id === 'XI' ? 1 : 99));
      if (flySlot !== 99 && viFlyWeight > 0.008) {
        const fw = viFlyWeight * viFlyWeight * (3.0 - 2.0 * viFlyWeight);
        const fwdDist = flySlot === 0 ? 2.05 : 2.50;
        const rightOff = (flySlot === 0 ? 0.62 : (flySlot === -1 ? -0.92 : 1.72)) - viFlySweep * 0.65;
        const upOff = (flySlot === 0 ? -0.08 : (flySlot === -1 ? -0.22 : 0.18)) - viFlySweep * 0.36;
        _s6FlyPos.copy(camera.position)
          .addScaledVector(_s6CamFwd, fwdDist)
          .addScaledVector(_s6CamRight, rightOff)
          .addScaledVector(_s6CamUp, upOff);

        baseX = THREE.MathUtils.lerp(baseX, _s6FlyPos.x, fw);
        baseY = THREE.MathUtils.lerp(baseY, _s6FlyPos.y, fw);
        baseZ = THREE.MathUtils.lerp(baseZ, _s6FlyPos.z, fw);
        baseSc = THREE.MathUtils.lerp(baseSc, flySlot === 0 ? 0.94 : 0.76, fw);
        flyFocusBoost = fw * (flySlot === 0 ? 0.88 : 0.48);

        rec.group.position.set(baseX, baseY, baseZ);
        _s6TmpEuler.set(bPitch, bYaw, bRoll);
        _s6CardQuat.setFromEuler(_s6TmpEuler);
        _s6TmpMat.lookAt(_s6FlyPos, camera.position, _s6CamUp);
        _s6FlyQuat.setFromRotationMatrix(_s6TmpMat);
        _s6TmpEuler.set(0.32 + viFlySweep * 0.22, flySlot * -0.34 - 0.20, Math.PI + flySlot * 0.14 - 0.14);
        _s6InvQuat.setFromEuler(_s6TmpEuler);
        _s6FlyQuat.multiply(_s6InvQuat);
        rec.group.quaternion.copy(_s6CardQuat).slerp(_s6FlyQuat, fw);
      } else {
        rec.group.position.set(
          baseX,
          baseY + f * 0.14 + rec.pulse * 0.04,
          baseZ + f * (0.26 + cardMorph * 0.12)
        );
        rec.group.rotation.set(
          bPitch * (1.0 - f * 0.65),
          bYaw   * (1.0 - f * 0.68),
          bRoll  * (1.0 - f * 0.62)
        );
      }

      rec.group.scale.setScalar(baseSc * (1.0 + f * 0.145 + rec.pulse * 0.035));

      /* 下弧两张卡曾按 ghost 透明度压到 0.33，看起来底色发暗、与其余卡不一致；统一到 0.9+ 只留轻微呼吸 */
      const lowerSurfAlpha = state.showGhosts ? Math.min(0.97, 0.92 + 0.04 * Math.sin(t * 0.85 + i)) : 0.0;
      const surfOp = THREE.MathUtils.lerp(1.0, lowerSurfAlpha, surfDim);
      const innerOp = rec.innerTier === 'fg' ? 0.98 : (rec.innerTier === 'mid' ? 0.88 : 0.85);
      const effOpacity = Math.max(THREE.MathUtils.lerp(surfOp, innerOp, Math.max(cardMorph, envModeT * 0.7)), flyFocusBoost);
      const effDim = THREE.MathUtils.lerp(surfDim, 0.0, Math.max(cardMorph, envModeT)) * (1.0 - Math.max(f, flyFocusBoost) * 0.88);

      rec.group.visible = effOpacity > 0.015;
      rec.hitMesh.visible = effOpacity > 0.20;

      rec.bevelMat.uniforms.uFocus.value = Math.max(f, flyFocusBoost);
      rec.bevelMat.uniforms.uSweep.value = rec.sweepPos;
      rec.bevelMat.uniforms.uDimFactor.value = effDim;
      rec.bevelMat.uniforms.uOpacity.value = Math.min(1.0, effOpacity * (1.0 + f * 0.35));

      rec.frontMat.uniforms.uFocus.value = Math.max(f, flyFocusBoost);
      rec.frontMat.uniforms.uSweep.value = rec.sweepPos;
      rec.frontMat.uniforms.uDimFactor.value = effDim;
      rec.frontMat.uniforms.uOpacity.value = Math.min(1.0, effOpacity * (1.0 + f * 0.35));

      rec.backMat.uniforms.uFocus.value = f;
      rec.backMat.uniforms.uSweep.value = rec.sweepPos;
      rec.backMat.uniforms.uDimFactor.value = effDim;
      rec.backMat.uniforms.uOpacity.value = Math.min(1.0, effOpacity * 0.90);

      // 动态按距相机远近排序 renderOrder，确保表/里 360° 透明叠压零穿帮
      const camDistSq = rec.group.position.distanceToSquared(camera.position);
      const ro = Math.round(1000 - Math.sqrt(camDistSq) * 20) + (f > 0.15 ? 45 : 0);
      rec.group.traverse((child) => { if (child.isMesh) child.renderOrder = ro; });
    }

    // 6) 76 枚 C++17 透明水晶碎镜 .glb（在第 3 拍玻璃幕爆发后自然接管，沉稳过渡至凝滞悬停！）
    const showShardsNow = state.showShards && rb > 0.52;
    farShardsGroup.visible = showShardsNow;
    frontShardsGroup.visible = showShardsNow;
    if (showShardsNow) {
      const shardBurst = (1.0 - THREE.MathUtils.smoothstep(rb, 0.52, 0.96)) * 1.45;
      for (let i = 0; i < sanctuaryShards.length; i++) {
        const sh = sanctuaryShards[i];
        const bob = state.breathe ? Math.sin(t * sh.driftSpd + sh.phase) * sh.bobAmp : 0;
        const sway = state.breathe ? Math.cos(t * sh.driftSpd * 0.7 + sh.phase) * (sh.bobAmp * 0.55) : 0;
        sh.group.position.set(
          sh.basePos.x + sway + sh.outVec.x * shardBurst,
          sh.basePos.y + bob  + sh.outVec.y * shardBurst,
          sh.basePos.z + sh.outVec.z * shardBurst
        );
        if (state.breathe) {
          sh.group.rotation.set(
            sh.baseRot.x + Math.sin(simTime * 0.35 + sh.phase) * 0.045,
            sh.baseRot.y + simTime * sh.rotSpd,
            sh.baseRot.z + Math.cos(simTime * 0.28 + sh.phase) * 0.035
          );
        }
      }
    }

    // ===== Pass 0: 统一底景（同源云雾/深空 + 24 团 3D 雾 + 远景碎镜 + 同源星盘 + 水晶背面 -> rtBg） =====
    renderer.setRenderTarget(rtBg);
    renderer.autoClear = false;
    renderer.clear();
    renderer.render(envBgScene, envBgCam);
    renderer.render(mistGhostScene, camera);
    if (showShardsNow) renderer.render(innerShardBackScene, camera);
    renderer.render(dialRingScene, camera);
    renderer.clearDepth();
    if (state.showHeart) renderer.render(heartBackScene, camera);

    // ===== Pass 1: 统一主画面（所有表/里资产共处同一 3D 空间，流畅零断层！） =====
    renderer.setRenderTarget(rtScene);
    renderer.clear();
    renderer.render(envBgScene, envBgCam);
    renderer.render(mistGhostScene, camera);
    if (showShardsNow) renderer.render(innerShardBackScene, camera);
    renderer.clearDepth();
    if (state.showHeart) {
      renderer.render(heartBackScene, camera);
      renderer.render(heartFrontScene, camera);
    }
    renderer.render(dialRingScene, camera);
    if (riftMemMesh.visible) renderer.render(stage6MembraneScene, camera);
    if (state.showCards) renderer.render(cardScene, camera);
    renderer.render(glowRingScene, camera);
    if (shatterPaneGroup.visible || shockRingMesh.visible) renderer.render(stage6BurstScene, camera);
    if (showShardsNow) renderer.render(innerShardFrontScene, camera);

    // ===== Pass 2: 统一 Selective Bloom（仅同源双光环 + 水晶深度遮挡，表界宣纸与里界白雾海均 100% 锐利零雾化！） =====
    renderer.autoClear = true;
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(rtBloomSrc);
    renderer.clear();
    renderer.render(bloomScene, camera);
    blurMat.uniforms.tDiffuse.value = rtBloomSrc.texture;

    blurMat.uniforms.uDir.value.set(1, 0);
    postQuad.material = blurMat;
    renderer.setRenderTarget(rtBlurB);
    renderer.render(postScene, postCam);

    blurMat.uniforms.tDiffuse.value = rtBlurB.texture;
    blurMat.uniforms.uDir.value.set(0, 1);
    postQuad.material = blurMat;
    renderer.setRenderTarget(rtBlurA);
    renderer.render(postScene, postCam);

    blurMat.uniforms.tDiffuse.value = rtBlurA.texture;
    blurMat.uniforms.uDir.value.set(1.65, 0);
    renderer.setRenderTarget(rtBlurB);
    renderer.render(postScene, postCam);

    blurMat.uniforms.tDiffuse.value = rtBlurB.texture;
    blurMat.uniforms.uDir.value.set(0, 1.65);
    postQuad.material = blurMat;
    renderer.setRenderTarget(rtBlurA);
    renderer.render(postScene, postCam);

    compMat.uniforms.tBloom.value = rtBlurA.texture;
    // 速度联动径向动态模糊（爆发拉远峰值 0.62 + 穿膜掠卡 0.24，静帧严格为 0，零闪白！）
    const pullbackBlur = Math.exp(-Math.pow((rb - 0.58) / 0.10, 2.0)) * 0.62;
    const flybyBlur    = Math.exp(-Math.pow((rb - 0.39) / 0.07, 2.0)) * 0.24;
    compMat.uniforms.uRadialBlur.value = (s6Inspect.radialBlurOn && inTransition) ? Math.min(0.75, pullbackBlur + flybyBlur) : 0.0;
    compMat.uniforms.uBloomStrength.value = THREE.MathUtils.lerp(
      state.bloomStrength * 1.15 * state.glowBoost,
      state.bloomStrength * 1.25 * state.sancHaloBoost,
      rbEase
    ) + stage6Uniforms.uMemPulse.value * 0.16 + stage6Uniforms.uShockOp.value * 0.22;
    postQuad.material = compMat;
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);

    if (!firstFrame) {
      firstFrame = true;
      if (loaderApi) loaderApi.complete(false);
      else if (loader) loader.classList.add('hidden');
    }
  }

  if (window.__SNC_WANT_PAUSED) {
    enginePaused = true;
    if (loaderApi) loaderApi.complete(true);
    else if (loader) loader.classList.add('hidden');
  } else {
    if (loaderApi) loaderApi.setProgress(88);
    ensureAnimLoop();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  if (window.THREE) {
    bootStage2v3().catch((err) => {
      console.error('[Stage8 Boot Error]', err);
      const el = document.getElementById('loader-status');
      if (el) el.textContent = '加载本地 .glb 模型失败：请双击「启动双旗舰首页.bat」通过本地 HTTP 服务打开，避免 file:// 跨域拦截。(' + err.message + ')';
    });
  }
});
