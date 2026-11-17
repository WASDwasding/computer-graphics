/**
 * 文件：js/textures.js
 *
 * 用 2D canvas 程序化生成位图和立方体贴图六个面。
 * main.js 再用 gl.texImage2D / texImage2D 到 TEXTURE_CUBE_MAP 上传。
 *
 * 木箱图是“普通纹理”的示例：每个面是一张展开图，
 * 顶点带着 UV，片元着色器用 texture(uAlbedo, vUV) 采样。
 */

function canvas2d(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext("2d") };
}

function hash(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function noise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, y) {
  return noise(x, y) * 0.5 + noise(x * 2, y * 2) * 0.3 + noise(x * 4, y * 4) * 0.2;
}

function fillNoise(ctx, width, height, colorFn) {
  const image = ctx.createImageData(width, height);
  const data = image.data;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const c = colorFn(x, y);
      data[i] = c[0];
      data[i + 1] = c[1];
      data[i + 2] = c[2];
      data[i + 3] = c[3] ?? 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

function makeWood() {
  const { canvas, ctx } = canvas2d(512, 512);
  fillNoise(ctx, 512, 512, (x, y) => {
    const grain = fbm(x * 0.04, y * 0.01);
    const ring = Math.sin((x + grain * 18) * 0.08) * 0.5 + 0.5;
    const r = 118 + ring * 70 + grain * 20;
    const g = 74 + ring * 40 + grain * 12;
    const b = 38 + ring * 18;
    return [r, g, b];
  });
  ctx.strokeStyle = "rgba(60, 30, 12, 0.55)";
  ctx.lineWidth = 18;
  ctx.strokeRect(10, 10, 492, 492);
  ctx.lineWidth = 4;
  ctx.strokeRect(40, 40, 432, 432);
  ctx.fillStyle = "rgba(255, 230, 180, 0.18)";
  ctx.fillRect(70, 70, 120, 40);
  return canvas;
}

function makeStone() {
  const { canvas, ctx } = canvas2d(512, 512);
  fillNoise(ctx, 512, 512, (x, y) => {
    const n = fbm(x * 0.05, y * 0.05);
    const shade = 120 + n * 90;
    return [shade * 0.92, shade * 0.9, shade * 0.86];
  });
  return canvas;
}

function makeBrick() {
  const { canvas, ctx } = canvas2d(512, 512);
  ctx.fillStyle = "#6d6258";
  ctx.fillRect(0, 0, 512, 512);
  const brickW = 64;
  const brickH = 28;
  for (let row = 0; row < 20; row += 1) {
    const offset = (row % 2) * (brickW / 2);
    for (let col = -1; col < 10; col += 1) {
      const x = col * brickW + offset;
      const y = row * brickH;
      const n = hash(col + 3, row + 7);
      ctx.fillStyle = `rgb(${140 + n * 40}, ${70 + n * 20}, ${55 + n * 15})`;
      ctx.fillRect(x + 2, y + 2, brickW - 4, brickH - 4);
    }
  }
  return canvas;
}

/**
 * 法线贴图：RGB 存切线空间法线。
 * 平坦处是 (0.5, 0.5, 1)，对应法线 (0, 0, 1)。
 * 砖缝处把法线往侧面推，凹凸感就来了。
 */
function makeBrickNormal() {
  const { canvas, ctx } = canvas2d(512, 512);
  const image = ctx.createImageData(512, 512);
  const data = image.data;
  const brickW = 64;
  const brickH = 28;
  for (let y = 0; y < 512; y += 1) {
    for (let x = 0; x < 512; x += 1) {
      const row = Math.floor(y / brickH);
      const offset = (row % 2) * (brickW / 2);
      const lx = ((x - offset) % brickW + brickW) % brickW;
      const ly = y % brickH;
      let nx = 0;
      let ny = 0;
      if (lx < 3) nx = -1;
      else if (lx > brickW - 4) nx = 1;
      if (ly < 3) ny = -1;
      else if (ly > brickH - 4) ny = 1;
      const len = Math.hypot(nx, ny, 1) || 1;
      const i = (y * 512 + x) * 4;
      data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

function makeFloorNormal() {
  const { canvas, ctx } = canvas2d(512, 512);
  fillNoise(ctx, 512, 512, (x, y) => {
    const dx = fbm(x * 0.08 + 1.3, y * 0.08) - fbm(x * 0.08 - 1.3, y * 0.08);
    const dy = fbm(x * 0.08, y * 0.08 + 1.3) - fbm(x * 0.08, y * 0.08 - 1.3);
    const nx = dx * 1.8;
    const ny = dy * 1.8;
    const len = Math.hypot(nx, ny, 1) || 1;
    return [
      ((nx / len) * 0.5 + 0.5) * 255,
      ((ny / len) * 0.5 + 0.5) * 255,
      ((1 / len) * 0.5 + 0.5) * 255,
    ];
  });
  return canvas;
}

function makeMetal() {
  const { canvas, ctx } = canvas2d(256, 256);
  fillNoise(ctx, 256, 256, (x, y) => {
    const n = fbm(x * 0.08, y * 0.08);
    const shade = 150 + n * 70;
    return [shade, shade * 0.98, shade * 0.95];
  });
  return canvas;
}

function makeChecker() {
  const { canvas, ctx } = canvas2d(256, 256);
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      ctx.fillStyle = (x + y) % 2 === 0 ? "#d8c7a2" : "#8a6b3e";
      ctx.fillRect(x * 32, y * 32, 32, 32);
    }
  }
  return canvas;
}

/**
 * 立方体贴图六个面。方向约定与 WebGL TEXTURE_CUBE_MAP_* 一致。
 * 天空、地面、远山用渐变和色块画，反射球会采到这些颜色。
 */
function makeCubeFace(face) {
  const { canvas, ctx } = canvas2d(256, 256);
  const grads = {
    px: ["#6ea8d8", "#cfe7f8"],
    nx: ["#5b91c4", "#bcd8ef"],
    py: ["#9ec8ef", "#e8f4ff"],
    ny: ["#6b7a4a", "#3f4a2c"],
    pz: ["#78b0dc", "#d5ebf8"],
    nz: ["#4f84b8", "#b2d0ea"],
  };
  const [top, bottom] = grads[face];
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  if (face === "py") {
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    for (let i = 0; i < 12; i += 1) {
      const x = (i * 47) % 220 + 10;
      const y = (i * 31) % 120 + 10;
      ctx.beginPath();
      ctx.ellipse(x, y, 28, 14, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (face === "ny") {
    ctx.fillStyle = "#4a5a30";
    ctx.fillRect(0, 160, 256, 96);
  }
  if (face === "pz" || face === "nz" || face === "px" || face === "nx") {
    ctx.fillStyle = "rgba(90, 120, 70, 0.55)";
    ctx.beginPath();
    ctx.moveTo(0, 180);
    ctx.lineTo(40, 140);
    ctx.lineTo(90, 170);
    ctx.lineTo(140, 120);
    ctx.lineTo(200, 165);
    ctx.lineTo(256, 130);
    ctx.lineTo(256, 256);
    ctx.lineTo(0, 256);
    ctx.fill();
  }
  return canvas;
}

export function makeTextures() {
  return {
    wood: makeWood(),
    stone: makeStone(),
    brick: makeBrick(),
    brickNormal: makeBrickNormal(),
    floorNormal: makeFloorNormal(),
    metal: makeMetal(),
    checker: makeChecker(),
    cubemap: {
      px: makeCubeFace("px"),
      nx: makeCubeFace("nx"),
      py: makeCubeFace("py"),
      ny: makeCubeFace("ny"),
      pz: makeCubeFace("pz"),
      nz: makeCubeFace("nz"),
    },
  };
}

/** README 里用的 UV 展开示意：把箱子六个面摊平。 */
export function makeUvDiagram() {
  const { canvas, ctx } = canvas2d(640, 360);
  ctx.fillStyle = "#f7f1e6";
  ctx.fillRect(0, 0, 640, 360);
  const faces = [
    { label: "左", x: 40, y: 120 },
    { label: "前", x: 160, y: 120 },
    { label: "右", x: 280, y: 120 },
    { label: "后", x: 400, y: 120 },
    { label: "上", x: 160, y: 20 },
    { label: "下", x: 160, y: 220 },
  ];
  ctx.font = "16px sans-serif";
  for (const face of faces) {
    ctx.fillStyle = "#c48a4a";
    ctx.fillRect(face.x, face.y, 100, 90);
    ctx.strokeStyle = "#5a3a1a";
    ctx.strokeRect(face.x, face.y, 100, 90);
    ctx.fillStyle = "#2a1a0c";
    ctx.fillText(face.label, face.x + 38, face.y + 50);
    ctx.fillStyle = "#6d655c";
    ctx.fillText("u→", face.x + 70, face.y + 80);
    ctx.fillText("v↑", face.x + 8, face.y + 20);
  }
  ctx.fillStyle = "#1c1915";
  ctx.font = "14px sans-serif";
  ctx.fillText("立方体 UV 展开：每个面独立占一块 [0,1]×[0,1]", 40, 340);
  return canvas;
}
