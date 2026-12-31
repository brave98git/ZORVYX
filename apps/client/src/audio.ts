export type GameSound='click'|'step'|'stairs'|'win'|'door'|'lift'|'beast'|'caught'|'heartbeat'
let context:AudioContext|undefined, master:GainNode|undefined
let enabled=localStorage.getItem('zorvyx-sound')!=='off'
const cache=new Map<GameSound,AudioBuffer>()
export const soundEnabled=()=>enabled
export function setSoundEnabled(v:boolean){
 enabled=v
 localStorage.setItem('zorvyx-sound',v?'on':'off')
 if(master&&context)master.gain.setTargetAtTime(v?1:0,context.currentTime,.01)
 if(v)playSound('click')
}
function unlockAudio(){
 try{
  if(!context){
   context=new AudioContext()
   master=context.createGain()
   master.gain.value=enabled?1:0
   master.connect(context.destination)
  }
  if(context.state==='suspended')void context.resume().catch(()=>{})
 }catch{/* Web Audio may be unavailable in a restricted browser. */}
}
const durations={click:.065,step:.21,door:1,lift:1.7,stairs:.29,beast:1.84,caught:.75,heartbeat:.38,win:.86}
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
   case 'beast':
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
export function playSound(kind:GameSound){
 if(!enabled)return
 unlockAudio()
 if(!context||!master)return
 if(!cache.has(kind))cache.set(kind,createEffect(context,kind))
 const source=context.createBufferSource()
 source.buffer=cache.get(kind)!
 if(kind==='step'||kind==='stairs')source.playbackRate.value=.92+.16*Math.random()
 source.connect(master)
 source.onended=()=>source.disconnect()
 source.start()
}
document.addEventListener('pointerdown',unlockAudio,{once:true})
document.addEventListener('keydown',unlockAudio,{once:true})

