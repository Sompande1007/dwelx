/* DwelX living scene. Everything that moves is computed every frame at the screen's own
   resolution (up to 4K) and refresh rate: water, clouds, mist, stars and flapping 3D birds.
   Usage: DwelXScene(canvas, {mood:0|1|2, flock:'skein'|'egrets'|'murmuration'|'few'}) */
window.DwelXScene=function(canvas,opt){
const gl=canvas.getContext('webgl2',{antialias:false,alpha:true,powerPreference:'high-performance'});
if(!gl)return null;
const portraitMQ=matchMedia('(max-aspect-ratio:3/4)'),stillMQ=matchMedia('(prefers-reduced-motion:reduce)');
const MAXPX=matchMedia('(pointer:coarse)').matches&&Math.min(screen.width,screen.height)<600?2e6:3840*2160; // phones: sharp enough for the screen, light on the battery
const CAM=[{f:1.42,sh:.10,h:.60,ar:16/9,tw:.17},{f:1.2,sh:.15,h:.65,ar:.5,tw:.1}];

const NOISE=`
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}`;

/* ---------- picture ---------- */
const QUAD=`#version 300 es
out vec2 v;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);v=vec2(p.x,1.-p.y);gl_Position=vec4(p*2.-1.,0,1);}`;
const SCENE=`#version 300 es
precision highp float;in vec2 v;out vec4 o;
uniform sampler2D lit,unlit,mask,birds,birdsR,air;uniform float t,on,H,ar;uniform vec4 crop;uniform vec2 px;uniform int mood;uniform float near;
${NOISE}
vec2 gx,gy; // detail level comes from the undistorted picture, so edges never fleck
vec3 tex(sampler2D s,vec2 u){return textureGrad(s,u,gx,gy).rgb;}
vec2 wave(vec2 q){ // slope of the water surface: long swell, mid chop, fine ripple
 float a=n(q*vec2(.55,.8)+vec2(t*.10,t*.22))-.5,b=n(q*vec2(1.3,1.9)+vec2(-t*.16,t*.36)+4.)-.5,c=n(q*vec2(3.1,4.4)+vec2(t*.30,t*.62)+9.)-.5,e=n(q*vec2(7.,10.)+vec2(-t*.5,t*.95)+2.)-.5;
 float a2=n(q*vec2(.6,.7)+vec2(t*.12,-t*.18)+31.)-.5,b2=n(q*vec2(1.5,1.7)+vec2(t*.2,t*.3)+17.)-.5;
 return vec2(a2*.8+b2*.8+c*.6+e*.3,a*.75+b*.95+c*.85+e*.5);}
vec3 sky(vec3 c,vec2 u,float up){ // drifting high cloud, stars
 float d=texture(air,vec2(u.x,up/.75)).r;
 float w=smoothstep(.42,.86,d)*smoothstep(.0,.12,up);
 if(mood==0)c=mix(c,vec3(.98,.80,.78),w*.42)-vec3(.025,.022,.012)*smoothstep(.55,.3,d);
 else if(mood==1)c=mix(c,vec3(1.,.83,.64),w*.50)-vec3(.05,.05,.04)*smoothstep(.55,.3,d);
 else{c=mix(c,vec3(.23,.34,.48),w*.34);
  vec2 g=vec2(u.x*ar,u.y)*95.,i=floor(g),f=fract(g)-.5;float r=h(i);vec2 off=vec2(h(i+3.)-.5,h(i+8.)-.5)*.7;
  float s=smoothstep(.055+.05*h(i+5.),.0,length(f-off))*step(.86,r);c+=s*(.45+.55*sin(t*(.8+2.*h(i+1.))+r*60.))*vec3(.85,.93,1.)*smoothstep(.05,.34,up)*(1.-w)*.95;}
 return c;}
void main(){
 vec2 u=crop.xy+v*crop.zw; // picture coordinates, y down
 gx=dFdx(u);gy=dFdy(u);
 vec4 m=texture(mask,u);float water=smoothstep(.35,.65,m.r);
 float d=max(u.y-H,0.);vec2 s=u;vec2 w=vec2(0);float up=H-u.y;
 if(water>.001){
  float z=1./(d+.018);vec2 q=vec2((u.x-.5)*ar*z*1.7,z*4.2);
  float fade=smoothstep(0.,.05,d);w=wave(q);
  // a tilted facet mirrors a point higher or lower in the scene
  vec2 off=vec2(w.x*.010/ar*1.4,w.y*.050)*(.16+smoothstep(0.,.40,d))*fade;
  vec2 g=vec2(0.,.0035);s=u+off;
  if(min(texture(mask,s).r,texture(mask,s-g).r)<.98){s=u+g+vec2(off.x,abs(off.y));if(min(texture(mask,s).r,texture(mask,s-g).r)<.98)s=u+g;}
  s.y=min(s.y,.9985);m=mix(m,texture(mask,s),water);up=s.y-H;}
 vec3 c;
 if(water>.5){float sp=.0012+.006*smoothstep(.0,.3,d)*(.3+abs(w.y));c=vec3(0);
  for(int i=-2;i<=2;i++){vec2 k=vec2(s.x,min(s.y+float(i)*sp,.9985));c+=on>.999?tex(lit,k):mix(tex(unlit,k),tex(lit,k),on);}c/=5.;}
 else c=on>.999?tex(lit,s):mix(tex(unlit,s),tex(lit,s),on);
 if(m.g>.004){vec3 sc=sky(c,vec2(s.x,H-up),up);c=mix(c,sc,m.g*(water>.5?.62:1.));}
 // birds: far flocks pass behind the house, near ones in front
 vec4 bd=texture(birds,vec2(v.x,1.-v.y));float hide=near>.5?1.:1.-m.b;
 if(water>.5){vec2 bo=(s-u)/crop.zw;vec4 br=texture(birdsR,vec2(v.x+bo.x,1.-v.y-bo.y));float hr=near>.5?1.:1.-m.b;c=c*(1.-br.a*hr*.72)+br.rgb*hr*.55;hide=near>.5?1.:0.;}
 // sun path / light on facets
 if(water>.5){float g=pow(clamp(w.y*.9+.5,0.,1.),7.);
  if(mood==1){float sx=${'${SUNX}'};float col=exp(-pow(abs((u.x-sx)*ar/(.05+d*.55)),2.));
   float zz=1./(d+.018);vec2 q=vec2((u.x-.5)*ar*zz*6.,zz*13.);float sp=n(q+vec2(t*.5,t*1.3))*n(q*1.9+vec2(-t*.8,t*1.7)+5.);
   c+=vec3(1.,.74,.45)*col*(.10+.9*smoothstep(.40,.62,sp))*(1.-.72*m.b)*.62*smoothstep(.0,.02,d);}
  c+=(mood==2?vec3(.10,.17,.26):vec3(.42,.36,.36))*g*.30*smoothstep(.02,.3,d);c*=1.-.10*smoothstep(.1,-.6,w.y);}
 // mist lying on the lake, behind the house
 float my=(u.y-H);float band=exp(-pow(abs((my-(mood==2?.012:.004))/(mood==2?.052:.036)),2.));
 if(band>.006){
 float mi=texture(air,vec2(u.x,my/.4+.5)).g;
 float mk=band*smoothstep(.30,.80,mi)*(1.-m.b*(water>.5?.55:1.));
 c=mix(c,mood==0?vec3(.86,.74,.74):mood==1?vec3(1.,.78,.58):vec3(.30,.42,.56),mk*(mood==2?.62:.55));
 }
 // the sun breathes through haze
 if(mood==1){vec2 e=vec2((u.x-${'${SUNX}'})*ar,u.y-${'${SUNY}'});float q=length(e);c+=vec3(1.,.66,.34)*(exp(-q*7.)*.20+exp(-q*26.)*.28)*(.92+.08*sin(t*.35))*(water>.5?.0:1.)*(1.-.7*m.b);}
 c=c*(1.-bd.a*hide)+bd.rgb*hide;
 c*=1.-.20*pow(length((v-.5)*vec2(1.,.9))*1.25,3.);
 c+=(h(gl_FragCoord.xy+fract(t)*61.)-.5)/255.*2.2; // film-fine dither, removes banding
 o=vec4(c,1);}`;

/* Clouds (red) and lake mist (green) are soft, so they are drawn at quarter size and blended up */
const AIR=`#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform float t,ar;
${NOISE}
void main(){float x=v.x,y=1.-v.y;
 float up=y*.75;float per=1./(up+.22);vec2 k=vec2((x-.5)*ar*per*.9+t*.008,per*2.1);
 float my=(y-.5)*.4;
 o=vec4(fbm(k*vec2(1.,1.5)+fbm(k*1.7+t*.006)*.9),fbm(vec2(x*ar*2.2-t*.018,my*16.+t*.01)+fbm(vec2(x*ar*3.+t*.012,my*9.))*.8),0.,1.);}`;

/* ---------- birds ---------- */
/* One bird mesh: x = span (-1..1), y = up, z = forward. part: 0 body, 1 wing */
function mesh(kind){
 const P=[],I=[];const v=(x,y,z,s,k)=>{P.push(x,y,z,s,k);return P.length/5-1};
 const egret=kind==='egrets',goose=kind==='skein';
 const few=kind==='few',N=egret?22:few?18:goose?14:5,M=egret||few?5:3;
 for(const side of[-1,1]){const g=[];
  for(let i=0;i<=N;i++){const s=i/N,row=[];
   const wrist=Math.exp(-((s-.42)**2)/.05);                         // wrist pushes the leading edge forward
   let lead=.10+.13*wrist-.42*Math.max(0,s-.45)**1.5,trail=-.20-.05*Math.sin(s*3)+.02*wrist-.30*Math.max(0,s-.5)**1.6;
   if(s>.72){const f=(s-.72)/.28;trail+=.30*f*f;if(!(kind==='murmuration'))trail-=.035*Math.abs(Math.sin(f*Math.PI*3.5))*(1-f*.4)}
   if(few){const mid=(lead+trail)/2+.05*wrist-.10*s*s;const half=(lead-trail)/2*(.74-.16*s);lead=mid+half;trail=mid-half}
   if(i===N){const mid=(lead+trail)/2;lead=mid+.012;trail=mid-.012}
   for(let j=0;j<=M;j++){const c=j/M;row.push(v(side*(.045+s*.955),.035*Math.sin(c*Math.PI)*(1-s),lead+(trail-lead)*c,s,1))}g.push(row)}
  for(let i=0;i<N;i++)for(let j=0;j<M;j++){const a=g[i][j],b=g[i+1][j],c=g[i][j+1],d=g[i+1][j+1];I.push(a,b,c,b,d,c)}}
 // body as a lathe: [z, radius, y]
 const B=egret?[[.40,.004,-.01],[.33,.012,.0],[.27,.030,.012],[.22,.034,.012],[.16,.030,-.012],[.10,.055,-.02],[0,.078,-.012],[-.12,.070,0],[-.24,.040,.008],[-.34,.022,.008],[-.40,.008,.0],[-.62,.007,-.01],[-.66,.002,-.01]]
  :few?[[.36,.003,-.004],[.31,.012,.0],[.27,.034,.006],[.21,.040,.004],[.14,.052,-.006],[.02,.060,-.010],[-.12,.048,-.004],[-.24,.027,.002],[-.36,.024,.004],[-.50,.030,.004],[-.51,.002,.004]]
  :goose?[[.62,.004,.0],[.56,.022,.004],[.50,.030,.006],[.40,.020,0],[.24,.032,-.006],[.12,.070,-.01],[-.04,.088,-.008],[-.20,.062,0],[-.32,.04,.006],[-.42,.03,.006],[-.44,.002,.006]]
  :[[.30,.004,0],[.22,.05,0],[.05,.09,0],[-.15,.06,0],[-.34,.05,0],[-.36,.002,0]];
 const R=kind==='murmuration'?4:10,rows=B.map(([z,r,y])=>{const a=[];for(let k=0;k<=R;k++){const t=k/R*2*Math.PI;a.push(v(Math.cos(t)*r,y+Math.sin(t)*r*.9,z,0,0))}return a});
 for(let i=0;i<rows.length-1;i++)for(let k=0;k<R;k++){const a=rows[i][k],b=rows[i][k+1],c=rows[i+1][k],d=rows[i+1][k+1];I.push(a,c,b,b,c,d)}
 return{P:new Float32Array(P),I:new Uint16Array(I)};}

const FLOCK={
few:`const float SZ=.92;
 // three birds cross at true flying speed; later two more pass the other way, higher and further off
 vec3 pos(float t,vec4 s){float tall=ar<1.?1.:0.,T=24.;
  if(s.x<.5){float k=mod(t+T-4.5,T);float z=60.+s.z*7.;
   return vec3(mix(-45.,-15.,tall)+k*mix(11.4,6.4,tall)-s.y*mix(3.1,2.3,tall)-s.w*1.4+sin(t*.9+s.w*6.)*.25,
    11.2+k*mix(.52,.42,tall)+(s.y-1.)*1.25*(s.z-.2)+sin(t*1.25+s.w*6.3)*.28,z);}
  float k=mod(t+T-15.5,T);float z=84.+s.z*8.;
  return vec3(mix(64.,24.,tall)-k*mix(12.2,7.,tall)+s.y*3.6+s.w,mix(21.,17.4,tall)+k*mix(1.35,.4,tall)+s.y*.9+sin(t*1.1+s.w*6.3)*.3,z);}
 float beat(float t,vec4 s){return t*(16.5+s.z*2.4)+s.w*6.3;}
 // bursts of quick beats, then a short glide
 float amp(float t,vec4 s){return .09+.47*smoothstep(-.55,.10,sin(t*1.9+s.w*6.3+s.y*1.7));}`,
skein:`const float SZ=1.15;
 // a V of geese crossing the whole sky, then a pause, then again
 vec3 pos(float t,vec4 s){float T=84.;float k=mod(t+16.,T)/T;float side=s.x<.5?-1.:1.;float r=s.y;
  float x=mix(-88.,120.,k)-r*3.1-(side>0.?r*.9:0.);float z=94.+side*r*1.5+sin(t*.05)*5.;
  float y=12.6+k*2.4+sin(t*.21+r*.32)*.45+sin(t*.47+s.z*6.3)*.22;
  return vec3(x+sin(t*.33+s.w*6.3)*.35,y+s.z*.5,z);}
 float beat(float t,vec4 s){return t*(8.2+s.z*.7)+s.y*.75+s.w*2.;}
 float amp(float t,vec4 s){return .55+.12*sin(t*.4+s.w*6.);}`,
egrets:`const float SZ=.78;
 // white egrets drifting low over the lake, long glides between slow beats
 vec3 pos(float t,vec4 s){float T=46.+s.z*8.;float k=mod(t+s.y*3.1+floor(s.y/5.)*6.+s.w*2.+9.,T)/T;
  float x=mix(-17.,21.,k)+s.x*2.;float z=12.5+s.x*8.+sin(k*6.283+s.w*6.)*1.6;
  float y=1.9+s.z*1.9+(z-12.5)*.12+1.5*k*k+sin(t*.34+s.w*6.3)*.32;return vec3(x,y,z);}
 float beat(float t,vec4 s){return t*(4.6+s.z*.6)+s.w*6.3+sin(t*.5+s.w*9.)*.6;}
 float amp(float t,vec4 s){return .10+.52*smoothstep(-.25,.45,sin(t*.43+s.w*6.3));}`,
murmuration:`const float SZ=.36;
 // thousands of starlings: one body, folding and pouring through itself
 vec3 pos(float t,vec4 s){float lag=s.w*2.6;float T=t*.34-lag*.34;
  vec3 c=vec3(sin(T*.62)*15.+sin(T*1.31)*5.-7.,27.+sin(T*.93+1.)*3.6+sin(T*1.7)*1.6,98.+cos(T*.71)*9.);
  vec3 q=(s.xyz*2.-1.);q*=.62+.38*length(q);
  float tw=T*1.2+q.x*1.5;float cs=cos(tw),sn=sin(tw);q.yz=mat2(cs,-sn,sn,cs)*q.yz;
  float a=T*.8+q.y*.9;q.xy=mat2(cos(a),-sin(a)*.6,sin(a)*.6,cos(a))*q.xy;
  vec3 r=vec3(15.+6.*sin(T*1.1),4.4+2.2*sin(T*1.47+2.),9.);if(ar<1.){r*=vec3(.62,.8,.8);c=vec3(c.x*.42-1.5,c.y-3.5,c.z);}
  vec3 w=vec3(sin(q.y*3.1+T*2.3),sin(q.x*3.7-T*2.7)*.9,sin(q.x*2.3+T*1.9));
  return c+q*r+w*vec3(2.6,1.7,2.4)+vec3(0,max(0.,-(q.y*r.y+c.y-19.))*.5,0);}
 float beat(float t,vec4 s){return t*(21.+s.z*5.)+s.w*40.;}
 float amp(float t,vec4 s){return .75;}`};
const BV=k=>`#version 300 es
precision highp float;layout(location=0)in vec3 p;layout(location=1)in vec2 a;layout(location=2)in vec4 s;
uniform float t,f,sh,ar,refl;uniform vec4 crop;out vec3 W;out float fog;out float wing;
${FLOCK[k]}
void main(){vec3 c=pos(t,s),e=pos(t+.08,s),g=pos(t+.5,s);vec3 F=normalize(e-c),F2=normalize(g-e);
 float turn=clamp(cross(F,F2).y*2.6,-.8,.8);
 vec3 R=normalize(cross(vec3(0,1,0),F));vec3 U=cross(F,R);float cb=cos(turn),sb=sin(turn);vec3 R2=R*cb+U*sb;U=U*cb-R*sb;R=R2;
 float b=beat(t,s),A=amp(t,s),sp=a.x;vec3 q=p;
 if(a.y>.5){ // arm and hand: the hand lags the arm and folds on the upstroke
  float th=A*sin(b)+.10,ph=A*1.15*sin(b-.95)+.02;float x=abs(q.x),sg=sign(q.x),k=.44;
  float fold=1.-.16*A*max(0.,cos(b));
  float xi=min(x,k),xo=max(x-k,0.);
  float bend=th+smoothstep(.3,.6,x)*(ph-th);
  vec2 i=vec2(cos(th),sin(th))*xi+vec2(cos(bend),sin(bend))*xo*fold+vec2(-sin(bend),cos(bend))*q.y;
  q=vec3(sg*i.x,i.y,q.z-.10*A*max(0.,cos(b))*xo*2.);}
 q.y-=.07*A*sin(b);
 vec3 w=c+(R*q.x+U*q.y+F*q.z)*SZ;W=w;wing=a.y*sp;fog=clamp((w.z-20.)/110.,0.,1.);
 if(refl>.5)w.y=-w.y-3.5;
 vec2 uv=f*w.xy/w.z;uv.y-=sh;                    // same lens as the rendered picture
 vec2 im=vec2(uv.x/ar+.5,.5-uv.y);vec2 n=(im-crop.xy)/crop.zw;
 gl_Position=vec4(n.x*2.-1.,1.-n.y*2.,clamp(w.z/300.,0.,1.)*2.-1.,1);}`;
const BF=`#version 300 es
precision highp float;in vec3 W;in float fog,wing;uniform int mood;uniform float refl,vis;out vec4 o;
void main(){vec3 n=normalize(cross(dFdx(W),dFdy(W)));if(n.z>0.)n=-n;vec3 c;
 if(mood==0){float k=max(dot(n,normalize(vec3(.3,.5,-.8))),0.);c=mix(vec3(.10,.11,.15),vec3(.27,.25,.30),k);c=mix(c,vec3(.55,.48,.54),fog*.35);}
 else if(mood==1){vec3 L=normalize(vec3(-.55,.35,.75));float back=max(dot(-n,L),0.);float k=max(dot(n,normalize(vec3(.2,.75,-.6))),0.);
  c=vec3(.60,.55,.56)+vec3(.36,.35,.34)*k+vec3(.50,.34,.18)*back*(.3+.7*wing);} // light glows through the feathers
 else c=mix(vec3(.018,.035,.065),vec3(.06,.12,.20),fog*.5);
 o=vec4(c,1)*vis;}`;
const COUNT={few:5,skein:23,egrets:11,murmuration:2600};

/* ---------- plumbing ---------- */
const sh=(k,s)=>{const x=gl.createShader(k);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(x));return x};
const program=(a,b)=>{const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,a));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,b));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
 const u={},n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);for(let i=0;i<n;i++){const a=gl.getActiveUniform(p,i);u[a.name]=gl.getUniformLocation(p,a.name)}return{p,u}};
const SUN=[[.2365,.287],[.217,.3995]]; // where the renderer put the sun, landscape and portrait
let side=0,airP,airT,pic,bird,vao,count,S={},ready=0,dead=false,w=0,hgt=0,scale=1,tgt=[],start=0,raf=0;
function build(){pic&&gl.deleteProgram(pic.p);pic=program(QUAD,SCENE.replaceAll('${SUNX}',SUN[side][0].toFixed(4)).replaceAll('${SUNY}',SUN[side][1].toFixed(4)))}
function airs(){airP=program(QUAD,AIR);const hf=gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float');airT={W:960,H:540,t:gl.createTexture(),f:gl.createFramebuffer()};
 gl.bindTexture(gl.TEXTURE_2D,airT.t);gl.texStorage2D(gl.TEXTURE_2D,1,hf?gl.RGBA16F:gl.RGBA8,airT.W,airT.H);for(const k of[gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);for(const k of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
 gl.bindFramebuffer(gl.FRAMEBUFFER,airT.f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,airT.t,0)}
function birds(){bird=program(BV(opt.flock),BF);const g=mesh(opt.flock);count=g.I.length;vao=gl.createVertexArray();gl.bindVertexArray(vao);
 const buf=(t,d)=>{const b=gl.createBuffer();gl.bindBuffer(t,b);gl.bufferData(t,d,gl.STATIC_DRAW)};
 buf(gl.ARRAY_BUFFER,g.P);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,20,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,2,gl.FLOAT,false,20,12);
 buf(gl.ELEMENT_ARRAY_BUFFER,g.I);
 let seed=7;const r=()=>(seed=(seed*16807)%2147483647)/2147483647,N=COUNT[opt.flock],A=new Float32Array(N*4);
 for(let i=0;i<N;i++){if(opt.flock==='skein'){const right=i%2;A.set([right,Math.ceil(i/2)*(right?1:.98),r(),r()],i*4)}
  else if(opt.flock==='few')A.set([i<3?0:1,i<3?i:i-3,r(),r()],i*4);
  else if(opt.flock==='egrets')A.set([r(),i,r(),r()],i*4);
  else{let x,y,z;do{x=r();y=r();z=r()}while((x-.5)**2+(y-.5)**2+(z-.5)**2>.25);A.set([x,y,z,r()],i*4)}}
 buf(gl.ARRAY_BUFFER,A);gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,4,gl.FLOAT,false,0,0);gl.vertexAttribDivisor(2,1);gl.bindVertexArray(null)}
const empty=gl.createVertexArray();
async function load(url,mip){const r=await fetch(url);if(!r.ok)throw new Error(url);const b=await createImageBitmap(await r.blob(),{colorSpaceConversion:'none',premultiplyAlpha:'none'});
 const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,b);b.close();
 if(mip)gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,mip?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);return t}
function target(W,H){const s=Math.min(4,gl.getParameter(gl.MAX_SAMPLES)),ms=gl.createFramebuffer(),rb=gl.createRenderbuffer(),db=gl.createRenderbuffer(),fb=gl.createFramebuffer(),t=gl.createTexture();
 gl.bindFramebuffer(gl.FRAMEBUFFER,ms);gl.bindRenderbuffer(gl.RENDERBUFFER,rb);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,s,gl.RGBA8,W,H);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,rb);
 gl.bindRenderbuffer(gl.RENDERBUFFER,db);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,s,gl.DEPTH_COMPONENT16,W,H);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,db);
 gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,W,H);for(const k of[gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);for(const k of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
 gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);
 return{ms,fb,t,W,H,free(){gl.deleteFramebuffer(ms);gl.deleteFramebuffer(fb);gl.deleteRenderbuffer(rb);gl.deleteRenderbuffer(db);gl.deleteTexture(t)}}}
function size(){const r=canvas.getBoundingClientRect(),dpr=devicePixelRatio||1;let W=canvas.offsetWidth*dpr,H=canvas.offsetHeight*dpr;const k=Math.min(1,Math.sqrt(MAXPX/(W*H||1)))*scale;W=Math.max(2,Math.round(W*k));H=Math.max(2,Math.round(H*k));
 if(W===w&&H===hgt)return;w=canvas.width=W;hgt=canvas.height=H;tgt.forEach(t=>t.free());tgt=[target(W,H),target(W>>1,H>>1)];cleared=false}
let cleared=false;
const aloft=T=>{if(opt.flock!=='few')return true;const a=(T+24-4.5)%24,b=(T+24-15.5)%24;return a<11||b<11}
async function pick(){const id=++ready,next=portraitMQ.matches?1:0,p=next?'-portrait':'',b=(opt.base||'img/')+['dawn','sunrise','night'][opt.mood];
 try{const [lit,unlit,mask]=await Promise.all([load(b+p+'.jpg?v=3',true),load(b+'-unlit'+p+'.jpg?v=3'),load((opt.base||'img/')+'mask'+p+'.png?v=3')]);
  if(id!==ready||dead)return;Object.values(S).forEach(t=>gl.deleteTexture(t));S={lit,unlit,mask};side=next;build();if(!bird){birds();airs()}
  if(!start)start=performance.now();cancelAnimationFrame(raf);last=0;raf=requestAnimationFrame(frame);canvas.classList.add('on')}
 catch(e){console.warn('DwelX scene: showing the still picture instead.',e.message);opt.onfail&&opt.onfail()}}
const ease=x=>{x=Math.min(1,Math.max(0,x));return x*x*x*(x*(x*6-15)+10)};
let last=0,slow=0,times=[],seen=[],clock=0;
function frame(now){
 if(dead)return;
 if(last){const dt=now-last;clock+=Math.min(dt,50)/1000;times.push(dt);seen.push(dt);if(seen.length>90)seen.shift();
  // hold 60: if more than 1 frame in 20 is late, twice running, trade a little sharpness for smoothness
  if(clock>3&&times.length>=90){const late=times.slice(-90).filter(x=>x>20).length;times=[];slow=late>4?slow+1:0;if(slow>1&&scale>.5){scale=Math.max(.5,scale*.92);slow=0}}}
 last=now;size();
 const still=stillMQ.matches||opt.still!=null,T=opt.still!=null?opt.still:stillMQ.matches?33:clock;
 const c=CAM[side],va=w/hgt;
 // cover-fit, plus a slow camera breath
 const zoom=1.035-.02*ease(T/9)+(still?0:.006*Math.sin(T*.11)),cw=(va>c.ar?1:va/c.ar)/zoom,ch=(va>c.ar?c.ar/va:1)/zoom;
 const crop=[(side?(1-cw)/2:Math.max((1-cw)/2,.935-cw))+(still?0:.0035*Math.sin(T*.083)),(1-ch)*(side?.62:va>c.ar?.42:.5)+(still?0:.0022*Math.sin(T*.127)),cw,ch];
 crop[0]=Math.min(Math.max(crop[0],0),1-cw);crop[1]=Math.min(Math.max(crop[1],0),1-ch);
 gl.useProgram(bird.p);gl.bindVertexArray(vao);gl.enable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
 const B=bird.u;gl.uniform1f(B.t,T);gl.uniform1f(B.f,c.f);gl.uniform1f(B.sh,c.sh);gl.uniform1f(B.ar,c.ar);gl.uniform4f(B.crop,...crop);gl.uniform1i(B.mood,opt.mood);gl.uniform1f(B.vis,still?1:ease((T-1)/3));
 const few=opt.flock==='few',fly=aloft(T);
 if(fly||!cleared)tgt.forEach((q,i)=>{const y0=few&&!i?Math.floor(q.H*.4):0,y1=few&&i?Math.ceil(q.H*.5):q.H;gl.bindFramebuffer(gl.FRAMEBUFFER,q.ms);gl.viewport(0,0,q.W,q.H);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.uniform1f(B.refl,i);
  gl.drawElementsInstanced(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,0,COUNT[opt.flock]);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,q.ms);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,q.fb);gl.blitFramebuffer(0,y0,q.W,y1,0,y0,q.W,y1,gl.COLOR_BUFFER_BIT,gl.NEAREST);
  if(gl.invalidateFramebuffer)gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER,[gl.COLOR_ATTACHMENT0,gl.DEPTH_ATTACHMENT])});
 cleared=!fly;
 gl.disable(gl.DEPTH_TEST);gl.useProgram(airP.p);gl.bindVertexArray(empty);gl.bindFramebuffer(gl.FRAMEBUFFER,airT.f);gl.viewport(0,0,airT.W,airT.H);gl.uniform1f(airP.u.t,T);gl.uniform1f(airP.u.ar,c.ar);gl.drawArrays(gl.TRIANGLES,0,3);
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,hgt);gl.useProgram(pic.p);gl.bindVertexArray(empty);
 const U=pic.u;[['lit',S.lit],['unlit',S.unlit],['mask',S.mask],['birds',tgt[0].t],['birdsR',tgt[1].t],['air',airT.t]].forEach(([k,t],i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);gl.uniform1i(U[k],i)});
 gl.activeTexture(gl.TEXTURE0);
 gl.uniform1f(U.t,T);gl.uniform1f(U.on,still?1:ease((T-.6)/3.4));gl.uniform1f(U.H,c.h);gl.uniform1f(U.ar,c.ar);gl.uniform4f(U.crop,...crop);gl.uniform1i(U.mood,opt.mood);gl.uniform1f(U.near,opt.flock==='egrets'?1:0);
 gl.drawArrays(gl.TRIANGLES,0,3);
 if(!still)raf=requestAnimationFrame(frame);
}
const redraw=()=>{if(S.lit&&(stillMQ.matches||opt.still!=null)){cancelAnimationFrame(raf);raf=requestAnimationFrame(frame)}};
addEventListener('resize',redraw);portraitMQ.addEventListener('change',pick);stillMQ.addEventListener('change',()=>{last=0;cancelAnimationFrame(raf);if(S.lit)raf=requestAnimationFrame(frame)});
canvas.addEventListener('webglcontextlost',()=>{dead=true;canvas.classList.remove('on')});
document.addEventListener('visibilitychange',()=>{last=0;times=[]});
pick();
return{stats:()=>({fps:Math.round(1000*seen.length/(seen.reduce((a,b)=>a+b,0)||1)),width:w,height:hgt,scale}),seek:x=>{clock=x},stop(){dead=true;cancelAnimationFrame(raf);gl.getExtension('WEBGL_lose_context')?.loseContext()}};
};
