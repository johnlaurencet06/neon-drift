// World coordinates are in metres. +x points right, +y up, +z down the road.
// One full-screen triangle draws the sky and road. Other triangles are 3D meshes.
function makeWorld(canvas) {
  const gl = canvas.getContext('webgl2', {antialias:true, alpha:false});
  if (!gl) throw Error('WebGL2 is unavailable. Enable browser graphics acceleration and reopen the page.');

  const vertex = `#version 300 es
  layout(location=0) in vec3 pos;
  layout(location=1) in vec3 paint;
  uniform vec4 camera; // x, height, focal length, aspect
  uniform highp int layer;
  out vec3 color;
  out vec3 world;
  void main() {
    color = paint;
    world = pos;
    if(layer==0) {
      gl_Position = vec4(pos.xy,0.,1.);
    } else {
      vec2 p = (pos.xy-camera.xy)*2.*camera.z;
      // Dividing x and y by clip-space w gives perspective. Near plane at 0.3 m.
      gl_Position = vec4(p.x/camera.w,p.y,pos.z-.6,pos.z);
    }
  }`;
  const fragment = `#version 300 es
  precision highp float;
  in vec3 color;
  in vec3 world;
  out vec4 pixel;
  uniform vec4 camera;
  uniform highp int layer;
  uniform vec2 viewport;
  uniform vec4 motion; // travel, player x, nitro, player depth
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    q += dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  vec3 sky(vec2 p) {
    float h = max(p.y,0.);
    vec3 c = mix(vec3(1.,.32,.36),vec3(.5,.065,.58),smoothstep(0.,.15,h));
    c = mix(c,vec3(.055,.025,.19),smoothstep(.065,.39,h));
    c = mix(c,vec3(.015,.018,.083),smoothstep(.37,.6,h));
    vec2 cell = p*85.;
    float star = hash(floor(cell));
    if(star>.956) c+=smoothstep(.12,.3,h)*(.4+.6*star)*(1.-smoothstep(.01,.106,length(fract(cell)-.5)));
    vec2 s = p-vec2(0.,.077);
    float d=length(s);
    c += vec3(.6,.165,.035)*exp(-d*6.);
    float stripe=step(.003+max(.13-h,0.)*.035,mod(h,.018));
    if(d<.127 && (h>.129 || stripe>.5))
      c=mix(vec3(1.,.08,.39),vec3(1.,.98,.42),smoothstep(.01,.205,h));
    return c;
  }
  float line(float x,float w) {
    float aa = max(.001,fwidth(x)*.6);
    return 1.-smoothstep(w-aa,w+aa,abs(x));
  }
  vec3 road(vec2 p) {
    // Intersect the camera ray with y=0 to find the road under this pixel.
    float z=camera.y*camera.z/max(-p.y,.0001);
    float x=camera.x+p.x*z/camera.z;
    float a=abs(x), t=z+motion.x;
    float grain=hash(floor(vec2(x*36.,t*11.)));
    vec3 c=vec3(.039,.032,.107)+vec3(.023,.017,.04)*grain;
    c+=vec3(.37,.07,.3)*exp(-abs(x)*.52)*smoothstep(4.,32.,z)*(.56+.44*grain);
    float edge=abs(a-5.85);
    c+=vec3(.012,.41,.65)*exp(-1.55*edge)*(.48+.52*grain);
    c+=vec3(.57,.065,.35)*exp(-abs(a-6.42)*2.);
    c+=line(a-5.76,.066)*vec3(.43,1.,1.);
    c+=line(a-5.46,.018)*vec3(.1,.5,.87);
    c+=line(a-1.92,.071)*step(4.6,mod(t,9.))*vec3(.71,.71,1.);
    c+=vec3(.15,.08,.33)*line(a-1.92,.026);
    if(a>6.) {
      c+=vec3(.32,.025,.32)*(line(mod(t,3.)-1.5,.025)+line(mod(a,3.)-1.5,.025));
    }
    float dx=x-motion.y, dz=z-motion.w;
    c*=.99-.95*exp(-pow(abs(dx)*.74,4.)-pow(abs(dz)*.39,4.));
    c+=mix(vec3(.52,.05,1.),vec3(.03,.94,1.),motion.z)*exp(-abs(dz+1.5)*.87-abs(abs(dx)-.94)*2.)*(.67+.45*grain);
    c+=vec3(.82,.01,.22)*exp(-abs(abs(dx)-.82)*4.-abs(dz+2.3)*.53)*(.52+.52*grain);
    return mix(c,vec3(.98,.3,.47),smoothstep(80.,225.,z));
  }
  void main() {
    vec2 p=(gl_FragCoord.xy-.5*viewport)/viewport.y;
    vec3 c=color;
    if(layer==0) {
      c=p.y>=0.?sky(p):road(p);
    } else {
      if(layer==2) {
        // Repeating building windows, varied per floor.
        vec2 grid=vec2(world.x+world.z,world.y)*vec2(1.65,1.2);
        float n=hash(floor(grid));
        vec2 uv=fract(grid);
        if(uv.x>.22 && uv.y>.48 && n>.69)
          c+=mix(vec3(.05,.53,1.),vec3(1.,.12,.58),step(.87,n))*(.3+.65*hash(floor(world.zz)));
      }
      c=mix(c,vec3(.99,.23,.49),smoothstep(20.,153.,world.z)*.85);
    }
    float vignette = 1.-.32*smoothstep(.31,.76,length(p*vec2(.68,1.)));
    pixel=vec4(c*vignette,1.);
  }`;
  const program = gl.createProgram();
  for (const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const uniform = name => gl.getUniformLocation(program,name);
  const camera = uniform('camera'), viewport = uniform('viewport');
  const layer = uniform('layer'), motion = uniform('motion');
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  for(let i=0;i<2;i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,i*12);
  }

  // All faces in a layer share one buffer and draw call.
  const data = new Float32Array(600000);
  let count=0;
  const palette = new Map();
  function rgb(hex) {
    if(!palette.has(hex)) {
      const n=parseInt(hex.slice(1),16);
      palette.set(hex,[(n>>16)/255,((n>>8)&255)/255,(n&255)/255]);
    }
    return palette.get(hex);
  }
  function point(p,c) {
    data[count++]=p[0]; data[count++]=p[1]; data[count++]=p[2];
    data[count++]=c[0]; data[count++]=c[1]; data[count++]=c[2];
  }
  function tri(a,b,c,hex) {
    const col=rgb(hex);
    point(a,col); point(b,col); point(c,col);
  }
  function quad(a,b,c,d,hex) {
    tri(a,b,c,hex); tri(c,d,a,hex);
  }
  function draw(id) {
    if(count>data.length) throw Error('Mesh buffer is full');
    gl.uniform1i(layer,id);
    gl.bufferData(gl.ARRAY_BUFFER,data.subarray(0,count),gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLES,0,count/6);
    count=0;
  }
  function panel(x,y,z,w,h,c) {
    quad([x-w/2,y,z],[x+w/2,y,z],[x+w/2,y+h,z],[x-w/2,y+h,z],c);
  }
  function wall(x,y,z,w,h,d,front,side) {
    panel(x,y,z,w,h,front);
    const edge=x-Math.sign(x)*w/2;
    quad([edge,y,z],[edge,y,z+d],[edge,y+h,z+d],[edge,y+h,z],side);
  }
  function skyline(travel) {
    for(const sign of [-1,1]) {
      for(let i=0;i<34;i++) {
        const z=5+(i*4.6+154-travel%154)%154;
        const x=sign*(16+6*Math.sin(i*17)**2+13*Math.cos(i*4)**2);
        const h=5+14*Math.sin(i*75+sign)**4;
        wall(x,-1,z,6,h+1,5,'#1a1244','#281451');
        if(i%3===0) panel(x,h,z,.14,2,'#ff429b');
        panel(x-sign*2.93,0,z-.01,.1,h,i%2?'#8862fd':'#fb439e');
      }
      for(let i=0;i<24;i++) {
        const x=sign*(8+i*3.5), h=2+Math.sin(i*17+sign)**2*9;
        panel(x,-1,111+i%9,4,h,'#271554');
      }
    }
  }
  function palm(x,z,height) {
    const dark='#100b2d', side=Math.sign(x);
    const cx=x-side*.72;
    quad([x-.18,0,z],[x+.18,0,z],[cx+.09,height,z],[cx-.09,height,z],dark);
    for(let j=0;j<9;j++) {
      const a=j*2.399; // spiral around trunk
      const dx=Math.cos(a)*3.25, dz=Math.sin(a)*2.65;
      const lift=1.5+(j%3)*.86;
      const leaf=(t,offset=0)=>[cx+dx*t,height+lift*t-3.05*t*t+offset,z+dz*t];
      for(let k=0;k<7;k++) {
        const t=k/7, w=.31*(1-t)+.065;
        quad(leaf(t),leaf(t+.15),leaf(t+.15,-w*.46),leaf(t,-w),dark);
        tri(leaf(t),leaf(t+.14),leaf(t+.19,-w*1.94),dark);
      }
    }
  }
  function highway(travel) {
    for(const side of [-1,1]) {
      for(const [y,h,c] of [[0,.51,'#17103c'],[.08,.045,'#8f28cc'],[.35,.15,'#ff1991'],[.50,.046,'#ffaadf']]) {
        const x=side*6.46;
        quad([x,y,1],[x,y,160],[x,y+h,160],[x,y+h,1],c);
      }
      for(let i=0;i<24;i++) {
        const z=(i*5+122-travel%120)%120;
        panel(6.39*side,0,z,.14,.58,'#574794');
        panel(6.37*side,.38,z-.01,.17,.21,'#dcfcff');
      }
      for(let i=0;i<7;i++) {
        const z=(i*15+118-travel%105)%105;
        if(z>3) palm(side*8.1,z,7.3+(i%3)*.61);
      }
    }
  }

  // A car is built from cross sections. Turn each vertex about the car's centre.
  function car(x,z,paint,yaw,player,boost,time) {
    const cos=Math.cos(yaw), sin=Math.sin(yaw), size=player?1:.91;
    const v=(u,y,d)=>[x+size*(u*cos+d*sin),y,z+size*(d*cos-u*sin)];
    function strip(y1,w1,d1,y2,w2,d2,c) {
      quad(v(-w1,y1,d1),v(w1,y1,d1),v(w2,y2,d2),v(-w2,y2,d2),c);
    }
    function rect(u,y,d,w,h,c) {
      quad(v(u-w/2,y,d),v(u+w/2,y,d),v(u+w/2,y+h,d),v(u-w/2,y+h,d),c);
    }
    const dark='#090925', rim=player?'#ad95ff':paint;
    for(const s of [-1,1]) {
      for(const d of [-1.82,1.22]) {
        rect(s*1.025,.0,d,.39,.57,'#05051a');
        quad(v(s*1.22,0,d),v(s*1.22,.6,d),v(s*1.22,.6,d+.69),v(s*1.22,0,d+.69),'#10102a');
      }
      quad(v(s*1.26,.21,-2.19),v(s*1.32,.86,-2.17),v(s*1.19,.78,2.1),v(s*1.16,.18,2.1),paint);
      quad(v(s*1.32,.86,-2.17),v(s*1.19,.78,2.1),v(s*.88,1.38,.57),v(s*1.15,.95,-1.58),rim);
      quad(v(s*1.1,.92,-1.23),v(s*1.1,.85,1.64),v(s*.881,1.39,.57),v(s*.91,1.39,-.01),dark);
      rect(s*1.24,1.01,.64,.32,.105,paint);
    }
    strip(.13,1.08,-2.17,.37,1.27,-2.23,dark);
    strip(.34,1.27,-2.23,.54,1.32,-2.24,paint);
    strip(.54,1.32,-2.24,.87,1.32,-2.21,'#180a32');
    strip(.87,1.32,-2.21,.95,1.21,-2.09,paint);
    strip(.95,1.21,-2.09,.98,1.12,-1.49,rim);
    strip(.98,1.12,-1.49,1.4,.89,-.05,paint);
    strip(1.4,.89,-.05,1.4,.89,.58,rim);
    strip(1.,1.02,-1.48,1.394,.81,-.08,'#19113e');
    for(let k=0;k<6;k++) {
      const d=-1.42+k*.22, y=1.026+k*.062;
      strip(y,1-k*.032,d,y+.012,1-k*.032,d+.04,k>3?'#995cae':'#514386');
    }
    for(const s of [-1,1]) {
      rect(s*.825,.587,-2.25,.84,.225,'#ff1547');
      for(let i=0;i<3;i++) rect(s*(.56+i*.269),.635,-2.26,.211,.125,'#ffbfdc');
      rect(s*.825,.75,-2.265,.77,.033,'#fff5da');
      rect(s*.985,.198,-2.28,.32,.104,'#7675a6');
      rect(s*.985,.212,-2.29,.276,.075,boost?'#83ffff':'#151131');
      if(player) {
        rect(s*.89,.91,-2.03,.095,.21,dark);
        if(boost) {
          const jet=v(s*.98,.21,-2.8-.45*Math.sin(time*69));
          tri(v(s*.83,.29,-2.31),v(s*1.14,.29,-2.31),jet,'#28ecff');
          tri(v(s*.91,.255,-2.32),v(s*1.06,.255,-2.32),jet,'#eeffff');
        }
      }
    }
    rect(0,.39,-2.26,2.52,.03,rim);
    rect(0,.5,-2.28,.52,.22,'#ffc660');
    // Rear number plate, 181
    for(const u of [-.13,.13]) rect(u,.535,-2.29,.032,.15,dark);
    rect(0,.535,-2.29,.113,.15,dark);
    for(const y of [.56,.62]) rect(0,y,-2.30,.055,.035,'#ffc660');
    if(player) {
      strip(1.09,1.36,-2.12,1.17,1.35,-2.07,dark);
      strip(1.17,1.35,-2.07,1.17,1.3,-1.73,rim);
    }
  }

  return function render(state,menu) {
    const scale=Math.min(window.devicePixelRatio||1,1.6,1800/Math.max(innerWidth,innerHeight));
    const width=Math.round(innerWidth*scale), height=Math.round(innerHeight*scale);
    if(canvas.width!==width || canvas.height!==height) {
      canvas.width=width; canvas.height=height;
    }
    const ratio=width/height;
    const f=(menu?1.01:.89-state.boost*.07)*Math.min(1,Math.max(.61,ratio*1.21));
    const depth=menu?10.35:10.6;
    const elevation=(menu?2.18:3.29)*Math.min(1,Math.max(.83,ratio*1.7));
    const travel=state.distance;
    gl.viewport(0,0,width,height);
    gl.uniform4f(camera,state.x*.77,elevation,f,ratio);
    gl.uniform2f(viewport,width,height);
    gl.uniform4f(motion,travel,state.x,state.boost,depth);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    tri([-1,-1,0],[3,-1,0],[-1,3,0],'#ffffff');
    draw(0);
    gl.enable(gl.DEPTH_TEST);
    skyline(travel);
    draw(2);
    highway(travel);
    for(const t of state.traffic) car(t.x,depth+t.gap,t.paint,0,false,false,0);
    car(state.x,depth,PAINT,state.vx*.016,true,state.boost>.5,state.time);
    for(const spark of state.sparks) {
      const {x,y,z}=spark;
      tri([x-.021,y,z],[x+.021,y,z],[x,y+.035,z-.54],'#65ffff');
    }
    draw(1);
  };
}
