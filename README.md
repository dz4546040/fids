# FIDS 纸翼 V2

![纸翼沿中线折叠](fold.jpg)

[观看 25 秒演示](Paper.mp4) · [下载单文件 HTML](https://raw.githubusercontent.com/dz4546040/fids/main/Paper.html)

用支持 WebGL2 的浏览器打开 Paper.html 即可，文件包含全部代码。源码版本用 index.html 和同目录的 bird.js。页面不需要网络、摄像头或浏览器扩展。

## 动作检查

1. 点击「侧飞」，观察翅膀抬起、向下拍动、短暂滑翔。点 1× 可切换到半速或四分之一速。
2. 点击「环飞」，每 12 秒有一圈纵轴翻滚。暂停后在画面上左右拖动一个屏幕宽度可手动转一圈。点模式按钮恢复自动视角。
3. 点击「航显」，观察小尺寸飞鸟沿双环轨迹加减速及转向。位置取自轨迹，朝向取自切线，转弯幅度随切线变化率调整。
4. 默认每次刷新重新采样。用 Paper.html?seed=817 复现预览种子。振翅相位、发力强度及侧倾按时间连续采样，轨道形状固定。
5. 若本机禁用了 file 协议，可在解压目录运行 `python -m http.server 7711 --bind 127.0.0.1`，访问 http://127.0.0.1:7711/Paper.html?seed=817 。

## 接入透明图层

独占一张透明画布，CSS 决定显示尺寸。组件会清除自己的颜色和深度缓冲区。示例中的宽度是展翼时的像素值。把 t 换成航显的统一动画时钟即可同步播放。

```html
<canvas id="flight" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"></canvas>
<script src="bird.js"></script>
<script>
const layer = document.getElementById('flight')
const bird = new FlightBird(layer, 817)
const start = performance.now()
function frame(now) {
  const t = (now - start) / 1000
  bird.draw(t, {
    x: layer.clientWidth / 2, y: layer.clientHeight / 2, width: 88,
    heading: Math.PI / 2, bank: -Math.PI / 2, azimuth: 0.22 * Math.sin(t)
  })
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
</script>
```

- 时间单位为秒。角度为弧度。heading 从画面正上方顺时针量起。bank 为绕纵轴的滚转角，0 为俯视，-π/2 为侧视，-π 为仰视。azimuth 调整侧视时两翼的前后关系，pitch 调整俯仰。
- flap 省略时自动交替振翅和滑翔，0 为滑翔，1 为持续振翅。bird.motion(t) 返回 phase、power、burst、lean，可用于联动位移和尾迹。
- 原图校对可设 reference 为 true，其他角度保持 0。该模式为深灰平面轮廓。鸟身为单层、双面可见的零厚度纸面，沿头尾中线折叠。翼尖随拍翼轻微弯曲。完全沿纸边观察时，轮廓会短暂变细。
- 结束时停止动画循环并调用 bird.dispose()。天空、光效、轨迹、翻滚编排和控件在 index.html 中，可按需使用。组件本身仅渲染飞鸟。

## 多鸟接入

点「群飞」检查 16 只同时飞行。每帧一次调用 drawMany，所有实例共享一张透明画布和一套网格。示例中 poses 数组在初始化时创建，后续只更新数值。

```js
const group = new FlightBird(layer, 817, {maxPixels: 1280 * 720, antialias: false})
const poses = Array.from({length: 16}, (_, i) => ({
  offset: i * 2.731, width: 52, heading: Math.PI / 2
}))
function paint(t) {
  const w = layer.clientWidth, h = layer.clientHeight
  for (let i = 0; i < poses.length; i++) {
    const p = poses[i]
    p.x = ((t / 7 + i * .618) % 1) * (w + 104) - 52
    p.y = h * (.12 + (i % 8) * .1 + .03 * Math.sin(t + i))
    p.bank = .5 * Math.sin(t + p.offset)
  }
  group.drawMany(t, poses)
}
```

用上面的 group 替代单鸟示例中的 bird，由现有动画循环调用 paint(t)。offset 是翼拍时间偏移，单位秒。单批上限 32 只。每次绘制都会清空该层，空数组可清屏。避免给每只鸟单独创建上下文或全屏发光层。

群飞网格每只 98 顶点、96 三角形。16 只每帧上传 1,024 字节实例参数。默认最多 240 万像素，群飞时设备像素比上限为 1。如需降低显存占用，可缩小 CSS 画布至实际飞行区域，或按上例降低 maxPixels 并关闭抗锯齿，细边清晰度会有所下降。颜色、深度和浏览器合成缓冲区另计。天空和拖尾属于演示层，群飞模式不生成独立拖尾。
