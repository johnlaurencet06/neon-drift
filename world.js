// Metres, +X to the right, +Y up, +Z along the road.
// The scene is drawn twice. A camera below the asphalt supplies the reflections.
function makeWorld(canvas) {
  const gl = canvas.getContext('webgl2', {antialias:true, alpha:false});
  if (!gl) throw Error('WebGL2 is unavailable. Enable browser graphics acceleration and reopen the page.');

  const vertex = `#version 300 es
  layout(location=0) in vec3 position;
  layout(location=1) in vec3 tint;
  layout(location=2) in vec3 normal;
  layout(location=3) in vec4 detail; // UV, material, repeating section origin
  uniform vec4 camera; // eye x, eye height, focal length, aspect
  uniform vec4 pose;   // car x, depth, yaw, wheel rotation
  uniform vec4 motion; // distance, boost, player depth, player x
  out vec3 world, n;
  flat out vec3 base;
  out vec2 uv;
  flat out highp int mat;
  void main(){
    mat=int(detail.z);
    uv=detail.xy;
    world=position;
    n=normal;
    base=tint;
    if(mat==0){
      gl_Position=vec4(position.xy,0.,1.);
      return;
    }
    if(mat==13) world.y+=pose.w;
    if(mat==10){
      float c=cos(pose.w), s=sin(pose.w);
      world.yz=mat2(c,-s,s,c)*(position.yz-uv)+uv;
    }
    if(detail.w>=0.){
      // Move whole blocks together, even as they loop back to the horizon.
      world.z+=mod(detail.w-motion.x+32.,240.)-32.;
    }else if(pose.y>0.){
      float s=sin(pose.z), c=cos(pose.z);
      mat2 rot=mat2(c,-s,s,c);
      world.xz=rot*world.xz+pose.xy;
      n.xz=rot*normal.xz;
    }
    vec2 p=(world.xy-camera.xy)*2.*camera.z;
    gl_Position=vec4(p.x/camera.w,p.y,world.z-.5,world.z);
  }`;
  const fragment = `#version 300 es
  precision highp float;
  in vec3 world,n;
  flat in vec3 base;
  in vec2 uv;
  flat in highp int mat;
  out vec4 pixel;
  uniform vec4 camera, motion, pose, paint;
  uniform vec2 viewport;
  uniform sampler2D mirror;
  const vec3 warm=vec3(1.,.57,.32);
  const vec3 ice=vec3(.46,.81,1.);
  const vec3 dusk=vec3(.97,.36,.31);
  float sat(float x){return clamp(x,0.,1.);}
  float hash(vec2 p){
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float noise(vec2 v){
    vec2 p=floor(v), f=fract(v);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(p),hash(p+vec2(1,0)),f.x),
               mix(hash(p+vec2(0,1)),hash(p+1.),f.x),f.y);
  }
  float band(float x,float width,float blur){
    return 1.-smoothstep(width-blur,width+blur,abs(x));
  }
  vec3 sky(vec2 p){
    float h=max(p.y,0.);
    float sun=length(p-vec2(.004,.103));
    vec3 c=mix(vec3(1.,.43,.28),vec3(.46,.234,.45),smoothstep(0.,.175,h));
    c=mix(c,vec3(.075,.105,.235),smoothstep(.12,.34,h));
    c=mix(c,vec3(.014,.029,.084),smoothstep(.3,.62,h));
    vec2 q=p*vec2(5.,33.);
    float clouds=noise(q)+.51*noise(q*2.6)+.23*noise(q*6.4);
    c=mix(c,c*.54+vec3(.08,.04,.075),smoothstep(.72,1.16,clouds)*.8);
    c+=warm*(.43*exp(-sun*7.)+1.07*exp(-sun*32.));
    c+=vec3(.97,.62,.4)*band(sun,.031,.0014);
    // Atmospheric silhouettes beyond the end of the modular street.
    for(int k=0;k<2;k++){
      float id=floor((p.x+float(k)*.03)*(k==0?114.:169.));
      float roof=hash(vec2(id,float(k)+1.))*.039+.006;
      if(h<roof && h>0.) c=mix(c,vec3(.61,.31,.405),k==0?.43:.32);
    }
    c+=vec3(.045,.016,.05)*clouds;
    return c;
  }
  vec3 asphalt(vec2 p){
    float z=camera.y*camera.z/max(-p.y,.0001);
    float x=camera.x+p.x*z/camera.z;
    float a=abs(x), t=z+motion.x;
    vec2 st=vec2(x,t);
    float grain=mix(hash(floor(st*160.)),.5,smoothstep(4.,20.,z));
    float grit=noise(st*vec2(21.,65.));
    float wave=noise(st*vec2(2.3,12.));
    float moisture=noise(st*vec2(1.4,.59))*.75+wave*.25;
    float lane=mod(x+1.92,3.84)-1.92;
    float tyre=band(abs(lane)-.86,.24,.21);
    float wet=sat(.12+moisture*1.13-.25*tyre);
    float spread=(.006+.039*(1.-wet))*min(1.,16./z);
    vec2 sampleAt=vec2(.5+p.x/camera.w,.5-p.y);
    sampleAt+=vec2((grit-.5)*.42,(wave-.5)*1.6+grit+grain*.45- .725)*spread;
    float rough=.55+1.85*(1.-wet);
    vec3 reflected=textureLod(mirror,sampleAt,rough).rgb;
    reflected+=textureLod(mirror,sampleAt+vec2(0.,spread*.92),rough+.45).rgb;
    reflected+=textureLod(mirror,sampleAt-vec2(0.,spread*.92),rough+.45).rgb;
    reflected/=3.;
    vec3 c=vec3(.056,.069,.108)*(.38+moisture*.52+grain*.72+grit*.38-tyre*.36);
    c+=reflected*(.21+wet*.59)*(.75+grit*.48);
    c+=vec3(.06,.10,.15)*pow(max(grain*wave,0.),5.);
    // Transverse expansion joints, white dashes, shoulder stripe and raised studs.
    float aa=clamp(z/viewport.y*.6,.002,.12);
    float joint=abs(mod(t,30.)-15.);
    c*=1.-.49*band(joint,.028,aa);
    float dash=band(mod(t+1.,9.)-4.5,1.85,.05);
    float mark=max(band(a-1.92,.075,aa)*dash,band(a-5.71,.083,aa));
    c=mix(c,vec3(.69,.75,.87)+.24*reflected,mark*(.50+.32*grain+.18*wave));
    c+=vec3(1.,.58,.15)*band(a-5.99,.048,aa)*.86;
    c+=ice*band(a-1.92,.063,aa)*band(mod(t,9.)-8.,.085,.04);
    float dx=x-motion.w, dz=z-motion.z;
    float u=dx*pose.w-dz*pose.z, v=dx*pose.z+dz*pose.w;
    float shade=exp(-pow(abs(u)*.84,4.)-pow(abs(v)*.44,6.));
    c*=1.-.9*shade;
    c+=vec3(.15,.20,.245)*smoothstep(1.,4.,v)*exp(-abs(v-4.)*.17)*band(u,2.6,1.9);
    c*=1.-.30*smoothstep(19.,78.,z);
    c+=vec3(.08,.75,1.)*motion.y*exp(-abs(abs(u)-.83)*4.-abs(v+3.)*.8);
    return mix(c,vec3(.64,.36,.38),smoothstep(56.,178.,z));
  }
  // UVs are measured on each facade, so the floors remain fixed as the camera moves.
  vec3 facade(){
    vec2 cell=floor(uv), f=fract(uv);
    float seed=base.r*132.;
    float floorID=hash(vec2(cell.y,seed));
    float room=hash(vec2(floor(cell.x*.34)+seed,cell.y));
    float lamp=hash(cell+seed);
    float lit=smoothstep(.52,.8,room*.76+floorID*.32+.1*lamp);
    vec3 light=mix(vec3(1.,.71,.42),vec3(.59,.8,1.),step(.51,hash(vec2(floorID,seed))));
    float frame=smoothstep(0.,.063,min(f.x,1.-f.x));
    float glass=frame*smoothstep(.11,.15,f.y)*(1.-smoothstep(.89,.92,f.y));
    float height=sat(world.y*.04);
    vec3 c=mix(vec3(.019,.027,.058),vec3(.11,.17,.26),height);
    c+=mix(vec3(.16,.052,.058),vec3(.05,.07,.14),height)*base.g;
    c*=.58+.27*lamp+.33*noise(vec2(uv.x*.33,uv.y*.13));
    c+=light*lit*(.16+.43*lamp+.38*pow(f.y,4.));
    c+=light*lit*.28*band(f.y-.77,.024,.016);
    c*=1.-.53*step(.82,lamp)*step(.41,f.y);
    c=mix(vec3(.032,.043,.073)+base.b*.049,c,glass);
    if(base.b>.58) c+=vec3(.08,.096,.14)*band(f.y-.04,.048,.015);
    if(base.b<.33) c*=.66+.34*step(.15,mod(uv.x,3.));
    if(world.y<2.7) c*=.38;
    c+=vec3(.035,.062,.12)*smoothstep(.43,.8,base.g)*(.5+.5*lamp);
    c+=vec3(.16,.04,.07)*pow(sat(1.-world.y*.18),3.)*base.g;
    return c;
  }
  vec3 bodywork(vec3 N,vec3 V){
    vec3 R=reflect(-V,N);
    float up=sat(N.y);
    float fres=pow(1.-sat(dot(N,V)),3.);
    float sx=R.x, sy=R.y;
    float str=motion.x*.034+world.z*.033+R.z*1.7;
    float windowLight=noise(vec2(sx*7.+str,sy*8.));
    vec3 env=mix(vec3(.022,.026,.061),vec3(.22,.36,.61),smoothstep(.0,.95,sy));
    env+=mix(vec3(.24,.43,.79),vec3(.79,.19,.4),smoothstep(-.6,.6,sx))*
      band(sy-.23,.09,.09)*(.13+windowLight);
    env+=vec3(1.,.55,.38)*sat(R.z)*exp(-abs(sy-.06)*5.);
    env+=ice*pow(max(0.,dot(R,normalize(vec3(-.55,.72,-.4)))),22.)*.65;
    env+=vec3(1.,.85,.62)*band(sy-.46,.014,.013)*smoothstep(.39,.77,windowLight);
    env+=ice*band(sy-.81,.012,.012)*.55;
    env+=mix(vec3(.02,.58,1.),vec3(1.,.014,.25),step(0.,sx))*band(sy+.032,.018,.016)*.72;
    if(mat==3){
      float horizon=pow(sat(1.-2.4*abs(sy-.14)),4.);
      float gleam=smoothstep(.48,.89,windowLight);
      vec3 glass=vec3(.006,.012,.029)+env*(.25+.48*fres);
      glass+=mix(vec3(.046,.09,.19),vec3(.195,.104,.175),sat(.5+sx))*
        (1.-smoothstep(.61,1.,sy))*(.32+gleam+1.1*horizon);
      glass+=vec3(.25,.23,.37)*band(sy-.96,.011,.008)*.32;
      glass+=vec3(.035,.038,.062)*smoothstep(.56,1.,world.y);
      glass*=.92+.08*smoothstep(.025,.12,fract(world.y*22.));
      glass+=vec3(.058,.038,.075)*smoothstep(.14,.83,abs(N.z))*band(world.y-1.153,.04,.076);
      return glass;
    }
    if(mat==4) return env*.87+vec3(.105,.11,.128);
    vec3 albedo=mat==2?paint.rgb:base;
    float shade=.19+.43*up+.32*sat(dot(N,normalize(vec3(-.45,.52,-.8))));
    shade*=.33+.67*smoothstep(.07,.8,world.y);
    vec3 c=albedo*shade*(.64+.53*up);
    c+=env*(.36+.17*up+.48*fres);
    c+=albedo*(.15+sat(1.-abs(N.x))*.1)*smoothstep(.33,.72,world.y);
    c+=ice*.26*band(R.y+.45,.021,.015)*sat(abs(N.x));
    c+=ice*.25*pow(max(0.,dot(N,normalize(vec3(.2,.8,-.54)))),32.);
    c+=vec3(.96,.22,.31)*fres*.26;
    return c;
  }
  void main(){
    vec2 p=(gl_FragCoord.xy-.5*viewport)/viewport.y;
    vec3 c=base;
    if(mat==0){
      c=p.y>=0.||camera.y<0.?sky(p):asphalt(p);
    }else if(mat==6){
      float radius=dot(uv,uv);
      c*=exp(-radius*5.5)+.36*exp(-radius*25.);
      c*=1.-smoothstep(72.,174.,world.z);
    }else{
      vec3 V=normalize(vec3(camera.xy,0.)-world);
      if(mat==1) c=facade();
      if(mat==10) c=mix(vec3(.18,.22,.32),ice,.65*hash(vec2(floor(uv.y),1.)))*
        (.47+.55*smoothstep(.15,.5,world.y));
      if(mat==11){
        float occlusion=1.-smoothstep(.40,1.,length(uv*2.-1.));
        pixel=vec4(.0,.0,.012,occlusion*.91);
        return;
      }
      if(mat==12) {
        float bars=smoothstep(.25,.27,fract(uv.y*5.));
        c*=.56+bars*.44;
      }
      if(mat>=2 && mat<=5) c=bodywork(normalize(n),V);
      if(mat==7){
        float stain=noise(uv*vec2(1.5,.55))*.18+hash(floor(uv*110.))*.13;
        c*=.56+stain+uv.y*.37;
        c*=.45+.55*smoothstep(.0,.045,abs(mod(uv.x,4.)-2.));
        c+=vec3(.1,.17,.28)*pow(uv.y,4.);
      }
      if(mat==8) c*=.55+.45*step(.45,fract(uv.x*37.))*step(.28,fract(uv.y*28.));
      float haze=1.-exp(-.006*max(0.,world.z-16.));
      vec3 fog=mix(vec3(.61,.40,.54),vec3(1.,.55,.39),smoothstep(65.,200.,world.z));
      fog=mix(fog,vec3(.17,.19,.37),smoothstep(.04,.32,p.y));
      c=mix(c,fog,min(1.,haze*.74+smoothstep(144.,215.,world.z)*.49));
    }
    c*=1.-.30*smoothstep(.35,.86,length(p*vec2(.67,1.)));
    pixel=vec4(c,1.);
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
  const motion=uniform('motion'), pose=uniform('pose'), paint=uniform('paint');
  const vertices=[];
  const colors=new Map();
  const pi=Math.PI;
  function rgb(c) {
    if(Array.isArray(c)) return c;
    if(!colors.has(c)) {
      const k=parseInt(c.slice(1),16);
      colors.set(c,[(k>>16)/255,((k>>8)&255)/255,(k&255)/255]);
    }
    return colors.get(c);
  }
  // Vertex layout: position, color, normal, surface coordinates, material, section.
  let section=-1;
  function vertexAt(p,col,m,u,v) {
    vertices.push(p[0],p[1],p[2],...col,p[3]??0,p[4]??1,p[5]??0,u,v,m,section);
  }
  function quad(a,b,c,d,color,m=9,w=1,h=1) {
    const col=rgb(color);
    vertexAt(a,col,m,0,0); vertexAt(b,col,m,w,0); vertexAt(c,col,m,w,h);
    vertexAt(c,col,m,w,h); vertexAt(d,col,m,0,h); vertexAt(a,col,m,0,0);
  }
  function panel(x,y,z,w,h,c,m=9) {
    quad([x-w/2,y,z],[x+w/2,y,z],[x+w/2,y+h,z],[x-w/2,y+h,z],c,m,w,h);
  }
  function glow(x,y,z,w,h,c) {
    const start=vertices.length;
    panel(x,y-h,z,w*2,h*2,c,6);
    for(let i=start;i<vertices.length;i+=13) {
      vertices[i+9]=vertices[i+9]/w-1;
      vertices[i+10]=vertices[i+10]/h-1;
    }
  }
  function box(x,y,z,w,h,d,c,side=c,top=c) {
    const l=x-w/2,r=x+w/2,a=z-d/2,b=z+d/2,t=y+h;
    panel(x,y,a,w,h,c);
    panel(x,y,b,w,h,c);
    for(const s of [l,r]) quad([s,y,a],[s,y,b],[s,t,b],[s,t,a],side);
    quad([l,t,a],[r,t,a],[r,t,b],[l,t,b],top);
    quad([l,y,a],[r,y,a],[r,y,b],[l,y,b],side);
  }
  function mesh(fn) {
    const first=vertices.length/13;
    fn();
    return [first,vertices.length/13-first];
  }
  const backdrop=mesh(()=>quad([-1,-1,0],[3,-1,0],[-1,3,0],[-1,-1,0],'#000000',0));

  // Three staggered rows of offices and apartments. Facade seeds remain constant.
  function city() {
    const neon=['#56cfff','#ffc18a','#ec5286','#8f94fb','#9df4ff'];
    let seed=931;
    const rand=()=>((seed=seed*16807%2147483647)/2147483647);
    for(const s of [-1,1]) for(let row=0;row<3;row++) {
      const blocks=[15,12,10][row];
      for(let i=0;i<blocks;i++) {
        const step=240/blocks;
        section=i*step+rand()*2+row*6;
        const edge=12.5+row*16+rand()*5;
        const w=8+rand()*6,d=step-2-rand()*3;
        const x=s*(edge+w/2);
        const h=5+row*7+rand()**2*(row===0?13:40)
          +(row===1 && (i+(s>0?1:0))%4===0?28:0);
        const light=neon[Math.floor(rand()*neon.length)];
        const style=rand(), seedID=rand(), unit=.64+rand()*.73;
        function tower(width,depth,bottom,top,offset) {
          const a=x-s*width/2,b=x+s*width/2;
          const z=offset, end=z+depth;
          const floors=Math.max(2,Math.round((top-bottom)/(1.37+style*.76)));
          quad([a,bottom,z],[b,bottom,z],[b,top,z],[a,top,z],
            [seedID,.16,style],1,Math.round(width/unit),floors);
          quad([a,bottom,z],[a,bottom,end],[a,top,end],[a,top,z],
            [seedID,.91,style],1,Math.round(depth/unit),floors);
          panel(x,top-.18,z-.02,width,.18,'#141931');
          if(style>.45) {
            panel(x,top-.21,z-.04,width,.063,light);
            quad([a-s*.012,top-.21,z],[a-s*.012,top-.21,end],[a-s*.012,top-.15,end],[a-s*.012,top-.15,z],light);
          }
          if(style<.42 || style>.77) {
            panel(a,bottom,z-.026,.12,top-bottom,light);
            panel(b,bottom,z-.026,.07,top-bottom,light);
          }
          if(style>.64) for(let j=1;j<5;j++) panel(a+s*j*width/5,bottom,z-.07,.17,top-bottom,'#303854');
          if(style<.29){
            for(let j=1;j<=3;j++){
              const x1=a-s*.04, strip=end-j*.47;
              quad([x1,bottom,strip],[x1,bottom,strip+.13],[x1,top,strip+.13],[x1,top,strip],light);
            }
          }
        }
        tower(w,d,0,h,0);
        if(h>14) {
          tower(w*.72,d*.73,h,h+2.4,1.2);
          panel(x,h+2.39,2,.12,3.5,'#131b34');
          panel(x,h+5.8,1.96,.24,.19,'#ff554c');
          if(style>.35) panel(x+.54,h+2.39,2,.07,2.2,'#20263c');
        }
        if(row===0 && (i+(s>0?1:0))%4!==1) {
          // Retail podium with a lit canopy and street-level glazing.
          const a=s*(edge-1.06);
          quad([a,0,0],[a,0,d],[a,3.4,d],[a,3.4,0],[seedID,.18,.24],1,d,1);
          box(a,3.4,d/2,1.8,.4,d,'#30374c','#141930','#323444');
          const face=a-s*.16;
          quad([face,.08,0],[face,.08,d],[face,.62,d],[face,.62,0],'#242944');
          quad([face,2.42,0],[face,2.42,d],[face,3.17,d],[face,3.17,0],'#484968',12,d,1);
          const band=a-s*.31;
          quad([band,2.29,0],[band,2.29,d],[band,2.36,d],[band,2.36,0],light);
          for(let j=0;j<d-2;j+=4){
            box(a-s*.32,2.03,j+1.27,.44,.18,.42,'#ffe9b2','#ccc4ac');
          }
          quad([a-s*.93,3.38,0],[a-s*.93,3.38,d],[a-s*.93,3.47,d],[a-s*.93,3.47,0],light);
          for(let j=0;j<d;j+=2) panel(a-s*.13,0,j,.29,3.42,'#23263a');
        }
      }
    }
    section=-1;
  }
  const blocks=mesh(city);
  const lamps=[];
  const roadway=mesh(()=>{
    for(const s of [-1,1]) {
      for(let i=0;i<20;i++) {
        section=12*i;
        const x=s*6.54;
        quad([x,0,0],[x,0,12],[x+s*.19,.68,12],[x+s*.19,.68,0],'#555975',7,12,.68);
        for(const [y,h,color] of [[.66,.09,'#797e92'],[.75,.048,'#131427'],[.86,.07,'#73859e'],[.93,.035,'#a4abbc']]) {
          const a=x+s*.18;
          quad([a,y,0],[a,y,12],[a,y+h,12],[a,y+h,0],color);
        }
        for(let k=0;k<12;k+=3) {
          panel(x+s*.19,.7,k,.09,.24,'#444d64');
          panel(x+s*.09,.46,k,.11,.17,'#1d2032');
          panel(x+s*.09,.5,k-.008,.12,.085,s<0?'#ffe294':'#fcc9bb');
        }
        if(i%2===0) continue;
        const post=7.04;
        box(s*post,0,0,.24,1.47,.28,'#1c1e36','#474968');
        panel(s*post,1.4,0,.107,5.42,'#161a34');
        panel(s*(post-.05),1.4,-.01,.026,5.43,'#8d98ad');
        const shape=[[post,6.78],[6.98,7.12],[6.76,7.42],[6.40,7.63],[5.67,7.84],[4.91,8.03]];
        for(let j=1;j<shape.length;j++) {
          const [a,b]=shape[j-1],[u,v]=shape[j];
          quad([s*a,b,0],[s*u,v,0],[s*(u+.068),v+.085,0],[s*(a+.068),b+.085,0],'#171d36');
        }
        box(4.59*s,7.98,0,1.25,.17,.37,'#1e253c','#222c3b','#59647a');
        box(s*4.59,7.93,0,1.12,.079,.4,'#fff5df','#ffeecd');
        lamps.push([section,s*4.59]);
      }
    }
    section=-1;
  });
  const halos=mesh(()=>{
    for(const [start,x] of lamps) {
      section=start;
      glow(x,7.94,-.24,2.95,2.25,[.53,.38,.19]);
      glow(x,7.94,-.25,3.85,.28,[.96,.83,.64]);
    }
    section=-1;
  });

  // Smooth lofts through horizontal body sections. Cross products of the two
  // surface tangents supply a separate shading normal at every vertex.
  function loft(rings,segments,style) {
    const grid=rings.map(([y,w,rear,front,radius,crown=0])=>{
      const row=[];
      for(const side of [1,-1]) {
        for(let i=0;i<segments;i++) {
          const t=i/segments;
          let x,z;
          if(t<.24) {
            x=(w-radius)*t/.24; z=rear+.051*x*x;
          }else if(t<.4) {
            const a=(t-.24)/.16*pi/2;
            x=w-radius+Math.sin(a)*radius;
            z=rear+.051*(w-radius)**2+radius*(1-Math.cos(a));
          }else if(t<.62) {
            x=w; z=rear+radius+.051*(w-radius)**2+
              (front-rear-2*radius-.051*(w-radius)**2)*(t-.4)/.22;
          }else if(t<.80) {
            const a=(t-.62)/.18*pi/2;
            x=w-radius+Math.cos(a)*radius; z=front-radius+Math.sin(a)*radius;
          }else {
            x=(w-radius)*(1-t)/.20; z=front;
          }
          row.push(side===1?[x,y+crown*(x/w)**2,z]:[-x,y+crown*(x/w)**2,z]);
        }
        if(side===1) row.push([0,y,front]);
      }
      return [...row.slice(0,segments+1),...row.slice(segments+2).reverse()];
    });
    const total=segments*2;
    for(let j=0;j<grid.length;j++) for(let k=0;k<total;k++) {
      const a=grid[j][(k+1)%total], b=grid[j][(k+total-1)%total];
      const c=grid[Math.min(j+1,grid.length-1)][k],d=grid[Math.max(0,j-1)][k];
      const x=a[0]-b[0],y=a[1]-b[1],z=a[2]-b[2];
      const u=c[0]-d[0],v=c[1]-d[1],w=c[2]-d[2];
      const nx=v*z-w*y,ny=w*x-u*z,nz=u*y-v*x;
      const len=Math.hypot(nx,ny,nz)||1;
      grid[j][k].push(nx/len,ny/len,nz/len);
    }
    for(let j=0;j<grid.length-1;j++) for(let k=0;k<total;k++) {
      const l=(k+1)%total;
      const [col,m]=style(j,Math.min(k,total-k-1)/segments);
      quad(grid[j][k],grid[j][l],grid[j+1][l],grid[j+1][k],col,m);
    }
    const last=grid.at(-1);
    for(let i=0;i<segments;i++) quad(last[i],last[i+1],last[(total-i-1)%total],last[(total-i)%total],...style(grid.length,0));
  }
  const black='#070911', carbon='#141927', alloy='#979eb5';
  function wheel(side,z,detail) {
    const seg=detail?32:14;
    const circle=(r,t,x)=>[x*side,.391+Math.cos(t)*r,z+Math.sin(t)*r,side,0,0];
    const rings=[[.81,.37],[1.10,.39],[1.155,.35],[1.16,.294],[1.163,.271],[1.161,.02]];
    for(let i=0;i<seg;i++){
      const a=i*pi*2/seg,b=(i+1)*pi*2/seg;
      for(let j=0;j<rings.length-1;j++) {
        const [x,r]=rings[j],[u,h]=rings[j+1];
        quad(circle(r,a,x),circle(r,b,x),circle(h,b,u),circle(h,a,u),[black,'#1c1b26','#090b16',alloy,'#0a0b14'][j],j===3?4:9);
      }
    }
    if(detail) for(let i=0;i<10;i++) {
      const a=i*pi*.2;
      const start=vertices.length;
      quad(circle(.035,a,1.17),circle(.035,a+.55,1.17),circle(.28,a+.34,1.17),circle(.28,a+.18,1.17),alloy,10);
      for(let j=start;j<vertices.length;j+=13) {
        vertices[j+9]=.391; vertices[j+10]=z;
      }
    }
  }
  function exhaust(x,large) {
    const n=large?24:10;
    const ring=(r,a,z)=>[x+.86*r*Math.cos(a),.242+.86*r*Math.sin(a),z,Math.cos(a),Math.sin(a),-.38];
    for(let j=0;j<n;j++) {
      const a=2*pi*j/n,b=2*pi*(j+1)/n;
      quad(ring(.089,a,-2.17),ring(.089,b,-2.17),ring(.085,b,-2.392),ring(.085,a,-2.392),alloy,4);
      quad(ring(.085,a,-2.392),ring(.085,b,-2.392),ring(.071,b,-2.396),ring(.071,a,-2.396),'#b9c3d5');
      quad(ring(.071,a,-2.395),ring(.071,b,-2.395),ring(0,b,-2.395),ring(0,a,-2.395),'#06040b');
    }
  }
  // Curved LED paths on a recessed rear fascia.
  function ribbon(points,z,width,color,material=9) {
    const v=([x,y],delta)=>[x,y+delta,z+.064*x*x,x*.22,.05,-1];
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      quad(v(a,-width/2),v(b,-width/2),v(b,width/2),v(a,width/2),color,material);
    }
  }
  function coupe(type) {
    const hero=type===0, suv=type===2;
    const seg=hero?25:12;
    const finish=['#ffffff',2], rubber=[black,9], glass=[black,3];
    loft([
      [.109,1.012,-2.16,2.14,.32],[.166,1.06,-2.245,2.23,.36],
      [.284,1.080,-2.28,2.23,.33],[.34,1.09,-2.31,2.24,.32],
      [.452,1.095,-2.338,2.22,.31],[.564,1.11,-2.304,2.21,.33],
      [.635,1.128,-2.281,2.17,.34],[.795,1.126,-2.295,2.12,.31],
      [.852,1.107,-2.333,2.08,.30,.025],[.897,1.057,-2.30,1.99,.29,.033],
      [.916,.998,-2.19,1.89,.28,.022],[.926,.930,-1.76,1.65,.22],
      [.93,.885,-1.69,1.58,.21]
    ],seg,j=>j<2?rubber:j===6?glass:finish);

    const roof=suv?1.64:hero?1.313:1.43;
    loft([
      [.91,.958,suv?-2.03:-1.80,1.54,.23],
      [.96,.947,suv?-2.01:-1.65,1.45,.224],
      [1.025,.919,suv?-1.98:-1.47,1.32,.22],
      [roof-.132,.826,suv?-1.88:-.95,.88,.208],
      [roof-.067,.796,suv?-1.82:-.71,.69,.19,-.012],
      [roof-.023,.746,suv?-1.7:-.54,.58,.17,-.015],
      [roof,.643,suv?-1.56:-.38,.42,.135,-.009]
    ],seg,(j,t)=>{
      if(j===0 || j>4 || (t>.24&&t<.40) || (t>.612&&t<.753)) return finish;
      if(j===4) return t<.25?glass:finish;
      return glass;
    });
    for(const s of [-1,1]){
      wheel(s,-1.425,hero);
      wheel(s,1.396,hero);
      box(s*.995,.952,.81,.29,.04,.06,black);
      box(s*1.146,.974,.81,.225,.092,.154,'#222039',black,'#8085a9');
      panel(s*1.147,1.006,.73,.177,.013,'#b3d5ff');
      box(s*1.088,.124,0,.067,.083,2.07,'#0a0c17',carbon,alloy);
      box(s*1.114,.602,-.44,.04,.044,.25,carbon,black);
      const path=(data)=>data.map(([x,y])=>[s*x,y]);
      ribbon(path([[.275,.715],[.79,.72],[.965,.754],[1.058,.778]]),-2.375,.176,black);
      if(!suv){
        const blade=path([[.185,.74],[.605,.74],[.848,.765],[1.008,.789]]);
        ribbon(blade,-2.402,.062,'#fc072a');
        ribbon(blade,-2.409,.021,'#ffecce');
        const back=path([[.533,.677],[.849,.68],[.94,.702],[1.008,.787]]);
        ribbon(back,-2.403,.033,'#ff1438');
        ribbon(back,-2.408,.009,'#ffe8d5');
        if(hero) for(let i=0;i<10;i++) {
          const x=.602+i*.029;
          ribbon(path([[x,.68],[x+.009,.714]]),-2.407,.013,'#ff563d');
        }
      } else {
        for(let i=0;i<3;i++) panel(s*(.61+i*.145),.635,-2.384,.098,.166,'#ff2543');
      }
      ribbon(path([[.66,.385],[.905,.387],[1.003,.42]]),-2.37,.031,'#c1102b');
      ribbon(path([[.636,.295],[.87,.306],[1,.316]]),-2.344,.16,black);
      exhaust(s*.826,hero);
      if(hero) exhaust(s*.642,true);
      panel(s*.84,.59,2.226,.35,.07,'#dbfaff');
      if(hero){
        // Slim carbon lip with swept tips, side intakes and a rear diffuser.
        box(s*.718,.89,-2.057,.057,.112,.135,black);
        quad([0,.999,-2.273],[s*1.066,1.018,-2.162],[s*1.065,1.05,-1.985],[0,1.034,-2.091],'#22243a');
        quad([0,.961,-2.273],[s*1.066,.98,-2.162],[s*1.066,1.018,-2.162],[0,.999,-2.273],black);
        quad([0,.999,-2.278],[s*1.065,1.018,-2.167],[s*1.065,1.026,-2.167],[0,1.007,-2.278],alloy);
        for(let i=0;i<3;i++) box(s*(.18+.139*i),.077,-2.218,.019,.167,.26,carbon,black,alloy);
        const u=s*1.124;
        quad([u,.28,-.98],[u,.69,-1.04],[u,.618,-.59],[u,.561,-.61],black);
      }
    }
    ribbon([[-.56,.741],[.56,.741]],-2.393,.013,'#ff3a3f');
    panel(0,.703,-2.41,.126,.063,'#1a1b29');
    ribbon([[-.052,.753],[0,.711],[.052,.753]],-2.416,.014,'#d1dcfa');
    panel(0,.25,-2.343,1.06,.105,'#293042',8);
    panel(0,.132,-2.32,1.993,.147,'#101121');
    ribbon([[-.93,.544],[-.38,.56],[.38,.56],[.93,.544]],-2.35,.017,'#695c86');
    box(0,.398,-2.332,.64,.207,.052,black,carbon);
    panel(0,.424,-2.363,.504,.145,'#e4e1d6');
    panel(0,.424,-2.365,.042,.145,'#2647a9');
    if(hero) {
      const font=['101111111111101','010110010010111','111101111101111'];
      [font[0],'110101101101110','000000111000000',font[1],font[2],font[1]].forEach((digit,j)=>{
        for(let i=0;i<15;i++) if(digit[i]==='1')
          panel(-.165+j*.071+(i%3)*.015,.45+(4-Math.floor(i/3))*.019,-2.369,.016,.02,'#121626');
      });
    }
  }
  const cars=[0,1,2].map(type=>mesh(()=>coupe(type)));
  const contact=mesh(()=>quad([-1.58,.01,-3.11],[1.58,.01,-3.11],
    [1.58,.01,3.11],[-1.58,.01,3.11],black,11));
  const tail=mesh(()=>{
    for(const s of [-1,1]){
      glow(s*.742,.742,-2.422,.799,.33,[.73,.027,.047]);
      glow(s*.742,.731,-2.429,.977,.063,[.39,.063,.052]);
    }
  });
  const jets=mesh(()=>{
    for(const s of [-1,1]){
      glow(s*.74,.245,-2.46,.59,.43,[.17,.61,1.3]);
      for(const x of [.642,.826]){
        quad([s*x-.081,.253,-2.41],[s*x+.081,.253,-2.41],[s*x+.01,.21,-3.12],[s*x-.01,.21,-3.12],'#69edff');
      }
    }
  });
  const spark=mesh(()=>quad([-.014,0,0],[.014,0,0],[.004,.03,-.4],[-.004,.03,-.4],'#96ecff',13));
  // Upload once. Only camera, car transforms and travel distance change per frame.
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
  vertices.length=0;
  for(let i=0;i<4;i++){
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,i===3?4:3,gl.FLOAT,false,52,i*12);
  }
  // A separate color/depth target avoids copying the browser's multisampled canvas.
  const target=gl.createFramebuffer(), depthBuffer=gl.createRenderbuffer();
  const blank=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,blank);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  const mirror=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,mirror);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  for(const wrap of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,wrap,gl.CLAMP_TO_EDGE);
  let mirrorW=0,mirrorH=0;
  const draw=mesh=>gl.drawArrays(gl.TRIANGLES,...mesh);
  gl.blendFunc(gl.ONE,gl.ONE);

  // Keep the menu sharp. During a run, respond to sustained slow frames, not
  // single hiccups. Only the 3D canvas scales, so controls and scores stay crisp.
  let quality=1, slow=0, fast=0, lastFrame=0;
  function resolution(menu) {
    const now=performance.now(), elapsed=now-lastFrame;
    lastFrame=now;
    if(menu) {
      slow=fast=0;
      return 1;
    }
    if(elapsed>1 && elapsed<1200) {
      slow=elapsed>31?slow+1:Math.max(0,slow-1);
      fast=elapsed<19?fast+1:0;
      if(slow>=8){
        quality=Math.max(.55,quality-(elapsed>80 ? .24 : .12));
        slow=0;
      }else if(fast>=150){
        quality=Math.min(1,quality+.08);
        fast=0;
      }
    }
    return quality;
  }
  return function render(state,menu) {
    const scale=resolution(menu)*Math.min(window.devicePixelRatio||1,1.6,1800/Math.max(innerWidth,innerHeight));
    const width=Math.max(1,Math.round(innerWidth*scale)), height=Math.max(1,Math.round(innerHeight*scale));
    if(canvas.width!==width || canvas.height!==height) {
      canvas.width=width; canvas.height=height;
    }
    const ratio=width/height;
    const f=(menu?1.045:.969-state.boost*.069)*Math.min(1,Math.max(.60,ratio*1.18));
    const depth=menu?8.95:9.95;
    const elevation=(menu?1.64:2.85)*Math.min(1,Math.max(.86,ratio*1.7));
    const yaw=menu?Math.min(.51,ratio*.55):state.vx*.014;
    const cx=menu?-.21:state.x*.77;
    const rw=Math.max(1,Math.floor(width*.5)),rh=Math.max(1,Math.floor(height*.5));
    if(rw!==mirrorW || rh!==mirrorH) {
      mirrorW=rw; mirrorH=rh;
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,rw,rh,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,target);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,mirror,0);
      gl.bindRenderbuffer(gl.RENDERBUFFER,depthBuffer);
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,rw,rh);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depthBuffer);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) {
        throw Error('Unable to allocate the WebGL2 reflection buffer.');
      }
    }
    gl.uniform4f(motion,state.distance,state.boost,depth,state.x);
    function place(x,z,angle,color,style,lights) {
      gl.uniform4f(pose,x,z,angle,state.distance/.391);
      if(lights) {
        draw(tail);
        if(!style && state.boost>.5) draw(jets);
      }else{
        gl.uniform4f(paint,...rgb(color),1);
        draw(cars[style]);
      }
    }
    function vehicles(lights) {
      for(const t of state.traffic) {
        const style=t.paint==='#ebe6ff'||t.paint==='#33c6cc'?2:1;
        place(t.x,depth+t.gap,0,t.paint,style,lights);
      }
      place(state.x,depth,yaw,PAINT,0,lights);
    }
    function scene(w,h,eye) {
      gl.viewport(0,0,w,h);
      gl.uniform2f(viewport,w,h);
      gl.uniform4f(camera,cx,eye,f,ratio);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      gl.uniform4f(pose,0,0,Math.sin(yaw),Math.cos(yaw));
      draw(backdrop);
      gl.enable(gl.DEPTH_TEST);
      draw(blocks);
      draw(roadway);
      if(eye>0) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        for(const t of state.traffic){
          gl.uniform4f(pose,t.x,depth+t.gap,0,0);
          draw(contact);
        }
        gl.uniform4f(pose,state.x,depth,yaw,0);
        draw(contact);
        gl.depthMask(true);
        gl.blendFunc(gl.ONE,gl.ONE);
        gl.disable(gl.BLEND);
      }
      vehicles(false);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      draw(halos);
      vehicles(true);
      if(eye>0) for(const p of state.sparks){
        gl.uniform4f(pose,p.x,p.z+depth-10.6,0,p.y);
        draw(spark);
      }
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    // Never sample from the active draw target. Use a neutral texture for the sky pass.
    gl.bindTexture(gl.TEXTURE_2D,blank);
    gl.bindFramebuffer(gl.FRAMEBUFFER,target);
    scene(rw,rh,-elevation);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.bindTexture(gl.TEXTURE_2D,mirror);
    gl.generateMipmap(gl.TEXTURE_2D);
    scene(width,height,elevation);
  };
}
