import beast from '../assets/sfx/roar.mp3'
import snarl from '../assets/sfx/snarl.mp3'
import door from '../assets/sfx/break.mp3'
import manor from '../assets/sfx/manor.mp3'

const recordings={beast,snarl,door,manor}
const decoded=new Map<string,AudioBuffer>()
let ambience:AudioBufferSourceNode|undefined
let inManor=false

function syncAmbience(){
 const buffer=decoded.get('manor')
 if(!inManor||!enabled||document.hidden){
  ambience?.stop()
  ambience?.disconnect()
  ambience=undefined
  return
 }
 if(!context||!master||!buffer||ambience)return
 const source=context.createBufferSource(), level=context.createGain()
 source.buffer=buffer
 source.loop=true
 level.gain.value=0
 level.gain.linearRampToValueAtTime(5,context.currentTime+1.4)
 source.connect(level).connect(master)
 source.onended=()=>level.disconnect()
 source.start(0,Math.random()*buffer.duration)
 ambience=source
}
export function setManorAudio(active:boolean){
 inManor=active
 syncAmbience()
}
document.addEventListener('visibilitychange',()=>{
 if(context&&master)master.gain.setTargetAtTime(enabled&&!document.hidden?1:0,context.currentTime,.015)
 syncAmbience()
})
export type GameSound='click'|'step'|'stairs'|'win'|'door'|'lift'|'beast'|'caught'|'heartbeat'|'run'|'stomp'|'snarl'|'creak'|'tick'
let context:AudioContext|undefined, master:GainNode|undefined
let enabled=localStorage.getItem('zorvyx-sound')!=='off'
const cache=new Map<GameSound,AudioBuffer>()
export const soundEnabled=()=>enabled
export function setSoundEnabled(v:boolean){
 enabled=v
 localStorage.setItem('zorvyx-sound',v?'on':'off')
 if(master&&context)master.gain.setTargetAtTime(v?1:0,context.currentTime,.01)
 syncAmbience()
 if(v)playSound('click')
}
function unlockAudio(){
 try{
  if(!context){
   context=new AudioContext()
   master=context.createGain()
   master.gain.value=enabled?1:0
   const limiter=context.createDynamicsCompressor()
   limiter.threshold.value=-10
   limiter.knee.value=6
   limiter.ratio.value=10
   master.connect(limiter).connect(context.destination)
   for(const [name,bytes] of Object.entries(recordings)){
    void context.decodeAudioData(bytes.slice().buffer).then(buffer=>{
     decoded.set(name,buffer)
     if(name==='manor')syncAmbience()
    }).catch(()=>{/* Procedural cues remain available without MP3 decoding. */})
   }
  }
  if(context.state==='suspended')void context.resume().catch(()=>{})
 }catch{/* Web Audio may be unavailable in a restricted browser. */}
}
const durations={run:.26,stomp:.52,snarl:.92,creak:1.25,tick:.13,click:.065,step:.21,door:1,lift:1.7,stairs:.29,beast:1.84,caught:.75,heartbeat:.38,win:.86}
const tau=Math.PI*2
function createEffect(ctx:AudioContext,kind:GameSound){
 const duration=durations[kind]
 const buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*duration),ctx.sampleRate)
 const data=buffer.getChannelData(0)
 let low=0,mid=0,phase=0
 for(let i=0;i<data.length;i++){
  const t=i/ctx.sampleRate,x=t/duration,noise=Math.random()*2-1
  low+=.019*(noise-low);mid+=.14*(noise-mid)
  const pulse=(at:number,decay:number)=>t<at?0:Math.exp(-(t-at)*decay)
  let v=0
  switch(kind){
   case 'run':
    v=(.58*low+.15*Math.sin(tau*(103-110*t)*t))*pulse(0,26)+.2*mid*pulse(.048,25)+.055*noise*pulse(.08,42)
    break
   case 'stomp':
    v=(.95*low+.21*Math.sin(tau*(75-54*t)*t))*pulse(0,10)+.34*mid*pulse(.065,19)+.1*noise*pulse(.12,24)
    break
   case 'creak':
    phase+=tau*(240+115*Math.sin(4*x)+8*Math.sin(t*37))/ctx.sampleRate
    v=(.027*Math.sin(phase)+.014*Math.sin(phase*2.04)+.12*mid)*Math.sin(Math.PI*x)**2*(.6+.4*Math.sin(t*45))
    break
   case 'tick':
    v=(.06*Math.sin(tau*1220*t)+.16*mid)*pulse(0,56)
    break
   case 'step':case 'stairs':{
    const wood=kind==='stairs'
    v=(.37*low+.115*Math.sin(tau*(wood?109:76)*t))*pulse(0,26)+.12*mid*pulse(.054,23)
    if(wood)v+=.052*Math.sin(tau*327*t)*pulse(.04,14)
    break
   }
   case 'heartbeat':
    v=.133*Math.sin(tau*(67-t*53)*t)*(pulse(0,24)+.58*pulse(.14,29))
    break
   case 'door':
    v=(.47*mid+.12*noise)*(pulse(0,14)+.79*pulse(.084,22)+.54*pulse(.216,18)+.32*pulse(.38,16))+.24*Math.sin(tau*(89-61*t)*t)*pulse(0,10)+low*pulse(.09,4)
    break
   case 'lift':
    phase+=tau*(41+18*Math.sin(x*Math.PI))/ctx.sampleRate
    v=(.046*Math.sin(phase)+.45*low+.017*Math.sin(phase*3))*Math.sin(Math.PI*x)**.4+.25*mid*(pulse(0,28)+pulse(1.52,22))
    break
   case 'snarl':case 'beast':
    phase+=tau*(47+31*Math.sin(Math.PI*x)+6*Math.sin(29*t)+noise*6)/ctx.sampleRate
    v=(.12*Math.tanh(2.5*Math.sin(phase)+.7*Math.sin(phase*2.03))+.65*low+.2*mid)*Math.sin(Math.PI*x**.55)**1.4*(.79+.21*Math.sin(phase*.49))
    break
   case 'caught':
    v=(mid*.45+low)*pulse(0,6)+.18*Math.sin(tau*(166-99*t)*t)*pulse(0,7)
    break
   case 'win':
    v=(.8*low+.24*mid)*Math.sin(Math.PI*x)*(.64+.36*Math.cos(tau*x*2))
    break
   case 'click':v=.23*mid*pulse(0,63)+.08*Math.sin(tau*460*t)*pulse(0,73)
  }
  data[i]=v*Math.min(1,t*1000,(duration-t)*100)
 }
 return buffer
}
export function playSound(kind:GameSound,volume=1,pan=0,rate=1){
 if(!enabled||document.hidden)return
 unlockAudio()
 if(!context||!master||context.state==='closed')return
 let buffer=decoded.get(kind)??cache.get(kind)
 if(!buffer){
  buffer=createEffect(context,kind)
  cache.set(kind,buffer)
 }
 const source=context.createBufferSource(),level=context.createGain()
 source.buffer=buffer
 const varied=kind==='step'||kind==='run'||kind==='stairs'||kind==='stomp'||kind==='snarl'||kind==='creak'
 source.playbackRate.value=rate*(varied?.92+.16*Math.random():1)
 level.gain.value=volume*(kind==='door'?.68:kind==='step'?.54:1)
 source.connect(level)
 const stereo=pan&&context.createStereoPanner?context.createStereoPanner():null
 if(stereo){
  stereo.pan.value=Math.max(-1,Math.min(1,pan))
  level.connect(stereo).connect(master)
 }else level.connect(master)
 source.onended=()=>{source.disconnect();level.disconnect();stereo?.disconnect()}
 source.start()
}
document.addEventListener('pointerdown',unlockAudio,{once:true})
document.addEventListener('keydown',unlockAudio,{once:true})
