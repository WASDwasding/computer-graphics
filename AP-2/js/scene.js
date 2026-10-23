/**
 * 文件：js/scene.js
 *
 * 这里维护太阳系的层级，不创建缓冲，也不画像素。
 * 每一帧根据时间算出角度，再用矩阵栈拼出每个天体的模型矩阵。
 *
 * MV.js 的矩阵按列向量理解，mult(A, B) 表示先做 B 再做 A。
 * 平移分量写在第 4 列。本文件直接调用教材里的全局函数：
 * mat4、mult、translate、rotate、scale、vec3。
 * 它们由 index.html 先用普通 script 加载，模块里可以当全局名字用。
 *
 * 三级嵌套是：
 *   世界
 *   └─ 行星公转（绕太阳）
 *      ├─ 行星自身：倾角，然后自转
 *      └─ 月球公转（只挂在地球这一级下面）
 *         └─ 月球自转
 * 太阳的自转不推进栈，否则所有行星都会跟着太阳一起转。
 */

export const SUN_RADIUS = 1.15;
export const MOON_DISTANCE = 0.82;
export const MOON_RADIUS = 0.07;
export const MOON_INCLINATION = 5.14;
export const TOUR_SECONDS = 20;

/**
 * 距离和周期都按真实太阳系压缩过，课堂上才能同时看清水星和海王星。
 * orbit / spin 的单位是“速度为 1 时，每秒转多少度”。
 * phase 是起始角度，避免 t = 0 时所有行星排成一条线。
 * tilt 是相对公转平面的自转轴倾角，单位是度。滑条只覆盖地球这一项。
 */
export const BODIES = [
  { id: "mercury", radius: 0.14, distance: 2.35, orbit: 46, spin: 10, tilt: 0.1, phase: 28, tex: "mercury" },
  { id: "venus", radius: 0.2, distance: 3.35, orbit: 34, spin: -8, tilt: 177, phase: 96, tex: "venus" },
  { id: "earth", radius: 0.22, distance: 4.55, orbit: 22, spin: 55, tilt: 23.5, phase: 150, tex: "earth", moon: true },
  { id: "mars", radius: 0.16, distance: 5.75, orbit: 16, spin: 52, tilt: 25.2, phase: 210, tex: "mars" },
  { id: "jupiter", radius: 0.56, distance: 8.15, orbit: 9, spin: 110, tilt: 3.1, phase: 260, tex: "jupiter" },
  { id: "saturn", radius: 0.46, distance: 10.55, orbit: 6.5, spin: 100, tilt: 26.7, phase: 18, tex: "saturn", ring: true },
  { id: "uranus", radius: 0.3, distance: 12.85, orbit: 4.2, spin: 60, tilt: 97.8, phase: 74, tex: "uranus" },
  { id: "neptune", radius: 0.29, distance: 15.05, orbit: 3.1, spin: 58, tilt: 28.3, phase: 310, tex: "neptune" },
];

export function anglesAt(elapsed, state) {
  const angles = {
    sun: 8 * state.spinSpeed * elapsed,
    moon: 24 + 120 * state.orbitSpeed * elapsed,
    moonSpin: 40 * state.spinSpeed * elapsed,
    belt: 15 + 7 * state.orbitSpeed * elapsed,
  };
  for (const body of BODIES) {
    angles[body.id] = body.phase + body.orbit * state.orbitSpeed * elapsed;
    angles[`${body.id}Spin`] = body.phase * 2 + body.spin * state.spinSpeed * elapsed;
  }
  return angles;
}

/**
 * 公转：先把天体放到 +X 的轨道半径上，再绕 Y 轴转。
 * mult(rotate, translate) 先做平移，所以天体绕原点走一个圆。
 * 写成 mult(translate, rotate) 的话，天体只在 +X 那个点上原地转，不会绕太阳。
 */
export function revolutionMatrix(angleDeg, radius) {
  const toRadius = translate(radius, 0, 0);
  const revolve = rotate(angleDeg, vec3(0, 1, 0));
  return mult(revolve, toRadius);
}

/**
 * 行星自己的矩阵，还没有乘上公转。
 * 顺序固定成：缩放 → 绕局部 Y 自转 → 绕 Z 把自转轴倾斜。
 * mult(tilt, spin) 先自转、后倾斜，所以自转轴是倾斜之后的那根轴，
 * 而不是先歪再绕世界的 Y 转（那样会变成摇头，不是自转）。
 */
export function bodyMatrix(spinDeg, tiltDeg, radius) {
  const sized = scale(radius, radius, radius);
  const spin = rotate(spinDeg, vec3(0, 1, 0));
  const tilt = rotate(tiltDeg, vec3(0, 0, 1));
  return mult(tilt, mult(spin, sized));
}

/**
 * 月球轨道。这是作业要求的“手造矩阵”，没有调用任何复合好的公转函数。
 *
 * 三个基本矩阵：
 *   T  = translate(r, 0, 0)     把月球放到地球右侧
 *   Ry = rotate(θ, Y)           在水平面里绕地球公转
 *   Rx = rotate(i, X)           把整个轨道面绕 X 轴掀起 i 度
 * M = Rx * Ry * T
 *
 * 列向量先平移，再公转，最后才倾斜轨道面。
 * 倾角因此留在固定的 X 轴上，不会被公转角带着转。
 * 若写成 Ry * Rx * T，轨道面的升交点会跟着 θ 转，倾角方向就稳不住。
 */
export function moonOrbitMatrix(orbitAngle, radius, inclination) {
  const toRadius = translate(radius, 0, 0);
  const revolve = rotate(orbitAngle, vec3(0, 1, 0));
  const incline = rotate(inclination, vec3(1, 0, 0));
  const inPlane = mult(revolve, toRadius);
  return mult(incline, inPlane);
}

function item(mesh, model, extra) {
  return {
    mesh,
    model,
    tex: null,
    useTex: 0,
    lit: 0,
    emissive: 0,
    twoSided: 0,
    ...extra,
  };
}

/**
 * 矩阵栈。push 把局部矩阵左乘到父节点上，pop 回到上一级。
 * 地球和月球共用“地球公转后的位置”这一级；
 * 月球不继承地球的自转和 23.5° 倾角，否则月球会一天绕地球转一圈。
 */
export function buildDrawList(state, angles) {
  const background = [];
  const opaque = [];
  const transparent = [];
  const overlay = [];
  const stack = [mat4()];
  const top = () => stack[stack.length - 1];
  const push = (local) => stack.push(mult(top(), local));
  const pop = () => stack.pop();

  background.push(item("stars", mat4(), { emissive: 1 }));

  if (state.showOrbits) {
    for (const body of BODIES) {
      background.push(item("orbit", scale(body.distance, body.distance, body.distance)));
    }
    background.push(item("orbit", scale(6.95, 6.95, 6.95)));
  }

  opaque.push(item("sphere", mult(rotate(angles.sun, vec3(0, 1, 0)), scale(SUN_RADIUS, SUN_RADIUS, SUN_RADIUS)), {
    tex: "sun",
    useTex: 1,
    emissive: 1,
  }));

  for (const body of BODIES) {
    // 这一级是“绕太阳转到当前角度后的行星位置”。地球的倾角还不在里面。
    push(revolutionMatrix(angles[body.id], body.distance));
    const tilt = body.id === "earth" ? state.obliquity : body.tilt;
    opaque.push(item("sphere", mult(top(), bodyMatrix(angles[`${body.id}Spin`], tilt, body.radius)), {
      tex: body.tex,
      useTex: 1,
      lit: 1,
    }));

    if (body.moon) {
      // 月球挂在地球公转这一级下面，形成第三级。
      push(moonOrbitMatrix(angles.moon, MOON_DISTANCE, MOON_INCLINATION));
      opaque.push(item("sphere", mult(top(), bodyMatrix(angles.moonSpin, 6.7, MOON_RADIUS)), {
        tex: "moon",
        useTex: 1,
        lit: 1,
      }));
      pop();
      if (state.showOrbits) {
        const tilted = mult(rotate(MOON_INCLINATION, vec3(1, 0, 0)), scale(MOON_DISTANCE, MOON_DISTANCE, MOON_DISTANCE));
        background.push(item("orbit", mult(top(), tilted)));
      }
    }

    if (body.ring) {
      // 环跟赤道走：乘倾角，不乘自转。绕 Y 自转不会改变赤道面。
      transparent.push(item("ring", mult(top(), rotate(tilt, vec3(0, 0, 1))), {
        tex: "saturnRing",
        useTex: 1,
        lit: 1,
        twoSided: 1,
      }));
    }

    if (body.id === "earth" && state.showAxis) {
      const axisScale = scale(body.radius, body.radius, body.radius);
      overlay.push(item("axis", mult(top(), mult(rotate(tilt, vec3(0, 0, 1)), axisScale))));
    }
    pop();
  }

  opaque.push(item("asteroids", rotate(angles.belt, vec3(0, 1, 0)), { lit: 1 }));
  return [...background, ...opaque, ...transparent, ...overlay];
}

/** 漫游关键帧。yaw 单调增加 360°，首尾姿态相同，循环时不会跳。 */
const TOUR_KEYS = [
  { u: 0, yaw: 32, pitch: 24, distance: 22 },
  { u: 0.25, yaw: 122, pitch: 38, distance: 30 },
  { u: 0.5, yaw: 212, pitch: 14, distance: 16 },
  { u: 0.75, yaw: 302, pitch: 32, distance: 28 },
  { u: 1, yaw: 392, pitch: 24, distance: 22 },
];

export function sampleTour(u) {
  const wrapped = ((u % 1) + 1) % 1;
  let index = 0;
  while (index < TOUR_KEYS.length - 2 && wrapped > TOUR_KEYS[index + 1].u) index += 1;
  const a = TOUR_KEYS[index];
  const b = TOUR_KEYS[index + 1];
  const raw = (wrapped - a.u) / (b.u - a.u);
  // 余弦平滑，关键帧之间速度两头慢、中间快，不会在节点上顿一下。
  const t = raw * raw * (3 - 2 * raw);
  return {
    yaw: a.yaw + (b.yaw - a.yaw) * t,
    pitch: a.pitch + (b.pitch - a.pitch) * t,
    distance: a.distance + (b.distance - a.distance) * t,
  };
}
