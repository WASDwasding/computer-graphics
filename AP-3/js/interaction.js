/**
 * 文件：js/interaction.js
 *
 * 鼠标和键盘只改 state，或通知 main.js 做拾取。
 * 左键拖动旋转相机；滚轮拉远拉近。
 * 单击（几乎没移动）才拾取，避免拖动时误选。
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
  let moved = false;
  let lastX = 0;
  let lastY = 0;
  let downX = 0;
  let downY = 0;

  function onPointerDown(event) {
    if (event.button !== 0) return;
    dragging = true;
    moved = false;
    lastX = event.clientX;
    lastY = event.clientY;
    downX = event.clientX;
    downY = event.clientY;
    canvas.focus();
  }

  function onPointerMove(event) {
    if (!dragging) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    if (Math.abs(event.clientX - downX) + Math.abs(event.clientY - downY) > 4) moved = true;
    if (dx === 0 && dy === 0) return;
    state.yaw += dx * 0.35;
    state.pitch += dy * 0.25;
    state.pitch = Math.max(-15, Math.min(80, state.pitch));
  }

  function endDrag(event) {
    if (!dragging) return;
    dragging = false;
    // 按下后几乎没动，当成点击拾取。
    if (!moved && event && event.type === "mouseup") {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      hooks.pick(x, y, rect.width, rect.height);
    }
  }

  function onWheel(event) {
    event.preventDefault();
    const dy = wheelPixels(event);
    const factor = Math.exp(dy * 0.0011);
    state.distance = Math.min(28, Math.max(5, state.distance * factor));
  }

  function onKeyDown(event) {
    if (ignoresShortcut(event.target)) return;
    if (event.code === "Space") {
      event.preventDefault();
      hooks.togglePause();
    } else if (event.key === "0") {
      event.preventDefault();
      hooks.clearSelection();
    }
  }

  canvas.addEventListener("mousedown", onPointerDown);
  window.addEventListener("mousemove", onPointerMove);
  window.addEventListener("mouseup", endDrag);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("keydown", onKeyDown);
}
