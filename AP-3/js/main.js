/**
 * 文件：js/main.js
 *
 * 页面总控。一帧里做三件事：
 *   1. 从平行光视角把深度画进阴影贴图（FBO）
 *   2. 用 Phong 主着色器画颜色，采样阴影贴图和 cubemap
 *   3. 若刚点击，再跑一遍拾取 FBO，readPixels 读出物体编号
 *
 * Common 里的函数是全局的：WebGLUtils、initShaders、lookAt、perspective、
 * ortho、flatten、vec3、mult、translate、rotate、scale、radians。
 */

import { boxMesh, coneMesh, cylinderMesh, planeMesh, sphereMesh, torusMesh, wallMesh } from "./geometry.js";
import { bindInteraction } from "./interaction.js";
import { buildObjects, createMaterials, findByPickId } from "./scene.js";
import { makeTextures, makeUvDiagram } from "./textures.js";
import { bindUI } from "./ui.js";

const canvas = document.getElementById("gl-canvas");
const hint = document.getElementById("hint");

const state = {
  yaw: -28,
  pitch: 28,
  distance: 14,
  target: [0.4, 1.1, 0],
  enableAmbient: true,
  enableDiffuse: true,
  enableSpecular: true,
  enableShadow: true,
  enableNormal: true,
  shading: "phong",
  lightYaw: 35,
  lightPitch: 50,
  shadowBias: 0.002,
  shadowSoft: 2,
  pointIntensity: 1,
  pointPaused: false,
  elapsed: 0,
  selectedId: 0,
  bare: false,
};

const params = new URLSearchParams(location.search);
if (params.get("bare") === "1") {
  state.bare = true;
  document.body.classList.add("is-bare");
}
if (params.has("yaw")) state.yaw = Number(params.get("yaw"));
if (params.has("pitch")) state.pitch = Number(params.get("pitch"));
if (params.has("dist")) state.distance = Number(params.get("dist"));
if (params.has("lightYaw")) state.lightYaw = Number(params.get("lightYaw"));
if (params.has("lightPitch")) state.lightPitch = Number(params.get("lightPitch"));
if (params.has("bias")) state.shadowBias = Number(params.get("bias"));
if (params.get("ambient") === "0") state.enableAmbient = false;
if (params.get("diffuse") === "0") state.enableDiffuse = false;
if (params.get("specular") === "0") state.enableSpecular = false;
if (params.get("shadow") === "0") state.enableShadow = false;
if (params.get("normal") === "0") state.enableNormal = false;
if (["phong", "blinn", "toon"].includes(params.get("shading"))) state.shading = params.get("shading");
if (params.has("pick")) state.selectedId = Number(params.get("pick"));
if (params.get("pause") === "1") state.pointPaused = true;
if (params.has("time")) state.elapsed = Number(params.get("time"));

const gl = WebGLUtils.setupWebGL(canvas, { antialias: true, alpha: false });
if (!gl || typeof gl.createVertexArray !== "function") {
  hint.textContent = "当前浏览器没有可用的 WebGL 2.0 上下文。";
  throw new Error("WebGL 2 required");
}

function compileProgram(vsId, fsId) {
  const program = initShaders(gl, vsId, fsId);
  if (!program || program === -1) throw new Error(`shader failed: ${vsId}`);
  return program;
}

const depthProgram = compileProgram("depth-vertex", "depth-fragment");
const pickProgram = compileProgram("pick-vertex", "pick-fragment");
const mainProgram = compileProgram("main-vertex", "main-fragment");

function locs(program, names) {
  const out = {};
  for (const name of names) {
    out[name] = name.startsWith("a")
      ? gl.getAttribLocation(program, name)
      : gl.getUniformLocation(program, name);
  }
  return out;
}

const depthLoc = locs(depthProgram, ["aPosition", "uLightMVP"]);
const pickLoc = locs(pickProgram, ["aPosition", "uMVP", "uPickId"]);
const mainLoc = locs(mainProgram, [
  "aPosition", "aNormal", "aTangent", "aTexCoord",
  "uMVP", "uModel", "uLightMVP",
  "uCameraPos", "uAmbientColor", "uDiffuseColor", "uSpecularColor",
  "uShininess", "uReflectivity",
  "uEnableAmbient", "uEnableDiffuse", "uEnableSpecular",
  "uEnableShadow", "uEnableNormal", "uUseTexture", "uUseNormalMap",
  "uShadingMode", "uSelected", "uReceiveShadow",
  "uDirLightDir", "uDirLightColor", "uPointLightPos", "uPointLightColor",
  "uPointIntensity", "uShadowBias", "uShadowSoft",
  "uAlbedo", "uNormalMap", "uShadowMap", "uEnvMap",
]);

function uploadMesh(cpu) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const attrs = [
    ["aPosition", cpu.positions, 3],
    ["aNormal", cpu.normals, 3],
    ["aTangent", cpu.tangents, 3],
    ["aTexCoord", cpu.uvs, 2],
  ];
  for (const [name, data, size] of attrs) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    // 三个 program 的 attribute 编号可能不同，VAO 里按 main program 绑定。
    // 深度/拾取只用位置，绘制前会再 enable 一次。
    const location = mainLoc[name];
    if (location >= 0) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    }
  }
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, cpu.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return {
    vao,
    count: cpu.indices.length,
    positionBuffer: null,
    positions: cpu.positions,
    indices: cpu.indices,
  };
}

/**
 * 深度/拾取程序和主程序的 aPosition 编号可能不一样。
 * 每个网格再做一个只绑位置的 VAO，避免串台。
 */
function uploadPositionOnly(cpu, attribLoc) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, cpu.positions, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(attribLoc);
  gl.vertexAttribPointer(attribLoc, 3, gl.FLOAT, false, 0, 0);
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, cpu.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: cpu.indices.length };
}

const cpuMeshes = {
  plane: planeMesh(2, 2, 6),
  wall: wallMesh(1, 1, [4, 2]),
  box: boxMesh(),
  sphere: sphereMesh(),
  cylinder: cylinderMesh(),
  torus: torusMesh(),
  cone: coneMesh(),
};

const meshes = {};
const depthMeshes = {};
const pickMeshes = {};
for (const [name, cpu] of Object.entries(cpuMeshes)) {
  meshes[name] = uploadMesh(cpu);
  depthMeshes[name] = uploadPositionOnly(cpu, depthLoc.aPosition);
  pickMeshes[name] = uploadPositionOnly(cpu, pickLoc.aPosition);
}

function uploadTexture2D(source, repeat = true) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  return texture;
}

function uploadCubeMap(faces) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  const map = [
    [gl.TEXTURE_CUBE_MAP_POSITIVE_X, faces.px],
    [gl.TEXTURE_CUBE_MAP_NEGATIVE_X, faces.nx],
    [gl.TEXTURE_CUBE_MAP_POSITIVE_Y, faces.py],
    [gl.TEXTURE_CUBE_MAP_NEGATIVE_Y, faces.ny],
    [gl.TEXTURE_CUBE_MAP_POSITIVE_Z, faces.pz],
    [gl.TEXTURE_CUBE_MAP_NEGATIVE_Z, faces.nz],
  ];
  for (const [target, image] of map) {
    gl.texImage2D(target, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  }
  gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return texture;
}

const rawTextures = makeTextures();
const textures = {
  wood: uploadTexture2D(rawTextures.wood),
  stone: uploadTexture2D(rawTextures.stone),
  brick: uploadTexture2D(rawTextures.brick),
  brickNormal: uploadTexture2D(rawTextures.brickNormal),
  floorNormal: uploadTexture2D(rawTextures.floorNormal),
  metal: uploadTexture2D(rawTextures.metal),
  checker: uploadTexture2D(rawTextures.checker),
  env: uploadCubeMap(rawTextures.cubemap),
};

// README 用的 UV 展开图，保存到 screenshots 时由截图流程覆盖；这里先挂到全局方便调试。
window.__ap3UvDiagram = makeUvDiagram();

const SHADOW_SIZE = 2048;
const shadow = {
  fbo: gl.createFramebuffer(),
  texture: gl.createTexture(),
};
gl.bindTexture(gl.TEXTURE_2D, shadow.texture);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fbo);
gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadow.texture, 0);
gl.drawBuffers([gl.NONE]);
gl.readBuffer(gl.NONE);
if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
  throw new Error("shadow FBO incomplete");
}
gl.bindFramebuffer(gl.FRAMEBUFFER, null);

const pick = {
  fbo: gl.createFramebuffer(),
  color: gl.createTexture(),
  depth: gl.createRenderbuffer(),
  width: 0,
  height: 0,
};

function ensurePickBuffer(width, height) {
  if (pick.width === width && pick.height === height) return;
  pick.width = width;
  pick.height = height;
  gl.bindTexture(gl.TEXTURE_2D, pick.color);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.bindRenderbuffer(gl.RENDERBUFFER, pick.depth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
  gl.bindFramebuffer(gl.FRAMEBUFFER, pick.fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pick.color, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, pick.depth);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

const materials = createMaterials();
const objects = buildObjects(materials);

function cameraEye() {
  const yaw = radians(state.yaw);
  const pitch = radians(state.pitch);
  const cp = Math.cos(pitch);
  return vec3(
    state.target[0] + state.distance * cp * Math.sin(yaw),
    state.target[1] + state.distance * Math.sin(pitch),
    state.target[2] + state.distance * cp * Math.cos(yaw),
  );
}

function lightDirection() {
  const yaw = radians(state.lightYaw);
  const pitch = radians(state.lightPitch);
  // 从表面指向光源的方向。
  return vec3(
    Math.cos(pitch) * Math.sin(yaw),
    Math.sin(pitch),
    Math.cos(pitch) * Math.cos(yaw),
  );
}

function lightMatrices() {
  const dir = lightDirection();
  const dist = 18;
  const eye = vec3(dir[0] * dist, dir[1] * dist, dir[2] * dist);
  const view = lookAt(eye, vec3(0, 0.5, 0), vec3(0, 1, 0));
  // 正交盒子要罩住整个庭院，太小会裁掉阴影，太大阴影贴图像素就稀。
  const proj = ortho(-11, 11, -11, 11, 1, 40);
  return { view, proj, dir, eye, lightVP: mult(proj, view) };
}

function pointLightPos(time) {
  if (state.pointPaused) {
    return vec3(2.2, 3.2, 2.8);
  }
  return vec3(Math.cos(time * 0.7) * 3.2, 2.8 + Math.sin(time * 1.1) * 0.35, Math.sin(time * 0.7) * 3.2);
}

function shadingModeValue() {
  if (state.shading === "blinn") return 1;
  if (state.shading === "toon") return 2;
  return 0;
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  ensurePickBuffer(width, height);
  gl.viewport(0, 0, width, height);
}

function drawDepth(lightVP) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fbo);
  gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.FRONT);
  gl.useProgram(depthProgram);
  for (const obj of objects) {
    if (!obj.material.castShadow) continue;
    const mvp = mult(lightVP, obj.model);
    gl.uniformMatrix4fv(depthLoc.uLightMVP, false, flatten(mvp));
    const mesh = depthMeshes[obj.mesh];
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }
  gl.cullFace(gl.BACK);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

function drawScene(viewProj, lightVP, eye, pointPos) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0.55, 0.72, 0.88, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.useProgram(mainProgram);

  gl.uniform3fv(mainLoc.uCameraPos, flatten(eye));
  gl.uniform3fv(mainLoc.uDirLightDir, flatten(lightMatrices().dir));
  gl.uniform3fv(mainLoc.uDirLightColor, flatten(vec3(1.0, 0.96, 0.88)));
  gl.uniform3fv(mainLoc.uPointLightPos, flatten(pointPos));
  gl.uniform3fv(mainLoc.uPointLightColor, flatten(vec3(0.45, 0.7, 1.0)));
  gl.uniform1f(mainLoc.uPointIntensity, state.pointIntensity);
  gl.uniform1f(mainLoc.uEnableAmbient, state.enableAmbient ? 1 : 0);
  gl.uniform1f(mainLoc.uEnableDiffuse, state.enableDiffuse ? 1 : 0);
  gl.uniform1f(mainLoc.uEnableSpecular, state.enableSpecular ? 1 : 0);
  gl.uniform1f(mainLoc.uEnableShadow, state.enableShadow ? 1 : 0);
  gl.uniform1f(mainLoc.uEnableNormal, state.enableNormal ? 1 : 0);
  gl.uniform1f(mainLoc.uShadingMode, shadingModeValue());
  gl.uniform1f(mainLoc.uShadowBias, state.shadowBias);
  gl.uniform1f(mainLoc.uShadowSoft, state.shadowSoft);

  gl.uniform1i(mainLoc.uAlbedo, 0);
  gl.uniform1i(mainLoc.uNormalMap, 1);
  gl.uniform1i(mainLoc.uShadowMap, 2);
  gl.uniform1i(mainLoc.uEnvMap, 3);

  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, shadow.texture);
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, textures.env);

  for (const obj of objects) {
    const mat = obj.material;
    gl.uniformMatrix4fv(mainLoc.uMVP, false, flatten(mult(viewProj, obj.model)));
    gl.uniformMatrix4fv(mainLoc.uModel, false, flatten(obj.model));
    gl.uniformMatrix4fv(mainLoc.uLightMVP, false, flatten(mult(lightVP, obj.model)));
    gl.uniform3fv(mainLoc.uAmbientColor, new Float32Array(mat.ambient));
    gl.uniform3fv(mainLoc.uDiffuseColor, new Float32Array(mat.diffuse));
    gl.uniform3fv(mainLoc.uSpecularColor, new Float32Array(mat.specular));
    gl.uniform1f(mainLoc.uShininess, mat.shininess);
    gl.uniform1f(mainLoc.uReflectivity, mat.reflectivity);
    gl.uniform1f(mainLoc.uUseTexture, mat.useTexture && mat.albedo ? 1 : 0);
    gl.uniform1f(mainLoc.uUseNormalMap, mat.useNormal && mat.normalMap ? 1 : 0);
    gl.uniform1f(mainLoc.uSelected, state.selectedId === obj.pickId ? 1 : 0);
    gl.uniform1f(mainLoc.uReceiveShadow, mat.receiveShadow ? 1 : 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, mat.albedo ? textures[mat.albedo] : textures.stone);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, mat.normalMap ? textures[mat.normalMap] : textures.floorNormal);

    const mesh = meshes[obj.mesh];
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }
}

function drawPick(viewProj) {
  ensurePickBuffer(canvas.width, canvas.height);
  gl.bindFramebuffer(gl.FRAMEBUFFER, pick.fbo);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.useProgram(pickProgram);
  for (const obj of objects) {
    gl.uniformMatrix4fv(pickLoc.uMVP, false, flatten(mult(viewProj, obj.model)));
    gl.uniform1f(pickLoc.uPickId, obj.pickId);
    const mesh = pickMeshes[obj.mesh];
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }
}

function pickAt(cssX, cssY, cssW, cssH) {
  const eye = cameraEye();
  const aspect = canvas.width / Math.max(1, canvas.height);
  const view = lookAt(eye, vec3(...state.target), vec3(0, 1, 0));
  const proj = perspective(45, aspect, 0.1, 80);
  const viewProj = mult(proj, view);
  const light = lightMatrices();
  // 拾取前先保证主画面矩阵一致；阴影不必重算。
  drawPick(viewProj);

  const px = Math.floor((cssX / cssW) * canvas.width);
  const py = Math.floor((1 - cssY / cssH) * canvas.height);
  const pixel = new Uint8Array(4);
  gl.readPixels(px, py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const id = pixel[0];
  state.selectedId = id > 0 ? id : 0;
  ui.sync();
  // 立即重画一帧，高亮马上出现。
  drawDepth(light.lightVP);
  drawScene(viewProj, light.lightVP, eye, pointLightPos(state.elapsed));
  ui.setStatus(statusText());
}

function getSelectedMaterial() {
  const obj = findByPickId(objects, state.selectedId);
  return obj ? obj.material : null;
}

function statusText() {
  const mat = getSelectedMaterial();
  const shading = { phong: "Phong", blinn: "Blinn", toon: "卡通" }[state.shading];
  const parts = [
    shading,
    state.enableShadow ? "阴影开" : "阴影关",
    mat ? `选中 ${mat.name}` : "未选中",
  ];
  return parts.join(" · ");
}

function resetView() {
  state.yaw = -28;
  state.pitch = 28;
  state.distance = 14;
}

function clearSelection() {
  state.selectedId = 0;
  ui.sync();
}

const ui = bindUI(state, {
  getSelectedMaterial,
  resetView,
  clearSelection,
});

bindInteraction(canvas, state, {
  pick: pickAt,
  togglePause() {
    state.pointPaused = !state.pointPaused;
  },
  clearSelection,
});

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (!state.pointPaused) state.elapsed += dt;

  resize();
  const eye = cameraEye();
  const aspect = canvas.width / Math.max(1, canvas.height);
  const view = lookAt(eye, vec3(...state.target), vec3(0, 1, 0));
  const proj = perspective(45, aspect, 0.1, 80);
  const viewProj = mult(proj, view);
  const light = lightMatrices();
  const pointPos = pointLightPos(state.elapsed);

  if (state.enableShadow) drawDepth(light.lightVP);
  drawScene(viewProj, light.lightVP, eye, pointPos);
  ui.setStatus(statusText());
  window.requestAnimFrame(frame);
}

window.addEventListener("resize", resize);
window.requestAnimFrame(frame);
