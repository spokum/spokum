import { el } from '../util.js';

const vertexSource = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec2 aUV;
uniform mat4 uCamera;
uniform vec3 uPosition;
uniform vec3 uSize;
uniform vec2 uRepeat;
varying vec3 vNormal;
varying vec2 vUV;
varying float vDepth;
void main(){
  gl_Position = uCamera * vec4(aPosition * uSize + uPosition, 1.);
  vNormal = aNormal;
  vUV = aUV * uRepeat;
  vDepth = gl_Position.w;
}`;
const fragmentSource = `
precision mediump float;
uniform sampler2D uTexture;
uniform vec3 uTint;
uniform vec3 uSky;
uniform float uGlow;
varying vec3 vNormal;
varying vec2 vUV;
varying float vDepth;
void main(){
  vec3 pigment = texture2D(uTexture, vUV).rgb * uTint;
  float light = .52 + .48 * max(0., dot(normalize(vNormal),normalize(vec3(-.5, 1., .42))));
  vec3 surface = pigment * max(light,uGlow);
  float fog = smoothstep(13.,42.,vDepth);
  gl_FragColor = vec4(mix(surface,uSky,fog),1.);
}`;

function makeCube() {
  const vertices = [];
  const faces = [
    [[0,0,1],[[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]],
    [[0,0,-1],[[1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1]]],
    [[1,0,0],[[1,-1,1],[1,-1,-1],[1,1,-1],[1,1,1]]],
    [[-1,0,0],[[-1,-1,-1],[-1,-1,1],[-1,1,1],[-1,1,-1]]],
    [[0,1,0],[[-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1]]],
    [[0,-1,0],[[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1]]]
  ];
  const uv = [[0,0],[1,0],[1,1],[0,1]];
  for (const [normal, points] of faces) for (const i of [0,1,2,0,2,3]) {
    vertices.push(...points[i].map((p) => p*.5), ...normal, ...uv[i]);
  }
  return vertices;
}
function makeGem() {
  const result = [];
  const corners = [[.54,0,0],[0,0,.54],[-.54,0,0],[0,0,-.54]];
  for (const sign of [-1,1]) for (let i=0;i<4;i++) {
    const a = corners[i], b = corners[(i+1)%4];
    const normal = [(a[0]+b[0])*1.2,sign*.55,(a[2]+b[2])*1.2];
    result.push(0,sign*.72,0,...normal,.5,1, ...a,...normal,0,0, ...b,...normal,1,0);
  }
  return result;
}
const normalize = (v) => {const mag=Math.hypot(...v)||1;return v.map((x)=>x/mag);};
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot = (a,b) => a.reduce((sum,value,index)=>sum+value*b[index],0);
function camera(eye, center, aspect) {
  const z = normalize(eye.map((value,i)=>value-center[i]));
  const x = normalize(cross([0,1,0],z));
  const y = cross(z,x);
  const view = [x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1];
  const f = 1 / Math.tan(Math.PI/6);
  const proj = [f/aspect,0,0,0,0,f,0,0,0,0,-1.003,-1,0,0,-.2,0];
  return Array.from({length:16},(_,i) => {
    const row=i%4, col=i-row;
    return proj[row]*view[col]+proj[4+row]*view[col+1]+proj[8+row]*view[col+2]+proj[12+row]*view[col+3];
  });
}

function material(gl, kind) {
  const image = new Uint8Array(64*64*4);
  for (let y=0;y<64;y++) for (let x=0;x<64;x++) {
    const grain = Math.sin(x*45.45+y*99.33)*48743.17;
    const speckle = (grain-Math.floor(grain))*32;
    const wall = ((y%16)<2 || (x+16*Math.floor(y/16))%32<2);
    const seam = x<2 || y<2 || x===63 || y===63;
    const value = kind==='brick' ? (wall?86:151+speckle+12*Math.sin(x*.72)) :
      kind==='road' ? (x>30&&x<34&&y<31?238:123+speckle) :
      kind==='sand' ? (seam?134:190+speckle+13*Math.sin(x*.42+y*.7)) :
      kind==='metal' ? (seam?133:202+speckle*.45+17*Math.sin(y*2.7)) : 245;
    image.set([value,value,value,255],(y*64+x)*4);
  }
  const texture=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,64,64,0,gl.RGBA,gl.UNSIGNED_BYTE,image);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  return texture;
}

function renderer(canvas) {
  const gl=canvas.getContext('webgl',{alpha:false, antialias:true});
  if (!gl) return null;
  function compile(kind,source) {
    const shader=gl.createShader(kind);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error('WebGL shader');
    return shader;
  }
  const pipeline=gl.createProgram();
  gl.attachShader(pipeline,compile(gl.VERTEX_SHADER,vertexSource));
  gl.attachShader(pipeline,compile(gl.FRAGMENT_SHADER,fragmentSource));
  gl.linkProgram(pipeline);
  if (!gl.getProgramParameter(pipeline,gl.LINK_STATUS)) return null;
  gl.useProgram(pipeline);
  gl.enable(gl.DEPTH_TEST);
  const attribute=(name)=>gl.getAttribLocation(pipeline,name);
  const uniforms=Object.fromEntries(['Camera','Position','Size','Repeat','Tint','Sky','Glow'].map((name)=>[name,gl.getUniformLocation(pipeline,'u'+name)]));
  const position=attribute('aPosition'), normal=attribute('aNormal'), uv=attribute('aUV');
  [position,normal,uv].forEach((location)=>gl.enableVertexAttribArray(location));
  function mesh(values) {
    const buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(values),gl.STATIC_DRAW);
    return {buffer,count:values.length/8};
  }
  const cube=mesh(makeCube()), gem=mesh(makeGem());
  const textures=Object.fromEntries(['brick','road','sand','metal','plain'].map((key)=>[key,material(gl,key)]));
  let bound;
  return {
    frame(eye,center,sky) {
      const dpr=Math.min(devicePixelRatio || 1,1.5);
      const width=Math.max(1,Math.floor(canvas.clientWidth*dpr)), height=Math.max(1,Math.floor(canvas.clientHeight*dpr));
      if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
      gl.viewport(0,0,width,height);
      gl.clearColor(...sky,1);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(uniforms.Camera,false,new Float32Array(camera(eye,center,width/height)));
      gl.uniform3fv(uniforms.Sky,sky);
    },
    object(texture,p,s,t,repeat=[1,1],diamond=false,glow=0) {
      const item=diamond?gem:cube;
      if(bound!==item) {
        bound=item;
        gl.bindBuffer(gl.ARRAY_BUFFER,item.buffer);
        gl.vertexAttribPointer(position,3,gl.FLOAT,false,32,0);
        gl.vertexAttribPointer(normal,3,gl.FLOAT,false,32,12);
        gl.vertexAttribPointer(uv,2,gl.FLOAT,false,32,24);
      }
      gl.bindTexture(gl.TEXTURE_2D,textures[texture]);
      gl.uniform3fv(uniforms.Position,p);
      gl.uniform3fv(uniforms.Size,s);
      gl.uniform3fv(uniforms.Tint,t);
      gl.uniform2fv(uniforms.Repeat,repeat);
      gl.uniform1f(uniforms.Glow,glow);
      gl.drawArrays(gl.TRIANGLES,0,item.count);
    }
  };
}

export function start3D(board, mode, say, finish) {
  const scene=el(`<div class="game3d">
    <canvas tabindex="0" aria-label="Игровое поле. Управление стрелками"></canvas>
    <div class="game3d-controls" aria-label="Управление">
      <button class="btn" type="button" data-key="Left" aria-label="Влево">←</button>
      ${mode==='garden'?'<button class="btn" type="button" data-key="Up" aria-label="Вперёд">↑</button><button class="btn" type="button" data-key="Down" aria-label="Назад">↓</button>':''}
      <button class="btn" type="button" data-key="Right" aria-label="Вправо">→</button>
    </div>
    <button class="btn btn-primary" type="button" data-launch>Играть</button>
  </div>`);
  board.append(scene);
  const canvas=scene.querySelector('canvas'), launch=scene.querySelector('[data-launch]');
  let world;
  try { world=renderer(canvas); } catch {}
  if (!world) { scene.replaceChildren(el('<p>На этом устройстве WebGL недоступен. Выберите другую игру.</p>')); return; }
  const keys=new Set();
  let active=false, destroyed=false;
  const aborter=new AbortController();
  const options={signal:aborter.signal};
  const action=(key)=>{ if(active) game.action?.(key); };
  function keyName(event){return ({a:'Left',d:'Right',w:'Up',s:'Down'})[event.key.toLowerCase()]||event.key.replace('Arrow','');}
  canvas.addEventListener('keydown',(event)=>{
    const key=keyName(event);
    if(!['Left','Right','Up','Down'].includes(key))return;
    event.preventDefault();
    keys.add(key);
    if(!event.repeat)action(key);
  },options);
  canvas.addEventListener('keyup',(event)=>keys.delete(keyName(event)),options);
  canvas.addEventListener('blur',()=>keys.clear(),options);
  for(const button of scene.querySelectorAll('[data-key]')){
    const name=button.dataset.key;
    button.addEventListener('pointerdown',(event)=>{
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      keys.add(name);
      action(name);
    },options);
    for(const event of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(event,()=>keys.delete(name),options);
    button.addEventListener('click',(event)=>{if(!event.detail) action(name);},options);
  }
  const stop=(score,message)=>{
    active=false;
    keys.clear();
    say(message);
    finish(score);
    launch.hidden=false;
    launch.textContent='Играть снова';
  };
  const make=()=> mode==='garden'?garden(world,keys,say,stop):runner(world,say,stop);
  let game=make(), last=performance.now();
  launch.onclick=()=>{
    game=make();active=true;launch.hidden=true;canvas.focus();say(game.start);
  };
  function tick(now){
    if(destroyed||!scene.isConnected){aborter.abort();return;}
    const dt=Math.min(.05,(now-last)/1000);
    last=now;
    if(active)game.move(dt);
    game.draw(now);
    requestAnimationFrame(tick);
  }
  canvas.addEventListener('webglcontextlost',(event)=>{
    event.preventDefault();destroyed=true;
    scene.replaceChildren(el('<p>Графика недоступна. Начните игру заново.</p>'));
  },options);
  say(game.start);
  requestAnimationFrame(tick);
}

function garden(draw, keys, say, stop) {
  const blocks=[[2,2],[4,2],[6,2],[2,4],[4,4],[6,4],[2,6],[4,6],[6,6],[3,4],[6,5]];
  const stones=[[1,6],[5,4],[7,1],[7,7],[1,3]].map(([x,z])=>({x,z,held:false}));
  let x=1,z=1,remaining=stones.length;
  const safe=(a,b)=>a>.36&&a<7.64&&b>.36&&b<7.64&&!blocks.some(([u,v])=>Math.abs(a-u)<.65&&Math.abs(b-v)<.65);
  return {
    start:'Кристаллов: 0 из 5',
    move(dt){
      let dx=Number(keys.has('Right'))-Number(keys.has('Left'));
      let dz=Number(keys.has('Down'))-Number(keys.has('Up'));
      if(dx&&dz){dx*=.707;dz*=.707;}
      const nx=x+dx*3.2*dt,nz=z+dz*3.2*dt;
      if(safe(nx,z))x=nx;
      if(safe(x,nz))z=nz;
      for(const stone of stones){
        if(!stone.held&&Math.hypot(x-stone.x,z-stone.z)<.43){
          stone.held=true;remaining--;
          say(`Кристаллов: ${5-remaining} из 5`);
        }
      }
      if(!remaining)stop(5,'Все кристаллы собраны.');
    },
    draw(now){
      draw.frame([x,7,z+5.25],[x,0,z-.7],[.39,.60,.59]);
      draw.object('sand',[4,-.18,4],[9,.3,9],[.85,.94,.75],[8,8]);
      for(const zEdge of [0,8])draw.object('brick',[4,.4,zEdge],[8.6,.8,.42],[.55,.76,.65],[9,1]);
      for(const xEdge of [0,8])draw.object('brick',[xEdge,.4,4],[.42,.8,8],[.55,.76,.65],[9,1]);
      for(const [a,b] of blocks)draw.object('brick',[a,.46,b],[.92,.92,.92],[.66,.86,.72]);
      for(const stone of stones)if(!stone.held)draw.object('plain',[stone.x,.5+.13*Math.sin(now*.004+stone.x),stone.z],[.43,.57,.43],[1,.77,.24],[1,1],true,1);
      draw.object('metal',[x,.32,z],[.49,.62,.49],[.42,.82,.98],[1,1],true);
    }
  };
}

function runner(draw,say,stop) {
  let lane=0,x=0,distance=0,passed=0;
  let obstacles=Array.from({length:8},(_,i)=>({lane:(i*2)%3-1,z:-(i+1)*5-5}));
  return {
    start:'Обойди препятствия на трёх дорожках.',
    action(key){
      if(key==='Left')lane=Math.max(-1,lane-1);
      if(key==='Right')lane=Math.min(1,lane+1);
    },
    move(dt){
      x+=(lane*1.35-x)*Math.min(1,dt*11);
      distance+=dt*(5+Math.min(passed,22)*.28);
      for(const obstacle of obstacles){
        if(Math.abs(obstacle.z+distance)<.42 && Math.abs(x-obstacle.lane*1.35)<.64){
          stop(passed,`Финиш. Пройдено препятствий: ${passed}`);return;
        }
        if(obstacle.z+distance>1){
          obstacle.z=Math.min(...obstacles.map((entry)=>entry.z))-5;
          obstacle.lane=Math.floor(Math.random()*3)-1;
          passed++;
          say('Пройдено: '+passed);
        }
      }
    },
    draw(now){
      draw.frame([x*.33,3.8,5.6],[0,.2,-6],[.14,.20,.29]);
      const segment=Math.floor(distance/3);
      for(let i=0;i<14;i++){
        const z=distance-(segment+i)*3;
        for(const lane of [-1,0,1])draw.object('road',[lane*1.35,-.18,z],[1.3,.24,2.96],[.58,.78,.96],[1,1]);
        for(const side of [-1,1]) {
          draw.object('brick',[side*2.35,.2,z],[.31,.52,3],[.62,.68,.78],[2,1]);
          if((segment+i)%3===0)draw.object('plain',[side*2.39,.8,z],[.16,.82,.16],[.27,.87,1],[1,1],false,.94);
        }
      }
      for(const obstacle of obstacles)draw.object('metal',[obstacle.lane*1.35,.57,obstacle.z+distance],[.88,1.15,.85],[1,.64,.34]);
      draw.object('metal',[x,.38+Math.sin(now*.008)*.06,0],[.6,.66,.85],[.38,.95,.8],[1,1],true,1);
    }
  };
}
