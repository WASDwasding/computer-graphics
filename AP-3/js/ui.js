/**
 * 文件：js/ui.js
 *
 * 左侧参数面板。选中物体后，滑条读写该物体的材质；
 * 全局开关（三分量、着色模型、阴影参数）写 state。
 */

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function setRGB(idPrefix, rgb) {
  document.getElementById(`${idPrefix}-r`).value = String(Math.round(rgb[0] * 255));
  document.getElementById(`${idPrefix}-g`).value = String(Math.round(rgb[1] * 255));
  document.getElementById(`${idPrefix}-b`).value = String(Math.round(rgb[2] * 255));
}

function readRGB(idPrefix) {
  return [
    Number(document.getElementById(`${idPrefix}-r`).value) / 255,
    Number(document.getElementById(`${idPrefix}-g`).value) / 255,
    Number(document.getElementById(`${idPrefix}-b`).value) / 255,
  ];
}

export function bindUI(state, hooks) {
  const status = document.getElementById("status");
  const selectedLabel = document.getElementById("selected-label");

  function syncGlobal() {
    document.getElementById("enable-ambient").checked = state.enableAmbient;
    document.getElementById("enable-diffuse").checked = state.enableDiffuse;
    document.getElementById("enable-specular").checked = state.enableSpecular;
    document.getElementById("enable-shadow").checked = state.enableShadow;
    document.getElementById("enable-normal").checked = state.enableNormal;
    document.getElementById("shading-phong").checked = state.shading === "phong";
    document.getElementById("shading-blinn").checked = state.shading === "blinn";
    document.getElementById("shading-toon").checked = state.shading === "toon";
    document.getElementById("light-yaw").value = String(state.lightYaw);
    document.getElementById("light-pitch").value = String(state.lightPitch);
    document.getElementById("shadow-bias").value = String(state.shadowBias);
    document.getElementById("shadow-soft").value = String(state.shadowSoft);
    document.getElementById("point-intensity").value = String(state.pointIntensity);
    document.getElementById("light-yaw-value").textContent = `${state.lightYaw.toFixed(0)}°`;
    document.getElementById("light-pitch-value").textContent = `${state.lightPitch.toFixed(0)}°`;
    document.getElementById("shadow-bias-value").textContent = state.shadowBias.toFixed(4);
    document.getElementById("shadow-soft-value").textContent = String(state.shadowSoft);
    document.getElementById("point-intensity-value").textContent = state.pointIntensity.toFixed(1);
  }

  function syncMaterial() {
    const mat = hooks.getSelectedMaterial();
    const locked = !mat;
    document.getElementById("material-fields").classList.toggle("is-disabled", locked);
    selectedLabel.textContent = mat ? mat.name : "未选中（点击场景中的物体）";
    if (!mat) return;
    setRGB("ambient", mat.ambient);
    setRGB("diffuse", mat.diffuse);
    setRGB("specular", mat.specular);
    document.getElementById("shininess").value = String(mat.shininess);
    document.getElementById("shininess-value").textContent = String(Math.round(mat.shininess));
    document.getElementById("reflectivity").value = String(mat.reflectivity);
    document.getElementById("reflectivity-value").textContent = mat.reflectivity.toFixed(2);
    document.getElementById("use-texture").checked = mat.useTexture;
    document.getElementById("use-normal-map").checked = mat.useNormal;
  }

  function sync() {
    syncGlobal();
    syncMaterial();
  }

  document.getElementById("enable-ambient").addEventListener("change", (e) => {
    state.enableAmbient = e.target.checked;
  });
  document.getElementById("enable-diffuse").addEventListener("change", (e) => {
    state.enableDiffuse = e.target.checked;
  });
  document.getElementById("enable-specular").addEventListener("change", (e) => {
    state.enableSpecular = e.target.checked;
  });
  document.getElementById("enable-shadow").addEventListener("change", (e) => {
    state.enableShadow = e.target.checked;
  });
  document.getElementById("enable-normal").addEventListener("change", (e) => {
    state.enableNormal = e.target.checked;
  });

  for (const name of ["phong", "blinn", "toon"]) {
    document.getElementById(`shading-${name}`).addEventListener("change", () => {
      if (!document.getElementById(`shading-${name}`).checked) return;
      state.shading = name;
    });
  }

  document.getElementById("light-yaw").addEventListener("input", (e) => {
    state.lightYaw = Number(e.target.value);
    document.getElementById("light-yaw-value").textContent = `${state.lightYaw.toFixed(0)}°`;
  });
  document.getElementById("light-pitch").addEventListener("input", (e) => {
    state.lightPitch = Number(e.target.value);
    document.getElementById("light-pitch-value").textContent = `${state.lightPitch.toFixed(0)}°`;
  });
  document.getElementById("shadow-bias").addEventListener("input", (e) => {
    state.shadowBias = Number(e.target.value);
    document.getElementById("shadow-bias-value").textContent = state.shadowBias.toFixed(4);
  });
  document.getElementById("shadow-soft").addEventListener("input", (e) => {
    state.shadowSoft = Number(e.target.value);
    document.getElementById("shadow-soft-value").textContent = String(state.shadowSoft);
  });
  document.getElementById("point-intensity").addEventListener("input", (e) => {
    state.pointIntensity = Number(e.target.value);
    document.getElementById("point-intensity-value").textContent = state.pointIntensity.toFixed(1);
  });

  function bindMaterialRGB(prefix, key) {
    for (const ch of ["r", "g", "b"]) {
      document.getElementById(`${prefix}-${ch}`).addEventListener("input", () => {
        const mat = hooks.getSelectedMaterial();
        if (!mat) return;
        mat[key] = readRGB(prefix);
      });
    }
  }
  bindMaterialRGB("ambient", "ambient");
  bindMaterialRGB("diffuse", "diffuse");
  bindMaterialRGB("specular", "specular");

  document.getElementById("shininess").addEventListener("input", (e) => {
    const mat = hooks.getSelectedMaterial();
    if (!mat) return;
    mat.shininess = clamp(Number(e.target.value), 1, 128);
    document.getElementById("shininess-value").textContent = String(Math.round(mat.shininess));
  });
  document.getElementById("reflectivity").addEventListener("input", (e) => {
    const mat = hooks.getSelectedMaterial();
    if (!mat) return;
    mat.reflectivity = clamp(Number(e.target.value), 0, 1);
    document.getElementById("reflectivity-value").textContent = mat.reflectivity.toFixed(2);
  });
  document.getElementById("use-texture").addEventListener("change", (e) => {
    const mat = hooks.getSelectedMaterial();
    if (!mat) return;
    mat.useTexture = e.target.checked;
  });
  document.getElementById("use-normal-map").addEventListener("change", (e) => {
    const mat = hooks.getSelectedMaterial();
    if (!mat) return;
    mat.useNormal = e.target.checked;
  });

  document.getElementById("reset-view").addEventListener("click", () => hooks.resetView());
  document.getElementById("clear-selection").addEventListener("click", () => hooks.clearSelection());

  sync();
  return {
    sync,
    setStatus(text) {
      status.textContent = text;
    },
  };
}
