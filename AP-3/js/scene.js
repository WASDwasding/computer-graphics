/**
 * 文件：js/scene.js
 *
 * 庭院场景的物体列表和材质参数。
 * 每个物体有唯一 pickId（1..255），颜色拾取时片元输出这个编号。
 * 模型矩阵用 MV.js 的全局函数拼：mult / translate / rotate / scale。
 *
 * 选中物体后，ui.js 把面板绑到 materials[selectedId]。
 * 改滑条只改这份材质，下一帧着色器读到新 uniform。
 */

export function cloneMaterial(src) {
  return {
    name: src.name,
    ambient: src.ambient.slice(),
    diffuse: src.diffuse.slice(),
    specular: src.specular.slice(),
    shininess: src.shininess,
    useTexture: src.useTexture,
    useNormal: src.useNormal,
    reflectivity: src.reflectivity,
    albedo: src.albedo,
    normalMap: src.normalMap,
    castShadow: src.castShadow,
    receiveShadow: src.receiveShadow,
  };
}

const DEFAULTS = {
  floor: {
    name: "地面",
    ambient: [0.18, 0.17, 0.15],
    diffuse: [0.72, 0.68, 0.6],
    specular: [0.18, 0.18, 0.18],
    shininess: 16,
    useTexture: true,
    useNormal: true,
    reflectivity: 0,
    albedo: "stone",
    normalMap: "floorNormal",
    castShadow: false,
    receiveShadow: true,
  },
  wall: {
    name: "砖墙",
    ambient: [0.2, 0.16, 0.14],
    diffuse: [0.78, 0.55, 0.42],
    specular: [0.12, 0.1, 0.1],
    shininess: 12,
    useTexture: true,
    useNormal: true,
    reflectivity: 0,
    albedo: "brick",
    normalMap: "brickNormal",
    castShadow: true,
    receiveShadow: true,
  },
  crate: {
    name: "木箱",
    ambient: [0.22, 0.16, 0.1],
    diffuse: [0.85, 0.62, 0.38],
    specular: [0.25, 0.2, 0.15],
    shininess: 24,
    useTexture: true,
    useNormal: false,
    reflectivity: 0,
    albedo: "wood",
    normalMap: null,
    castShadow: true,
    receiveShadow: true,
  },
  matteBall: {
    name: "橡胶球",
    ambient: [0.12, 0.18, 0.28],
    diffuse: [0.25, 0.45, 0.85],
    specular: [0.35, 0.35, 0.4],
    shininess: 32,
    useTexture: false,
    useNormal: false,
    reflectivity: 0,
    albedo: null,
    normalMap: null,
    castShadow: true,
    receiveShadow: true,
  },
  mirrorBall: {
    name: "反射球",
    ambient: [0.08, 0.08, 0.08],
    diffuse: [0.2, 0.2, 0.22],
    specular: [0.9, 0.9, 0.95],
    shininess: 96,
    useTexture: false,
    useNormal: false,
    reflectivity: 0.85,
    albedo: null,
    normalMap: null,
    castShadow: true,
    receiveShadow: true,
  },
  pedestal: {
    name: "石柱",
    ambient: [0.18, 0.18, 0.2],
    diffuse: [0.55, 0.55, 0.6],
    specular: [0.4, 0.4, 0.45],
    shininess: 48,
    useTexture: true,
    useNormal: false,
    reflectivity: 0.08,
    albedo: "metal",
    normalMap: null,
    castShadow: true,
    receiveShadow: true,
  },
  torus: {
    name: "铜环",
    ambient: [0.25, 0.14, 0.05],
    diffuse: [0.78, 0.45, 0.15],
    specular: [0.7, 0.55, 0.3],
    shininess: 64,
    useTexture: false,
    useNormal: false,
    reflectivity: 0.15,
    albedo: null,
    normalMap: null,
    castShadow: true,
    receiveShadow: true,
  },
  cone: {
    name: "路标锥",
    ambient: [0.3, 0.12, 0.05],
    diffuse: [0.9, 0.35, 0.1],
    specular: [0.4, 0.3, 0.2],
    shininess: 28,
    useTexture: false,
    useNormal: false,
    reflectivity: 0,
    albedo: null,
    normalMap: null,
    castShadow: true,
    receiveShadow: true,
  },
};

export function createMaterials() {
  const materials = {};
  for (const [key, value] of Object.entries(DEFAULTS)) {
    materials[key] = cloneMaterial(value);
  }
  return materials;
}

/**
 * 物体列表。pickId 从 1 开始；0 留给背景。
 * mesh 是 geometry 里的键；model 是模型矩阵。
 */
export function buildObjects(materials) {
  const objects = [
    {
      id: "floor",
      pickId: 1,
      mesh: "plane",
      material: materials.floor,
      model: mult(translate(0, 0, 0), scale(7, 1, 7)),
    },
    {
      id: "backWall",
      pickId: 2,
      mesh: "wall",
      material: materials.wall,
      // wall 网格宽 1、高 1。放大到庭院尺寸。
      model: mult(translate(0, 0, -6.8), scale(14, 4.2, 1)),
    },
    {
      id: "leftWall",
      pickId: 3,
      mesh: "wall",
      material: materials.wall,
      model: mult(
        translate(-6.8, 0, 0),
        mult(rotate(90, vec3(0, 1, 0)), scale(14, 4.2, 1)),
      ),
    },
    {
      id: "crate",
      pickId: 4,
      mesh: "box",
      material: materials.crate,
      model: mult(translate(-2.2, 0.7, -1.2), scale(0.7, 0.7, 0.7)),
    },
    {
      id: "matteBall",
      pickId: 5,
      mesh: "sphere",
      material: materials.matteBall,
      model: mult(translate(0.2, 0.85, 1.1), scale(0.85, 0.85, 0.85)),
    },
    {
      id: "pedestal",
      pickId: 6,
      mesh: "cylinder",
      material: materials.pedestal,
      model: mult(translate(2.4, 0, -0.4), scale(0.55, 1.1, 0.55)),
    },
    {
      id: "mirrorBall",
      pickId: 7,
      mesh: "sphere",
      material: materials.mirrorBall,
      model: mult(translate(2.4, 1.85, -0.4), scale(0.72, 0.72, 0.72)),
    },
    {
      id: "torus",
      pickId: 8,
      mesh: "torus",
      material: materials.torus,
      model: mult(
        translate(-0.8, 0.55, -2.6),
        mult(rotate(70, vec3(1, 0, 0)), scale(0.7, 0.7, 0.7)),
      ),
    },
    {
      id: "cone",
      pickId: 9,
      mesh: "cone",
      material: materials.cone,
      model: mult(translate(4.2, 0, 2.4), scale(0.45, 1.2, 0.45)),
    },
  ];
  return objects;
}

export function findByPickId(objects, pickId) {
  return objects.find((obj) => obj.pickId === pickId) || null;
}
