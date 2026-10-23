/**
 * 文件：js/ui.js
 *
 * 左侧面板。控件在 index.html，这里把滑条读进 state，并把键盘改过的状态写回控件。
 * 公转速度、自转速度、地轴倾角变了都不重算网格，下一帧用新的矩阵画即可。
 */

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function bindUI(state, hooks) {
  const orbitSpeed = document.getElementById("orbit-speed");
  const spinSpeed = document.getElementById("spin-speed");
  const obliquity = document.getElementById("obliquity");
  const showOrbits = document.getElementById("show-orbits");
  const showAxis = document.getElementById("show-axis");
  const touring = document.getElementById("touring");
  const status = document.getElementById("status");
  const formula = document.getElementById("formula");

  function write(id, text) {
    document.getElementById(id).textContent = text;
  }

  function sync() {
    orbitSpeed.value = String(state.orbitSpeed);
    spinSpeed.value = String(state.spinSpeed);
    obliquity.value = String(state.obliquity);
    showOrbits.checked = state.showOrbits;
    showAxis.checked = state.showAxis;
    touring.checked = state.touring;
    document.getElementById("proj-perspective").checked = state.projection === "perspective";
    document.getElementById("proj-ortho").checked = state.projection === "ortho";
    write("orbit-speed-value", `${state.orbitSpeed.toFixed(1)}×`);
    write("spin-speed-value", `${state.spinSpeed.toFixed(1)}×`);
    write("obliquity-value", `${state.obliquity.toFixed(1)}°`);
    formula.textContent = "地球先在自身矩阵里做 Rz(倾角) × Ry(自转)，再左乘公转 Ry(θ) × T(r)。月球轨道是手造的 Rx(5.14°) × Ry(θ) × T(r)。";
  }

  orbitSpeed.addEventListener("input", () => {
    state.orbitSpeed = clamp(Number(orbitSpeed.value), 0, 3);
    write("orbit-speed-value", `${state.orbitSpeed.toFixed(1)}×`);
  });
  spinSpeed.addEventListener("input", () => {
    state.spinSpeed = clamp(Number(spinSpeed.value), 0, 3);
    write("spin-speed-value", `${state.spinSpeed.toFixed(1)}×`);
  });
  obliquity.addEventListener("input", () => {
    state.obliquity = clamp(Number(obliquity.value), 0, 90);
    write("obliquity-value", `${state.obliquity.toFixed(1)}°`);
  });
  showOrbits.addEventListener("change", () => {
    state.showOrbits = showOrbits.checked;
  });
  showAxis.addEventListener("change", () => {
    state.showAxis = showAxis.checked;
  });
  touring.addEventListener("change", () => {
    hooks.setTouring(touring.checked);
  });
  for (const name of ["perspective", "ortho"]) {
    document.getElementById(`proj-${name}`).addEventListener("change", () => {
      if (!document.getElementById(`proj-${name}`).checked) return;
      state.projection = name;
    });
  }
  document.getElementById("reset-view").addEventListener("click", () => {
    hooks.resetView();
  });

  sync();
  return {
    sync,
    setStatus(text) {
      status.textContent = text;
    },
  };
}
