// An original loop, played two ways: as a phone would on its own, and with the boost calculated from this horn's shape.
const BOOST=[[60,3.9],[69,4.1],[80,4.5],[92,5.0],[106,5.6],[123,6.3],[142,7.3],[163,8.4],[189,9.6],[218,10.6],[251,11.2],[290,11.3],[334,11.1],[386,11.0],[445,11.2],[514,11.8],[593,12.1],[684,12.2],[789,12.3],[911,12.7],[1051,13.0],[1213,13.3],[1400,13.2],[1615,13.3],[1863,13.3],[2150,13.1],[2481,13.0],[2863,11.8],[3304,9.9],[3812,7.8],[4399,5.9],[5076,4.2],[5858,3.0],[6759,2.6],[7800,2.1],[9000,1.1]];
const RATE=44100,BAR=60/122*4,LEN=BAR*4,hz=n=>440*2**((n-69)/12);
async function loop(){
  const c=new OfflineAudioContext(1,Math.ceil(LEN*RATE),RATE),out=c.createGain();out.connect(c.destination);
  const env=(t,a,d,g)=>{const e=c.createGain();e.gain.setValueAtTime(0,t);e.gain.linearRampToValueAtTime(g,t+a);e.gain.exponentialRampToValueAtTime(.0008,t+a+d);e.connect(out);return e};
  const osc=(type,f,t,d,to,det=0)=>{const o=c.createOscillator();o.type=type;o.frequency.value=f;o.detune.value=det;o.connect(to);o.start(t);o.stop(t+d)};
  const nb=c.createBuffer(1,RATE,RATE),n=nb.getChannelData(0);let s=7;for(let i=0;i<n.length;i++){s=(s*16807)%2147483647;n[i]=s/1073741823.5-1}
  const hiss=(t,d,g,f)=>{const b=c.createBufferSource(),q=c.createBiquadFilter();b.buffer=nb;q.type='highpass';q.frequency.value=f;b.connect(q).connect(env(t,.001,d,g));b.start(t,(t*7)%.5,d+.05)};
  const beat=BAR/4,roots=[[57,60,64,67],[53,57,60,64],[60,64,67,71],[55,59,62,69]];
  roots.forEach((ch,b)=>{
    const t0=b*BAR,lp=c.createBiquadFilter(),pad=c.createGain();lp.type='lowpass';lp.frequency.setValueAtTime(700,t0);lp.frequency.linearRampToValueAtTime(1900,t0+BAR);
    pad.gain.setValueAtTime(0,t0);for(let k=0;k<4;k++){pad.gain.linearRampToValueAtTime(.012,t0+k*beat+.02);pad.gain.linearRampToValueAtTime(.05,t0+(k+.75)*beat)}pad.gain.linearRampToValueAtTime(0,t0+BAR-.005);
    lp.connect(pad).connect(out);for(const m of ch)for(const d of[-9,8])osc('sawtooth',hz(m),t0,BAR,lp,d);
    for(let k=0;k<4;k++){const t=t0+k*beat,e=env(t,.002,.30,.8),o=c.createOscillator();o.frequency.setValueAtTime(150,t);o.frequency.exponentialRampToValueAtTime(48,t+.09);o.connect(e);o.start(t);o.stop(t+.34);
      hiss(t,.02,.10,1800);hiss(t+beat/2,.07,.13,7000);if(k%2)hiss(t,.14,.16,1400)}
    for(const k of[.5,1.5,2.5,2.75,3.5]){const l=c.createBiquadFilter();l.type='lowpass';l.frequency.value=620;l.connect(env(t0+k*beat,.006,.24,.30));osc('sawtooth',hz(ch[0]-12),t0+k*beat,.28,l)}
    [0,2,1,3,2,1,3,2].forEach((x,k)=>{const t=t0+k*beat/2+beat/4;for(const[g,dl]of[[.17,0],[.06,beat*.75]])if(t+dl<LEN-.4)osc('triangle',hz(ch[x]+12),t+dl,.34,env(t+dl,.003,.3,g))});
  });
  return c.startRendering();
}
function fir(db){ // linear-phase filter from a list of [Hz, dB]
  const N=2048,h=new Float32Array(N),at=f=>{if(f<=db[0][0])return db[0][1];for(let i=1;i<db.length;i++)if(f<=db[i][0]){const[a,x]=db[i-1],[b,y]=db[i],t=Math.log(f/a)/Math.log(b/a);return x+(y-x)*t}return db.at(-1)[1]};
  const mag=[];for(let k=0;k<=N/2;k++)mag.push(10**(at(k*RATE/N)/20));
  for(let i=0;i<N;i++){let v=mag[0];for(let k=1;k<N/2;k++)v+=2*mag[k]*Math.cos(2*Math.PI*k*(i-N/2)/N);h[i]=v/N*(.5-.5*Math.cos(2*Math.PI*i/(N-1)))}
  return h;
}
async function through(buf,horn){
  const c=new OfflineAudioContext(1,buf.length*2,RATE),s=c.createBufferSource();s.buffer=buf;s.loop=true;let n=s;
  for(const q of[.54,1.31]){const f=c.createBiquadFilter();f.type='highpass';f.frequency.value=260;f.Q.value=20*Math.log10(q);n.connect(f);n=f} // a phone speaker fades out in the bass
  if(horn){const v=c.createConvolver();v.normalize=false;const b=c.createBuffer(1,2048,RATE);b.copyToChannel(fir(BOOST),0);v.buffer=b;n.connect(v);n=v}
  n.connect(c.destination);s.start();const r=await c.startRendering();return r.getChannelData(0).slice(buf.length); // second pass, so the loop joins cleanly
}
export async function mixes(){const b=await loop(),[phone,wood]=[await through(b,false),await through(b,true)];let p=0;for(const v of wood)p=Math.max(p,Math.abs(v));for(const a of[phone,wood])for(let i=0;i<a.length;i++)a[i]*=.8/p;return {phone,wood}}
export function beat(play,picks){
  let ctx,g={},mix='wood',on=false,ready;
  const show=()=>{play.textContent=on?'Stop':'Play';play.setAttribute('aria-pressed',on);for(const b of picks)b.setAttribute('aria-pressed',b.dataset.mix===mix)};
  const level=()=>{if(ctx)for(const k in g)g[k].gain.setTargetAtTime(on&&k===mix?1:0,ctx.currentTime,.03)};
  play.onclick=async()=>{
    on=!on;show();
    if(!ctx){ctx=new (self.AudioContext||webkitAudioContext)();play.textContent='Loading';
      ready=mixes().then(m=>{const t=ctx.currentTime+.05;for(const k in m){const b=ctx.createBuffer(1,m[k].length,RATE);b.copyToChannel(m[k],0);const s=ctx.createBufferSource();g[k]=ctx.createGain();g[k].gain.value=0;s.buffer=b;s.loop=true;s.connect(g[k]).connect(ctx.destination);s.start(t)}})}
    if(on)ctx.resume();await ready;show();level();if(!on)setTimeout(()=>on||ctx.suspend(),250)};
  for(const b of picks)b.onclick=()=>{mix=b.dataset.mix;show();if(on)level();else play.click()};
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&on)play.click()});
  show();
}
