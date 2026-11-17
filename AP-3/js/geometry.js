/**
 * 文件：js/geometry.js
 *
 * 只在 CPU 上生成网格：位置、法线、切线、UV、索引。
 * 不碰 WebGL。main.js 负责把这些数组上传成 VBO。
 *
 * 切线是给法线贴图用的。片元着色器里用 TBN 把切线空间法线
 * 转成世界空间，再和光照方向做点积。
 */

function alloc(count) {
  return {
    positions: new Float32Array(count * 3),
    normals: new Float32Array(count * 3),
    tangents: new Float32Array(count * 3),
    uvs: new Float32Array(count * 2),
  };
}

function writeVertex(mesh, index, p, n, t, uv) {
  mesh.positions[index * 3] = p[0];
  mesh.positions[index * 3 + 1] = p[1];
  mesh.positions[index * 3 + 2] = p[2];
  mesh.normals[index * 3] = n[0];
  mesh.normals[index * 3 + 1] = n[1];
  mesh.normals[index * 3 + 2] = n[2];
  mesh.tangents[index * 3] = t[0];
  mesh.tangents[index * 3 + 1] = t[1];
  mesh.tangents[index * 3 + 2] = t[2];
  mesh.uvs[index * 2] = uv[0];
  mesh.uvs[index * 2 + 1] = uv[1];
}

/** 单位立方体，中心在原点。每个面单独给 UV，方便画箱子贴图。 */
export function boxMesh() {
  const faces = [
    { n: [0, 0, 1], t: [1, 0, 0], verts: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
    { n: [0, 0, -1], t: [-1, 0, 0], verts: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
    { n: [0, 1, 0], t: [1, 0, 0], verts: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
    { n: [0, -1, 0], t: [1, 0, 0], verts: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]] },
    { n: [1, 0, 0], t: [0, 0, -1], verts: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]] },
    { n: [-1, 0, 0], t: [0, 0, 1], verts: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
  ];
  const mesh = alloc(24);
  const indices = new Uint16Array(36);
  let v = 0;
  let k = 0;
  for (const face of faces) {
    const base = v;
    const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (let i = 0; i < 4; i += 1) {
      writeVertex(mesh, v, face.verts[i], face.n, face.t, uvs[i]);
      v += 1;
    }
    indices[k++] = base;
    indices[k++] = base + 1;
    indices[k++] = base + 2;
    indices[k++] = base;
    indices[k++] = base + 2;
    indices[k++] = base + 3;
  }
  return { ...mesh, indices, mode: "triangles" };
}

/** xz 平面上的矩形，法线朝 +Y。uvRepeat 控制纹理平铺次数。 */
export function planeMesh(width = 1, depth = 1, uvRepeat = 4) {
  const hw = width / 2;
  const hd = depth / 2;
  const mesh = alloc(4);
  writeVertex(mesh, 0, [-hw, 0, -hd], [0, 1, 0], [1, 0, 0], [0, 0]);
  writeVertex(mesh, 1, [hw, 0, -hd], [0, 1, 0], [1, 0, 0], [uvRepeat, 0]);
  writeVertex(mesh, 2, [hw, 0, hd], [0, 1, 0], [1, 0, 0], [uvRepeat, uvRepeat]);
  writeVertex(mesh, 3, [-hw, 0, hd], [0, 1, 0], [1, 0, 0], [0, uvRepeat]);
  return {
    ...mesh,
    indices: new Uint16Array([0, 2, 1, 0, 3, 2]),
    mode: "triangles",
  };
}

/** 竖墙：宽 × 高，法线朝 +Z。 */
export function wallMesh(width = 1, height = 1, uvRepeat = [2, 1]) {
  const hw = width / 2;
  const mesh = alloc(4);
  writeVertex(mesh, 0, [-hw, 0, 0], [0, 0, 1], [1, 0, 0], [0, 0]);
  writeVertex(mesh, 1, [hw, 0, 0], [0, 0, 1], [1, 0, 0], [uvRepeat[0], 0]);
  writeVertex(mesh, 2, [hw, height, 0], [0, 0, 1], [1, 0, 0], [uvRepeat[0], uvRepeat[1]]);
  writeVertex(mesh, 3, [-hw, height, 0], [0, 0, 1], [1, 0, 0], [0, uvRepeat[1]]);
  return {
    ...mesh,
    indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
    mode: "triangles",
  };
}

/** 单位球。切线沿经线方向，给法线贴图用。 */
export function sphereMesh(stacks = 36, slices = 48) {
  const rows = stacks + 1;
  const cols = slices + 1;
  const mesh = alloc(rows * cols);
  let n = 0;
  for (let i = 0; i <= stacks; i += 1) {
    const v = i / stacks;
    const phi = v * Math.PI;
    const y = Math.cos(phi);
    const ring = Math.sin(phi);
    for (let j = 0; j <= slices; j += 1) {
      const u = j / slices;
      const theta = u * Math.PI * 2;
      const x = ring * Math.cos(theta);
      const z = ring * Math.sin(theta);
      // 切线是经度方向的偏导，已归一化。
      const tx = -Math.sin(theta);
      const tz = Math.cos(theta);
      writeVertex(mesh, n, [x, y, z], [x, y, z], [tx, 0, tz], [u, 1 - v]);
      n += 1;
    }
  }
  const indices = new Uint16Array(stacks * slices * 6);
  let k = 0;
  for (let i = 0; i < stacks; i += 1) {
    for (let j = 0; j < slices; j += 1) {
      const a = i * cols + j;
      const b = a + cols;
      indices[k++] = a;
      indices[k++] = a + 1;
      indices[k++] = b;
      indices[k++] = a + 1;
      indices[k++] = b + 1;
      indices[k++] = b;
    }
  }
  return { ...mesh, indices, mode: "triangles" };
}

/** 竖直圆柱，底面中心在原点，高度 1，半径 1。 */
export function cylinderMesh(segments = 36) {
  const side = (segments + 1) * 2;
  const caps = (segments + 1) * 2;
  const mesh = alloc(side + caps);
  const indices = [];
  let v = 0;
  for (let i = 0; i <= segments; i += 1) {
    const u = i / segments;
    const theta = u * Math.PI * 2;
    const x = Math.cos(theta);
    const z = Math.sin(theta);
    const tangent = [-Math.sin(theta), 0, Math.cos(theta)];
    writeVertex(mesh, v++, [x, 0, z], [x, 0, z], tangent, [u, 0]);
    writeVertex(mesh, v++, [x, 1, z], [x, 0, z], tangent, [u, 1]);
  }
  for (let i = 0; i < segments; i += 1) {
    const a = i * 2;
    indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const bottomCenter = v;
  writeVertex(mesh, v++, [0, 0, 0], [0, -1, 0], [1, 0, 0], [0.5, 0.5]);
  const topCenter = v;
  writeVertex(mesh, v++, [0, 1, 0], [0, 1, 0], [1, 0, 0], [0.5, 0.5]);
  for (let i = 0; i <= segments; i += 1) {
    const u = i / segments;
    const theta = u * Math.PI * 2;
    const x = Math.cos(theta);
    const z = Math.sin(theta);
    writeVertex(mesh, v++, [x, 0, z], [0, -1, 0], [1, 0, 0], [0.5 + x * 0.5, 0.5 + z * 0.5]);
    writeVertex(mesh, v++, [x, 1, z], [0, 1, 0], [1, 0, 0], [0.5 + x * 0.5, 0.5 + z * 0.5]);
  }
  const rim = topCenter + 1;
  for (let i = 0; i < segments; i += 1) {
    indices.push(bottomCenter, rim + (i + 1) * 2, rim + i * 2);
    indices.push(topCenter, rim + i * 2 + 1, rim + (i + 1) * 2 + 1);
  }
  return { ...mesh, indices: Uint16Array.from(indices), mode: "triangles" };
}

/** 圆环。主半径 R，管半径 r。 */
export function torusMesh(R = 0.7, r = 0.28, segments = 40, tubes = 24) {
  const cols = segments + 1;
  const rows = tubes + 1;
  const mesh = alloc(cols * rows);
  let n = 0;
  for (let i = 0; i <= tubes; i += 1) {
    const v = i / tubes;
    const phi = v * Math.PI * 2;
    const cosPhi = Math.cos(phi);
    const sinPhi = Math.sin(phi);
    for (let j = 0; j <= segments; j += 1) {
      const u = j / segments;
      const theta = u * Math.PI * 2;
      const cosTheta = Math.cos(theta);
      const sinTheta = Math.sin(theta);
      const x = (R + r * cosPhi) * cosTheta;
      const y = r * sinPhi;
      const z = (R + r * cosPhi) * sinTheta;
      const nx = cosPhi * cosTheta;
      const ny = sinPhi;
      const nz = cosPhi * sinTheta;
      const tx = -sinTheta;
      const tz = cosTheta;
      writeVertex(mesh, n, [x, y, z], [nx, ny, nz], [tx, 0, tz], [u, v]);
      n += 1;
    }
  }
  const indices = new Uint16Array(tubes * segments * 6);
  let k = 0;
  for (let i = 0; i < tubes; i += 1) {
    for (let j = 0; j < segments; j += 1) {
      const a = i * cols + j;
      const b = a + cols;
      indices[k++] = a;
      indices[k++] = a + 1;
      indices[k++] = b;
      indices[k++] = a + 1;
      indices[k++] = b + 1;
      indices[k++] = b;
    }
  }
  return { ...mesh, indices, mode: "triangles" };
}

/** 简单圆锥，底面在 y=0，顶点在 y=1。 */
export function coneMesh(segments = 36) {
  // 顶点 + 底心 + 侧面一圈 + 底面一圈（含缝合重复点）。
  const mesh = alloc(2 + (segments + 1) * 2);
  const indices = [];
  let v = 0;
  const tip = v;
  writeVertex(mesh, v++, [0, 1, 0], [0, 1, 0], [1, 0, 0], [0.5, 1]);
  const baseCenter = v;
  writeVertex(mesh, v++, [0, 0, 0], [0, -1, 0], [1, 0, 0], [0.5, 0.5]);
  const sideStart = v;
  for (let i = 0; i <= segments; i += 1) {
    const u = i / segments;
    const theta = u * Math.PI * 2;
    const x = Math.cos(theta);
    const z = Math.sin(theta);
    writeVertex(
      mesh,
      v++,
      [x, 0, z],
      [x / Math.SQRT2, 1 / Math.SQRT2, z / Math.SQRT2],
      [-Math.sin(theta), 0, Math.cos(theta)],
      [u, 0],
    );
  }
  for (let i = 0; i < segments; i += 1) {
    indices.push(tip, sideStart + i, sideStart + i + 1);
  }
  const bottomStart = v;
  for (let i = 0; i <= segments; i += 1) {
    const theta = (i / segments) * Math.PI * 2;
    const x = Math.cos(theta);
    const z = Math.sin(theta);
    writeVertex(mesh, v++, [x, 0, z], [0, -1, 0], [1, 0, 0], [0.5 + x * 0.5, 0.5 + z * 0.5]);
  }
  for (let i = 0; i < segments; i += 1) {
    indices.push(baseCenter, bottomStart + i + 1, bottomStart + i);
  }
  return { ...mesh, indices: Uint16Array.from(indices), mode: "triangles" };
}
