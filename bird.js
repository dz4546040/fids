/* Dedicated transparent WebGL2 canvas. Coordinates and span in CSS pixels. */
window.FlightBird = function FlightBird(canvas, seed=Math.random()*4294967296, {maxPixels=2400000,antialias=true}={}) {
  const gl = canvas.getContext('webgl2', {alpha:true, antialias})
  if (!gl) throw Error('需要启用 WebGL2')
  const {sin,cos,PI} = Math
  const smooth = (a,b,x) => {
    const t = Math.max(0,Math.min(1,(x-a)/(b-a)))
    return t*t*(3-2*t)
  }
  // Half outline traced in reference pixels, leading and trailing edges.
  function edge(points) {
    const samples = []
    for(let i=0;i<points.length-1;i+=3) {
      for(let j=0;j<=120;j++) {
        const t=j/120, s=1-t
        samples.push([0,1].map(k=>s**3*points[i][k]+3*s*s*t*points[i+1][k]+3*s*t*t*points[i+2][k]+t**3*points[i+3][k]))
      }
    }
    return x=>{
      let a=0,b=samples.length-1
      while(b-a>1) {
        const m=(a+b)>>1
        if(samples[m][0]<x) a=m
        else b=m
      }
      const [u,v]=samples[a], [p,q]=samples[b]
      return v+(q-v)*(x-u)/(p-u)
    }
  }
  const front=edge([[0,0],[90,0],[61,117],[119,197],[163,263],[265,289],[447,382],[557,438],[621,507],[621,643],[621,710],[621,817],[621,866]])
  const back=edge([[0,557],[222,557],[473,699],[566,878],[581,906],[621,895],[621,866]])
  // One two-sided sheet. Both halves share the two vertices on the fold.
  const capacity=32
  const mesh=[], indices=[]
  function geometry(n) {
    const start=indices.length,base=mesh.length/2
    for(let i=-n;i<=n;i++){
      const r=.5-.5*cos(PI*i/n)
      const x=Math.sign(i)*r
      mesh.push(x,(340-front(r*621))/621,x,(340-back(r*621))/621)
      if(i===n) break
      const k=base+2*(n+i)
      indices.push(k,k+1,k+2,k+1,k+3,k+2)
    }
    return {count:indices.length-start,offset:2*start}
  }
  const compact=geometry(24),detail=geometry(72)
  const program=gl.createProgram()
  function shader(type,source) {
    const sh=gl.createShader(type)
    gl.shaderSource(sh,'#version 300 es\n'+source)
    gl.compileShader(sh)
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh))
    gl.attachShader(program,sh)
    gl.deleteShader(sh)
  }
  shader(gl.VERTEX_SHADER,`
    layout(location=0) in vec2 section;
    layout(location=1) in vec4 center;
    layout(location=2) in vec4 angles;
    layout(location=3) in vec4 view;
    uniform vec2 size;
    layout(location=4) in vec4 fold;
    out float span;
    out vec3 pos;
    flat out float source;
    vec2 rotatePair(vec2 p,vec2 cs) {
      return vec2(dot(p,vec2(cs.x,-cs.y)),dot(p,cs.yx));
    }
    void main(){
      source=center.w;
      span=section.x;
      float r=abs(span);
      float side=sign(span);
      // The centre bends as a hinge. Only the outer third yields to drag.
      float angle=fold.x+side*fold.y;
      float tip=max(0.,r-.65);
      float flex=fold.z*tip*tip;
      vec2 axis=vec2(cos(angle),sin(angle));
      vec2 wing=rotatePair(vec2(r,flex),axis);
      pos=vec3(side*wing.x,section.y,wing.y);
      pos.xy=rotatePair(pos.xy,angles.xy);
      pos.xz=rotatePair(pos.xz,angles.zw);
      pos.yz=rotatePair(pos.yz,view.xy);
      pos.xy=rotatePair(pos.xy,view.zw);
      vec2 p=pos.xy*center.z/(1.-.115*pos.z);
      gl_Position=vec4((center.xy+vec2(p.x,-p.y))/size*vec2(2.,-2.)+vec2(-1.,1.),-.45*pos.z,1.);
    }`)
  shader(gl.FRAGMENT_SHADER,`
    precision highp float;
    in vec3 pos;
    in float span;
    flat in float source;
    out vec4 color;
    void main(){
      vec3 n=normalize(cross(dFdx(pos),dFdy(pos)));
      float light=smoothstep(-.52,.86,dot(n,normalize(vec3(-.32,.81,.47))));
      float crease=exp(-abs(span)*15.);
      vec3 ink=mix(vec3(.69,.66,.97),vec3(1.),.1+.9*light);
      ink-=vec3(.10,.115,.025)*crease;
      ink-=vec3(.13,.14,.035)*smoothstep(.0,.85,-pos.z);
      color=vec4(source>.5?vec3(.251):ink,1.);
    }`)
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const loc=name=>gl.getUniformLocation(program,name)
  const size=loc('size')
  const vb=gl.createBuffer(), ib=gl.createBuffer(), instances=gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER,vb)
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(mesh),gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW)
  const transforms=new Float32Array(capacity*16)
  gl.bindBuffer(gl.ARRAY_BUFFER,instances)
  gl.bufferData(gl.ARRAY_BUFFER,transforms.byteLength,gl.DYNAMIC_DRAW)
  for(let i=1;i<=4;i++){
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i,4,gl.FLOAT,false,64,16*(i-1))
    gl.vertexAttribDivisor(i,1)
  }
  gl.enable(gl.DEPTH_TEST)
  // Value noise is sampled in seconds, never per frame.
  function sample(i,channel) {
    let n=(seed|0)^Math.imul(i,0x9e3779b1)^Math.imul(channel,0x45d9f3b)
    n=Math.imul(n^(n>>>16),0x7feb352d)
    n=Math.imul(n^(n>>>15),0x846ca68b)
    return ((n^(n>>>16))>>>0)/2147483648-1
  }
  function vary(t,channel) {
    const i=Math.floor(t), f=smooth(0,1,t-i)
    return (1-f)*sample(i,channel)+f*sample(i+1,channel)
  }
  function motion(t) {
    const u=t*PI/6
    const burst=3*u+.48*vary(t/3.2,1)
    const phase=18*u+1.87*sin(burst)+.18*sin(2*burst)+.39*sin(5*u)+.62*vary(t/1.8,2)
    const power=smooth(-.68,.46,cos(burst)+.27*sin(5*u)+.29*vary(t/2.6,3))
    return {phase,power,burst,lean:vary(t/2.8,4)}
  }
  this.motion=motion
  const single=[null]
  this.draw=(time,pose)=>{single[0]=pose;this.drawMany(time,single)}
  this.drawMany=(time,poses)=>{
    const count=poses.length
    if(count>capacity) throw RangeError('最多 32 只飞鸟')
    const W=canvas.clientWidth,H=canvas.clientHeight
    const d=Math.min(devicePixelRatio,count>1?1:2,Math.sqrt(maxPixels/(W*H)))
    if(!W||!H) return
    if(canvas.width!==Math.round(W*d)||canvas.height!==Math.round(H*d)){
      canvas.width=Math.round(W*d); canvas.height=Math.round(H*d)
    }
    gl.viewport(0,0,canvas.width,canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    if(!count)return
    const {count:elements,offset}=count===1&&poses[0].width>140?detail:compact
    for(let i=0;i<count;i++){
      const p=poses[i]
      const t=time+(p.offset??0),u=t*PI/6
      const {phase,power}=motion(t)
      const drive=p.flap??power,bank=p.bank??0,ref=p.reference
      let k=i*16
      transforms[k++]=p.x;transforms[k++]=p.y;transforms[k++]=p.width/2;transforms[k++]=ref?1:0
      for(const angle of [-(p.azimuth??0),-bank,(p.pitch??0)-.054*drive*cos(phase-.5),-(p.heading??0)]){
        transforms[k++]=ref?1:cos(angle);transforms[k++]=ref?0:sin(angle)
      }
      const fold=.30+.065*sin(3*u)+drive*(.74*sin(phase)+.095*sin(2*phase))
      transforms[k++]=ref?0:fold
      transforms[k++]=ref?0:.065*sin(2*bank)
      transforms[k++]=ref?0:-.32-.98*drive*cos(phase-.32)
      transforms[k++]=0
    }
    gl.bufferSubData(gl.ARRAY_BUFFER,0,transforms,0,count*16)
    gl.uniform2f(size,W,H)
    gl.drawElementsInstanced(gl.TRIANGLES,elements,gl.UNSIGNED_SHORT,offset,count)
  }
  this.dispose=()=>{
    gl.deleteBuffer(vb);gl.deleteBuffer(ib);gl.deleteBuffer(instances)
    gl.deleteProgram(program)
  }
}
