(() => {
    "use strict";
    const L = globalThis.MotionLab, source = L.danceTrack, rate = L.danceTrackRate;
    const sourceDuration = (source.length - 1) / rate;
    // Audio transient fit from the performance: 0.48390 s per beat.
    // Victoria starts on reference beat 8; the first captured hit is beat 10.
    // Each entry is [beat since that hit, capture seconds], not a speed preset.
    const beat = 60 / 124, pickup = 2 * beat;
    const cues = [
        [0,0], [2,1.40], [2.5,1.87], [3,2.13], [4,2.78], [5,3.28], [6,4.02],
        [8,5.28], [9,5.92], [10,6.52], [12,7.75], [14,10.10],
        [16,11.91], [17,12.92], [18,13.96], [19,14.65], [20,15.43],
        [22,17.25], [23,17.89], [25,18.55], [26,19.43], [28,20.61],
        [30,21.59], [32,22.42], [34,23.17], [36,23.79], [39,24.91],
        [42,26.18], [45,27.38], [46,27.88], [48,28.71], [49,29.25],
        [50,29.65], [51,30.05], [52,30.55], [54,sourceDuration],
    ];
    const capturedDuration = pickup + cues.at(-1)[0] * beat;
    // Let the final chest release finish before app.js starts its existing .8 s exit.
    const duration = 31.80 - 3.12725 - .85;
    function spline(points, boundary = null) {
        const slopes=points.slice(1).map(([b,y],i)=>(y-points[i][1])/(b-points[i][0]));
        const tangent=points.map(([b],i)=>{
            if(i===0) return boundary ? boundary[0] : slopes[0];
            if(i===points.length-1) return boundary ? boundary[1] : 0;
            const h0=b-points[i-1][0], h1=points[i+1][0]-b;
            const a=2*h1+h0, c=h1+2*h0;
            return (a+c)/(a/slopes[i-1]+c/slopes[i]);
        });
        const at=count=>{
            const end=points.findIndex(([x])=>x>=count);
            if(end===0) return points[0][1];
            if(end<0) return points.at(-1)[1];
            const [a,x]=points[end-1], [b,y]=points[end], h=b-a;
            const u=(count-a)/h;
            return L.mix(x,y,L.smooth(u))+h*u*(1-u)*((1-u)*tangent[end-1]-u*tangent[end]);
        };
        return {at,tangent};
    }
    const baseMap=spline(cues);
    const middleStart=8, middleEnd=36, stageLead=.85;
    const atBeat=(t)=> (t-stageLead-pickup)/beat;
    // The supplied stage clip and the robot have different pickup gestures.
    // Match the visible accents through the drum phrase to the actual onsets
    // in the local edit (music-clock seconds), rather than rounding to BPM.
    const middleHits=[
        [5.932,5.59], [6.172,6.13], [6.676,6.54],
        [7.160,7.08], [7.380,7.40], [7.864,8.24], [8.104,8.72],
        [8.380,9.56], [8.600,10.01], [8.868,10.66], [9.092,11.00],
        [9.340,11.43], [9.580,11.88], [9.856,12.47], [10.228,13.29],
        [10.536,13.92], [10.712,14.20], [11.032,14.63], [11.252,14.94],
        [11.512,15.47], [12.472,17.26], [12.964,17.85], [13.448,18.21],
        [13.912,18.59], [14.296,19.10], [14.412,19.45],
        [14.900,20.13], [15.384,20.61], [15.840,21.03], [16.092,21.48],
        [16.356,21.72], [16.816,22.04], [17.088,22.25], [17.328,22.47],
        [17.780,22.80], [18.312,23.17], [18.768,23.48],
    ];
    const inRange=([b])=> b>=middleStart && b<=middleEnd;
    const boundary=[middleStart,middleEnd].map(b=>cues.findIndex(p=>p[0]===b));
    const middleCues=[cues[boundary[0]],...middleHits.map(([t,y])=>[atBeat(t),y]),cues[boundary[1]]];
    const middleMap=spline(middleCues,boundary.map(i=>baseMap.tangent[i]));
    const playCues=[...cues.filter(([b])=>b<middleStart),...middleCues,...cues.filter(([b])=>b>middleEnd)];
    function baselineSourceTime(t) {
        const count=L.clamp((t-pickup)/beat,0,cues.at(-1)[0]);
        return (inRange([count]) ? middleMap : baseMap).at(count);
    }
    const audioOffset = 3.12725;
    const stageTime = t => t + stageLead + audioOffset;
    // Stage frames were inspected at 20 fps. These are visual action landmarks,
    // in the supplied video's original seconds, paired with the matching capture
    // poses. Onsets, accents and releases have separate observations.
    const stageMarks = [
        [7.20,0,"进入第一组鼓点"], [7.35,3.72,"右肘上提"],
        [7.45,4.03,"低身下压"], [7.60,4.25,"低身回弹"],
        [7.75,4.60,"收回"], [7.90,4.93,"双手抬起"],
        [8.05,5.17,"双肘展开"], [8.20,5.50,"左膝上提"],
        [8.35,5.85,"收膝"], [8.55,6.18,"手臂回开"],
        [8.70,6.45,"回胸"], [8.90,7.00,"指向预备"],
        [9.10,7.45,"右手前送"], [9.30,7.76,"指向落点"],
        [9.50,8.25,"指向保持"], [9.70,8.63,"回肩"],
        [9.90,8.85,"后仰收手"], [10.10,9.13,"放低手臂"],
        [10.30,9.45,"转身"], [10.50,9.82,"手臂回摆"],
        [10.70,10.22,"进入低身"], [10.90,10.62,"折胸"],
        [11.10,10.94,"低身重拍"], [11.30,11.42,"换重心"],
        [11.50,11.80,"双肘回提"], [11.70,12.12,"下摆"],
        [11.90,12.42,"收手"], [12.10,12.72,"回提预备"],
        [12.30,13.00,"胸前提肘"], [12.50,13.21,"屈膝下压"],
        [12.70,13.40,"右手过脸"], [12.90,13.57,"手落脸侧"],
        [13.10,13.67,"脸侧停顿"], [13.30,13.80,"起身"],
        [13.65,14.08,"双手打开"], [13.90,14.25,"右手回肩"],
        [14.15,14.50,"头前交叉"], [14.35,14.70,"解开交叉"],
        [14.55,15.00,"双手放下"], [14.80,15.50,"抬头侧望"],
        [15.10,16.00,"站姿律动"], [15.40,16.40,"回弹"],
        [15.70,16.90,"收势"], [16.00,17.30,"下一句预备"],
        [16.20,17.65,"双肘上提"], [16.40,18.05,"前臂横过胸前"],
        [16.70,18.50,"右掌翻起"], [16.90,18.80,"指向上方"],
        [17.15,19.00,"上指落点"], [17.40,19.20,"收臂"],
        [17.60,19.45,"折胸预备"], [17.75,19.80,"折胸下压"],
        [17.95,20.02,"换脚"], [18.15,20.20,"低身保持"],
        [18.35,20.40,"反向重心"], [18.55,20.60,"低身回弹"],
        [18.75,20.82,"收肘"], [18.95,21.03,"起身"],
        [19.10,21.25,"手过胸前"], [19.30,21.48,"前臂收回"],
        [19.50,21.65,"双肘提起"], [19.75,21.90,"打开"],
        [19.95,22.12,"双拳回胸"], [20.20,22.40,"右手前送"],
        [20.50,22.65,"右掌上翻"], [20.80,22.86,"上翻重拍"],
        [21.10,23.05,"右手回收"], [21.35,23.18,"落到胸前"],
        [21.50,0,"接回已对齐的保持段"],
    ];
    const reviewStart=stageMarks[0][0], reviewEnd=stageMarks.at(-1)[0];
    const localTime=s=>s-stageLead-audioOffset;
    stageMarks[0][1]=baselineSourceTime(localTime(reviewStart));
    stageMarks.at(-1)[1]=baselineSourceTime(localTime(reviewEnd));
    const baselineSpeed=s=>{
        const t=localTime(s), h=.00001;
        return (baselineSourceTime(t+h)-baselineSourceTime(t-h))/(2*h);
    };
    const reviewedMap=spline(stageMarks,[baselineSpeed(reviewStart),baselineSpeed(reviewEnd)]);
    function danceSourceTime(t) {
        const stage=stageTime(t);
        return stage>reviewStart && stage<reviewEnd ? reviewedMap.at(stage) : baselineSourceTime(t);
    }
    function originalGuideTime(t) {
        if(stageTime(t)<=reviewStart || stageTime(t)>=reviewEnd) return Math.min(t,capturedDuration);
        const sourceTime=danceSourceTime(t);
        let low=pickup, high=capturedDuration;
        for(let i=0;i<28;i++) {
            const mid=(low+high)/2;
            if(baselineSourceTime(mid)<sourceTime) low=mid;
            else high=mid;
        }
        return (low+high)/2;
    }
    function pickupRow(t, first) {
        const u = L.clamp(t / pickup, 0, 1);
        const ease = L.smooth(u);
        const standY = L.size.stand - .008;
        // The same opening silhouette is the exact endpoint of the new pickup.
        const neutral = first.slice();
        neutral[1] = standY;
        for (const j of [4,5,6]) neutral[j] = 0;
        const rot = L.ry(first[3]);
        for (let i=0; i<2; i++) {
            const side = L.sign(L.sides[i]), j=7+i*7, k=21+i*5;
            const a=L.point(rot,L.unit([side*.12,-1,.05]));
            const b=L.point(rot,L.unit([side*.08,-1,.15]));
            neutral[j]=1;
            [...a,...b].forEach((n,l)=>neutral[j+1+l]=n);
            // Keep the same floor marks through the prep instead of skating wider.
            neutral[k+1]=0;
            neutral[k+3]=first[3]+side*7;
        }
        return first.map((value,j)=>{
            const arms = j>=7 && j<21;
            const left = j>=14 && arms;
            const phase = arms ? L.smooth(L.clamp((u-(left?.10:.04))/(left?.90:.96),0,1)) : ease;
            return L.mix(neutral[j],value,phase);
        });
    }
    const sampleRow = t => {
        const f = L.clamp(t * rate, 0, source.length - 1), i = Math.floor(f);
        const b = source[Math.min(i + 1, source.length - 1)];
        return source[i].map((a, j) => L.mix(a, b[j], f - i));
    };
    // Filter capture noise over less than a beat without changing the time map.
    // The held extension had unreliable torso angles and a wobbling arm vector.
    const band = (t,a,b,edge) => L.smooth(L.clamp((t-a)/edge,0,1)) *
        L.smooth(L.clamp((b-t)/edge,0,1));
    function filteredRow(t) {
        const raw=sampleRow(t);
        const armHold=band(t,22.05,27.85,.50);
        const bodyHold=band(t,22.12,27.85,.48);
        if (!armHold && !bodyHold) return raw;
        const rows=Array.from({length:15},(_,i)=>sampleRow(t+(i-7)/rate));
        const radius=k=>k<3?7:k<7?4:k===7||k===14?8:6;
        for (let k=0;k<=20;k++) {
            const n=radius(k);
            const sum=rows.reduce((total,r,i)=>total+Math.max(0,n-Math.abs(i-7))*(k===3 ? raw[k]+L.wrap(r[k]-raw[k]) : r[k]),0);
            const mean=sum/(n*n);
            raw[k]=L.mix(raw[k],mean,k<7?bodyHold:armHold);
        }
        return raw;
    }
    // The tutorial omits the stage performer's face-side hand and the first
    // deep torso fold. These local directions follow the inspected shoulder,
    // elbow and wrist silhouettes. Z supplies clearance for the robot's shell.
    const frontFists=[-.60,-.55,.55, .35,.83,.43, .60,-.55,.55, -.35,.83,.43];
    const faceHand=[-.12,-.58,.80, .10,.96,.12, .46,-.82,.33, .15,-.82,.55];
    const lowElbows=[-.65,-.25,.60, .25,-.92,.28, .65,-.25,.60, -.25,-.92,.28];
    const forwardHand=[-.12,-.12,.98, .02,.28,.96, .46,-.82,.33, .15,-.82,.55];
    const raisedHand=[-.50,.14,.85, -.08,.99,.12, .46,-.82,.33, .15,-.82,.55];
    const crossedHigh=[-.25,.64,.73, .88,.43,.20, .25,.54,.81, -.72,.38,.72];
    const uncrossing=[-.55,.20,.80, .65,-.45,.66, .55,.20,.80, -.40,-.20,.90];
    const gestureWindows=[
        [[10.65,null], [10.90,lowElbows], [11.15,lowElbows], [11.50,lowElbows],
         [11.90,null], [12.15,frontFists], [12.30,frontFists], [12.50,lowElbows],
         [12.70,faceHand], [13.10,faceHand], [13.35,null], [13.75,null],
         [14.15,crossedHigh], [14.30,crossedHigh], [14.42,uncrossing], [14.60,null]],
        [[18.90,null], [19.15,faceHand], [19.30,faceHand], [19.50,lowElbows],
         [19.75,frontFists], [19.95,frontFists], [20.20,forwardHand],
         [20.50,raisedHand], [20.80,raisedHand], [21.10,raisedHand], [21.50,null]]
    ];
    const firstFold=[
        [10.65,0], [10.90,17], [11.10,25], [11.30,19], [11.50,12],
        [11.70,18], [11.90,19], [12.10,5], [12.30,-5], [12.50,17],
        [12.70,21], [12.90,22], [13.10,20], [13.35,0]
    ];
    const headDips=[
        [7.20,0], [7.45,18], [7.60,12], [7.90,0],
        [10.65,0], [10.90,16], [11.10,22], [11.50,15], [11.90,20],
        [12.30,0], [12.50,10], [12.70,16], [13.10,16], [13.35,0],
        [14.20,-3], [14.55,-12], [14.80,-15], [15.40,-12], [15.90,0],
        [17.40,0], [17.60,15], [17.75,28], [18.15,28], [18.55,22],
        [18.80,12], [19.10,0], [21.50,0]
    ];
    function keyValue(keys,time) {
        const index=keys.findIndex(([at])=>at>=time);
        if(index<=0) return keys[Math.max(0,index)][1];
        const [a,x]=keys[index-1], [b,y]=keys[index];
        return L.mix(x,y,L.smooth((time-a)/(b-a)));
    }
    function directionBetween(from,to,u) {
        const a=L.unit(from), b=L.unit(to), cosine=L.clamp(L.dot(a,b),-1,1);
        if(cosine>.999) return L.unit(L.vmix(a,b,u),a);
        const angle=Math.acos(cosine);
        const tangent=L.unit(L.sub(b,L.mul(a,cosine)),L.unit(L.cross(a,[0,0,1]),[1,0,0]));
        return L.add(L.mul(a,Math.cos(angle*u)),L.mul(tangent,Math.sin(angle*u)));
    }
    // Rows correspond one-to-one to stageMarks. R/L weights, then the two
    // world-space upper/forearm directions for each arm. The reference was
    // flipped once before landmark detection. See review/fit_mirror.py.
    const mirrorArms=[
        [], // 7.20
        [0.86,0.46,-0.862,-0.078,0.501,-0.767,-0.094,0.635,0.597,-0.638,0.486,-0.33,-0.371,0.868], // 7.35
        [0.97,0.62,-0.818,-0.048,-0.573,-0.85,0.003,-0.527,0.046,-0.942,0.332,-0.084,-0.921,0.379], // 7.45
        [0.94,0.67,-0.818,-0.048,-0.573,-0.85,0.003,-0.527,-0.115,-0.981,0.154,-0.153,-0.923,0.353], // 7.60
        [0.55,0.53,-0.816,0.077,0.574,0.142,-0.252,0.957,0.71,-0.671,-0.214,-0.007,-0.659,0.752], // 7.75
        [0.86,0.82,-0.664,0.283,0.692,0.427,0.904,-0.006,0.575,0.265,-0.774,0.992,-0.065,0.11], // 7.90
        [0.92,0.83,-0.235,0.436,0.869,0.998,-0.061,0.005,0.887,0.315,0.337,0.941,0.154,0.303], // 8.05
        [0.97,0.96,-0.064,0.484,0.873,0.998,-0.061,0.005,0.887,0.315,0.337,0.941,0.154,0.303], // 8.20
        [0.72,0.7,-0.355,0.313,0.881,0.611,0.714,0.341,0.79,0.093,-0.606,0.5,0.866,0.012], // 8.35
        [0.95,0.88,-0.352,0.472,0.808,0.998,-0.061,0.005,0.887,0.315,0.337,0.941,0.154,0.303], // 8.55
        [0.79,0.71,-0.39,0.382,0.838,0.932,-0.074,0.356,0.77,0.019,0.638,-0.466,0.311,0.828], // 8.70
        [0.58,0.45,-0.339,0.061,0.939,0.923,0.276,0.269,0.301,-0.873,0.383,0.319,0.081,0.944], // 8.90
        [0.93,0.98,-0.035,0.35,0.936,-0.143,0.464,0.874,0.024,-0.984,-0.178,0.018,-0.998,-0.06], // 9.10
        [0.96,0.98,0.156,0.338,0.928,0.042,0.507,0.861,0.024,-0.984,-0.178,0.018,-0.998,-0.06], // 9.30
        [0.68,0.95,-0.346,0.447,0.825,0.62,0.639,0.455,0.024,-0.984,-0.178,0.018,-0.998,-0.06], // 9.50
        [0.47,0.75,-0.745,0.103,-0.659,-0.049,0.294,-0.955,0.144,-0.977,0.157,0.087,-0.973,0.213], // 9.70
        [0.0,0.5,-0.229,-0.905,-0.36,-0.985,0.139,-0.103,0.221,-0.95,0.22,-0.02,-0.972,0.235], // 9.90
        [0.0,0.48,-0.007,-1.0,-0.005,0.017,-0.636,0.772,0.142,-0.968,0.206,-0.034,-0.97,0.242], // 10.10
        [0.47,0.52,-0.704,-0.699,-0.123,-0.108,-0.128,0.986,0.469,-0.85,0.24,-0.375,-0.512,0.773], // 10.30
        [0.94,0.83,-0.886,-0.429,-0.176,-0.763,-0.178,0.621,0.798,-0.603,-0.014,-0.617,-0.403,0.676], // 10.50
        [0.75,0.72,-0.817,-0.301,0.492,-0.113,0.045,0.993,0.822,-0.424,0.381,-0.497,0.033,0.867], // 10.70
        [0.37,0.35,-0.593,-0.797,-0.118,-0.12,0.509,0.853,0.776,-0.573,0.264,-0.366,0.354,0.861], // 10.90
        [0.86,0.77,-0.852,0.136,0.506,0.42,-0.153,0.894,0.856,-0.009,0.516,-0.768,-0.083,0.635], // 11.10
        [0.48,0.4,-0.344,-0.936,0.076,-0.127,-0.448,0.885,-0.037,-0.838,0.545,-0.367,-0.464,0.806], // 11.30
        [0.71,0.71,-0.434,-0.274,0.858,0.179,0.396,0.9,0.798,-0.301,0.523,-0.282,0.407,0.869], // 11.50
        [0.42,0.4,-0.226,-0.51,0.83,0.247,0.646,0.722,0.042,-0.076,0.996,-0.063,0.691,0.72], // 11.70
        [0.27,0.28,-0.545,-0.784,-0.297,0.082,0.486,0.87,0.05,0.194,0.98,-0.355,0.436,0.827], // 11.90
        [0.26,0.24,-0.217,-0.862,0.459,0.302,0.821,0.485,0.041,-0.97,0.239,-0.285,-0.936,0.206], // 12.10
        [0.25,0.13,-0.138,-0.761,0.634,0.317,0.684,0.657,0.093,-0.872,0.48,-0.872,-0.373,0.318], // 12.30
        [0.12,0.45,-0.172,-0.951,-0.258,0.045,0.608,0.793,-0.05,-0.946,0.321,-0.324,-0.94,0.107], // 12.50
        [], // 12.70
        [], // 12.90
        [], // 13.10
        [0.54,0.54,-0.864,-0.11,0.491,0.134,0.925,0.356,0.952,-0.039,0.303,0.172,0.921,0.35], // 13.30
        [0.92,0.94,-0.759,0.233,0.608,0.488,0.843,0.229,0.92,0.28,0.274,-0.245,0.891,0.381], // 13.65
        [0.88,0.87,-0.502,-0.419,0.757,0.708,0.538,0.457,0.61,-0.639,0.469,-0.519,0.787,0.333], // 13.90
        [1.0,1.0,0.453,0.612,0.648,0.693,0.641,0.331,-0.173,0.72,0.672,-0.753,0.534,-0.385], // 14.15
        [1.0,1.0,0.424,0.523,0.739,0.786,0.572,0.235,0.473,0.875,0.099,-0.894,0.357,0.271], // 14.35
        [0.54,0.45,0.265,-0.32,0.91,0.567,-0.244,0.787,0.685,-0.715,0.144,-0.315,-0.732,0.604], // 14.55
        [0.83,0.78,-0.636,-0.763,0.116,-0.605,-0.525,0.598,0.409,-0.91,0.061,0.54,-0.794,0.278], // 14.80
        [0.8,0.85,-0.492,-0.867,0.081,-0.488,-0.641,0.593,0.19,-0.981,0.044,0.432,-0.774,0.463], // 15.10
        [0.75,0.82,-0.439,-0.896,0.064,-0.413,-0.695,0.589,0.385,-0.919,0.088,0.505,-0.819,0.272], // 15.40
        [0.83,0.83,-0.382,-0.924,0.01,-0.424,-0.643,0.637,0.335,-0.939,-0.074,0.6,-0.701,0.386], // 15.70
        [0.78,0.8,-0.331,-0.943,0.043,-0.324,-0.681,0.656,0.318,-0.944,-0.085,0.58,-0.715,0.39], // 16.00
        [0.62,0.61,0.127,-0.805,0.58,0.334,0.811,0.48,0.046,-0.994,0.097,0.421,-0.75,0.51], // 16.20
        [1.0,1.0,0.831,0.319,0.456,0.972,0.111,0.207,0.374,-0.744,0.554,-0.662,0.691,0.289], // 16.40
        [0.98,0.97,-0.464,-0.052,0.884,-0.046,0.999,-0.024,-0.301,-0.105,0.948,-0.823,0.133,0.552], // 16.70
        [1.0,1.0,-0.459,-0.008,0.889,-0.046,0.999,-0.024,-0.301,-0.105,0.948,-0.823,0.133,0.552], // 16.90
        [0.88,0.81,-0.706,-0.119,0.698,0.355,0.853,0.382,0.352,-0.585,0.731,-0.523,0.552,0.65], // 17.15
        [0.51,0.55,-0.323,-0.85,0.415,0.493,0.358,0.793,0.306,-0.937,0.168,0.383,0.007,0.924], // 17.40
        [0.69,0.83,0.065,-0.988,0.142,0.452,-0.641,0.62,0.346,-0.67,-0.657,0.299,-0.698,0.65], // 17.60
        [0.69,0.85,0.33,-0.942,0.057,0.324,-0.933,0.158,0.199,-0.28,-0.939,0.108,-0.992,0.071], // 17.75
        [0.66,0.8,0.247,-0.96,0.129,0.293,-0.925,0.241,0.199,-0.28,-0.939,0.108,-0.992,0.071], // 17.95
        [0.57,0.68,0.14,-0.972,0.191,0.143,-0.944,0.298,-0.041,-0.461,-0.887,-0.012,-0.977,-0.214], // 18.15
        [0.63,0.53,0.026,-0.971,0.238,0.131,-0.948,0.289,-0.187,-0.758,-0.624,0.097,-0.935,-0.341], // 18.35
        [0.73,0.81,-0.003,-0.992,0.125,0.01,-0.964,0.264,-0.047,-0.399,-0.916,-0.063,-0.95,-0.304], // 18.55
        [0.62,0.85,0.13,-0.983,0.132,0.159,-0.928,0.338,0.199,-0.28,-0.939,0.108,-0.992,0.071], // 18.75
        [0.59,0.56,0.135,-0.99,0.05,0.227,-0.904,0.364,0.248,-0.519,-0.818,-0.165,-0.945,0.282], // 18.95
        [0.1,0.43,0.016,-0.996,0.091,0.443,-0.742,0.503,0.491,-0.581,-0.649,-0.188,-0.812,0.552], // 19.10
        [0.24,0.58,-0.487,-0.794,0.364,0.824,-0.133,0.551,0.787,-0.585,-0.197,-0.145,-0.802,0.579], // 19.30
        [0.82,0.79,-0.626,-0.201,0.753,0.83,0.043,0.556,0.615,-0.769,-0.172,0.093,-0.884,0.457], // 19.50
        [0.87,0.75,-0.708,-0.698,-0.109,-0.627,0.389,0.675,0.01,-0.231,0.973,-0.864,0.125,0.488], // 19.75
        [0.47,0.7,-0.887,0.004,0.462,-0.771,0.237,0.59,0.793,-0.169,0.585,-0.723,0.433,0.538], // 19.95
        [0.87,0.82,-0.444,0.264,0.856,-0.346,0.372,0.861,0.793,-0.169,0.585,-0.723,0.433,0.538], // 20.20
        [0.67,0.56,0.46,0.324,0.827,0.903,0.387,0.188,0.276,-0.901,-0.334,0.335,-0.938,-0.089], // 20.50
        [0.39,0.46,0.374,0.218,0.901,0.804,0.255,0.537,0.276,-0.901,-0.334,0.335,-0.938,-0.089], // 20.80
        [0.36,0.26,0.306,0.26,0.916,0.486,0.71,0.51,0.276,-0.901,-0.334,0.335,-0.938,-0.089], // 21.10
        [], // 21.35
        [], // 21.50
    ];
    function fitArms(row,sourceTime) {
        const i=stageMarks.findIndex(([,capture])=>capture>=sourceTime);
        if(i<=0) return;
        const a=stageMarks[i-1][1], b=stageMarks[i][1];
        const u=L.smooth((sourceTime-a)/(b-a));
        const from=mirrorArms[i-1], to=mirrorArms[i];
        for(let side=0;side<2;side++) {
            const k=7+side*7;
            const w0=from[side]||0, w1=to[side]||0, w=L.mix(w0,w1,u);
            if(!w) continue;
            row[k]=L.mix(row[k],1,w);
            for(let limb=0;limb<2;limb++) {
                const j=k+1+3*limb, n=2+side*6+limb*3;
                const start=(w0?from:to).slice(n,n+3), end=(w1?to:from).slice(n,n+3);
                const target=directionBetween(start,end,u);
                row.splice(j,3,...directionBetween(row.slice(j,j+3),target,w));
            }
        }
    }
    // Pelvis drop in metres and knee opening at wide, bent-knee accents.
    const bends=[
        [7.20,0],[10.70,0],[11.10,.06],[11.50,0],
        [13.30,0],[13.65,.07],[13.90,0],[14.15,.12],[14.35,.09],[14.55,0],
        [14.80,.08],[15.10,0],[17.40,0],[17.60,.065],[17.75,.17],
        [17.95,.09],[18.15,0],[18.35,0],[18.55,.16],[18.75,.045],
        [18.95,.15],[19.10,.06],[19.30,0],[21.50,0]
    ];
    function fitStance(row,stage) {
        const bend=keyValue(bends,stage);
        row[1]-=bend;
        const stand=band(stage,14.55,16.20,.20);
        row[5]=L.mix(row[5],2,stand*.92);
        // Only the original swing ankle can move. Use the captured lift
        // itself so lift-off, accents and touch-down retain their timing.
        const lift=(j,a,b)=>band(stage,a,b,.14)*row[j+1]*L.smooth(L.clamp((.99-row[j+4])/.65,0,1));
        const left=lift(26,7.90,8.90), right=lift(21,10.10,10.90);
        for(const [j,h,sg] of [[21,right,-1],[26,left,1]]) {
            row[j]-=sg*h*.21;
            row[j+1]+=h*.48;
            row[j+2]+=h*.53;
        }
        return [5*bend+right*1.9,5*bend+left*1.9];
    }
    function stageRow(t,sourceTime) {
        const row=filteredRow(sourceTime), stage=stageTime(t);
        if(stage>firstFold[0][0] && stage<firstFold.at(-1)[0]) {
            row[5]=L.clamp(row[5]+keyValue(firstFold,stage),-20,30);
        }
        for(const keys of gestureWindows) {
            if(stage<=keys[0][0] || stage>=keys.at(-1)[0]) continue;
            const index=keys.findIndex(([at])=>at>=stage);
            const [a,from]=keys[index-1], [b,to]=keys[index];
            const u=L.smooth((stage-a)/(b-a));
            for(let side=0;side<2;side++) {
                for(let limb=0;limb<2;limb++) {
                    const j=8+side*7+limb*3, k=side*6+limb*3;
                    const raw=row.slice(j,j+3);
                    const start=from ? L.unit(from.slice(k,k+3)) : raw;
                    const end=to ? L.unit(to.slice(k,k+3)) : raw;
                    row.splice(j,3,...directionBetween(start,end,u));
                }
            }
        }
        if(stage>reviewStart && stage<reviewEnd) fitArms(row,sourceTime);
        return row;
    }
    const project=(v,axis)=>L.sub(v,L.mul(axis,L.dot(v,axis)));
    // Carry an oriented axle forward along the arm direction: cross(upper,
    // lower) alone is undefined at full extension and reverses past straight.
    function transportAxle(axle,from,to) {
        const a=L.cross(from,to), c=L.dot(from,to);
        const v=c>-.999 ? L.add(axle,L.add(L.cross(a,axle),L.mul(L.cross(a,L.cross(a,axle)),1/(1+c)))) : axle;
        return L.unit(project(v,to),L.unit(project([1,0,0],to),[0,0,1]));
    }
    function steerAxle(axle,axis,bend) {
        const strength=L.norm(bend);
        if (strength<.035) return axle;
        let target=L.unit(project(bend,axis),axle);
        if (L.dot(target,axle)<0) target=L.mul(target,-1);
        const angle=Math.atan2(L.dot(axis,L.cross(axle,target)),L.dot(axle,target));
        const d=L.clamp(angle,-.14,.14)*L.smooth(L.clamp((strength-.035)/.20,0,1));
        return L.unit(L.add(L.mul(axle,Math.cos(d)),L.mul(L.cross(axis,axle),Math.sin(d))),axle);
    }
    let armGuides;
    function guideAt(t) {
        if (!armGuides) {
            const prior=[];
            const hz=60, count=Math.ceil(capturedDuration*hz);
            armGuides=Array.from({length:count+1},(_,i)=>{
                const tt=i/hz, row=tt<pickup?pickupRow(tt,source[0]):filteredRow(baselineSourceTime(tt));
                return L.sides.flatMap((side,j)=>{
                    const k=7+j*7, sg=L.sign(side);
                    const rotated=L.ry(row[3]);
                    const restU=L.point(rotated,L.unit([sg*.23,-.90,.23]));
                    const restV=L.point(rotated,L.unit([sg*.22,-.35,.90]));
                    const u=L.unit(L.vmix(restU,L.unit(row.slice(k+1,k+4),restU),row[k]),restU);
                    const v=L.unit(L.vmix(restV,L.unit(row.slice(k+4,k+7),restV),row[k]),restV);
                    const bend=L.cross(u,v), chestAxis=L.point(rotated,[1,0,0]);
                    return [u,v].map((axis,l)=>{
                        const last=prior[j*2+l];
                        const start=last ? transportAxle(last.axle,last.axis,axis) : L.unit(project(chestAxis,axis),[0,0,1]);
                        const axle=steerAxle(start,axis,bend);
                        prior[j*2+l]={axis,axle};
                        return prior[j*2+l];
                    });
                });
            });
        }
        const f=L.clamp(originalGuideTime(t)*60,0,armGuides.length-1), i=Math.floor(f), next=armGuides[Math.min(i+1,armGuides.length-1)];
        return armGuides[i].map((a,j)=>{
            const b=next[j], w=f-i;
            const axis=L.unit(L.vmix(a.axis,b.axis,w),a.axis);
            const axle=L.unit(project(L.vmix(a.axle,b.axle,w),axis),a.axle);
            return {axis,axle};
        });
    }
    // The captured foot centers are points, but the robot's feet are 18 × 28 cm.
    // Keep narrow steps side by side. For the two intentional cross steps, route
    // the moving foot around the support foot in depth rather than through it.
    const crossovers = [[1.74,2.02,2.65,3.04,1],[29.06,29.49,30.08,30.57,-1]];
    function shoeHeading(facing,yaw) {
        return facing + L.clamp(L.wrap(yaw-facing),-43,43);
    }
    function spaceFeet(feet, facing, sourceTime) {
        let x=1,z=0,cross=0;
        for (const [begin,inEnd,outStart,end,side] of crossovers) {
            const w=L.smooth(L.clamp((sourceTime-begin)/(inEnd-begin),0,1)) *
                L.smooth(L.clamp((end-sourceTime)/(end-outStart),0,1));
            if (w>0) {cross=w;x=Math.cos(w*Math.PI/2);z=side*Math.sin(w*Math.PI/2);break;}
        }
        // Land the returning right foot on a separate mark before the close
        // two-foot pose. The left foot stays on the original support mark.
        const returned=L.smooth(L.clamp((sourceTime-7.34)/.23,0,1)) *
            L.smooth(L.clamp((8.49-sourceTime)/.28,0,1));
        feet[0][0]=L.mix(feet[0][0],Math.min(feet[0][0],-.216),returned);
        const secondPlant=L.smooth(L.clamp((sourceTime-12.53)/.19,0,1)) *
            L.smooth(L.clamp((13.25-sourceTime)/.18,0,1));
        feet[0][0]=L.mix(feet[0][0],Math.min(feet[0][0],-.136),secondPlant);
        feet[0][2]=L.mix(feet[0][2],Math.min(feet[0][2],-.094),secondPlant);
        const n=L.point(L.ry(facing),[x,0,z]);
        const shoes = feet.map(([x,h,z,yaw])=>{
            const rot=L.ry(shoeHeading(facing,yaw));
            const u=L.point(rot,[1,0,0]),v=L.point(rot,[0,0,1]);
            const c=L.add([x,h,z],L.mul(v,.05));
            return {u,v,c};
        });
        const halfSpan=(shoe,axis)=>.092*Math.abs(L.dot(axis,shoe.u))+.144*Math.abs(L.dot(axis,shoe.v));
        const delta=L.sub(shoes[1].c,shoes[0].c);
        const gap=axis=>Math.abs(L.dot(delta,axis))-halfSpan(shoes[0],axis)-halfSpan(shoes[1],axis);
        const separation=Math.max(...shoes.flatMap(s=>[gap(s.u),gap(s.v)]));
        const proximity=L.mix(1-L.smooth(L.clamp((separation-.009)/.043,0,1)),1,L.smooth(L.clamp(cross/.57,0,1)));
        const clear=halfSpan(shoes[0],n)+halfSpan(shoes[1],n)+.013-L.dot(delta,n);
        // Fade the correction for a high kick that passes above the other shoe.
        const height=L.smooth(L.clamp((.17-Math.abs(delta[1]))/.080,0,1));
        let push=Math.max(0,clear) * height * proximity;
        if (push<=0) return;
        // Smooth entry into the tiny numerical contact margin.
        push*=L.smooth(L.clamp(push/.008,0,1));
        const freedom=feet.map(f=>.13 + L.smooth(1-f[4])*.78 + L.clamp(f[1]/.09,0,1)*.75);
        const leftSupport=L.smooth(L.clamp((sourceTime-10.84)/.20,0,1)) *
            L.smooth(L.clamp((13.59-sourceTime)/.24,0,1));
        const ratio=L.mix(freedom[0]/(freedom[0]+freedom[1]),.98,Math.max(returned,leftSupport));
        for (const [i,a] of [[0,-ratio],[1,1-ratio]]) {
            feet[i][0]+=n[0]*push*a;
            feet[i][2]+=n[2]*push*a;
        }
    }
    function dancePose(t) {
        const sourceTime=danceSourceTime(t);
        const row = t < pickup ? pickupRow(t,source[0]) : stageRow(t,sourceTime);
        const stage=stageTime(t);
        const knees=stage>reviewStart && stage<reviewEnd ? fitStance(row,stage) : [];
        const [x, y, z, facing, lean, pitch, head] = row;
        const p = L.neutral(z);
        const feet = [row.slice(21, 26), row.slice(26, 31)];
        spaceFeet(feet,facing,sourceTime);
        p.x = x;
        p.y = y;
        p.spineLean = lean;
        p.spinePitch = pitch;
        p.headYaw = head;
        p.grip = 24;
        const inverseYaw = L.ry(-facing), reach = L.size.thigh + L.size.shin - .009;
        // The capture's stance is longer than this robot's legs in some frames.
        // Lower the pelvis instead of pulling the planted foot off its mark.
        for (const [i, side] of L.sides.entries()) {
            const [fx, h, fz] = feet[i];
            const [lx, , lz] = L.point(inverseYaw, [fx - x, 0, fz - z]);
            const dx = lx - L.sign(side) * L.size.hip;
            const span = Math.min(reach * .86, Math.hypot(dx, lz));
            p.y = Math.min(p.y, L.size.ankle + h + Math.sqrt(reach ** 2 - span ** 2));
        }
        for (const [i, side] of L.sides.entries()) {
            const [fx, h, fz] = feet[i];
            const [lx, , lz] = L.point(inverseYaw, [fx - x, 0, fz - z]);
            // The demo's shared analytic solver preserves its knee limits.
            L.solveAnalytic(p, side, [x + lx, L.size.ankle + h, z + lz], true);
            const s = L.sign(side);
            // A fixed fallback is stable at IK branch boundaries.
            L.solveAnalytic(p,side,[x+s*.66,p.y+.16,z+.37]);
        }
        // The stage's ending is an isolated sternum contraction / expansion.
        // The three peaks are read from frames 606, 616 and 626; the music's
        // bass attacks at 30.28 / 30.764 / 31.248 s precede the visible extrema.
        // Local torso rotation preserves bone lengths and carries the shoulders.
        const chest=chestPulse(stageTime(t));
        p.spinePitch=L.clamp(p.spinePitch+chest,L.controls.spinePitch.min,L.controls.spinePitch.max);
        const headDip=stage>reviewStart && stage<reviewEnd ? keyValue(headDips,stage) : 0;
        // Breastplate thrust for the standing phrase. The spine, head and shoulders
        // stay on the dance pose; the plate returns to that pose after every hit.
        p.chestPop=chestJoint(stage);
        return {pose:p, facing, track:row.slice(7,21).concat(feet.flat(),guideAt(t),[headDip],knees)};
    }
    // Two breastplate hits after the hands settle (stage 22.15, about 19.0 s
    // from the click) and before the next step (stage 24.20). Each hit sits
    // in the middle of one half, so the first peak is about 19.5 s in.
    // Each hit returns to the rest pose. The spine, head and shoulders stay put.
    const chestHits=[22.66,23.69];
    function chestJoint(stage) {
        let amount=0;
        for(const hit of chestHits){
            const u=Math.abs(stage-hit)/.32;
            if(u>=1) continue;
            const rise=Math.cos(u*Math.PI/2);
            amount=Math.max(amount,rise*rise);
        }
        return amount;
    }
    const chestMarks=[
        [29.95,0], [30.15,5.0], [30.30,-13.0], [30.40,-10.0],
        [30.55,3.0], [30.65,4.0], [30.80,-11.5], [30.90,-8.0],
        [31.05,3.2], [31.15,4.5], [31.30,-12.0], [31.40,-8.0],
        [31.60,0], [31.80,0],
    ];
    function chestPulse(stage) {
        if(stage<=chestMarks[0][0] || stage>=chestMarks.at(-1)[0]) return 0;
        const index=chestMarks.findIndex(([t])=>t>=stage);
        const [a,x]=chestMarks[index-1], [b,y]=chestMarks[index];
        return L.mix(x,y,L.smooth((stage-a)/(b-a)));
    }
    function danceRig(p, facing, track = null, mixIn = 1) {
        const mat = L.compose(L.translation(p.x,p.y,p.z), L.ry(facing), L.translation(-p.x,-p.y,-p.z));
        const rig = L.skeleton(p);
        for (const k of Object.keys(rig.frames)) {
            rig.frames[k] = L.product(mat,rig.frames[k]);
            rig.points[k] = L.position(rig.frames[k]);
        }
        if (!track || mixIn <= 0) return rig;
        // Isolated neck nod for the stage's folded phrases; the workcell rig and
        // recorded pose channels are unchanged. Head origin and bone length stay fixed.
        if(track[28]) rig.frames.head=L.product(rig.frames.head,L.rx(track[28]*mixIn));
        orientDanceLegs(rig, facing, track, mixIn);
        const posed = trackArms(p,rig,track,mixIn);
        posed.chestPop = (p.chestPop || 0) * mixIn;
        return posed;
    }
    function orientDanceLegs(rig,facing,track,mixIn) {
        const front=L.point(L.ry(facing),[0,0,1]), right=L.point(L.ry(facing),[1,0,0]);
        const frameAt=(origin,y,hinge)=>{
            const x=L.unit(project(hinge,y),right);
            return [...x,0,...y,0,...L.cross(x,y),0,...origin,1];
        };
        const left=rig.points.lAnkle,rightFoot=rig.points.rAnkle;
        const sideGap=L.dot(L.sub(left,rightFoot),right);
        const splay=.38*L.smooth(L.clamp((.26-sideGap)/.37,0,1));
        for (const [i,side] of L.sides.entries()) {
            const ids = ["Hip","Knee","Ankle"].map(k=>side+k);
            const [h,k,a]=ids.map(id=>rig.points[id]);
            const delta=L.sub(a,h), dist=L.norm(delta);
            if (dist < 1e-5) continue;
            const axis=L.mul(delta,1/dist);
            const guide=L.add(front,L.mul(right,L.sign(side)*(splay+(track[29+i]||0))));
            const forward=L.unit(project(guide,axis),front);
            const actual=project(L.sub(k,h),axis);
            const oldPole=L.unit(actual,forward);
            // Signed rotation keeps the transition valid even for opposite poles.
            const turn=Math.atan2(L.dot(axis,L.cross(oldPole,forward)),L.dot(oldPole,forward))*mixIn;
            const pole=L.unit(L.add(L.mul(oldPole,Math.cos(turn)),L.mul(L.cross(axis,oldPole),Math.sin(turn))),forward);
            const top=L.size.thigh, bottom=L.size.shin;
            const along=L.clamp((top*top-bottom*bottom+dist*dist)/(2*dist),-top,top);
            const knee=L.add(h,L.add(L.mul(axis,along),L.mul(pole,Math.sqrt(Math.max(0,top*top-along*along)))));
            const hinge=L.unit(L.cross(pole,axis),right);
            rig.points[ids[1]]=knee;
            rig.frames[ids[0]]=frameAt(h,L.unit(L.sub(h,knee),[0,1,0]),hinge);
            rig.frames[ids[1]]=frameAt(knee,L.unit(L.sub(knee,a),[0,1,0]),hinge);
            // Yaw is fitted within a natural cone relative to body heading. A
            // planted sole stays horizontal; ankle position is never rewritten.
            const toe = L.mix(facing,shoeHeading(facing,track[17+i*5]),mixIn);
            rig.frames[ids[2]]=L.product(L.translation(...a),L.ry(toe));
        }
    }
    function trackArms(p,base,track,mixIn) {
        const down = frame => [-frame[4],-frame[5],-frame[6]];
        function frameAt(pos, forward, guide, prior) {
            const y = L.mul(forward,-1);
            const oldDirection=down(prior);
            const original=transportAxle(prior.slice(0,3),oldDirection,forward);
            let x=guide ? transportAxle(guide.axle,guide.axis,forward) : original;
            if (mixIn < 1 && guide) {
                const turn=Math.atan2(L.dot(forward,L.cross(original,x)),L.dot(original,x));
                const d=turn*mixIn;
                x=L.add(L.mul(original,Math.cos(d)),L.mul(L.cross(forward,original),Math.sin(d)));
            }
            return [...x,0,...y,0,...L.cross(x,y),0,...pos,1];
        }
        function candidate(weight, clearance, spread = 0) {
            const frames={...base.frames},points={...base.points};
            for(let j=0;j<2;j++){
                const s=L.sides[j], k=j*7;
                const sh=s+"Shoulder",el=s+"Elbow",ha=s+"Hand";
                const a0=down(base.frames[sh]),b0=down(base.frames[el]);
                const a=track.slice(k+1,k+4), b=track.slice(k+4,k+7);
                const sg=L.sign(s);
                a[0]+=sg*spread; b[0]+=sg*spread;
                b[2]+=clearance*(j===0?1:.51);
                const w=track[k]*weight*mixIn;
                const u=L.unit(L.vmix(a0,L.unit(a,a0),w),a0);
                const v=L.unit(L.vmix(b0,L.unit(b,b0),w),b0);
                points[el]=L.add(points[sh],L.mul(u,L.size.upperArm));
                points[ha]=L.add(points[el],L.mul(v,L.size.forearm));
                frames[sh]=frameAt(points[sh],u,track[24+j*2],base.frames[sh]);
                frames[el]=frameAt(points[el],v,track[25+j*2],base.frames[el]);
                frames[ha]=frameAt(points[ha],v,track[25+j*2],base.frames[ha]);
            }
            return {frames,points};
        }
        for (const [w,c,s] of [[1,0,0],[1,.16,0],[.91,.29,.08],[.78,.26,.10],[.63,.16,.13],[.42,.15,.25],[.22,.25,.38]]) {
            const rig = candidate(w,c,s);
            if (!L.poseConflict(p,false,rig)) return rig;
        }
        return base;
    }
    const reviewedCues=stageMarks.map(([s,t])=>[atBeat(s-audioOffset),t]);
    const finalCues=[
        ...playCues.filter(([b])=>stageTime(pickup+b*beat)<reviewStart),
        ...reviewedCues,
        ...playCues.filter(([b])=>stageTime(pickup+b*beat)>reviewEnd)
    ];
    Object.assign(L,{ danceDuration:duration, danceBeat:beat, dancePickup:pickup,
        danceCues:finalCues, danceStageMarks:stageMarks.map(row=>row.slice()),
        danceChestMarks:chestMarks.map(row=>row.slice()), danceAudioOffset:audioOffset,
        danceSourceTime, dancePose, danceRig });
})();

