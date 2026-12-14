(() => {
    "use strict";
    const L = globalThis.MotionLab;
    const { rad, add, sub, mul, unit, cross, lookAt, ortho, product, point } = L;
    const vert = `#version 300 es
    layout(location=0) in vec3 vertex;
    layout(location=1) in vec3 normal;
    layout(location=2) in mat4 model;
    layout(location=6) in vec4 material;
    uniform mat4 vp, lightVP;
    out vec3 world, nrm; out vec4 mat, lightCoord;
    void main(){
      vec4 p=model*vec4(vertex,1.);
      world=p.xyz; nrm=transpose(inverse(mat3(model)))*normal;
      mat=material; lightCoord=lightVP*p; gl_Position=vp*p;
    }`;
    const frag = `#version 300 es
    precision highp float;
    in vec3 world,nrm; in vec4 mat,lightCoord;
    uniform sampler2D shadowMap; uniform vec3 eye,lightDir;
    uniform float pixelRatio;
    out vec4 pixel;
    float shadow(vec3 n){
      vec3 p=lightCoord.xyz/lightCoord.w*.5+.5;
      if(any(lessThan(p,vec3(0.)))||any(greaterThan(p,vec3(1.)))) return 1.;
      vec2 texel=1./vec2(textureSize(shadowMap,0));
      float bias=max(.00033,.0011*(1.-dot(n,lightDir))),sum=0.;
      for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++)
        sum+=step(p.z-bias,texture(shadowMap,p.xy+vec2(x,y)*texel).r);
      return sum/9.;
    }
    // The dot pitch stays in CSS pixels. The contact shadow follows the
    // octagonal plinth in world coordinates when the user turns the camera.
    vec3 backdrop(vec2 deck){
      vec2 cell=mod(gl_FragCoord.xy/pixelRatio,vec2(16.))-8.;
      float dotMask=1.-smoothstep(.35,1.05,length(cell));
      vec2 d=abs(deck)-vec2(1.405,2.02);
      float edge=max(max(d.x,d.y),dot(d,vec2(.707))+.22);
      float contact=exp(-5.*max(edge,0.));
      return (mat.rgb+vec3(.105*dotMask))*(1.-.66*contact);
    }
    vec3 workSurface(vec2 deck,vec3 base){
      vec2 g=world.xz*4.;
      vec2 d=abs(fract(g-.5)-.5)/max(fwidth(g),vec2(.001));
      float grid=1.-smoothstep(0.,1.,min(d.x,d.y));
      vec3 metal=mix(base,vec3(dot(base,vec3(.33))),.72);
      vec3 finish=metal*(1.-.17*grid);
      // Fine engraved perimeter and four countersunk fasteners.
      vec2 inset=vec2(1.39,2.)-abs(deck);
      float edge=min(min(inset.x,inset.y),dot(inset,vec2(.707))-.22);
      float aa=max(.001,fwidth(edge)*.8);
      finish*=1.-.32*(1.-smoothstep(0.,aa,abs(edge-.13)));
      float r=length(inset-vec2(.27,.28));
      float bolt=1.-smoothstep(.014,.025,r);
      finish*=1.-.75*bolt;
      return finish;
    }
    void main(){
      vec3 n=normalize(nrm), base=mat.rgb;
      vec2 deck=world.xz-vec2(-.44,-.02);
      if(mat.a>3.5 && mat.a<4.5){ pixel=vec4(backdrop(deck),1.); return; }
      if(mat.a>.5 && mat.a<1.5 && n.y>.9) base=workSurface(deck,base);
      if(mat.a>4.5){
        base=vec3(.305,.32,.33);
        float seam=1.-smoothstep(.0,.013,abs(world.y+.113));
        base*=1.-.65*seam;
        float lug=step(1.17,abs(deck.y))*step(abs(deck.y),1.51);
        float stripe=step(-.102,world.y)*step(world.y,-.057);
        if(n.x>.95 && stripe*lug>.5) base=vec3(1.,.718,.278);
      }
      float lit=max(0.,dot(n,lightDir));
      vec3 h=normalize(lightDir+normalize(eye-world));
      float vis=shadow(n), spec=pow(max(dot(n,h),0.),52.)*vis;
      float rim=pow(1.-max(dot(n,normalize(eye-world)),0.),3.);
      vec3 color=base*(.43+.19*(.5+.5*n.y)+(.47*lit)*mix(.18,1.,vis))
                  +vec3(.13)*spec+vec3(.08,.09,.10)*rim;
      // Reflected studio light separates dark bearings and finger pads from the ground.
      if(mat.a<.5 && max(base.r,max(base.g,base.b))<.28) {
        float reflected=.4+.6*abs(dot(n,normalize(vec3(-.7,.3,.6))));
        color+=vec3(.10,.13,.15)*reflected+vec3(.24)*rim;
      }
      if(mat.a>1.5 && mat.a<3.5) color=mix(color,base,.88);
      pixel=vec4(color,mat.a>2.5 && mat.a<3.5?.72:1.);
    }`;
    const shadowVert = `#version 300 es
    layout(location=0) in vec3 vertex; layout(location=2) in mat4 model; uniform mat4 vp;
    void main(){gl_Position=vp*model*vec4(vertex,1.);}`;
    const shadowFrag = `#version 300 es
    precision highp float; void main(){}`;
    function program(gl, vs, fs) {
        const p = gl.createProgram();
        for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
                throw Error(gl.getShaderInfoLog(shader));
            gl.attachShader(p, shader);
        }
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS))
            throw Error(gl.getProgramInfoLog(p));
        return p;
    }
    function geometry(gl, data) {
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        const vertices = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
        for (let i = 0; i < 2; i++) {
            gl.enableVertexAttribArray(i);
            gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, 12 * i);
        }
        const instances = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, instances);
        for (let i = 0; i < 5; i++) {
            gl.enableVertexAttribArray(2 + i);
            gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, 80, i * 16);
            gl.vertexAttribDivisor(2 + i, 1);
        }
        gl.bindVertexArray(null);
        return { vao, instances, vertices: data.length / 6, rows: [], count: 0 };
    }
    class Camera {
        constructor() { this.reset(); }
        reset() { this.az = 49; this.el = 19; this.zoom = 1; this.focus = [-.44, .56, -.02]; }
        update(aspect) {
            const a = rad(this.az), h = rad(this.el);
            this.back = [Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h)];
            this.right = unit(cross([0, 1, 0], this.back));
            this.up = cross(this.back, this.right);
            this.eye = add(this.focus, mul(this.back, 8));
            this.h = Math.max(1.61, 2.69 / aspect) / this.zoom;
            this.w = this.h * aspect;
            this.vp = product(ortho(-this.w, this.w, -this.h, this.h, .1, 40), lookAt(this.eye, this.focus));
        }
        project(world, width, height) { const v = point(this.vp, world); return [(v[0] + 1) * width / 2, (1 - v[1]) * height / 2]; }
        onPlane(px, py, w, h, y) {
            const origin = add(this.eye, add(mul(this.right, (2 * px / w - 1) * this.w), mul(this.up, (1 - 2 * py / h) * this.h)));
            return sub(origin, mul(this.back, (origin[1] - y) / this.back[1]));
        }
    }
    class Renderer {
        constructor(canvas) {
            this.canvas = canvas;
            const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, preserveDrawingBuffer: false });
            if (!gl)
                throw Error("此浏览器未能创建 WebGL 2.0 上下文。请启用浏览器的图形加速，重新打开本页。");
            this.gl = gl;
            this.camera = new Camera();
            this.main = program(gl, vert, frag);
            this.depth = program(gl, shadowVert, shadowFrag);
            this.u = Object.fromEntries(["vp", "lightVP", "eye", "lightDir", "shadowMap", "pixelRatio"].map(k => [k, gl.getUniformLocation(this.main, k)]));
            this.depthVP = gl.getUniformLocation(this.depth, "vp");
            this.groups = {};
            for (const [name, data] of Object.entries(L.meshData)) {
                this.groups[name] = geometry(gl, data);
                this.groups[name + "Ghost"] = geometry(gl, data);
            }
            this.colors = new Map();
            this.light = unit([3.4, 6.5, 2.5]);
            this.lightVP = product(ortho(-3.3, 3.3, -3.3, 3.3, .1, 15), lookAt(add([-.4, .5, 0], mul(this.light, 7)), [-.4, .5, 0]));
            this.shadowSize = 1024;
            this.texture = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, this.texture);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, this.shadowSize, this.shadowSize, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
            for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
                gl.texParameteri(gl.TEXTURE_2D, key, gl.NEAREST);
            for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
                gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
            this.fbo = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.texture, 0);
            gl.drawBuffers([gl.NONE]);
            gl.readBuffer(gl.NONE);
            if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
                throw Error("阴影深度缓冲初始化失败");
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.enable(gl.DEPTH_TEST);
            gl.enable(gl.CULL_FACE);
            this.draws = 0;
        }
        batch(mesh, matrix, hex, kind = 0) {
            if (!this.colors.has(hex))
                this.colors.set(hex, [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255));
            this.groups[mesh + (kind === 3 ? "Ghost" : "")].rows.push(...matrix, ...this.colors.get(hex), kind);
        }
        drawGroups(ghost) {
            const gl = this.gl;
            for (const [name, g] of Object.entries(this.groups)) {
                if (!g.count || name.endsWith("Ghost") !== ghost)
                    continue;
                gl.bindVertexArray(g.vao);
                gl.drawArraysInstanced(gl.TRIANGLES, 0, g.vertices, g.count);
            }
        }
        render(world, rig, opts) {
            const gl = this.gl, canvas = this.canvas, cssW = canvas.clientWidth, cssH = canvas.clientHeight;
            const dpr = Math.min(window.devicePixelRatio || 1, 1.65);
            const w = Math.max(1, Math.round(cssW * dpr)), h = Math.max(1, Math.round(cssH * dpr));
            if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
            }
            this.camera.update(w / h);
            for (const g of Object.values(this.groups))
                g.rows.length = 0;
            L.scene(this.batch.bind(this), world, rig, opts);
            for (const g of Object.values(this.groups)) {
                g.count = g.rows.length / 20;
                if (g.count) {
                    gl.bindBuffer(gl.ARRAY_BUFFER, g.instances);
                    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.rows), gl.DYNAMIC_DRAW);
                }
            }
            gl.enable(gl.DEPTH_TEST);
            gl.disable(gl.BLEND);
            gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
            gl.viewport(0, 0, this.shadowSize, this.shadowSize);
            gl.clear(gl.DEPTH_BUFFER_BIT);
            gl.useProgram(this.depth);
            gl.uniformMatrix4fv(this.depthVP, false, this.lightVP);
            gl.enable(gl.POLYGON_OFFSET_FILL);
            gl.polygonOffset(1.2, 2);
            this.drawGroups(false);
            gl.disable(gl.POLYGON_OFFSET_FILL);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, w, h);
            gl.clearColor(.094, .094, .094, 1);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.useProgram(this.main);
            gl.uniformMatrix4fv(this.u.vp, false, this.camera.vp);
            gl.uniformMatrix4fv(this.u.lightVP, false, this.lightVP);
            gl.uniform3fv(this.u.eye, this.camera.eye);
            gl.uniform3fv(this.u.lightDir, this.light);
            gl.uniform1f(this.u.pixelRatio, dpr);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, this.texture);
            gl.uniform1i(this.u.shadowMap, 0);
            this.drawGroups(false);
            if (opts.ghost) {
                gl.disable(gl.DEPTH_TEST);
                gl.enable(gl.BLEND);
                gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
                this.drawGroups(true);
                gl.disable(gl.BLEND);
                gl.enable(gl.DEPTH_TEST);
            }
            gl.bindVertexArray(null);
            this.draws++;
        }
    }
    Object.assign(L, { Renderer, Camera });
})();
