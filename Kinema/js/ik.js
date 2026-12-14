(() => {
    "use strict";
    const L = globalThis.MotionLab;
    const { clamp, mix, rad, deg, wrap, add, sub, mul, dist, dot, norm, unit, vmix, point, inverseRigid, controls, limb, setAngle, skeleton, size, sign, sides } = L;
    const limit = (key, value) => clamp(value, controls[key].min, controls[key].max);
    const along = (origin, toward, length, fallback) => add(origin, mul(unit(sub(toward, origin), fallback), length));
    const dir2 = a => [Math.sin(rad(a)), Math.cos(rad(a))];
    const bearing = v => deg(Math.atan2(v[0], v[1]));
    function planes(v, chain, previous) {
        const radius = Math.hypot(v[0], v[2]);
        if (radius < 1e-8)
            return [previous];
        const az = deg(Math.atan2(v[0], v[2]));
        return [az, wrap(az + 180)].map(a => limit(chain.yaw, a));
    }
    function planarTarget(v, yaw) { return [v[0] * Math.sin(rad(yaw)) + v[2] * Math.cos(rad(yaw)), -v[1]]; }
    function tip2(chain, swing, bend) {
        return add(mul(dir2(swing), chain.lengths[0]), mul(dir2(swing + chain.direction * bend), chain.lengths[1]));
    }
    function storeLimb(p, chain, yaw, swing, bend) {
        setAngle(p, chain.yaw, yaw);
        setAngle(p, chain.swing, swing);
        setAngle(p, chain.bend, bend);
        if (chain.direction < 0)
            setAngle(p, chain.swing[0] + "Ankle", p[chain.bend] - p[chain.swing]);
    }
    function solveAnalytic(p, s, target, leg = false) {
        const chain = limb(p, s, leg), v = point(inverseRigid(chain.base), target);
        const [a, b] = chain.lengths;
        let best = null;
        for (const yaw of planes(v, chain, p[chain.yaw])) {
            const goal = planarTarget(v, yaw);
            const bend = limit(chain.bend, deg(Math.acos(clamp((dot(goal, goal) - a * a - b * b) / (2 * a * b), -1, 1))));
            const turn = rad(bend * chain.direction);
            const heading = norm(goal) < 1e-8 ? 0 : bearing(goal);
            const swing = limit(chain.swing, wrap(heading - deg(Math.atan2(b * Math.sin(turn), a + b * Math.cos(turn)))));
            const [h, down] = tip2(chain, swing, bend);
            const local = [h * Math.sin(rad(yaw)), -down, h * Math.cos(rad(yaw))];
            const error = dist(local, v);
            const cost = error + 1e-6 * (Math.abs(yaw - p[chain.yaw]) + .4 * Math.abs(swing - p[chain.swing]) + .15 * Math.abs(yaw));
            if (!best || cost < best.cost)
                best = { yaw, swing, bend, error, cost };
        }
        storeLimb(p, chain, best.yaw, best.swing, best.bend);
        return { error: best.error, reachable: best.error <= .012 };
    }
    // Tip-to-base length projections in world coordinates. Each branch proposes a new shared base.
    function backwards(points, target, lengths) {
        const next = points.map(v => v.slice());
        next[next.length - 1] = target.slice();
        for (let i = lengths.length - 1; i >= 0; i--)
            next[i] = along(next[i + 1], points[i], lengths[i], unit(sub(points[i], points[i + 1])));
        return next;
    }
    // In the return pass the rigid hip/shoulder frames are known. Project the two bones
    // into the selected hinge plane and enforce the angular intervals on each iteration.
    function fabrikLimb(p, side, target, leg, iterations) {
        const c = limb(p, side, leg), v = point(inverseRigid(c.base), target), [a, b] = c.lengths;
        let best;
        const minLength = Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(rad(controls[c.bend].max)));
        for (const yaw of planes(v, c, p[c.yaw])) {
            const raw = planarTarget(v, yaw), len = norm(raw);
            const goal = mul(unit(raw, [0, 1]), clamp(len, minLength, a + b)), heading = bearing(goal);
            let swing = p[c.swing], bend = p[c.bend], elbow = mul(dir2(swing), a);
            if (len >= a + b - 1e-7) {
                swing = limit(c.swing, heading);
                bend = 0;
            }
            else {
                const pole = (goal[0] * elbow[1] - goal[1] * elbow[0]) * c.direction;
                if (pole < .005 || bend < 2) {
                    swing = limit(c.swing, wrap(heading - c.direction * 32));
                    elbow = mul(dir2(swing), a);
                }
                for (let i = 0; i < iterations; i++) {
                    const back = along(goal, elbow, b, dir2(swing + 180));
                    swing = limit(c.swing, bearing(back));
                    elbow = mul(dir2(swing), a);
                    bend = limit(c.bend, c.direction * wrap(bearing(sub(goal, elbow)) - swing));
                    if (dist(tip2(c, swing, bend), goal) < .00008)
                        break;
                }
            }
            const [h, d] = tip2(c, swing, bend);
            const score = dist([h * Math.sin(rad(yaw)), -d, h * Math.cos(rad(yaw))], v) +
                .000003 * (Math.abs(yaw - p[c.yaw]) + .4 * Math.abs(swing - p[c.swing]));
            if (!best || score < best.score)
                best = { score, yaw, swing, bend };
        }
        storeLimb(p, c, best.yaw, best.swing, best.bend);
    }
    function solveBody(p, target, anchors, rest) {
        const start = [rest.x, rest.y, rest.z];
        const reach = sub(target, [rest.x - size.shoulder, rest.y + size.chest, rest.z]);
        const preferred = [rest.x + clamp(reach[0] * .15, -.13, .13),
            rest.y - clamp((-reach[1] - .44) * .24, 0, .13), rest.z + clamp(reach[2] * .15, -.13, .13)];
        const lean = clamp(-reach[0] * 22, -17, 17), pitch = clamp(reach[2] * 23, -15, 22);
        let passes = 0;
        for (; passes < 24; passes++) {
            const { points: q } = skeleton(p), old = [p.x, p.y, p.z];
            const arm = backwards([q.pelvis, q.chest, q.rShoulder, q.rElbow, q.rHand], target, [size.chest, size.shoulder, size.upperArm, size.forearm]);
            const shoulderCorrection = sub(arm[2], q.rShoulder);
            const hips = sides.map(s => {
                const branch = backwards([q[s + "Hip"], q[s + "Knee"], q[s + "Ankle"]], anchors[s], [size.thigh, size.shin]);
                return sub(branch[0], [sign(s) * size.hip, 0, 0]);
            });
            const proposal = add(mul(arm[0], .48), mul(add(hips[0], hips[1]), .26));
            const next = vmix(proposal, preferred, .19);
            p.x = clamp(next[0], start[0] - .24, start[0] + .24);
            p.z = clamp(next[2], start[2] - .24, start[2] + .24);
            // Keep both fixed feet within leg extension, including lateral root translation.
            let ceiling = rest.y + .035;
            for (const s of sides) {
                const dx = p.x + sign(s) * size.hip - anchors[s][0], dz = p.z - anchors[s][2];
                ceiling = Math.min(ceiling, anchors[s][1] + Math.sqrt(Math.max(.01, (size.thigh + size.shin - .012) ** 2 - dx * dx - dz * dz)));
            }
            p.y = clamp(next[1], Math.min(rest.y - .18, ceiling), ceiling);
            setAngle(p, "spineLean", mix(p.spineLean - deg(shoulderCorrection[0] / size.chest) * .45, lean, .22));
            setAngle(p, "spinePitch", mix(p.spinePitch + deg(shoulderCorrection[2] / size.chest) * .45, pitch, .22));
            fabrikLimb(p, "r", target, false, 12);
            for (const s of sides)
                fabrikLimb(p, s, anchors[s], true, 12);
            const now = skeleton(p).points;
            if (dist(now.rHand, target) < .002 && dist(now.rAnkle, anchors.r) < .001 && dist(now.lAnkle, anchors.l) < .001 &&
                dist(old, [p.x, p.y, p.z]) < .0002 && Math.abs(p.spineLean - lean) + Math.abs(p.spinePitch - pitch) < .18) {
                passes++;
                break;
            }
        }
        fabrikLimb(p, "r", target, false, 80);
        for (const s of sides)
            fabrikLimb(p, s, anchors[s], true, 80);
        const q = skeleton(p).points, error = dist(q.rHand, target);
        return { error, reachable: error <= .012, footErrors: sides.map(s => dist(q[s + "Ankle"], anchors[s])), passes };
    }
    Object.assign(L, { solveAnalytic, solveBody });
})();
