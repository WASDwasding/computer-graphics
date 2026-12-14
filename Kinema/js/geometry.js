(() => {
    "use strict";
    const L = globalThis.MotionLab;
    const { sub, cross, dot, unit } = L;
    function bevelBox() {
        const data = [], a = .5, b = .403;
        function face(points, direction) {
            let normal = unit(cross(sub(points[1], points[0]), sub(points[2], points[0])));
            if (dot(normal, direction) < 0) {
                points.reverse();
                normal = normal.map(v => -v);
            }
            for (let i = 1; i < points.length - 1; i++)
                for (const p of [points[0], points[i], points[i + 1]])
                    data.push(...p, ...normal);
        }
        for (let axis = 0; axis < 3; axis++)
            for (const s of [-1, 1]) {
                const j = (axis + 1) % 3, k = (axis + 2) % 3, d = [0, 0, 0];
                d[axis] = s;
                const corner = (u, v) => { const p = [0, 0, 0]; p[axis] = s * a; p[j] = u * b; p[k] = v * b; return p; };
                face([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], d);
                for (const t of [-1, 1]) {
                    const point = (cap, swap) => { const p = [0, 0, 0]; p[axis] = s * (swap ? b : a); p[j] = t * (swap ? a : b); p[k] = cap * b; return p; };
                    const n = d.slice();
                    n[j] = t;
                    face([point(-1, false), point(1, false), point(1, true), point(-1, true)], n);
                }
            }
        for (const x of [-1, 1])
            for (const y of [-1, 1])
                for (const z of [-1, 1])
                    face([[x * a, y * b, z * b], [x * b, y * a, z * b], [x * b, y * b, z * a]], [x, y, z]);
        return data;
    }
    function cylinder(n = 24) {
        const out = [];
        const v = (a, y, r, nx, ny) => [r * Math.cos(a), y, r * Math.sin(a), nx * Math.cos(a), ny, nx * Math.sin(a)];
        const bands = [[-.5, .90, -.465, 1, .64, -.77], [-.465, 1, .465, 1, 1, 0], [.465, 1, .5, .90, .64, .77]];
        for (let i = 0; i < n; i++) {
            const a = 2 * Math.PI * i / n, b = 2 * Math.PI * (i + 1) / n;
            for (const [y, r, h, s, nx, ny] of bands) {
                const p = v(a, y, r, nx, ny), q = v(b, y, r, nx, ny), u = v(a, h, s, nx, ny), w = v(b, h, s, nx, ny);
                out.push(...p, ...u, ...w, ...p, ...w, ...q);
            }
            for (const sn of [-1, 1]) {
                const p = v(a, sn * .5, .90, 0, sn), q = v(b, sn * .5, .90, 0, sn);
                out.push(0, sn * .5, 0, 0, sn, 0, ...(sn > 0 ? q : p), ...(sn > 0 ? p : q));
            }
        }
        return out;
    }
    function sphere() {
        const out = [];
        const vertex = (i, j) => { const t = Math.PI * i / 12, p = Math.PI * j / 10; const n = [Math.sin(t) * Math.cos(p), Math.cos(t), Math.sin(t) * Math.sin(p)]; return [...n, ...n]; };
        for (let i = 0; i < 12; i++)
            for (let j = 0; j < 20; j++) {
                const a = vertex(i, j), b = vertex(i + 1, j), c = vertex(i + 1, j + 1), d = vertex(i, j + 1);
                out.push(...a, ...c, ...b, ...a, ...d, ...c);
            }
        return out;
    }
    Object.assign(L, { meshData: { box: bevelBox(), cylinder: cylinder(), sphere: sphere() } });
})();
