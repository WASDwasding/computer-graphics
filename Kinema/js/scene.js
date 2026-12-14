(() => {
    "use strict";
    const L = globalThis.MotionLab;
    const { identity, product, translation: T, scale: S, rz, between, sign, cell } = L;
    const paint = { shell: "#e5eae5", white: "#ffffff", gold: "#f4a22b", amber: "#ffb747", joint: "#313131", rubber: "#181818", steel: "#809798", edge: "#bac9c7", teal: "#397f7a", aqua: "#72f4d1", ink: "#272727", violet: "#a460e0" };
    function scene(batch, world, rig, opts) {
        const c = paint, base = identity();
        const part = (mesh, frame, xyz, dim, color, turn, mat = 0) => {
            let m = product(frame, T(...xyz));
            if (turn)
                m = product(m, turn);
            batch(mesh, product(m, S(...dim)), color, mat);
        };
        const box = (f, p, d, color, turn, mat) => part("box", f, p, d, color, turn, mat);
        const cyl = (f, p, d, color, turn, mat) => part("cylinder", f, p, d, color, turn, mat);
        const orb = (p, r, color, mat) => part("sphere", base, p, [r, r, r], color, null, mat);
        const rod = (a, b, r, color, mat = 0) => { if (L.dist(a, b) > 1e-6)
            batch("cylinder", between(a, b, r), color, mat); };
        box(base, [0, -.225, 0], [80, .10, 80], "#181818", null, 4);
        box(base, [-.44, -.105, -.02], [2.81, .194, 4.04], "#809798", null, 5);
        box(base, [-.44, -.042, -.02], [2.78, .077, 4.00], "#bac9c7", null, 1);
        for (const x of [-.315, .315])
            box(base, [x, .001, -.06], [.012, .005, 3.21], "#809798");
        for (let z = -1.65; z < 1.55; z += .22)
            box(base, [0, .002, z], [.025, .007, .10], c.ink);
        for (const z of [cell.pickZ, cell.binZ]) {
            for (const x of [-.29, .29])
                box(base, [x, .005, z], [.15, .012, .032], c.teal);
        }
        if (opts.danceLight > .08) {
            const alpha = opts.danceLight * (.65 + .35 * opts.beat);
            for (let i=0;i<28;i++) {
                const a=i*Math.PI/14;
                const color=i%4<2 ? "#777be9" : "#6be2cb";
                const radius=.87 + .05*Math.sin(a*4+opts.beat*3);
                box(base,[Math.cos(a)*radius,.011,Math.sin(a)*radius],[.045*alpha,.012,.045*alpha],color,null,2);
            }
        }
        // Benchtop, frame, apron, feet and edge markings.
        const a = cell.table, table = T(a.x + (opts.tableShift || 0), 0, a.z);
        box(table, [0, a.top - .038, 0], [a.w, .076, a.d], c.shell);
        box(table, [0, a.top - .085, 0], [a.w - .04, .052, a.d - .045], c.ink);
        for (const x of [-.35, .35])
            for (const z of [-.29, .29]) {
                box(table, [x, .383, z], [.072, .75, .07], c.steel);
                box(table, [x, .043, z], [.105, .078, .102], c.ink);
            }
        for (const x of [-.35, .35])
            box(table, [x, .22, 0], [.044, .045, .60], c.steel);
        box(table, [0, .22, -.29], [.72, .045, .04], c.steel);
        box(table, [.453, .80, .165], [.014, .026, .19], c.gold);
        const b = cell.bin, bin = T(b.x + (opts.binShift || 0), 0, b.z);
        for (const x of [-.237, .237])
            for (const z of [-.236, .236])
                box(bin, [x, .16, z], [.066, .32, .068], c.joint);
        box(bin, [0, .33, 0], [b.w + .075, .07, b.d + .075], c.steel);
        box(bin, [0, .404, 0], [b.w, .092, b.d], "#48887e");
        for (const sn of [-1, 1]) {
            box(bin, [sn * (b.w / 2 - .018), .571, 0], [.036, .285, b.d], "#52988b");
            box(bin, [0, .571, sn * (b.d / 2 - .018)], [b.w, .285, .036], "#549c8e");
            box(bin, [sn * b.w / 2, b.rim, 0], [.057, .045, b.d + .055], "#b2d4ba");
            box(bin, [0, b.rim, sn * b.d / 2], [b.w + .055, .045, .056], "#b2d4ba");
            for (const z of [-.23, -.12, .12, .23])
                box(bin, [sn * (b.w / 2 + .004), .55, z], [.018, .20, .023], "#408477");
        }
        box(bin, [0, .61, b.d / 2 + .003], [.19, .047, .011], c.joint);
        const cube = world.cube.matrix;
        box(cube, [0, 0, 0], [.20, .20, .20], "#ed8130");
        for (const sn of [-1, 1]) {
            box(cube, [sn * .101, .036, 0], [.002, .035, .174], c.amber);
            box(cube, [0, .036, sn * .101], [.174, .035, .002], c.amber);
        }
        box(cube, [.021, .101, 0], [.075, .003, .11], "#ffe0a2");
        const f = rig.frames, q = rig.points;
        function bones(model, color, comparison = false) {
            function walk(node, parent) {
                const activeArm = !comparison && ["rElbow", "rHand"].includes(node.id);
                if (parent)
                    rod(model[parent], model[node.id], comparison ? .011 : .022, activeArm ? "#b78135" : color, comparison ? 3 : 0);
                const root = !comparison && node.id === "pelvis";
                orb(model[node.id], comparison ? .018 : root ? .057 : .038, root || node.id === "rHand" ? c.gold : color, comparison ? 3 : 0);
                for (const child of node.children)
                    walk(child, node.id);
            }
            walk(L.tree, null);
            if (!comparison) {
                for (const s of L.sides)
                    rod(model[s + "Ankle"], L.point(f[s + "Ankle"], [0, -.06, .14]), .024, color);
                rod(model.head, L.point(f.head, [0, .14, .03]), .034, color);
            }
        }
        if (opts.bones)
            bones(q, "#71d3a0");
        else {
            box(f.pelvis, [0, .015, 0], [.44, .175, .243], c.joint);
            box(f.pelvis, [0, .03, .088], [.361, .116, .115], c.shell);
            box(f.pelvis, [0, .046, .148], [.145, .04, .014], c.teal);
            cyl(f.spine, [0, .184, 0], [.109, .24, .102], c.rubber);
            for (const h of [.135, .18, .224])
                cyl(f.spine, [0, h, 0], [.118, .023, .113], c.steel);
            const pop = Math.max(0, rig.chestPop || 0);
            const thrust = pop * .14;
            const swell = 1 + pop * .18;
            box(f.spine, [0, .39, -.015], [.443, .295, .245], c.shell);
            box(f.spine, [0, .486, .03 + thrust], [.488 * swell, .164 * swell, .27 * swell], c.gold);
            box(f.spine, [0, .435, .143 + thrust], [.34 * swell, .135 * swell, .046 * swell], c.amber);
            box(f.spine, [0, .446, .171 + thrust], [.149, .044, .01], c.ink);
            for (const x of [-.046, -.018, .010, .038])
                box(f.spine, [x, .446, .178 + thrust], [.014, .017, .006], c.aqua, null, 2);
            box(f.spine, [0, .39, -.161], [.304, .226, .088], c.joint);
            for (const y of [.335, .38, .425])
                box(f.spine, [0, y, -.208], [.237, .015, .014], c.steel);
            cyl(f.chest, [0, .084, 0], [.071, .139, .068], c.joint);
            box(f.head, [0, .079, .005], [.357, .244, .269], c.amber);
            box(f.head, [0, .066, .098], [.325, .157, .138], c.shell);
            box(f.head, [0, .081, .167], [.294, .093, .032], c.rubber);
            for (const x of [-.079, .079])
                box(f.head, [x, .083, .185], [.067, .022, .009], c.aqua, null, 2);
            box(f.head, [0, .014, .162], [.098, .016, .018], c.steel);
            for (const s of L.sides) {
                const d = sign(s), shoulder = f[s + "Shoulder"], elbow = f[s + "Elbow"], hand = f[s + "Hand"];
                const hip = f[s + "Hip"], knee = f[s + "Knee"], ankle = f[s + "Ankle"], turn = rz(90);
                const hub = (frame, r, width, twoSided = false) => {
                    cyl(frame, [0, 0, 0], [r, width, r], c.joint, turn);
                    for (const side of twoSided ? [d,-d] : [d]) {
                        cyl(frame, [side * width * .50, 0, 0], [r * .70, .018, r * .70], c.steel, turn);
                        cyl(frame, [side * (width * .50 + .012), 0, 0], [r * .33, .017, r * .33], c.teal, turn);
                    }
                };
                hub(shoulder, .116, .168, world.mode === "dance");
                box(shoulder, [0, -.197, 0], [.115, .30, .113], c.joint);
                box(shoulder, [d * .009, -.183, 0], [.155, .217, .152], c.shell);
                box(shoulder, [d * .011, -.097, 0], [.167, .10, .168], c.gold);
                hub(elbow, .079, .141, world.mode === "dance");
                box(elbow, [0, -.169, 0], [.139, .257, .142], c.shell);
                box(elbow, [d * .057, -.171, 0], [.052, .167, .113], c.gold);
                cyl(elbow, [0, -.309, 0], [.045, .077, .045], c.joint);
                const uprightTool = s === "r" && (world.mode === "transfer" || world.cube.state === "held");
                const gr = s === "r" ? world.pose.grip : 63;
                if (uprightTool) {
                    const center = T(...L.gripCenter(hand));
                    for (const { p, d, type } of L.jawLayout(gr))
                        box(center, p, d, type === "pad" ? c.gold : type === "palm" ? c.steel : c.joint);
                } else {
                    for (const { p, d, type } of L.freeClawLayout(gr, s))
                        box(hand, p, d, type === "pad" ? c.gold : type === "palm" ? c.steel : c.joint);
                }
                hub(hip, .104, .133);
                box(hip, [0, -.218, 0], [.161, .318, .164], c.shell);
                box(hip, [0, -.17, .071], [.134, .174, .055], c.white);
                box(hip, [d * .074, -.26, 0], [.033, .115, .10], c.steel);
                hub(knee, .089, .153);
                box(knee, [0, -.201, 0], [.125, .311, .129], c.joint);
                box(knee, [0, -.193, .012], [.151, .267, .152], c.shell);
                box(knee, [0, -.129, .074], [.121, .105, .057], c.gold);
                cyl(knee, [0, -.364, 0], [.059, .107, .059], c.steel);
                hub(ankle, .050, .111);
                box(ankle, [0, -.043, .047], [.17, .10, .271], c.shell);
                box(ankle, [0, -.084, .051], [.181, .042, .284], c.joint);
                box(ankle, [0, -.037, .151], [.145, .045, .059], c.gold);
            }
        }
        if (opts.ghost)
            bones(opts.ghost.points, c.violet, true);
        if (world.mode === "ik" || world.mode === "body") {
            const t = world.target, color = world.result?.reachable ? "#71d3a0" : "#ebc1a7";
            for (let axis = 0; axis < 3; axis++) {
                const u = t.slice(), v = t.slice();
                u[axis] -= .062;
                v[axis] += .062;
                rod(u, v, .009, color, 2);
            }
            for (let y = .025; y < t[1] - .02; y += .105)
                rod([t[0], y, t[2]], [t[0], Math.min(y + .041, t[1]), t[2]], .004, color);
            if (L.dist(t, q.rHand) > .012)
                rod(q.rHand, t, .005, color, 2);
        }
        if (["fk", "ik", "body"].includes(world.mode))
            orb(q.rHand, .030, c.gold, 2);
        if (world.mode === "body")
            for (const s of L.sides)
                cyl(base, [world.anchors[s][0], .008, world.anchors[s][2]], [.115, .009, .128], "#38857a");
        if (world.mode === "gait" || world.active)
            for (const mark of world.gait.landings.slice(-12))
                box(base, [mark.point[0], .009, mark.point[2]], [.087, .01, .142], mark.side === "l" ? "#72aa9e" : "#c3a568");
    }
    Object.assign(L, { scene, paint });
})();
