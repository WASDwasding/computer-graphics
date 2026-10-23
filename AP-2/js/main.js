/**
 * 文件：js/main.js
 *
 * 页面从这里启动。它把另外几个文件接起来：
 *   geometry.js  提供网格
 *   textures.js  提供位图画布
 *   scene.js     每一帧给出模型矩阵
 *   interaction.js / ui.js  改 state
 *
 * 本文件负责：WebGL 上下文、着色器、VBO、把位图上传成纹理、
 * 观察矩阵和投影矩阵、以及每一帧的 gl.drawArrays / gl.drawElements。
 *
 * Common 里的函数是全局的：WebGLUtils、initShaders、lookAt、perspective、
 * ortho、flatten、radians、vec3、mult。模块可以直接调用。
 */

import { asteroidMesh, axisMesh, orbitMesh, ringMesh, sphereMesh, starMesh } from "./geometry.js";
import { bindInteraction } from "./interaction.js";
import {
  TOUR_SECONDS,
  anglesAt,
  buildDrawList,
  sampleTour,
} from "./scene.js";
import { makeTextures } from "./textures.js";
import { bindUI } from "./ui.js";

const canvas = document.getElementById("gl-canvas");
const hint = document.getElementById("hint");

const state = {
  orbitSpeed: 1,
  spinSpeed: 1,
  obliquity: 23.5,
  showOrbits: true,
  showAxis: true,
  projection: "perspective",
  touring: true,
  tourTime: 0,
  blend: 1,
  blendFrom: { yaw: 32, pitch: 24, distance: 22 },
  yaw: 32,
  pitch: 24,
  distance: 22,
  elapsed: 0,
  frozen: false,
};

const params = new URLSearchParams(location.search);

function readNumber(key, min, max) {
  if (!params.has(key)) return null;
  const value = Number(params.get(key));
  if (!Number.isFinite(value)) return null;
  return Math.min(max, Math.max(min, value));
}

const yawParam = readNumber("yaw", -720, 720);
const pitchParam = readNumber("pitch", -85, 85);
const distParam = readNumber("dist", 3, 55);
const tiltParam = readNumber("tilt", 0, 90);
const orbitParam = readNumber("orbit", 0, 3);
const spinParam = readNumber("spin", 0, 3);
const timeParam = readNumber("time", 0, 1);
const elapsedParam = readNumber("elapsed", 0, 10000);
if (yawParam !== null) state.yaw = yawParam;
if (pitchParam !== null) state.pitch = pitchParam;
if (distParam !== null) state.distance = distParam;
if (tiltParam !== null) state.obliquity = tiltParam;
if (orbitParam !== null) state.orbitSpeed = orbitParam;
if (spinParam !== null) state.spinSpeed = spinParam;
if (timeParam !== null) state.tourTime = timeParam;
if (elapsedParam !== null) state.elapsed = elapsedParam;
if (params.get("proj") === "ortho" || params.get("proj") === "perspective") state.projection = params.get("proj");
if (params.get("tour") === "0") state.touring = false;
if (params.get("tour") === "1") state.touring = true;
if (params.get("orbits") === "0") state.showOrbits = false;
if (params.get("axis") === "0") state.showAxis = false;
if (params.get("freeze") === "1") state.frozen = true;
if (params.get("bare") === "1") document.body.classList.add("is-bare");

const gl = WebGLUtils.setupWebGL(canvas, { antialias: true, alpha: false });
if (!gl || typeof gl.createVertexArray !== "function") {
  hint.textContent = "当前浏览器没有可用的 WebGL 2.0 上下文。";
  throw new Error("WebGL 2 required");
}

const program = initShaders(gl, "vertex-shader", "fragment-shader");
if (!program || program === -1) throw new Error("shader init failed");
gl.useProgram(program);

const loc = {
  mvp: gl.getUniformLocation(program, "uMVP"),
  model: gl.getUniformLocation(program, "uModel"),
  useTex: gl.getUniformLocation(program, "uUseTex"),
  lit: gl.getUniformLocation(program, "uLit"),
  emissive: gl.getUniformLocation(program, "uEmissive"),
  twoSided: gl.getUniformLocation(program, "uTwoSided"),
  ambient: gl.getUniformLocation(program, "uAmbient"),
  pointSize: gl.getUniformLocation(program, "uPointSize"),
  position: gl.getAttribLocation(program, "aPosition"),
  normal: gl.getAttribLocation(program, "aNormal"),
  uv: gl.getAttribLocation(program, "aTexCoord"),
  color: gl.getAttribLocation(program, "aColor"),
};

function uploadMesh(cpu) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const attributes = [
    [loc.position, cpu.positions, 3],
    [loc.normal, cpu.normals, 3],
    [loc.uv, cpu.uvs, 2],
    [loc.color, cpu.colors, 3],
  ];
  for (const [location, data, size] of attributes) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    // CPU 上的 Float32Array 整块拷进当前 VBO。网格不变，所以用 STATIC_DRAW。
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
  }
  let indexed = false;
  let count = cpu.positions.length / 3;
  if (cpu.indices) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, cpu.indices, gl.STATIC_DRAW);
    indexed = true;
    count = cpu.indices.length;
  }
  gl.bindVertexArray(null);
  return { vao, count, indexed, mode: cpu.mode };
}

/**
 * 把画布位图上传成纹理。
 * UNPACK_FLIP_Y_WEBGL 为 true 时，图像第一行（上方）对应纹理 v = 1。
 * 地球画布的北极画在上方，球体北极的 v 也是 1，两边才对得上。
 * 不翻转的话，WebGL 会把图像第一行放到 v = 0，北极贴到南极。
 */
function uploadTexture(source) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

const meshes = {
  sphere: uploadMesh(sphereMesh()),
  ring: uploadMesh(ringMesh(0.64, 1.18)),
  orbit: uploadMesh(orbitMesh()),
  axis: uploadMesh(axisMesh()),
  asteroids: uploadMesh(asteroidMesh()),
  stars: uploadMesh(starMesh()),
};

const textures = {};
for (const [name, image] of Object.entries(makeTextures())) {
  textures[name] = uploadTexture(image);
}

const modes = {
  triangles: gl.TRIANGLES,
  "line-loop": gl.LINE_LOOP,
  lines: gl.LINES,
  points: gl.POINTS,
};

function lerpAngle(from, to, t) {
  const delta = ((((to - from) % 360) + 540) % 360) - 180;
  return from + delta * t;
}

function setTouring(next) {
  if (next === state.touring) {
    ui.sync();
    return;
  }
  if (next) {
    // 从当前手动视角平滑接回路径，避免按下空格时相机跳到关键帧上。
    state.blendFrom = { yaw: state.yaw, pitch: state.pitch, distance: state.distance };
    state.blend = 0;
  }
  state.touring = next;
  ui.sync();
}

function releaseTour() {
  if (!state.touring) return;
  state.touring = false;
  ui.sync();
}

function toggleProjection() {
  state.projection = state.projection === "perspective" ? "ortho" : "perspective";
  ui.sync();
}

function resetView() {
  state.touring = false;
  state.yaw = 32;
  state.pitch = 24;
  state.distance = 22;
  ui.sync();
}

let ui = bindUI(state, { setTouring, resetView });
bindInteraction(canvas, state, {
  releaseTour,
  toggleProjection,
  toggleTour() {
    setTouring(!state.touring);
  },
});

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  gl.viewport(0, 0, canvas.width, canvas.height);
}

function viewMatrix() {
  const yaw = radians(state.yaw);
  const pitch = radians(state.pitch);
  const cp = Math.cos(pitch);
  const eye = vec3(
    state.distance * cp * Math.sin(yaw),
    state.distance * Math.sin(pitch),
    state.distance * cp * Math.cos(yaw),
  );
  return lookAt(eye, vec3(0, 0, 0), vec3(0, 1, 0));
}

/**
 * 同一台相机，两套投影。
 * 透视：近大远小，轨道远的那一侧会收拢。
 * 正交：视野是一个盒子，平行的轨道线仍然平行。盒子高度跟着 distance 走，滚轮才仍然像缩放。
 */
function projectionMatrix(aspect) {
  if (state.projection === "ortho") {
    const halfH = state.distance * 0.38;
    const halfW = halfH * aspect;
    return ortho(-halfW, halfW, -halfH, halfH, 0.05, 200);
  }
  return perspective(40, aspect, 0.05, 200);
}

function statusText() {
  const projection = state.projection === "ortho" ? "正交" : "透视";
  const tour = state.touring ? "漫游中" : "手动视角";
  return `${projection} · ${tour} · 地轴 ${state.obliquity.toFixed(1)}° · 公转 ${state.orbitSpeed.toFixed(1)}× · 自转 ${state.spinSpeed.toFixed(1)}×`;
}

let lastTime = performance.now();

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (!state.frozen) {
    state.elapsed += dt;
    if (state.touring) state.tourTime = (state.tourTime + dt / TOUR_SECONDS) % 1;
  }
  if (state.touring) {
    const target = sampleTour(state.tourTime);
    if (state.blend < 1) {
      state.blend = Math.min(1, state.blend + dt / 1.15);
      const t = state.blend * state.blend * (3 - 2 * state.blend);
      state.yaw = lerpAngle(state.blendFrom.yaw, target.yaw, t);
      state.pitch = state.blendFrom.pitch + (target.pitch - state.blendFrom.pitch) * t;
      state.distance = state.blendFrom.distance + (target.distance - state.blendFrom.distance) * t;
    } else {
      state.yaw = target.yaw;
      state.pitch = target.pitch;
      state.distance = target.distance;
    }
  }

  resize();
  const aspect = canvas.width / Math.max(1, canvas.height);
  const view = viewMatrix();
  const proj = projectionMatrix(aspect);
  // 列向量先乘模型，再观察，再投影，所以写成 proj * view * model。
  const viewProj = mult(proj, view);
  const draws = buildDrawList(state, anglesAt(state.elapsed, state));

  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0.015, 0.02, 0.035, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniform1f(loc.ambient, 0.24);

  const dpr = canvas.width / Math.max(1, canvas.clientWidth);
  const pointRange = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);
  gl.uniform1f(loc.pointSize, Math.min(pointRange[1], 2.2 * dpr));

  for (const draw of draws) {
    const ring = draw.mesh === "ring";
    const solid = draw.mesh === "sphere" || draw.mesh === "asteroids";
    if (solid) gl.enable(gl.CULL_FACE);
    else gl.disable(gl.CULL_FACE);
    if (ring) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
    }
    const model = draw.model;
    // flatten 已经转成列优先，第二个参数必须是 false，不能再转置一次。
    gl.uniformMatrix4fv(loc.mvp, false, flatten(mult(viewProj, model)));
    gl.uniformMatrix4fv(loc.model, false, flatten(model));
    gl.uniform1f(loc.useTex, draw.useTex);
    gl.uniform1f(loc.lit, draw.lit);
    gl.uniform1f(loc.emissive, draw.emissive);
    gl.uniform1f(loc.twoSided, draw.twoSided);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, draw.tex ? textures[draw.tex] : textures.sun);
    const gpu = meshes[draw.mesh];
    gl.bindVertexArray(gpu.vao);
    if (gpu.indexed) gl.drawElements(modes[gpu.mode], gpu.count, gl.UNSIGNED_SHORT, 0);
    else gl.drawArrays(modes[gpu.mode], 0, gpu.count);
    if (ring) {
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
  }

  ui.setStatus(statusText());
  window.requestAnimFrame(frame);
}

window.addEventListener("resize", resize);
window.requestAnimFrame(frame);
