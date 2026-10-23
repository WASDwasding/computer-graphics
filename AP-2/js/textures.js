/**
 * 文件：js/textures.js
 *
 * 在画布上画出各张位图，交给 main.js 用 gl.texImage2D 上传。
 * 这里不创建 WebGL 纹理。
 *
 * 地球图按等经纬度展开：图像左边是西经 180°，右边是东经 180°，
 * 图像上方是北极。球体网格把北极放在纹理坐标 v = 1。
 * 上传时必须打开 UNPACK_FLIP_Y_WEBGL，否则图像第一行会被当成 v = 0，
 * 北极贴到南极，大陆上下颠倒。那一行在 main.js 的 uploadTexture。
 */

function canvas2d(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  return { canvas, ctx };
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
  return noise(x, y) * 0.55 + noise(x * 2, y * 2) * 0.3 + noise(x * 4, y * 4) * 0.15;
}

function fillPoly(ctx, width, height, points) {
  ctx.beginPath();
  points.forEach(([lon, lat], index) => {
    const x = ((lon + 180) / 360) * width;
    const y = ((90 - lat) / 180) * height;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fill();
}

function makeEarth() {
  const { canvas, ctx } = canvas2d(512, 256);
  const ocean = ctx.createLinearGradient(0, 0, 0, canvas.height);
  ocean.addColorStop(0, "#d7e4f2");
  ocean.addColorStop(0.18, "#1d4f86");
  ocean.addColorStop(0.5, "#163e73");
  ocean.addColorStop(0.82, "#1d4f86");
  ocean.addColorStop(1, "#e7eef6");
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const land = [
    [[-168, 66], [-140, 70], [-100, 73], [-80, 64], [-64, 60], [-90, 48], [-124, 48], [-124, 36], [-114, 32], [-106, 22], [-97, 16], [-80, 8], [-82, 25], [-70, 12], [-81, 8]],
    [[-78, 10], [-70, 12], [-62, 8], [-50, -2], [-35, -5], [-38, -22], [-40, -28], [-48, -28], [-62, -10], [-70, -16], [-76, -12], [-78, -4], [-70, -55], [-68, -52], [-74, -42], [-72, -18]],
    [[-10, 36], [-8, 32], [-16, 12], [-14, 4], [8, 4], [10, -1], [14, -12], [12, -18], [18, -34], [26, -34], [32, -28], [28, -24], [36, -16], [42, -16], [42, -12], [40, 2], [50, 10], [43, 12], [32, 30], [10, 32], [8, 37]],
    [[-10, 36], [-8, 44], [0, 50], [8, 54], [28, 70], [60, 70], [100, 72], [140, 70], [160, 66], [140, 50], [132, 42], [128, 34], [122, 24], [108, 14], [98, 8], [80, 6], [76, 16], [70, 22], [60, 25], [44, 12], [32, 30], [20, 36]],
    [[114, -14], [128, -14], [142, -12], [146, -20], [150, -28], [146, -38], [136, -36], [124, -34], [114, -22]],
    [[-48, 68], [-40, 76], [-28, 73], [-20, 70], [-44, 60], [-52, 62]],
    [[130, 32], [134, 34], [140, 36], [142, 42], [140, 44], [132, 40]],
    [[-8, 50], [2, 50], [2, 58], [-6, 58]],
    [[43, -12], [50, -16], [48, -25], [44, -25]],
  ];
  ctx.fillStyle = "#2c8a45";
  for (const poly of land) fillPoly(ctx, canvas.width, canvas.height, poly);
  ctx.fillStyle = "#c6a15b";
  fillPoly(ctx, canvas.width, canvas.height, [[-8, 32], [10, 30], [32, 30], [28, 22], [12, 18], [8, 22], [-4, 24]]);
  ctx.fillStyle = "#f4f7fb";
  ctx.fillRect(0, 0, canvas.width, (16 / 180) * canvas.height);
  ctx.fillRect(0, (158 / 180) * canvas.height, canvas.width, canvas.height);

  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 1;
  for (const lat of [-60, -30, 0, 30, 60]) {
    const y = ((90 - lat) / 180) * canvas.height;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }
  for (let lon = -150; lon < 180; lon += 30) {
    const x = ((lon + 180) / 360) * canvas.width;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  return canvas;
}

/** 沿经度方向闭合的噪声。左右边缘连在一起，球面上才不会出现一条接缝。 */
function wrapNoise(x, y, width) {
  const angle = (x / width) * Math.PI * 2;
  return fbm(Math.cos(angle) * 3.2 + 1.7, Math.sin(angle) * 3.2 + y * 0.045);
}

function makeSun() {
  const { canvas, ctx } = canvas2d(512, 256);
  const image = ctx.createImageData(canvas.width, canvas.height);
  const data = image.data;
  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const n = wrapNoise(x, y, canvas.width);
      const i = (y * canvas.width + x) * 4;
      data[i] = 230 + n * 25;
      data[i + 1] = 120 + n * 100;
      data[i + 2] = 30 + n * 40;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

function makeCraters(base, dark) {
  const { canvas, ctx } = canvas2d(256, 128);
  ctx.fillStyle = `rgb(${base[0]}, ${base[1]}, ${base[2]})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let seed = 11;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 28; i += 1) {
    const x = next() * canvas.width;
    const y = next() * canvas.height;
    const r = 2 + next() * 9;
    ctx.fillStyle = `rgb(${dark[0]}, ${dark[1]}, ${dark[2]})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(230,230,230,0.35)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  return canvas;
}

function makeBands(stops) {
  const { canvas, ctx } = canvas2d(256, 128);
  const image = ctx.createImageData(canvas.width, canvas.height);
  const data = image.data;
  for (let y = 0; y < canvas.height; y += 1) {
    const t = y / (canvas.height - 1);
    let color = stops[stops.length - 1].color;
    for (let i = 0; i < stops.length - 1; i += 1) {
      const a = stops[i];
      const b = stops[i + 1];
      if (t >= a.at && t <= b.at) {
        const f = (t - a.at) / (b.at - a.at || 1);
        color = a.color.map((channel, index) => Math.round(channel + (b.color[index] - channel) * f));
        break;
      }
    }
    const wobble = Math.sin(t * 40) * 8;
    for (let x = 0; x < canvas.width; x += 1) {
      const angle = (x / canvas.width) * Math.PI * 2;
      const n = (hash(Math.cos(angle) * 6, Math.sin(angle) * 6 + y * 0.4) - 0.5) * 18;
      const i = (y * canvas.width + x) * 4;
      data[i] = clamp8(color[0] + n + wobble);
      data[i + 1] = clamp8(color[1] + n * 0.8);
      data[i + 2] = clamp8(color[2] + n * 0.5);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

function clamp8(value) {
  return Math.max(0, Math.min(255, value));
}

function makeRing() {
  const { canvas, ctx } = canvas2d(8, 256);
  const image = ctx.createImageData(canvas.width, canvas.height);
  const data = image.data;
  for (let y = 0; y < canvas.height; y += 1) {
    const t = y / canvas.height;
    const band = Math.sin(t * Math.PI * 16);
    // 只在波峰处留窄缝，其余是不透明的环带，侧面看也能认出是环。
    const gap = Math.abs(band) > 0.93;
    const shade = 150 + Math.floor((Math.sin(t * 30) * 0.5 + 0.5) * 80);
    for (let x = 0; x < canvas.width; x += 1) {
      const i = (y * canvas.width + x) * 4;
      data[i] = shade;
      data[i + 1] = Math.floor(shade * 0.82);
      data[i + 2] = Math.floor(shade * 0.48);
      data[i + 3] = gap ? 0 : 210;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export function makeTextures() {
  return {
    sun: makeSun(),
    mercury: makeCraters([128, 124, 118], [78, 74, 70]),
    venus: makeBands([
      { at: 0, color: rgb("#f0d7a2") },
      { at: 0.5, color: rgb("#c9893a") },
      { at: 1, color: rgb("#f3e0b0") },
    ]),
    earth: makeEarth(),
    moon: makeCraters([168, 166, 160], [110, 108, 102]),
    mars: makeBands([
      { at: 0, color: rgb("#f2efe8") },
      { at: 0.2, color: rgb("#b94a2c") },
      { at: 0.55, color: rgb("#8c341c") },
      { at: 0.8, color: rgb("#c25a32") },
      { at: 1, color: rgb("#f4f1ea") },
    ]),
    jupiter: makeBands([
      { at: 0, color: rgb("#e8d2b0") },
      { at: 0.18, color: rgb("#c47a4a") },
      { at: 0.32, color: rgb("#f3e6cf") },
      { at: 0.48, color: rgb("#a85a32") },
      { at: 0.62, color: rgb("#f7f1e4") },
      { at: 0.78, color: rgb("#d48952") },
      { at: 1, color: rgb("#efe0c8") },
    ]),
    saturn: makeBands([
      { at: 0, color: rgb("#f3e2b8") },
      { at: 0.4, color: rgb("#e2c07a") },
      { at: 0.7, color: rgb("#c99a4e") },
      { at: 1, color: rgb("#f6e7c4") },
    ]),
    saturnRing: makeRing(),
    uranus: makeBands([
      { at: 0, color: rgb("#d7fff6") },
      { at: 0.5, color: rgb("#7fd7cf") },
      { at: 1, color: rgb("#e7fffa") },
    ]),
    neptune: makeBands([
      { at: 0, color: rgb("#d5e4ff") },
      { at: 0.45, color: rgb("#2d5ec4") },
      { at: 0.7, color: rgb("#1c3f93") },
      { at: 1, color: rgb("#e4eeff") },
    ]),
  };
}
