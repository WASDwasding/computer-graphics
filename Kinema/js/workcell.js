(() => {
    "use strict";
    const L = globalThis.MotionLab;
    const { add, sub, mul, unit, dist, position, translation: T, neutral, skeleton, solveAnalytic, solveBody, plant, Gait, carryTarget } = L;
    const cell = Object.freeze({ home: -1.40, pickZ: -.68, binZ: 1.12, half: .10,
        table: { x: -1.02, z: -.57, top: .84, w: .90, d: .80 }, pick: [-.71, .94, -.55],
        bin: { x: -.74, z: 1.21, w: .61, d: .62, bottom: .45, rim: .715 }, release: [-.74, .92, 1.21] });
    // A transfer uses an upright tool frame. The IK point is the wrist, above the contact point.
    const toolDrop = .22;
    const gripCenter = hand => sub(position(hand), [0, toolDrop, 0]);
    const wristTarget = center => add(center, [0, toolDrop, 0]);
    const toolBack = [
        { p: [0, .150, 0], d: [.14, .041, .095], type: "palm" },
        { p: [0, .189, 0], d: [.067, .087, .074], type: "stem" }
    ];
    function jawLayout(grip) {
        const gap = cell.half + .017 + .044 * (1 - grip / 100);
        return [...toolBack, ...[-1, 1].flatMap(side => [
            { p: [side * gap * .5, .142, 0], d: [gap + .018, .033, .060], type: "link" },
            { p: [side * gap, .061, 0], d: [.032, .147, .058], type: "finger" },
            { p: [side * gap, .025, 0], d: [.034, .043, .061], type: "pad" }
        ])];
    }
    const stages = { idle: "就绪", toPick: "走向取件台", reach: "对准方块", grasp: "合拢夹爪", raise: "抬离桌面", lift: "收回工作手",
        toBin: "走向料盒", align: "对准料盒上方", lower: "下降至释放点", release: "张开夹爪", settle: "等待落稳", done: "搬运完成", blocked: "操作未完成" };
    class Workcell {
        constructor() {
            this.params = { step: .29, cadence: 1.9, lift: .115 };
            this.reset();
        }
        reset() {
            this.pose = neutral(cell.home);
            this.mode = "transfer";
            this.gait = new Gait(cell.home);
            this.gait.pose(this.pose);
            this.cube = { state: "table", matrix: T(...cell.pick), relative: null, velocity: 0 };
            this.prevGrip = 0;
            this.target = skeleton(this.pose).points.rHand.slice();
            this.result = null;
            this.anchors = plant(cell.home);
            this.rest = { ...this.pose };
            this.phase = "idle";
            this.active = false;
            this.automatic = false;
            this.age = 0;
            this.events = [];
            this.walking = false;
            this.oneStep = false;
            this.walkGoal = cell.binZ;
            this.note = "";
        }
        stance() {
            const p = this.pose;
            this.gait = new Gait(p.z, p.x);
            p.y = L.size.stand;
            p.spineLean = 0;
            p.spinePitch = 0;
            for (const s of L.sides)
                solveAnalytic(p, s, this.gait.feet[s], true);
            this.anchors = plant(p.z, p.x);
            this.rest = { ...p };
        }
        select(mode) {
            if (this.mode === mode)
                return;
            this.active = false;
            this.automatic = false;
            this.walking = false;
            this.phase = "idle";
            this.mode = mode;
            this.result = null;
            this.note = "";
            if (["body", "gait", "transfer"].includes(mode))
                this.stance();
            if (mode === "ik" || mode === "body")
                this.setTarget(skeleton(this.pose).points.rHand);
        }
        setTarget(t) {
            this.target = t.slice();
            this.result = this.mode === "body" ? solveBody(this.pose, t, this.anchors, this.rest) : solveAnalytic(this.pose, "r", t);
        }
        setPhase(stage) {
            this.phase = stage;
            this.age = 0;
            if (stage === "reach") {
                this.reachStep = "lift";
                const wrist = skeleton(this.pose).points.rHand;
                const high = wristTarget(add(position(this.cube.matrix), [0, .13, 0]))[1];
                this.reachLift = [wrist[0], Math.max(wrist[1], high), wrist[2]];
            }
            this.events.push({ phase: stage, cube: this.cube.state, z: this.pose.z, hand: skeleton(this.pose).points.rHand.slice() });
            if (this.events.length > 100)
                this.events.shift();
        }
        startDemo() {
            this.reset();
            this.active = true;
            this.automatic = true;
            this.note = "";
            this.setPhase("toPick");
        }
        command(stage) {
            this.select("transfer");
            this.automatic = false;
            this.active = true;
            this.note = "";
            this.setPhase(stage);
        }
        next(stage) {
            if (this.automatic || (this.phase === "raise" && stage === "lift") || (this.phase === "align" && stage === "lower") ||
                (this.phase === "release" && stage === "settle"))
                this.setPhase(stage);
            else {
                this.active = false;
                this.note = stages[this.phase] + "已结束";
                this.setPhase("idle");
            }
        }
        block(reason) { this.setPhase("blocked"); this.note = reason; this.active = false; this.automatic = false; }
        handToward(goal, dt, arrival = .006) {
            this.target = goal.slice();
            const hand = skeleton(this.pose).points.rHand, delta = sub(goal, hand), d = dist(hand, goal);
            const step = Math.min(d, dt * 1.0);
            solveAnalytic(this.pose, "r", add(hand, mul(unit(delta, [0, 0, 1]), step)));
            const error = dist(skeleton(this.pose).points.rHand, goal);
            this.result = { error, reachable: error < .012 };
            if (this.age > 3.5 && error > .012)
                this.block("目标超出当前姿势的工作范围");
            return error < arrival;
        }
        insideBin(pos) {
            const b = cell.bin, allowance = cell.half + .025;
            return Math.abs(pos[0] - b.x) <= b.w / 2 - allowance && Math.abs(pos[2] - b.z) <= b.d / 2 - allowance;
        }
        updateBlock(dt) {
            const c = this.cube, g = this.pose.grip;
            const hand = skeleton(this.pose).frames.rHand;
            const center = gripCenter(hand);
            if (c.state !== "held" && this.prevGrip < 96 && g >= 96 && dist(center, position(c.matrix)) <= .006) {
                c.relative = [0, 0, 0];
                c.state = "held";
                c.velocity = 0;
            }
            if (c.state === "held") {
                c.matrix = T(...add(center, c.relative));
                if (g <= 25) {
                    c.state = "falling";
                    c.velocity = 0;
                    c.matrix = T(...position(c.matrix));
                }
            }
            if (c.state === "falling") {
                const t = cell.table, p = position(c.matrix);
                const bin = this.insideBin(p) && p[1] >= cell.bin.bottom + cell.half - .012;
                const table = Math.abs(p[0] - t.x) <= t.w / 2 && Math.abs(p[2] - t.z) <= t.d / 2 && p[1] >= t.top + cell.half - .012;
                const floor = cell.half + (bin ? cell.bin.bottom : table ? t.top : 0);
                c.velocity -= 9.81 * dt;
                p[1] += c.velocity * dt;
                if (p[1] <= floor) {
                    p[1] = floor;
                    c.velocity = 0;
                    c.state = bin ? "bin" : table ? "table" : "floor";
                }
                c.matrix = T(...p);
            }
            this.prevGrip = g;
        }
        transfer(dt) {
            const p = this.pose, c = this.cube;
            switch (this.phase) {
                case "toPick":
                case "toBin": {
                    const pick = this.phase === "toPick", dest = pick ? cell.pickZ : cell.binZ;
                    if (!pick && this.automatic && c.state !== "held") {
                        this.block("方块未夹持");
                        break;
                    }
                    const at = this.gait.advance(dt, dest, this.params);
                    this.gait.pose(p, c.state === "held");
                    if (at)
                        this.next(pick ? "reach" : "align");
                    break;
                }
                case "reach":
                    if (this.reachStep === "lift") {
                        if (this.handToward(this.reachLift, dt, .001)) this.reachStep = "above";
                    } else if (this.reachStep === "above") {
                        const high = wristTarget(add(position(c.matrix), [0, .13, 0]));
                        if (this.handToward(high, dt, .0005)) this.reachStep = "lower";
                    } else if (this.handToward(wristTarget(position(c.matrix)), dt, .0005)) {
                        this.next("grasp");
                    }
                    break;
                case "grasp":
                    p.grip = Math.min(100, p.grip + dt * 165);
                    if (p.grip === 100 && this.age > .65) {
                        if (c.state === "held")
                            this.next("raise");
                        else
                            this.block("夹爪闭合时未接触方块，请张开后重新对准");
                    }
                    break;
                case "raise":
                    if (this.handToward(wristTarget([cell.pick[0], cell.pick[1] + .17, cell.pick[2]]), dt))
                        this.next("lift");
                    break;
                case "lift":
                    if (this.handToward(carryTarget(p), dt))
                        this.next("toBin");
                    break;
                case "align":
                    if (this.handToward(add(cell.release, [0, .22, 0]), dt))
                        this.next("lower");
                    break;
                case "lower":
                    if (this.handToward(wristTarget(cell.release), dt))
                        this.next("release");
                    break;
                case "release":
                    p.grip = Math.max(0, p.grip - dt * 165);
                    if (p.grip === 0)
                        this.next("settle");
                    break;
                case "settle":
                    if (c.state !== "falling" && c.state !== "held") {
                        if (this.automatic && c.state !== "bin")
                            this.block("方块落点在料盒外");
                        else {
                            this.setPhase(this.automatic ? "done" : "idle");
                            this.active = false;
                            this.automatic = false;
                            this.note = c.state === "bin" ? "方块已落稳在料盒内" : "夹爪已张开";
                        }
                    }
                    break;
            }
        }
        tick(dt) {
            if (this.mode === "transfer" && !this.active && !["idle", "blocked", "done"].includes(this.phase))
                return;
            if (this.mode === "transfer" && this.active) {
                this.age += dt;
                this.transfer(dt);
            }
            if (this.mode === "gait" && this.walking) {
                const at = this.gait.advance(dt, this.walkGoal, this.params, this.oneStep);
                this.gait.pose(this.pose, this.cube.state === "held");
                if (at) {
                    if (this.oneStep) {
                        this.walking = false;
                        this.oneStep = false;
                    }
                    if (Math.abs(this.pose.z - this.walkGoal) < 1e-6)
                        this.walkGoal = this.walkGoal === cell.binZ ? cell.home : cell.binZ;
                }
            }
            this.updateBlock(dt);
        }
    }
    Object.assign(L, { cell, stages, Workcell, gripCenter, wristTarget, jawLayout });
})();
