(() => {
    "use strict";
    const lab = globalThis.MotionLab = {};
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const mix = (a, b, t) => a + (b - a) * t;
    const rad = d => d * Math.PI / 180;
    const deg = r => r * 180 / Math.PI;
    const wrap = a => ((a + 180) % 360 + 360) % 360 - 180;
    const add = (a, b) => a.map((x, i) => x + b[i]);
    const sub = (a, b) => a.map((x, i) => x - b[i]);
    const mul = (a, k) => a.map(x => x * k);
    const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const norm = a => Math.hypot(...a);
    const unit = (a, fallback = [0, 1, 0]) => norm(a) > 1e-10 ? mul(a, 1 / norm(a)) : fallback.slice();
    const dist = (a, b) => norm(sub(a, b));
    const vmix = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
    const smooth = t => t * t * (3 - 2 * t);
    const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    function product(a, b) {
        const c = new Array(16);
        for (let j = 0; j < 16; j += 4) {
            for (let i = 0; i < 4; i++)
                c[j + i] = a[i] * b[j] + a[i + 4] * b[j + 1] + a[i + 8] * b[j + 2] + a[i + 12] * b[j + 3];
        }
        return c;
    }
    const compose = (...terms) => terms.reduce(product);
    const translation = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
    const scale = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
    function rx(d) { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; }
    function ry(d) { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; }
    function rz(d) { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
    const position = m => m.slice(12, 15);
    function point(m, [x, y, z]) {
        return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
    }
    function inverseRigid(m) {
        const r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1];
        const t = point(r, mul(position(m), -1));
        r.splice(12, 3, ...t);
        return r;
    }
    function lookAt(eye, at, up = [0, 1, 0]) {
        const z = unit(sub(eye, at)), x = unit(cross(up, z)), y = cross(z, x);
        return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
    }
    function ortho(l, r, b, t, n, f) {
        return [2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0, -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1];
    }
    function between(a, b, radius) {
        const d = sub(b, a), y = unit(d), x = unit(cross(Math.abs(y[2]) > .94 ? [1, 0, 0] : [0, 0, 1], y)), z = cross(x, y);
        const mid = vmix(a, b, .5);
        return [...mul(x, radius), 0, ...mul(y, norm(d)), 0, ...mul(z, radius), 0, ...mid, 1];
    }
    class MatrixStack {
        constructor() { this.items = [identity()]; }
        push(local) { const world = product(this.items[this.items.length - 1], local); this.items.push(world); return world; }
        pop() { if (this.items.length === 1)
            throw Error("矩阵栈下溢"); this.items.pop(); }
    }
    Object.assign(lab, { clamp, mix, rad, deg, wrap, add, sub, mul, dot, cross, norm, unit, dist, vmix, smooth, identity, product, compose, translation, scale, rx, ry, rz, position, point, inverseRigid, lookAt, ortho, between, MatrixStack });
})();
