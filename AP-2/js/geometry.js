/**
 * 文件：js/geometry.js
 *
 * 这个文件只在 CPU 上生成网格，不调用 WebGL，也不读鼠标。
 * 球体、土星环、轨道线、地轴、小行星和星空都从这里出去。
 * scene.js 决定“哪个网格放到哪一级矩阵下”，main.js 再把数组送进 VBO。
 *
 * 球体是单位球：半径 1，球心在原点。真正的行星大小靠模型矩阵里的 scale。
 * 这样同一份顶点可以画太阳、地球和月球。
 */

function alloc(count) {
  return {
    positions: new Float32Array(count * 3),
    normals: new Float32Array(count * 3),
    uvs: new Float32Array(count * 2),
    colors: new Float32Array(count * 3),
  };
}

function paint(colors, index, r, g, b) {
  colors[index * 3] = r;
  colors[index * 3 + 1] = g;
  colors[index * 3 + 2] = b;
}

/**
 * 单位球。
 * stacks 是纬度分段，slices 是经度分段。
 * i = 0 在北极（+Y），i = stacks 在南极（-Y）。
 * 纹理 v：北极是 1，南极是 0，和“画布上方是北极 + UNPACK_FLIP_Y”对得上。
 * 经度缝上多放一列顶点，u 从 0 到 1，避免纹理在背面被拉成一条斜线。
 */
export function sphereMesh(stacks = 40, slices = 48) {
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
      mesh.positions[n * 3] = x;
      mesh.positions[n * 3 + 1] = y;
      mesh.positions[n * 3 + 2] = z;
      // 单位球上，坐标本身就是法线。
      mesh.normals[n * 3] = x;
      mesh.normals[n * 3 + 1] = y;
      mesh.normals[n * 3 + 2] = z;
      mesh.uvs[n * 2] = u;
      mesh.uvs[n * 2 + 1] = 1 - v;
      paint(mesh.colors, n, 1, 1, 1);
      n += 1;
    }
  }

  const indices = new Uint16Array(stacks * slices * 6);
  let k = 0;
  for (let i = 0; i < stacks; i += 1) {
    for (let j = 0; j < slices; j += 1) {
      const a = i * cols + j;
      const b = a + cols;
      // 从球外看是逆时针，背面剔除才会留下外表面。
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

/**
 * 放在 xz 平面上的圆环，法线朝 +Y。
 * 内半径和外半径直接写进顶点，模型矩阵只负责放到行星的赤道上，不再缩放。
 * uv 的 v 从内圈 0 到外圈 1，环的纹理靠这个方向画出同心环带。
 */
export function ringMesh(inner, outer, segments = 96) {
  const cols = segments + 1;
  const mesh = alloc(cols * 2);
  for (let j = 0; j <= segments; j += 1) {
    const u = j / segments;
    const theta = u * Math.PI * 2;
    const x = Math.cos(theta);
    const z = Math.sin(theta);
    for (let row = 0; row < 2; row += 1) {
      const radius = row === 0 ? inner : outer;
      const index = row * cols + j;
      mesh.positions[index * 3] = x * radius;
      mesh.positions[index * 3 + 1] = 0;
      mesh.positions[index * 3 + 2] = z * radius;
      mesh.normals[index * 3 + 1] = 1;
      mesh.uvs[index * 2] = u;
      mesh.uvs[index * 2 + 1] = row;
      paint(mesh.colors, index, 1, 1, 1);
    }
  }
  const indices = new Uint16Array(segments * 6);
  let k = 0;
  for (let j = 0; j < segments; j += 1) {
    const inner0 = j;
    const outer0 = cols + j;
    const inner1 = j + 1;
    const outer1 = cols + j + 1;
    indices[k++] = inner0;
    indices[k++] = outer0;
    indices[k++] = inner1;
    indices[k++] = inner1;
    indices[k++] = outer0;
    indices[k++] = outer1;
  }
  return { ...mesh, indices, mode: "triangles" };
}

/** 半径为 1 的圆，躺在 xz 平面。模型矩阵再用 scale 放到每颗行星的轨道半径上。 */
export function orbitMesh(segments = 160) {
  const mesh = alloc(segments);
  for (let i = 0; i < segments; i += 1) {
    const theta = (i / segments) * Math.PI * 2;
    mesh.positions[i * 3] = Math.cos(theta);
    mesh.positions[i * 3 + 2] = Math.sin(theta);
    mesh.normals[i * 3 + 1] = 1;
    paint(mesh.colors, i, 0.62, 0.7, 0.78);
  }
  return { ...mesh, mode: "line-loop" };
}

/** 沿局部 Y 轴的一段线。地球半径是 1 时，两端伸出球面，用来看 23.5° 的倾角。 */
export function axisMesh() {
  const mesh = alloc(2);
  mesh.positions[1] = -1.85;
  mesh.positions[4] = 1.85;
  paint(mesh.colors, 0, 0.96, 0.32, 0.26);
  paint(mesh.colors, 1, 0.96, 0.32, 0.26);
  mesh.normals[2] = 1;
  mesh.normals[5] = 1;
  return { ...mesh, mode: "lines" };
}

function rand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * 小行星带：很多小八面体合成一份网格，避免每颗石头一次 draw call。
 * 位置在火星和木星之间的环上，y 只抖动一点点，所以看起来是一条扁带。
 */
export function asteroidMesh(count = 180) {
  const random = rand(7);
  const faces = [
    [0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0],
    [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5],
  ];
  const corners = [
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
  ];
  const mesh = alloc(count * faces.length * 3);
  let cursor = 0;
  for (let n = 0; n < count; n += 1) {
    const theta = random() * Math.PI * 2;
    const radius = 6.55 + random() * 0.85;
    const cx = Math.cos(theta) * radius;
    const cz = Math.sin(theta) * radius;
    const cy = (random() - 0.5) * 0.28;
    const size = 0.012 + random() * 0.018;
    const shade = 0.45 + random() * 0.35;
    const tint = 0.75 + random() * 0.2;
    for (const face of faces) {
      const tri = face.map((index) => {
        const c = corners[index];
        return [cx + c[0] * size, cy + c[1] * size, cz + c[2] * size];
      });
      const ab = [tri[1][0] - tri[0][0], tri[1][1] - tri[0][1], tri[1][2] - tri[0][2]];
      const ac = [tri[2][0] - tri[0][0], tri[2][1] - tri[0][1], tri[2][2] - tri[0][2]];
      let normal = [
        ab[1] * ac[2] - ab[2] * ac[1],
        ab[2] * ac[0] - ab[0] * ac[2],
        ab[0] * ac[1] - ab[1] * ac[0],
      ];
      const len = Math.hypot(normal[0], normal[1], normal[2]) || 1;
      normal = normal.map((v) => v / len);
      for (const point of tri) {
        mesh.positions[cursor * 3] = point[0];
        mesh.positions[cursor * 3 + 1] = point[1];
        mesh.positions[cursor * 3 + 2] = point[2];
        mesh.normals[cursor * 3] = normal[0];
        mesh.normals[cursor * 3 + 1] = normal[1];
        mesh.normals[cursor * 3 + 2] = normal[2];
        paint(mesh.colors, cursor, shade * tint, shade * 0.92, shade * 0.8);
        cursor += 1;
      }
    }
  }
  return { ...mesh, mode: "triangles" };
}

/** 远处的星点。半径固定，相机在球里面转，星星就不会跟着行星跑。 */
export function starMesh(count = 600, radius = 46) {
  const random = rand(3);
  const mesh = alloc(count);
  for (let i = 0; i < count; i += 1) {
    const z = random() * 2 - 1;
    const phi = random() * Math.PI * 2;
    const ring = Math.sqrt(Math.max(0, 1 - z * z));
    mesh.positions[i * 3] = ring * Math.cos(phi) * radius;
    mesh.positions[i * 3 + 1] = z * radius;
    mesh.positions[i * 3 + 2] = ring * Math.sin(phi) * radius;
    const g = 0.75 + random() * 0.25;
    paint(mesh.colors, i, g, g, 0.85 + random() * 0.15);
  }
  return { ...mesh, mode: "points" };
}
