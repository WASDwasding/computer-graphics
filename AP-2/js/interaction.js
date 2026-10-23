/**
 * 文件：js/interaction.js
 *
 * 鼠标和键盘只改 state，不画场景。
 * 左键拖动、滚轮会把正在播放的漫游停掉，改由当前的 yaw / pitch / distance 接管。
 * 停掉的那一帧不改角度，所以画面不会跳。
 * 空格再把漫游打开。真正开始混合回路径的逻辑在 main.js。
 *
 * O 键在正交和透视之间切换。两种投影用同一个观察矩阵，方便对比。
 */

function ignoresShortcut(target) {
  if (!target || !target.tagName) return false;
  const tag = target.tagName;
  if (tag === "SELECT" || tag === "TEXTAREA" || tag === "BUTTON" || tag === "A") return true;
  if (tag === "INPUT") {
    const type = (target.type || "").toLowerCase();
    return type === "text" || type === "number" || type === "checkbox" || type === "radio";
  }
  return false;
}

function wheelPixels(event) {
  let dy = event.deltaY;
  if (event.deltaMode === 1) dy *= 16;
  if (event.deltaMode === 2) dy *= 400;
  return dy;
}

export function bindInteraction(canvas, state, hooks) {
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  function onPointerDown(event) {
    if (event.button !== 0) return;
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.focus();
  }

  function onPointerMove(event) {
    if (!dragging) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    if (dx === 0 && dy === 0) return;
    // 真正拖动了才接管。单纯点一下画布只是为了聚焦，漫游继续。
    hooks.releaseTour();
    state.yaw += dx * 0.35;
    state.pitch += dy * 0.25;
    state.pitch = Math.max(-85, Math.min(85, state.pitch));
  }

  function endDrag() {
    dragging = false;
  }

  function onWheel(event) {
    event.preventDefault();
    hooks.releaseTour();
    const dy = wheelPixels(event);
    const factor = Math.exp(dy * 0.0011);
    // 向下滚 dy > 0，factor > 1，相机拉远。
    state.distance = Math.min(55, Math.max(3, state.distance * factor));
  }

  function onKeyDown(event) {
    if (ignoresShortcut(event.target)) return;
    if (event.code === "KeyO" || event.key === "o" || event.key === "O") {
      event.preventDefault();
      hooks.toggleProjection();
    } else if (event.code === "Space") {
      event.preventDefault();
      hooks.toggleTour();
    }
  }

  canvas.addEventListener("mousedown", onPointerDown);
  window.addEventListener("mousemove", onPointerMove);
  window.addEventListener("mouseup", endDrag);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("keydown", onKeyDown);
}
