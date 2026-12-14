const { test } = require("node:test");
const assert = require("node:assert/strict");
for (const name of ["math", "rig", "ik", "motion", "workcell", "dance-track", "dance", "geometry", "scene", "renderer"])
    require("../js/" + name + ".js");
const L = globalThis.MotionLab;
const close = (a, b, e = 1e-8) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b} (±${e})`);
const near = (a, b, e = 1e-8) => close(L.dist(a, b), 0, e);
function lengths(p) {
    const q = L.skeleton(p).points;
    for (const s of L.sides)
        for (const [a, b, d] of [["Shoulder", "Elbow", "upperArm"], ["Elbow", "Hand", "forearm"], ["Hip", "Knee", "thigh"], ["Knee", "Ankle", "shin"]])
            close(L.dist(q[s + a], q[s + b]), L.size[d]);
    close(L.dist(q.pelvis, q.chest), L.size.chest);
    for (const [k, c] of Object.entries(L.controls))
        assert.ok(p[k] >= c.min && p[k] <= c.max, k);
}
test("矩阵栈、局部逆变换、独立分支与骨长", () => {
    const stack = new L.MatrixStack(), m = L.compose(L.translation(1, 2, 3), L.ry(41), L.rz(-17));
    stack.push(m);
    const child = stack.push(L.translation(.3, 1, 0));
    near(L.position(child), L.point(m, [.3, 1, 0]));
    stack.pop();
    stack.pop();
    assert.throws(() => stack.pop());
    near(L.point(L.inverseRigid(m), L.point(m, [2, .3, -1])), [2, .3, -1]);
    const p = L.neutral(), a = L.skeleton(p).points;
    p.rArm = 83;
    const b = L.skeleton(p).points;
    for (const id of ["lHand", "lAnkle", "rAnkle", "head", "rShoulder"])
        near(a[id], b[id]);
    assert.ok(L.dist(a.rHand, b.rHand) > .40);
    lengths(p);
    assert.equal(Object.keys(a).length, 16);
});
test("所有 18 个关节/夹爪通道均在统一边界截断", () => {
    const p = L.neutral();
    assert.equal(Object.keys(L.controls).length, 18);
    for (const [k, c] of Object.entries(L.controls)) {
        L.setAngle(p, k, -999);
        assert.equal(p[k], c.min);
        L.setAngle(p, k, 999);
        assert.equal(p[k], c.max);
        L.setAngle(p, k, NaN);
        assert.equal(p[k], c.max);
    }
    lengths(p);
});
test("解析两关节 IK 与 FK 的三维往返、奇点和不可达投影", () => {
    for (const leg of [false, true])
        for (const side of L.sides)
            for (const yaw of [-60, 0, 59])
                for (const swing of [-40, 7, 73])
                    for (const bend of [8, 65, 119]) {
                        const p = L.neutral();
                        p.spineLean = -13;
                        p.spinePitch = 18;
                        const chain = L.limb(p, side, leg);
                        p[chain.yaw] = yaw;
                        p[chain.swing] = swing;
                        p[chain.bend] = bend;
                        const id = side + (leg ? "Ankle" : "Hand"), target = L.skeleton(p).points[id];
                        const other = L.neutral();
                        other.spineLean = -13;
                        other.spinePitch = 18;
                        const report = L.solveAnalytic(other, side, target, leg);
                        assert.ok(report.reachable);
                        near(L.skeleton(other).points[id], target, 1e-6);
                        lengths(other);
                    }
    const p = L.neutral(), center = L.skeleton(p).points.rShoulder;
    for (const t of [center, L.add(center, [5, .1, -1])]) {
        const r = L.solveAnalytic(p, "r", t);
        assert.equal(r.reachable, false);
        assert.ok(Number.isFinite(r.error));
        lengths(p);
    }
});
test("分支 FABRIK 同时约束双足和右手，超出固定肩工作域仍能伸手", () => {
    const w = new L.Workcell();
    w.select("body");
    const rest = w.rest, z = rest.z;
    const goals = [[-.99, .99, z + .26], [-.73, 1.24, z - .26], [.25, 1.77, z + .24], [-1.90, .96, z + .40]];
    const fixed = { ...rest };
    assert.ok(L.solveAnalytic(fixed, "r", goals[0]).error > .10);
    for (const [i, t] of goals.entries()) {
        w.setTarget(t);
        const q = L.skeleton(w.pose).points;
        assert.equal(w.result.reachable, i < 3, JSON.stringify(w.result));
        near(q.rAnkle, w.anchors.r, .001);
        near(q.lAnkle, w.anchors.l, .001);
        lengths(w.pose);
        if (i === 0) {
            assert.ok(w.pose.x < -.045);
            assert.ok(w.pose.spineLean > 5);
            assert.ok(w.result.passes > 1);
        }
    }
});
function gaitRun(step) {
    const gait = new L.Gait(-1.4), p = L.neutral(), params = { step, cadence: 1.8, lift: .12 };
    let maxLift = 0, lastSide = null, lastPos = null;
    for (let i = 0; i < 2000; i++) {
        const done = gait.advance(1 / 120, 1.12, params);
        gait.pose(p);
        lengths(p);
        const { points: q, frames: f } = L.skeleton(p);
        for (const s of L.sides) {
            near(q[s + "Ankle"], gait.feet[s], 1e-6);
            maxLift = Math.max(maxLift, gait.feet[s][1] - L.size.ankle);
        }
        const s = gait.support;
        if (s !== "both") {
            close(L.point(f[s + "Ankle"], [0, -L.size.ankle, .12])[1], 0, 1e-6);
            if (s === lastSide)
                near(q[s + "Ankle"], lastPos, 1e-6);
            lastPos = q[s + "Ankle"];
        }
        lastSide = s;
        if (done) {
            close(p.z, 1.12);
            break;
        }
    }
    close(maxLift, params.lift, .0001);
    for (let i = 1; i < gait.landings.length; i++)
        assert.notEqual(gait.landings[i].side, gait.landings[i - 1].side);
    return gait.landings;
}
test("左右支撑交替、支撑鞋底不滑、步长改变真实落脚点", () => {
    const a = gaitRun(.18), b = gaitRun(.40);
    close(a[1].spacing, .18);
    close(b[1].spacing, .40);
    assert.ok(a.length > b.length);
    assert.ok(b[1].point[2] - a[1].point[2] > .4);
});
test("记录完整实际姿势，线性与保形三次 Bézier 经过相同关键帧并遵守限位", () => {
    const frames = [-60, 90, 120, 10].map((v, i) => ({ ...L.neutral(i * .22), rArm: v, grip: i % 2 * 100 }));
    for (const mode of ["linear", "bezier"])
        for (let i = 0; i < frames.length; i++)
            assert.deepEqual(L.sample(frames, i, mode), frames[i]);
    assert.ok(Math.abs(L.sample(frames, .25, "linear").rArm - L.sample(frames, .25, "bezier").rArm) > 10);
    for (let i = 0; i < frames.length - 1; i++)
        for (let u = 0; u < 1; u += .025) {
            const p = L.sample(frames, i + u, "bezier");
            lengths(p);
            for (const k of Object.keys(p))
                assert.ok(p[k] >= Math.min(frames[i][k], frames[i + 1][k]) - 1e-9 && p[k] <= Math.max(frames[i][k], frames[i + 1][k]) + 1e-9, k);
        }
    for (const t of [1, 2]) {
        const h = .00001, a = L.sample(frames, t - h, "bezier"), b = frames[t], c = L.sample(frames, t + h, "bezier");
        close((b.rArm - a.rArm) / h, (c.rArm - b.rArm) / h, .02);
    }
});
test("接触与合拢双门槛、手部相对变换和盒外释放", () => {
    const w = new L.Workcell();
    w.pose.grip = 100;
    w.updateBlock(0);
    assert.equal(w.cube.state, "table");
    w.pose.z = L.cell.pickZ;
    L.solveAnalytic(w.pose, "r", L.wristTarget(L.cell.pick));
    w.updateBlock(0);
    assert.equal(w.cube.state, "table");
    w.pose.grip = 0;
    w.updateBlock(0);
    w.pose.grip = 100;
    w.updateBlock(0);
    assert.equal(w.cube.state, "held");
    w.pose.z = 0;
    w.pose.x = .7;
    w.pose.rElbow = 65;
    w.updateBlock(0);
    const hand = L.skeleton(w.pose).frames.rHand;
    near(L.position(w.cube.matrix), L.gripCenter(hand));
    w.pose.grip = 0;
    for (let i = 0; i < 100; i++)
        w.updateBlock(.015);
    assert.equal(w.cube.state, "floor");
    close(L.position(w.cube.matrix)[1], L.cell.half);
});
test("两组步长下的完整搬运、暂停和复位重演", () => {
    const w = new L.Workcell();
    for (const step of [.19, .43]) {
        w.params.step = step;
        w.startDemo();
        let motionWhileHeld = 0, previous = null, pausedFall = false;
        for (let i = 0; i < 2200 && w.active; i++) {
            w.tick(1 / 85);
            lengths(w.pose);
            if (w.phase === "toBin" && w.cube.state === "held") {
                const pos = L.position(w.cube.matrix);
                if (previous)
                    motionWhileHeld += L.dist(previous, pos);
                previous = pos;
            }
            if (i === 75) {
                w.active = false;
                const pose = { ...w.pose };
                w.tick(.1);
                assert.deepEqual(w.pose, pose);
                w.active = true;
            }
            if (w.cube.state === "falling" && !pausedFall) {
                const matrix = w.cube.matrix.slice();
                w.active = false;
                w.tick(.20);
                assert.deepEqual(w.cube.matrix, matrix);
                pausedFall = true;
                w.active = true;
            }
        }
        assert.equal(w.phase, "done");
        assert.ok(motionWhileHeld > 1.5);
        assert.ok(pausedFall);
        assert.equal(w.cube.state, "bin");
        close(L.position(w.cube.matrix)[1], L.cell.bin.bottom + L.cell.half);
        const final = L.position(w.cube.matrix);
        w.pose.x += .4;
        w.updateBlock(0);
        near(L.position(w.cube.matrix), final);
    }
});
test("正交鼠标射线与水平工作面在旋转、缩放后仍互逆", () => {
    const cam = new L.Camera(), t = [-.74, .94, -.55];
    for (const aspect of [.8, 1.45, 2.4])
        for (const az of [-28, 54, 143]) {
            cam.az = az;
            cam.zoom = 1.3;
            cam.update(aspect);
            const w = 800, h = w / aspect, [x, y] = cam.project(t, w, h);
            near(cam.onPlane(x, y, w, h, t[1]), t);
        }
});
const solidOverlap = (a, ad, b, bd) =>
    a.every((v, i) => (ad[i] + bd[i]) / 2 - Math.abs(v - b[i]) > .00055);
test("抓取全程夹爪不穿过方块、桌板和料盒边缘", () => {
    const w = new L.Workcell(), { table, bin } = L.cell;
    const fixtures = [
        [[table.x, table.top - .038, table.z], [table.w, .076, table.d], "桌板"],
        ...[-1, 1].flatMap(sign => [
            [[bin.x + sign * (bin.w / 2 - .018), .571, bin.z], [.036, .285, bin.d], "料盒壁"],
            [[bin.x, .571, bin.z + sign * (bin.d / 2 - .018)], [bin.w, .285, .036], "料盒壁"],
            [[bin.x + sign * bin.w / 2, bin.rim, bin.z], [.057, .045, bin.d + .055], "料盒边缘"],
            [[bin.x, bin.rim, bin.z + sign * bin.d / 2], [bin.w + .055, .045, .056], "料盒边缘"]
        ])
    ];
    for (const step of [.18, .29, .43]) {
        w.params.step = step;
        w.startDemo();
        for (let i = 0; i < 2400 && w.active; i++) {
            w.tick(1 / 120);
            const center = L.gripCenter(L.skeleton(w.pose).frames.rHand);
            const colliders = [[L.position(w.cube.matrix), [.20, .20, .20], "方块"], ...fixtures];
            for (const part of L.jawLayout(w.pose.grip)) {
                for (const [p, d, name] of colliders)
                    assert.ok(!solidOverlap(L.add(center, part.p), part.d, p, d),
                        step + " / " + w.phase + " / " + part.type + " / " + name);
            }
        }
        assert.equal(w.phase, "done");
    }
});

test("timeline guard detects a claw crossing the raised thigh between two valid frames", () => {
    const p = {...new L.Workcell().pose, rHip: 60, rKnee: 75, rElbow: 70, rArm: -30};
    const a = {...p, rArmYaw: -45}, b = {...p, rArmYaw: 70};
    assert.equal(L.poseConflict(a), null);
    assert.equal(L.poseConflict(b), null);
    for (const method of ["linear", "bezier"]) {
        const swept = L.sweepTimeline([a,b], 0, 1, method);
        assert.deepEqual(swept.hit.parts, ["\u53f3\u5939\u722a", "\u53f3\u5927\u817f"]);
        assert.ok(swept.hit.time > 0 && swept.hit.time < 1);
        assert.ok(swept.safe.time < swept.hit.time);
        assert.equal(L.poseConflict(swept.safe.pose), null);
        assert.deepEqual(L.sample([a,b], 1, method), b);
    }
    const idle = new L.Workcell().pose;
    for (const v of [-35,-14,15,80]) assert.equal(L.poseConflict({...idle,rArm:v}), null);
});

test("nonuniform timeline retains exact key times and continuous Bezier tangents", () => {
    const times = [0, .43, 1.6, 2], frames = [-3, 4, 6, 22].map(x => ({x}));
    for (const mode of ["linear", "bezier"])
        times.forEach((t, i) => assert.deepEqual(L.sample(frames, t, mode, times), frames[i]));
    close(L.sample(frames, .215, "linear", times).x, .5);
    for (const t of times.slice(1,-1)) {
        const h = 1e-6, get = v => L.sample(frames,v,"bezier",times).x;
        close((get(t)-get(t-h))/h, (get(t+h)-get(t))/h, .01);
    }
    const p = {...new L.Workcell().pose, rHip:60, rKnee:75, rElbow:70, rArm:-30};
    const a = {...p,rArmYaw:-45}, b = {...p,rArmYaw:70}, detour = {...p,rArm:-85,rArmYaw:-10,rElbow:110};
    for (const mode of ["linear","bezier"]) {
        assert.ok(L.sweepTimeline([a,b],0,1,mode).hit);
        assert.equal(L.sweepTimeline([a,detour,b],0,1,mode,false,[0,.43,1]).hit,null);
    }
});

test("dance retarget holds foot plants, respects floor and keeps the tracked gestures continuous", () => {
    close(L.danceDuration + .85 + L.danceAudioOffset, 31.80);
    close(L.danceSourceTime(L.dancePickup),0);
    close(L.danceSourceTime(L.danceDuration),938/30);
    let prior = -1;
    for (let i=0;i<=104;i++) {
        const t=i*L.danceDuration/104, mapped=L.danceSourceTime(t);
        assert.ok(mapped>=prior);
        prior=mapped;
    }
    const stand = L.dancePose(0), ready=L.dancePose(L.dancePickup);
    const r0=L.danceRig(stand.pose,stand.facing,stand.track);
    const r1=L.danceRig(ready.pose,ready.facing,ready.track);
    for(const side of L.sides) {
        assert.ok(r1.points[side+"Hand"][1]-r0.points[side+"Hand"][1]>.3);
        near(r0.points[side+"Ankle"],r1.points[side+"Ankle"],.018);
    }
    let highest = 0, lowest = Infinity, sideRange = [0,0], lifts = [0,0], planted = 0;
    let last, lastAxes;
    for (let i=0; i<=Math.ceil(120*L.danceDuration); i++) {
        const {pose,facing,track}=L.dancePose(i/120);
        lengths(pose);
        const rig=L.danceRig(pose,facing,track);
        const q=rig.points;
        assert.equal(L.poseConflict(pose,false,rig),null,"visible self-contact at "+ i/120);
        const axes=[];
        for (const [j,side] of L.sides.entries()) {
            close(L.dist(q[side+"Hip"],q[side+"Knee"]),L.size.thigh);
            close(L.dist(q[side+"Knee"],q[side+"Ankle"]),L.size.shin);
            const hipAxis=rig.frames[side+"Hip"].slice(0,3), k=rig.frames[side+"Knee"].slice(0,3);
            assert.ok(L.dot(hipAxis,k)>.999999,"misaligned knee hinge at "+i/120);
            const front=L.point(L.ry(facing),[0,0,1]);
            const mid=L.vmix(q[side+"Hip"],q[side+"Ankle"],.5);
            const down=L.unit(L.sub(q[side+"Ankle"],q[side+"Hip"]));
            const f=L.sub(front,L.mul(down,L.dot(front,down)));
            assert.ok(L.dot(L.sub(q[side+"Knee"],mid),f)>-1e-7,"reversed knee");
            axes.push(k);
            if(lastAxes) assert.ok(L.dot(k,lastAxes[j])>.90,"leg frame flipped");
            close(L.dist(q[side+"Shoulder"],q[side+"Elbow"]),L.size.upperArm);
            close(L.dist(q[side+"Elbow"],q[side+"Hand"]),L.size.forearm);
            const [x,h,z,,locked]=track.slice(14+j*5,19+j*5), a=q[side+"Ankle"];
            assert.ok(a[1] >= L.size.ankle-1e-7,"shoe below floor at "+i/120);
            if (locked >= .99) {
                near(a,[x,L.size.ankle+h,z],.01);
                planted++;
            }
            if (last)
                assert.ok(L.dist(last[side+"Hand"],q[side+"Hand"]) < .17,"wrist snap at "+i/120);
            lifts[j]=Math.max(lifts[j],a[1]-L.size.ankle);
        }
        last=q;lastAxes=axes;
        highest = Math.max(highest,q.rHand[1],q.lHand[1]);
        lowest = Math.min(lowest,pose.y);
        sideRange=[Math.min(sideRange[0],pose.x),Math.max(sideRange[1],pose.x)];
    }
    assert.ok(highest>1.88 && lowest<.80 && sideRange[1]-sideRange[0]>.40);
    assert.ok(lifts.every(v=>v>.20) && planted>1000);
});

test("dance preserves clearance between physical shoes, shins and thighs", () => {
    const shoe = (frames,side) => {
        const a=frames[side+"Ankle"];
        return {center:L.point(a,[0,-.054,.05]), x:a.slice(0,3), z:a.slice(8,11)};
    };
    const halfProjection=(b,axis)=>.092*Math.abs(L.dot(axis,b.x))+.144*Math.abs(L.dot(axis,b.z));
    const bonesClearance = (a,b,c,d) => {
        let best=Infinity;
        for(let i=0;i<=8;i++) for(let j=0;j<=8;j++)
            best=Math.min(best,L.dist(L.vmix(a,b,i/8),L.vmix(c,d,j/8)));
        return best;
    };
    let last=null;
    for(let i=0;i<=Math.ceil(L.danceDuration*120);i++){
        const t=i/120, a=L.dancePose(t), r=L.danceRig(a.pose,a.facing,a.track), q=r.points;
        const left=shoe(r.frames,"l"),right=shoe(r.frames,"r"), d=L.sub(right.center,left.center);
        const apart=[left.x,left.z,right.x,right.z].some(axis=>
            Math.abs(L.dot(d,axis))>=halfProjection(left,axis)+halfProjection(right,axis)-.0001);
        assert.ok(Math.abs(d[1])>=.103 || apart,"shoes overlap at "+t);
        const shin=bonesClearance(q.lKnee,L.vmix(q.lKnee,q.lAnkle,.80),q.rKnee,L.vmix(q.rKnee,q.rAnkle,.80));
        const thigh=bonesClearance(L.vmix(q.lHip,q.lKnee,.24),q.lKnee,L.vmix(q.rHip,q.rKnee,.24),q.rKnee);
        assert.ok(shin>.157 && thigh>.173,"legs cross through each other at "+t);
        if(last) for(const [j,side] of L.sides.entries()) {
            const moved=L.dist(q[side+"Ankle"],last.q[side+"Ankle"]);
            assert.ok(moved<.074,"foot teleports at "+t);
            if(a.track[j*5+18]>.999 && last.support[j]>.999) assert.ok(moved<.011,"support-foot slip at "+t);
        }
        last={q,support:[a.track[18],a.track[23]]};
    }
});

test("dance keeps the held arm and the painted joint axles continuous through the ending", () => {
    const world = new L.Workcell();
    const joints = L.sides.flatMap(s => [s+"Shoulder",s+"Elbow"]);
    const thresholds = { axle: 14, holdAxle: 7, wrist: .071, chest: .009 };
    let before;
    for (let i=0; i<=Math.ceil(L.danceDuration*120); i++) {
        const t=i/120, {pose, facing, track}=L.dancePose(t);
        const rig=L.danceRig(pose,facing,track);
        assert.equal(L.poseConflict(pose,false,rig), null, "collision at "+t);
        if (before) {
            const capture=L.danceSourceTime(t);
            const holding=capture>=22.80&&capture<=25.60; // Retimed held extension.
            for (const k of joints) {
                const rotate=L.deg(Math.acos(L.clamp(L.dot(rig.frames[k].slice(0,3),before.frames[k].slice(0,3)),-1,1)));
                assert.ok(rotate<(holding?thresholds.holdAxle:thresholds.axle), k+" axle jumped at "+t+": "+rotate);
            }
            if (holding) {
                for (const k of ["rHand","lHand"]) assert.ok(L.dist(rig.points[k],before.points[k])<thresholds.wrist,k+" wrist jumped at "+t);
                assert.ok(L.dist(rig.points.chest,before.points.chest)<thresholds.chest,"chest jumped at "+t);
            }
        }
        before=rig;
    }
    for (const t of [18.9,20,21.625,22.04,24.7]) {
        const {pose,facing,track}=L.dancePose(t), r=L.danceRig(pose,facing,track), caps=[];
        L.scene((kind,m,color)=>{if(kind==="cylinder" && color==="#397f7a") caps.push(L.position(m));},
            {...world,pose,mode:"dance"},r,{bones:false});
        for (const k of joints) for (const side of [-1,1]) {
            const target=L.point(r.frames[k],[side*(k.endsWith("Shoulder")?.096:.0825),0,0]);
            assert.ok(caps.some(c=>L.dist(c,target)<1e-7),k+" missing joint cap at "+t);
        }
    }
});


test("dance uses the inspected stage landmarks with continuous play speed", () => {
    close(L.dancePickup,2 * L.danceBeat);
    const cue=L.danceCues;
    for(const [b,s] of cue) close(L.danceSourceTime(L.dancePickup+b*L.danceBeat),s,1e-8);
    for(const [b,s] of cue.slice(1,-1)) {
        const t=L.dancePickup+b*L.danceBeat,d=.0001;
        const before=(s-L.danceSourceTime(t-d))/d, after=(L.danceSourceTime(t+d)-s)/d;
        assert.ok(before>0&&after>0);
        close(before,after,.005);
    }
    for(let t=0, last=0;t<=L.danceDuration;t+=1/240){
        const now=L.danceSourceTime(t);
        assert.ok(now>=last);
        last=now;
    }
});


test("frame-inspected drum onsets, accents and releases resolve on the original stage clock", () => {
    for(const [stage,capture] of [[7.45,4.03],[8.20,5.50],[9.30,7.76],[11.10,10.94],
        [12.30,13.00],[14.15,14.50],[17.75,19.80],[20.20,22.40],[21.35,23.18]]) {
        close(L.danceSourceTime(stage-3.12725-.85),capture,1e-8);
    }
});
