# AP3 · 光照与纹理场景

庭院里放了地面、两面墙、木箱、橡胶球、反射球、石柱、铜环和路标锥。平行光投射阴影，点光在空中缓慢移动。点击物体可以改它的材质。

在线运行：<https://wasdwasding.github.io/computer-graphics/AP-3/>

## 运行

```bash
cd AP-3
python3 -m http.server 8080
```

浏览器打开 <http://localhost:8080/>。不要直接双击 `index.html`。

## 场景

| 物体 | 作用 |
|---|---|
| 地面 | 接收阴影，石材纹理 + 法线贴图 |
| 后墙 / 左墙 | 砖墙纹理 + 法线贴图 |
| 木箱 | 普通位图纹理，README 里的 UV 示例 |
| 橡胶球 | 纯 Phong 材质 |
| 反射球 | 立方体环境贴图 |
| 石柱 | 金属感纹理，托着反射球 |
| 铜环 / 路标锥 | 再凑齐 ≥ 5 个可拾取物体 |

光源：平行光（太阳，用来做阴影贴图）+ 点光（带距离衰减，空格可暂停动画）。

## Phong 三分量

片元着色器按教材 Ch6 拆成三项：

```text
颜色 = 环境 × 开关A
     + 漫反射 × max(N·L, 0) × 开关D
     + 镜面 × pow(…, shininess) × 开关S
```

面板上三个勾选框对应三个开关。环境色、漫反射色、镜面色和高光指数都是 uniform，选中物体后可调。

只开环境——没有明暗，只剩底色：

![只开环境](screenshots/ambient-only.png)

只开漫反射——有受光面，没有高光：

![只开漫反射](screenshots/diffuse-only.png)

只开镜面——几乎全黑，只剩高光斑：

![只开镜面](screenshots/specular-only.png)

三项全开：

![全开](screenshots/all.png)

选做里还可以切到 **Blinn–Phong**（半程向量）或 **卡通**（漫反射量化成几档）。

## 普通纹理与 UV

木箱每个面在 `geometry.js` 里单独给出 `[0,1]×[0,1]` 的 UV。程序化木纹画在 canvas 上，经 `gl.texImage2D` 上传。片元里：

```text
顶点 attribute aTexCoord
  → 光栅化插值成 vUV
  → texture(uAlbedo, vUV)
  → 作为漫反射颜色 albedo
```

展开示意：

![立方体 UV 展开](screenshots/uv-unwrap.svg)

上传前打开了 `UNPACK_FLIP_Y_WEBGL`，图像上方对应 `v = 1`，和球体、墙面的 UV 约定一致。

## 环境贴图

反射球的 `reflectivity` 约 0.85。片元用视线和法线算反射方向，再采样 `samplerCube`：

```text
R = reflect(-V, N)
颜色 = mix(Phong颜色, texture(uEnvMap, R), reflectivity)
```

六个面是程序化画的天空和远山，在 `textures.js` 的 `makeCubeFace`。

## 阴影贴图

两遍渲染：

1. **深度遍**：把相机换成平行光的正交投影，只写深度到 2048×2048 的 FBO 纹理。会投射阴影的物体才画。
2. **着色遍**：每个片元把世界坐标变到光空间，和阴影贴图里的深度比较。比存进去的更深，就在阴影里。

面板可调：

- **平行光方位 / 高度**：改光方向，阴影跟着转。
- **bias**：太小会自阴影斑驳，太大会“漏光”，阴影和物体脱节。
- **软阴影半径**：0 是硬边；大于 0 做 3×3 PCF，边缘更软。

开阴影：

![开阴影](screenshots/shadow-on.png)

关阴影：

![关阴影](screenshots/shadow-off.png)

## 拾取调参

单击画布（几乎没拖动）时：

1. 把场景再画进一张离屏缓冲，每个物体输出自己的 `pickId / 255` 到红色通道。
2. `readPixels` 读点击处的像素，得到编号。
3. 选中物体高亮（偏黄 + 边缘光），左侧面板切到它的材质。

按 `0` 或点“取消选中”清空。拖动旋转不会误触发拾取。

## 交互一览

- 左键拖动：旋转相机
- 单击：拾取
- 滚轮：远近
- 空格：暂停 / 继续点光动画
- `0`：取消选中
- 三分量勾选、着色模型、阴影参数、材质滑条见左侧面板

## 选做

- **E1 法线贴图**：地面和砖墙有切线空间法线贴图；全局和单物体都可以关。
- **E3 Blinn / 卡通**：与经典 Phong 并排切换。

## 文件

| 文件 | 职责 |
|---|---|
| `js/geometry.js` | 平面、墙、盒子、球、柱、环、锥；含切线和 UV |
| `js/textures.js` | 木纹、砖墙、法线、cubemap 六个面 |
| `js/scene.js` | 物体列表、材质、模型矩阵 |
| `js/interaction.js` | 相机、单击拾取、空格 |
| `js/ui.js` | 面板读写 state / 材质 |
| `js/main.js` | 阴影 FBO、拾取 FBO、主绘制循环 |
| `Common/` | 教材工具库 |

## 引用

- `Common/MV.js`、`Common/initShaders.js` 来自 Edward Angel、Dave Shreiner，*Interactive Computer Graphics* 配套代码：<https://www.interactivecomputergraphics.com/Code/Common/>
- `Common/webgl-utils.js` 来自教材配套 WebGL 工具（Google，BSD）。已把 `webgl2` 加到上下文探测列表最前。
- Phong、纹理、环境贴图、阴影贴图对应教材 Ch6–8；颜色拾取对应 Ch3.9。

## AI 工具

本目录中的页面结构、`js/` 代码、着色器、样式、中文注释、截图脚本和本 README，使用 Cursor 中的 Grok 4.7 生成，并在本地浏览器检查后提交。

`Common/` 下三份文件来自教材配套代码，不是 AI 生成的。
