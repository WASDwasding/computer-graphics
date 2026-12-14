(() => {
    "use strict";
    const L = globalThis.MotionLab;
    const { mix, smooth, sign, size, sides, plant, solveAnalytic, clamp } = L;
    class Gait {
        constructor(z, x = 0) {
            this.x = x;
            this.feet = plant(z, x);
            this.next = "l";
            this.swing = null;
            this.phase = 0;
            this.landings = [];
            this.support = "both";
            this.lastStep = 0;
        }
        plan(destination, step) {
            const s = this.next, other = s === "l" ? "r" : "l", feet = this.feet;
            const delta = destination - feet[other][2];
            const end = feet[other][2] + Math.sign(delta) * Math.min(Math.abs(delta), step);
            if (Math.abs(end - feet[s][2]) < 1e-7) {
                if (Math.abs(feet[other][2] - destination) < 1e-7)
                    return false;
                this.next = other;
                return this.plan(destination, step);
            }
            this.swing = { s, other, from: feet[s][2], end };
            this.phase = 0;
            this.support = other;
            return true;
        }
        advance(dt, destination, params, oneStep = false) {
            let time = dt;
            while (time > 1e-8) {
                if (!this.swing && !this.plan(destination, params.step)) {
                    this.support = "both";
                    return true;
                }
                const { s, other, from, end } = this.swing;
                const used = Math.min(time, (1 - this.phase) / params.cadence);
                this.phase = Math.min(1, this.phase + used * params.cadence);
                time -= used;
                const t = this.phase;
                this.feet[s] = [this.x + sign(s) * size.hip, size.ankle + params.lift * Math.sin(Math.PI * t) ** 2, mix(from, end, smooth(t))];
                if (t > 1 - 1e-8) {
                    this.feet[s][1] = size.ankle;
                    this.feet[s][2] = end;
                    this.lastStep = Math.abs(end - this.feet[other][2]);
                    this.landings.push({ side: s, point: this.feet[s].slice(), spacing: this.lastStep });
                    if (this.landings.length > 48)
                        this.landings.shift();
                    this.next = other;
                    this.swing = null;
                    this.phase = 0;
                    this.support = "both";
                    if (oneStep)
                        return true;
                }
            }
            return !this.swing && sides.every(s => Math.abs(this.feet[s][2] - destination) < 1e-7);
        }
        pose(p, carrying = false) {
            const { l, r } = this.feet, spread = Math.abs(l[2] - r[2]);
            p.x = this.x;
            p.y = size.stand - .18 * spread;
            p.z = (l[2] + r[2]) * .5;
            p.spineLean = 0;
            p.spinePitch = spread * 7;
            for (const s of sides) {
                solveAnalytic(p, s, this.feet[s], true);
                if (s === "r" && carrying)
                    continue;
                const phase = this.feet[s][2] - p.z;
                p[s + "ArmYaw"] = sign(s) * 10;
                p[s + "Arm"] = -15 - phase * 105;
                p[s + "Elbow"] = 38 + phase * 17;
            }
            if (carrying)
                solveAnalytic(p, "r", carryTarget(p));
        }
    }
    const carryTarget = p => [p.x - .43, p.y + .24, p.z + .29];
    // Time-aware monotone slopes, so inserting a key never retimes the surrounding poses.
    function tangent(frames, i, k, at) {
        if (i === 0 || i === frames.length - 1) return 0;
        const h0 = at(i) - at(i-1), h1 = at(i+1) - at(i);
        const a = (frames[i][k] - frames[i-1][k]) / h0;
        const b = (frames[i+1][k] - frames[i][k]) / h1;
        const w0 = 2*h1+h0, w1 = h1+2*h0;
        return a*b > 0 ? (w0+w1)/(w0/a+w1/b) : 0;
    }
    function sample(frames, time, method, keyTimes) {
        if (!frames.length) return null;
        const at = i => keyTimes ? keyTimes[i] : i;
        const last = frames.length - 1;
        if (time <= at(0)) return {...frames[0]};
        if (time >= at(last)) return {...frames[last]};
        let i = 0, hi = last;
        while (hi - i > 1) {
            const mid = (i+hi) >> 1;
            if (at(mid) <= time) i = mid; else hi = mid;
        }
        const h = at(i+1) - at(i), u = (time-at(i))/h;
        if (!u) return {...frames[i]};
        const a = frames[i], b = frames[i + 1], out = {};
        for (const k of Object.keys(a)) {
            if (method === "linear")
                out[k] = mix(a[k], b[k], u);
            else {
                const v = 1 - u, p1 = a[k] + h * tangent(frames, i, k, at) / 3, p2 = b[k] - h * tangent(frames, i + 1, k, at) / 3;
                out[k] = v * v * v * a[k] + 3 * v * v * u * p1 + 3 * v * u * u * p2 + u * u * u * b[k];
            }
        }
        return out;
    }
    // Self-collision proxies follow the same rigid frames as the visible meshes.
    // Adjacent parts intentionally overlap at their joint and are not tested against each other.
    const collider = (f, center, dims, label) => ({
        p: L.point(f, center), e: dims.map(n => Math.max(.003, n / 2 - .004)),
        axes: [f.slice(0, 3), f.slice(4, 7), f.slice(8, 11)], label
    });
    function intersectOBB(a, b) {
        const d = L.sub(b.p, a.p);
        if (L.dot(d, d) > (Math.hypot(...a.e) + Math.hypot(...b.e)) ** 2) return false;
        const axes = [...a.axes, ...b.axes];
        for (const v of a.axes) for (const w of b.axes) axes.push(L.cross(v, w));
        return axes.every(axis => {
            if (L.dot(axis, axis) < 1e-8) return true;
            const radius = q => q.axes.reduce((n, v, i) => n + Math.abs(L.dot(axis, v)) * q.e[i], 0);
            return Math.abs(L.dot(axis, d)) + 1e-7 < radius(a) + radius(b);
        });
    }
    function freeClawLayout(grip, side) {
        const shift = .040 * sign(side), gap = .088 - .025 * grip / 100;
        return [
            { p: [shift,.075,0], d: [.142,.065,.106], type: "palm" },
            ...[-1,1].flatMap(sn => [
                { p: [shift+sn*gap*.5,.066,0], d: [gap+.02,.028,.06], type: "link" },
                { p: [shift+sn*gap,-.002,0], d: [.031,.117,.059], type: "finger" },
                { p: [shift+sn*gap,-.047,.002], d: [.034,.034,.062], type: "pad" }
            ])
        ];
    }
    function poseConflict(p, upright = false, posedRig) {
        const f = posedRig ? posedRig.frames : L.skeleton(p).frames;
        const protectedParts = [
            collider(f.pelvis, [0,.015,0], [.29,.16,.21], "骨盆"),
            collider(f.spine, [0,.39,-.015], [.443,.295,.245], "躯干"),
            collider(f.head, [0,.079,.005], [.357,.244,.269], "头部")
        ];
        const arms = [];
        for (const s of sides) {
            const side = s === "r" ? "右" : "左";
            protectedParts.push(
                collider(f[s+"Hip"], [0,-.218,0], [.161,.318,.164], side+"大腿"),
                collider(f[s+"Knee"], [0,0,0], [.155,.174,.174], side+"膝"),
                collider(f[s+"Knee"], [0,-.193,.012], [.151,.267,.152], side+"小腿"),
                collider(f[s+"Ankle"], [0,-.043,.047], [.17,.10,.271], side+"脚"));
            const hand = f[s+"Hand"], angle = s === "r" ? p.grip : 63;
            const clawParts = s === "r" && upright ?
                L.jawLayout(angle).map(x => collider(L.translation(...L.gripCenter(hand)), x.p, x.d, side+"夹爪")) :
                freeClawLayout(angle, s).map(x => collider(hand, x.p, x.d, side+"夹爪"));
            arms.push([collider(f[s+"Elbow"], [0,-.169,0], [.139,.257,.142], side+"前臂"), ...clawParts]);
        }
        for (const arm of arms) for (const a of arm) for (const b of protectedParts)
            if (!a.label.endsWith("前臂") && intersectOBB(a, b)) return { parts: [a.label, b.label] };
        for (const a of arms[0]) for (const b of arms[1])
            if (intersectOBB(a, b)) return { parts: [a.label, b.label] };
        return null;
    }
    function sweepTimeline(frames, from, to, method, upright = false, keyTimes) {
        const steps = Math.max(1, Math.ceil(Math.abs(to - from) * 120));
        let safe = null;
        for (let i = 0; i <= steps; i++) {
            const time = mix(from, to, i / steps), pose = sample(frames, time, method, keyTimes);
            if (!pose) break;
            const hit = poseConflict(pose, upright);
            if (hit) return { safe, hit: { ...hit, time } };
            safe = { time, pose };
        }
        return { safe, hit: null };
    }
    Object.assign(L, { Gait, carryTarget, sample, freeClawLayout, poseConflict, sweepTimeline });
})();
