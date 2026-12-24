// 3D view of the wooden amplifier. Units are inches; y is up and z faces the front.
import * as THREE from 'three';
import {beat} from './sound.js';

const $=id=>document.getElementById(id), stage=$('stage'), calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const fail=m=>{$('load').textContent=m;$('load').classList.remove('off')};
const H=3.75, MID=H/2, TABLE=-.2;                    // inches; y=0 is the underside of the block

/* ---------- mesh data ---------- */
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const load=async()=>{const r=await fetch('geo.json');if(!r.ok)throw Error(r.status);return r.json()};
function geom(d){
  const q=new Int16Array(bytes(d.p).buffer), pos=new Float32Array(q.length);
  for(let i=0;i<q.length;i++)pos[i]=q[i]/32767*7;
  const na=bytes(d.n), n=na.length/4, nor=new Float32Array(n*3), ao=new Float32Array(n), cut=new Float32Array(n), sg=new Int8Array(na.buffer);
  for(let i=0;i<n;i++){for(let k=0;k<3;k++)nor[i*3+k]=sg[i*4+k]/127;ao[i]=(na[i*4+3]&127)/127;cut[i]=na[i*4+3]>>7}
  const ib=bytes(d.i).buffer, g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(pos,3));
  g.setAttribute('normal',new THREE.BufferAttribute(nor,3));
  g.setAttribute('ao',new THREE.BufferAttribute(ao,1));
  g.setAttribute('cut',new THREE.BufferAttribute(cut,1));
  g.setIndex(new THREE.BufferAttribute(d.w===4?new Uint32Array(ib):new Uint16Array(ib),1));
  return g;
}

/* ---------- procedural materials ---------- */
const NOISE=`
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){return vn(p)*.55+vn(p*2.1+7.)*.3+vn(p*4.3+3.)*.15;}
`;
// Solid wood, so cut faces show the grain and the maple layer that would really be there.
const WOOD=`
vec4 lumber(vec3 p,float kind,out float bump){
 float px=length(fwidth(p));                       // fades detail finer than a pixel
 vec3 w=p;w.y+=.55*(fb(p*vec3(.17,.5,.5))-.5)+.10*(fb(p*vec3(.7,1.6,1.6)+9.)-.5);
 w.z+=.8*(fb(p*vec3(.13,.45,.45)+21.)-.5);
 float f=kind<.5?6.2:4.2,r=length(vec2(w.y+4.2,w.z*.8-1.2))*f;r+=1.5*fb(vec3(p.x*.12,r*.22,3.))+.35*fb(p*vec3(.3,2.,2.)+4.);
 float t=fract(r),ring=smoothstep(.0,.78,t)*(1.-smoothstep(.88,1.,t))*(.35+.9*h31(vec3(floor(r),2.,5.)));
 ring=mix(.36,ring,1.-smoothstep(.12,.45,px*f));
 float fine=vn(p*vec3(1.6,46.,46.)),fineA=1.-smoothstep(.006,.022,px);
 float pore=smoothstep(.70,.86,vn(p*vec3(3.2,74.,74.)+5.)),poreA=1.-smoothstep(.004,.014,px);
 float cloud=fb(p*vec3(.35,.7,.7)+13.);
 vec3 c;float ro;
 if(kind<.5){
  c=mix(vec3(.175,.086,.045),vec3(.078,.035,.019),ring*.85);
  c=mix(c,vec3(.225,.118,.064),smoothstep(.42,.82,cloud)*.5);
  c*=1.+(vn(p*vec3(.7,13.,13.))-.5)*.34;c*=1.+(fine-.5)*.5*fineA;c*=1.-pore*.55*poreA;ro=.40+.10*fine;
 }else if(kind<1.5){
  c=mix(vec3(.70,.485,.275),vec3(.60,.385,.200),ring*.55);
  c=mix(c,vec3(.76,.56,.345),smoothstep(.4,.8,cloud)*.4);
  c*=1.+(fine-.5)*.12*fineA;ro=.38+.05*fine;
 }else{
  c=mix(vec3(.47,.270,.135),vec3(.33,.175,.080),ring*.65);
  c=mix(c,vec3(.52,.32,.17),cloud*.4);c*=1.+(fine-.5)*.22*fineA;c*=1.-pore*.22*poreA;ro=.50+.1*fine;
 }
 bump=(fine*.35*fineA-pore*poreA)*(kind>.5&&kind<1.5?.2:1.);
 return vec4(c,ro);
}
vec3 nudge(vec3 n,vec3 vp,float b,float k){vec3 dx=dFdx(vp),dy=dFdy(vp);vec3 a=cross(dy,n),d=cross(n,dx);float t=dot(dx,a);
 return normalize(abs(t)*n-k*sign(t)*(dFdx(b)*a+dFdy(b)*d));}
`;
function patch(m,body,{ao=true,wood=true}={}){
  m.onBeforeCompile=s=>{
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vO;varying float vA,vC;'+(ao?'attribute float ao,cut;':''))
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvO=position;vA='+(ao?'ao;vC=cut':'1.;vC=0.')+';');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vO;varying float vA,vC;\n'+NOISE+(wood?WOOD:''))
      .replace('#include <map_fragment>','#include <map_fragment>\nfloat bmp=0.,rgh=roughness;\n'+body)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=rgh;')
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+(wood?'normal=nudge(normal,-vViewPosition,bmp,.0035);':''))
      .replace('#include <aomap_fragment>','float oc=pow(clamp(vA*1.1,0.,1.),1.35);reflectedLight.directDiffuse*=mix(.55,1.,smoothstep(0.,.55,vA));reflectedLight.indirectDiffuse*=mix(vec3(oc),pow(vec3(oc),vec3(.75,.95,1.1)),.6);reflectedLight.indirectSpecular*=oc*oc;\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect*=oc*oc;\n#endif');
    m.userData.shader=s;
  };
  m.customProgramCacheKey=()=>body+ao+wood;          // each surface recipe is its own shader
  return m;
}
const block=()=>patch(new THREE.MeshPhysicalMaterial({roughness:.42,clearcoat:.28,clearcoatRoughness:.36}),`
 float yy=vO.y-${MID.toFixed(4)},e=abs(yy)-.175,aa=max(fwidth(vO.y),1e-4);
 float mk=1.-smoothstep(-aa*.6,aa*.6,e),b1,b2;
 vec3 q=vO+(yy>0.?vec3(0.):vec3(31.,17.,9.));
 vec4 wa=lumber(q,0.,b1),ma=lumber(vO+vec3(3.,50.,2.),1.,b2),w=mix(wa,ma,mk);
 float glue=1.-smoothstep(.004,.004+aa*1.2,abs(e));w.rgb*=1.-.35*glue;
 w.rgb=mix(w.rgb,mix(w.rgb*1.6+vec3(.085,.055,.031),w.rgb*1.06,mk),vC);  // section faces read as raw, unoiled wood
 diffuseColor.rgb=w.rgb;rgh=mix(w.a,.85,vC);bmp=mix(b1,b2,mk);`);

/* ---------- scene ---------- */
let renderer;
try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'})}
catch(e){fail('This view needs WebGL, which is turned off in this browser.');throw e}
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.autoUpdate=false;
stage.append(renderer.domElement);
const scene=new THREE.Scene(), cam=new THREE.PerspectiveCamera(28,1,.5,200),W=()=>stage.clientWidth,HH=()=>stage.clientHeight;

{ // softbox studio used for reflections and fill
  const env=new THREE.Scene(), box=(w,h,x,y,z,c,i)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(i),side:THREE.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,0,0);env.add(m)};
  env.add(new THREE.Mesh(new THREE.SphereGeometry(40,32,16),new THREE.MeshBasicMaterial({color:new THREE.Color('#a48f7a').multiplyScalar(.42),side:THREE.BackSide})));
  box(22,14,-14,20,12,'#fff1dd',5.2);box(8,22,24,8,6,'#ffe4c4',2.6);box(26,5,0,14,-24,'#ffffff',3.2);box(12,12,4,9,28,'#fff4e6',1.3);
  const floor=new THREE.Mesh(new THREE.CircleGeometry(39,40),new THREE.MeshBasicMaterial({color:new THREE.Color('#8a5f3c').multiplyScalar(.6)}));floor.rotation.x=-Math.PI/2;floor.position.y=-6;env.add(floor);
  const p=new THREE.PMREMGenerator(renderer);scene.environment=p.fromScene(env,.03).texture;scene.environmentIntensity=.62;p.dispose();
}
// A key softbox, sampled at four points so its shadow edges stay soft.
for(const [x,y,z] of [[-8.6,15.4,11.2],[-8.0,15.8,11.5],[-8.8,15.9,10.6],[-8.2,15.2,11.8]]){
  const l=new THREE.DirectionalLight('#ffeeda',.62);l.position.set(x,y,z).multiplyScalar(1.6);l.target.position.set(0,2,0);l.castShadow=true;
  l.shadow.mapSize.set(1024,1024);Object.assign(l.shadow.camera,{left:-12,right:12,top:12,bottom:-10,near:4,far:60});l.shadow.radius=8;l.shadow.bias=-.0004;l.shadow.normalBias=.03;
  scene.add(l,l.target);
}
const rim=new THREE.DirectionalLight('#ffe2bf',1.1);rim.position.set(14,9,-12);scene.add(rim);
const inner=new THREE.PointLight('#ffe9cf',0,16,1.4);inner.position.set(1.4,2.6,5.2);scene.add(inner);
const under=new THREE.DirectionalLight('#ffeed8',0);under.position.set(-3,-5,12);scene.add(under);   // lights the ceiling half when the shell opens

/* ---------- desk ---------- */
const lift={value:0};
const desk=new THREE.Mesh(new THREE.PlaneGeometry(90,90).rotateX(-Math.PI/2),patch(new THREE.MeshPhysicalMaterial({transparent:true,roughness:.5,clearcoat:.12,clearcoatRoughness:.5}),`
 float b0;float board=floor((vO.z+3.1)/7.4);vec3 q=vec3(vO.x*.62+board*37.,board*5.3+1.,vO.z*.62);
 vec4 w=lumber(q,2.,b0);float seam=abs(fract((vO.z+3.1)/7.4)-.5)-.5;w.rgb*=1.-.45*(1.-smoothstep(.0008,.0008+fwidth(vO.z)*.2,-seam));
 vec2 d=abs(vO.xz)-vec2(5.5,2.);float bd=length(max(d,0.))-.5+min(max(d.x,d.y),0.);
 float con=mix(.16,1.,smoothstep(-.9,1.5,bd))*mix(.72,1.,smoothstep(0.,5.,bd));
 w.rgb*=con;diffuseColor.rgb=w.rgb;rgh=w.a;bmp=b0*.7;
 diffuseColor.a=1.-smoothstep(13.,34.,length(vO.xz*vec2(.86,1.)));`,{ao:false}));
desk.position.y=TABLE;desk.receiveShadow=true;desk.renderOrder=-1;scene.add(desk);

const mesh=(g,m,p=scene,cast=true)=>{const o=new THREE.Mesh(g,m);o.castShadow=cast;o.receiveShadow=true;p.add(o);return o};
const upperG=new THREE.Group(), lowerG=new THREE.Group();scene.add(upperG,lowerG);
{ const rub=new THREE.MeshStandardMaterial({color:'#17161a',roughness:.92}),
    prof=[[0,0],[.31,0],[.35,.03],[.374,.17],[.374,.22],[0,.22]].map(a=>new THREE.Vector2(...a)),g=new THREE.LatheGeometry(prof,48);
  for(const x of[-5.47,5.47])for(const z of[-1.99,1.99]){const f=mesh(g,rub,lowerG);f.position.set(x,TABLE,z)} }

/* ---------- phone: correct outside size, invented screen ---------- */
const phone=new THREE.Group();phone.position.set(3.744,2.63,-.31);phone.rotation.x=-12*Math.PI/180;upperG.add(phone);
{
  const W=3.055,L=6.417,T=.325,rr=(w,h,r)=>{const s=new THREE.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.absarc(x+w-r,y+r,r,-Math.PI/2,0);s.lineTo(x+w,y+h-r);s.absarc(x+w-r,y+h-r,r,0,Math.PI/2);s.lineTo(x+r,y+h);s.absarc(x+r,y+h-r,r,Math.PI/2,Math.PI);s.lineTo(x,y+r);s.absarc(x+r,y+r,r,Math.PI,Math.PI*1.5);return s};
  const slab=(w,h,r,t,b)=>{const g=new THREE.ExtrudeGeometry(rr(w-2*b,h-2*b,r-b),{depth:t-2*b,bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelSegments:5,curveSegments:28});g.translate(0,0,-(t-2*b)/2);return g};
  const ti=new THREE.MeshPhysicalMaterial({color:'#cda888',metalness:.8,roughness:.34}), glass=new THREE.MeshPhysicalMaterial({color:'#050506',roughness:.09,clearcoat:1,clearcoatRoughness:.03}),
    back=new THREE.MeshPhysicalMaterial({color:'#b89276',metalness:.25,roughness:.48}), dark=new THREE.MeshStandardMaterial({color:'#141216',roughness:.6});
  const body=new THREE.Group();body.position.y=L/2+.015;phone.add(body);
  mesh(slab(W,L,.56,T,.045),ti,body);
  mesh(slab(W-.07,L-.07,.53,.03,.012),glass,body).position.z=T/2;
  mesh(slab(W-.08,L-.08,.52,.02,.008),back,body).position.z=-T/2;
  const c=document.createElement('canvas');c.width=900;c.height=1950;const g=c.getContext('2d');
  let gr=g.createLinearGradient(0,0,500,1950);gr.addColorStop(0,'#5b2b1a');gr.addColorStop(.5,'#2a1512');gr.addColorStop(1,'#0c0809');g.fillStyle=gr;g.fillRect(0,0,900,1950);
  g.save();g.beginPath();g.roundRect(95,330,710,710,44);g.clip();gr=g.createLinearGradient(95,330,805,1040);gr.addColorStop(0,'#f0b06a');gr.addColorStop(1,'#8d3a22');g.fillStyle=gr;g.fillRect(95,330,710,710);
  for(let i=16;i>0;i--){g.beginPath();g.arc(300,870,i*46,0,7);g.strokeStyle=`rgba(45,16,12,${.1+.045*i%1*.6})`;g.lineWidth=13;g.stroke()}g.restore();
  g.fillStyle='#fff3e6';g.font='600 62px Helvetica,Arial,sans-serif';g.fillText('Now playing',95,1165);g.fillStyle='rgba(255,240,225,.62)';g.font='44px Helvetica,Arial,sans-serif';g.fillText('Wooden amplifier',95,1230);
  g.fillStyle='rgba(255,240,225,.25)';g.beginPath();g.roundRect(95,1310,710,12,6);g.fill();g.fillStyle='#fff3e6';g.beginPath();g.roundRect(95,1310,280,12,6);g.fill();
  g.beginPath();g.roundRect(398,1440,34,130,10);g.roundRect(468,1440,34,130,10);g.fill();
  for(const[s,x]of[[-1,235],[1,665]])for(const o of[0,58]){g.beginPath();g.moveTo(x+s*(o+36),1505);g.lineTo(x+s*(o-20),1462);g.lineTo(x+s*(o-20),1548);g.fill()}
  g.font='600 46px Helvetica,Arial,sans-serif';g.fillText('9:30',95,120);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;
  const sw=W-.17,sh=L-.17,sg=new THREE.ShapeGeometry(rr(sw,sh,.46),28),uv=sg.attributes.uv,p=sg.attributes.position;for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)/sw+.5,p.getY(i)/sh+.5);
  const scr=mesh(sg,new THREE.MeshPhysicalMaterial({color:'#000',emissive:'#fff',emissiveMap:t,emissiveIntensity:.95,roughness:.16,envMapIntensity:.4,specularIntensity:.6}),body,false);scr.position.z=T/2+.0165;
  const dot=mesh(new THREE.CircleGeometry(.07,24),dark,body,false);dot.position.set(0,L/2-.3,T/2+.018);
  const cam0=mesh(slab(1.6,1.68,.42,.13,.03),back,body);cam0.position.set(.6,L/2-1.0,-T/2-.045);
  for(const[x,y]of[[1.0,.39],[1.0,-.37],[.3,.01]]){const l=mesh(new THREE.CylinderGeometry(.31,.32,.09,40),ti,body);l.rotation.x=Math.PI/2;l.position.set(x,L/2-1+y,-T/2-.13);const k=mesh(new THREE.CylinderGeometry(.255,.255,.092,40),glass,body);k.rotation.x=Math.PI/2;k.position.set(x,L/2-1+y,-T/2-.135)}
  for(const[x,y,h]of[[1,1.05,.68],[-1,1.72,.3],[-1,1.12,.44],[-1,.55,.44]]){const b=mesh(slab(.03,h,.014,.12,.006),ti,body);b.position.set(x*(W/2+.004),y,0)}
}

/* ---------- parts, tags, views ---------- */
const tags=[], tag=(txt,pos,kind,par=scene)=>{const el=document.createElement('div');el.className='tag';el.textContent=txt;$('tags').append(el);tags.push({el,pos:new THREE.Vector3(...pos),kind,par})};
/* ---------- the scroll drives everything: closed, opened, up close, closed again ---------- */
const state={ex:0}, turn={y:0,x:0,vy:0};
const SHOTS=[{dir:[-.42,.30,1],at:[.35,3.7,0],r:6.2,w:6.9},{dir:[-.12,1.15,1],at:[.1,2.4,-2.2],r:6.6,w:7.0},{dir:[-.05,1.7,1],at:[.2,1.8,-.1],r:4.4,w:6.5},{dir:[-.20,.17,1],at:[.25,3.7,0],r:6.0,w:6.8}];
let parts=null,flow=null,shadow=true,last=0,at=0;
const steps=[...document.querySelectorAll('[data-step]')];
function shot(v){
  const f=Math.tan(cam.fov*Math.PI/360),a=W()/HH(),wide=a>1.15;   // words beside the dock on a wide screen, above it on a tall one
  const d=wide?Math.max(v.w/(f*a*.60)+1.4,v.r/(f*1.12)):Math.max(v.w/(f*a)+1.4,v.r*.62/(f*.60));
  const e=new THREE.Vector3(...v.dir).normalize();
  return {at:new THREE.Vector3(...v.at),dir:e,d};
}
function aim(){
  const i=Math.min(SHOTS.length-2,Math.floor(at)),t=S(0,1,at-i),A=shot(SHOTS[i]),B=shot(SHOTS[i+1]);
  const c=A.at.lerp(B.at,t),d=A.d+(B.d-A.d)*t,e=A.dir.lerp(B.dir,t).normalize();
  const el=Math.min(1.45,Math.max(.03,Math.asin(e.y)+turn.x)),az=Math.atan2(e.x,e.z)+turn.y;
  cam.position.set(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el)).multiplyScalar(d).add(c);cam.lookAt(c);
}
const S=(a,b,x)=>{x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x)};
function apply(){
  const ex=state.ex,whole=ex<.001;
  parts.whole.visible=whole;parts.upper.visible=parts.lower.visible=dowels.visible=parts.damper.visible=!whole;
  const l=S(0,.55,ex),tip=S(.3,1,ex);                  // lift the top half, then lay it open behind the bottom half
  upperG.rotation.x=-tip*2.36;upperG.position.set(0,l*3.3+tip*1.75,-tip*3.35);
  under.intensity=S(.3,1,ex)*.5;
  phone.visible=ex<.5;const up=S(0,.42,ex);phone.position.set(3.744,2.63,-.31).add(new THREE.Vector3(0,Math.cos(.2094),-Math.sin(.2094)).multiplyScalar(up*4.5));
  phone.traverse(m=>{if(m.isMesh){m.material.transparent=up>.001;m.material.opacity=S(0,.75,1-up);m.castShadow=up<.4}});
  flow.visible=ex>.6;flow.material.uniforms.o.value=S(.7,1,ex);
}
const v3=new THREE.Vector3();
function placeTags(){
  for(const t of tags){
    const on=S(.9,1,state.ex)*S(1.35,1.8,at)*(1-S(2.15,2.4,at));
    v3.copy(t.pos).project(cam);
    const w=t.el.offsetWidth,h=t.el.offsetHeight,x=Math.min(W()-w-8,Math.max(8,(v3.x*.5+.5)*W()-w/2)),y=(-v3.y*.5+.5)*HH()-h/2;
    t.el.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;t.el.style.opacity=v3.z<1?on:0;
  }
}
let raf=0,target=0;const kick=()=>{if(!raf&&parts)raf=requestAnimationFrame(frame)};
function where(){ // 0 at the first panel, 1 at the second, and so on, following the reader
  const h=innerHeight*.5;let p=0;
  for(let i=0;i<steps.length;i++){const b=steps[i].getBoundingClientRect(),m=b.top+Math.min(b.height,innerHeight)/2;if(m<=h)p=i+(i<steps.length-1?Math.min(1,(h-m)/((steps[i+1].getBoundingClientRect().top+Math.min(steps[i+1].offsetHeight,innerHeight)/2)-m)):0)}
  return p;
}
let held=false;
function frame(now){
  raf=0;const dt=Math.min(.05,(now-last)/1000||.016);last=now;let busy=false;
  const d=target-at;if(Math.abs(d)>.0008){at=calm?target:at+d*(1-Math.exp(-dt*7));busy=true}else at=target;
  const ex=S(.12,.92,at)*(1-S(2.1,2.9,at));if(ex!==state.ex){state.ex=ex;shadow=true}
  if(!held&&(turn.x||turn.y)&&Math.abs(d)>.01){const k=Math.exp(-dt*5);turn.x*=k;turn.y*=k;if(Math.abs(turn.x)+Math.abs(turn.y)<.002)turn.x=turn.y=0;busy=true}
  aim();apply();
  if(flow.visible&&!calm){flow.material.uniforms.t.value=now/1000;busy=true}
  if(shadow){renderer.shadowMap.needsUpdate=true;shadow=false}
  renderer.render(scene,cam);placeTags();if(busy)kick();
}
function size(){const a=cam.aspect=W()/HH(),wide=a>1.15;cam.setViewOffset(W(),HH(),wide?-W()*.175:0,wide?0:-HH()*.17,W(),HH());renderer.setSize(W(),HH());target=where();kick()}
addEventListener('scroll',()=>{target=where();kick()},{passive:true});
{ // drag sideways to turn it; up and down still scrolls the page on a phone
  let x=0,y=0;const c=document.querySelector('main');
  c.addEventListener('pointerdown',e=>{if(e.target.closest('button,a'))return;held=true;x=e.clientX;y=e.clientY;if(e.pointerType==='mouse')e.preventDefault()});
  addEventListener('pointermove',e=>{if(!held)return;turn.y-=(e.clientX-x)*.007;if(e.pointerType==='mouse')turn.x+=(e.clientY-y)*.004;turn.x=Math.max(-.6,Math.min(.9,turn.x));x=e.clientX;y=e.clientY;kick()});
  for(const n of['pointerup','pointercancel'])addEventListener(n,()=>{held=false});
}

const dowels=new THREE.Group();lowerG.add(dowels);
{ const m=patch(new THREE.MeshPhysicalMaterial({roughness:.5}),'float b0;vec4 w=lumber(vO.yxz*vec3(1.,1.,1.)+vec3(5.,40.,3.),1.,b0);diffuseColor.rgb=w.rgb;rgh=.5;bmp=b0;',{ao:false}),
    p=[[0,-.5],[.095,-.5],[.125,-.46],[.125,.46],[.095,.5],[0,.5]].map(a=>new THREE.Vector2(...a)),g=new THREE.LatheGeometry(p,32);
  for(const[x,z]of[[-5.5,-1.949],[-5.618,1.551],[5.5,-2.126],[5.5,1.949]])mesh(g,m,dowels).position.set(x,MID,z); }

try{
  const G=await load();
  parts={};
  for(const k of['whole','lower'])parts[k]=mesh(geom(G[k]),block(),k==='lower'?lowerG:scene);
  parts.upper=mesh(geom(G.upper),block(),upperG);
  const felt=patch(new THREE.MeshPhysicalMaterial({roughness:1,sheen:.6,sheenRoughness:.6,sheenColor:new THREE.Color('#8a8580')}),`
    float n1=vn(vO*95.),n2=vn(vO*38.+4.);diffuseColor.rgb=vec3(.030,.029,.031)*(.65+.55*n1+.45*n2);rgh=1.;`,{wood:false});
  mesh(geom(G.felt),felt,upperG);parts.damper=mesh(geom(G.damper),felt,lowerG);
  mesh(geom(G.gasket),new THREE.MeshStandardMaterial({color:'#b4532f',roughness:.85}),upperG);
  // sound path: a thin line with pulses travelling from the speaker to the mouth
  const c=new THREE.CatmullRomCurve3(G.path.map(p=>new THREE.Vector3(...p)));
  flow=new THREE.Mesh(new THREE.TubeGeometry(c,240,.04,12),new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{t:{value:.4},o:{value:0}},
    vertexShader:'varying float u;void main(){u=uv.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying float u;uniform float t,o;void main(){float p=fract(u*7.-t*.55);float a=.38+.62*smoothstep(.45,.95,p)*(1.-smoothstep(.95,1.,p));gl_FragColor=vec4(mix(vec3(.93,.30,.07),vec3(1.,.80,.50),smoothstep(.6,.95,p)*(1.-smoothstep(.95,1.,p))),max(a,.85)*o);}'}));
  flow.renderOrder=3;scene.add(flow);
  tag('In',[5.5,1.95,.35]);tag('Out',[-2.25,1.6,2.9]);
}catch(e){fail('The 3D model could not load. Try reloading the page in a current browser.');throw e}

new ResizeObserver(size).observe(stage);size();$('load').classList.add('off');stage.classList.remove('wait');
self.dock={state,frame,cam,kick};
beat(document.getElementById('play'),document.querySelectorAll('[data-mix]'));
