(() => {
    "use strict";
    const L = globalThis.MotionLab;
    const { clamp, translation: T, compose, rx, ry, rz, position, product, MatrixStack } = L;
    const size = Object.freeze({ upperArm: .40, forearm: .39, thigh: .47, shin: .45, shoulder: .297, chest: .535, hip: .154, ankle: .105, stand: .98 });
    const sides = ["r", "l"];
    const sign = s => s === "r" ? -1 : 1;
    const controls = {};
    function channel(key, label, min, max, initial, group) { controls[key] = { label, min, max, initial, group }; }
    channel("spineLean", "躯干侧倾", -25, 25, 0, "trunk");
    channel("spinePitch", "躯干前倾", -20, 30, 0, "trunk");
    channel("headYaw", "头部转向", -80, 80, 12, "trunk");
    for (const s of sides) {
        channel(s + "ArmYaw", "肩部转面", -170, 170, s === "r" ? -12 : 12, s + "Arm");
        channel(s + "Arm", "肩部摆角", -100, 150, -14, s + "Arm");
        channel(s + "Elbow", "肘部屈曲", 0, 148, 44, s + "Arm");
        channel(s + "HipYaw", "髋部转面", -100, 100, 0, s + "Leg");
        channel(s + "Hip", "髋部摆角", -80, 95, 18, s + "Leg");
        channel(s + "Knee", "膝部屈曲", 0, 143, 37, s + "Leg");
        channel(s + "Ankle", "踝部俯仰", -85, 85, 19, s + "Leg");
    }
    channel("grip", "右夹爪合拢", 0, 100, 0, "rArm");
    function setAngle(p, key, value) {
        const c = controls[key];
        if (c && Number.isFinite(value))
            p[key] = clamp(value, c.min, c.max);
    }
    function neutral(z = -1.20) {
        return { x: 0, y: size.stand, z, ...Object.fromEntries(Object.entries(controls).map(([k, c]) => [k, c.initial])) };
    }
    // Children inherit a rigid joint frame. Mesh scales never enter this stack.
    const tree = { id: "pelvis", local: p => T(p.x, p.y, p.z), children: [] };
    const node = (parent, id, local) => { const child = { id, local, children: [] }; parent.children.push(child); return child; };
    const spine = node(tree, "spine", p => product(rz(p.spineLean), rx(p.spinePitch)));
    const chest = node(spine, "chest", () => T(0, size.chest, 0));
    node(chest, "head", p => product(T(0, .164, .012), ry(p.headYaw)));
    for (const s of sides) {
        const shoulder = node(chest, s + "Shoulder", p => compose(T(sign(s) * size.shoulder, 0, 0), ry(p[s + "ArmYaw"]), rx(-p[s + "Arm"])));
        const elbow = node(shoulder, s + "Elbow", p => product(T(0, -size.upperArm, 0), rx(-p[s + "Elbow"])));
        node(elbow, s + "Hand", () => T(0, -size.forearm, 0));
        const hip = node(tree, s + "Hip", p => compose(T(sign(s) * size.hip, 0, 0), ry(p[s + "HipYaw"]), rx(-p[s + "Hip"])));
        const knee = node(hip, s + "Knee", p => product(T(0, -size.thigh, 0), rx(p[s + "Knee"])));
        node(knee, s + "Ankle", p => compose(T(0, -size.shin, 0), rx(-p[s + "Ankle"]), ry(-p[s + "HipYaw"])));
    }
    function traverse(p, visit) {
        const stack = new MatrixStack();
        function walk(n, parent) {
            const matrix = stack.push(n.local(p));
            visit(n.id, matrix, parent);
            for (const c of n.children)
                walk(c, n.id);
            stack.pop();
        }
        walk(tree, null);
    }
    function skeleton(p) {
        const frames = {}, points = {};
        traverse(p, (id, m) => { frames[id] = m; points[id] = position(m); });
        return { frames, points };
    }
    function limb(p, s, leg = false) {
        const base = leg ? T(p.x + sign(s) * size.hip, p.y, p.z) :
            compose(T(p.x, p.y, p.z), rz(p.spineLean), rx(p.spinePitch), T(sign(s) * size.shoulder, size.chest, 0));
        return { base, lengths: leg ? [size.thigh, size.shin] : [size.upperArm, size.forearm],
            yaw: s + (leg ? "HipYaw" : "ArmYaw"), swing: s + (leg ? "Hip" : "Arm"), bend: s + (leg ? "Knee" : "Elbow"), direction: leg ? -1 : 1 };
    }
    function plant(z, x = 0) {
        return { r: [x - size.hip, size.ankle, z], l: [x + size.hip, size.ankle, z] };
    }
    Object.assign(L, { size, sides, sign, controls, setAngle, neutral, tree, traverse, skeleton, limb, plant });
})();
