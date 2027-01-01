type Peer={id:string;session:string;name:string;muted:boolean;signal?:{kind:'offer'|'answer';sdp:string;call:string}}
type Link={pc:RTCPeerConnection;audio:HTMLAudioElement;session:string;call:string;started:number;blocked:boolean}

export function voiceChat(root:HTMLElement,code:string,token:string,self:string){
 const bar=document.createElement('div')
 bar.className='voice-bar'
 bar.innerHTML=`<div><button class="join">Join voice</button><button class="mute" hidden>Mute</button><button class="hangup" hidden>Leave voice</button><button class="listen" hidden>Play audio</button></div>
 <small role="status">Mic off · Join to talk with everyone in voice.</small><div class="voice-members"></div>`
 root.querySelector('header')!.after(bar)
 const join=bar.querySelector<HTMLButtonElement>('.join')!,mute=bar.querySelector<HTMLButtonElement>('.mute')!
 const leave=bar.querySelector<HTMLButtonElement>('.hangup')!,listen=bar.querySelector<HTMLButtonElement>('.listen')!
 const status=bar.querySelector('small')!,members=bar.querySelector<HTMLElement>('.voice-members')!
 const quick=document.createElement('button')
 quick.className='voice-key'
 quick.hidden=true
 root.append(quick)
 let session='',stream:MediaStream|undefined,iceServers:RTCIceServer[]=[],timer=0,lastOk=0
 const links=new Map<string,Link>()
 const muted=()=>!stream?.getAudioTracks()[0]?.enabled
 async function request(kind:string,extra:Record<string,unknown>={}){
  const res=await fetch('/api/voice',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},
   body:JSON.stringify({code,session,kind,muted:muted(),...extra}),keepalive:kind==='leave',signal:AbortSignal.timeout(7000)})
  if(!res.ok)throw Error(String(res.status))
  return await res.json()
 }
 function drop(id:string){
  const link=links.get(id)
  if(!link)return
  links.delete(id)
  link.pc.close()
  link.audio.srcObject=null
  link.audio.remove()
 }
 function stop(message='Mic off · Join to talk with everyone in voice.'){
  if(session)void request('leave').catch(()=>{})
  session=''
  clearTimeout(timer)
  stream?.getTracks().forEach(t=>t.stop())
  stream=undefined
  for(const id of links.keys())drop(id)
  members.replaceChildren()
  join.hidden=join.disabled=false
  leave.hidden=mute.hidden=quick.hidden=listen.hidden=true
  status.textContent=message
 }
 function controls(){
  mute.textContent=muted()?'Unmute':'Mute'
  quick.textContent=muted()?'Mic off':'Mic on'
  quick.title=mute.textContent+' microphone (M)'
  quick.setAttribute('aria-label',quick.title)
 }
 function toggle(){
  if(!stream)return
  const track=stream.getAudioTracks()[0]
  track.enabled=!track.enabled
  controls()
  void request('mute').catch(()=>{})
 }
 mute.onclick=quick.onclick=toggle
 leave.onclick=()=>stop()
 function key(e:KeyboardEvent){
  if(stream&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.toLowerCase()==='m'&&!(e.target instanceof HTMLInputElement)){
   e.preventDefault();toggle()
  }
 }
 document.addEventListener('keydown',key,true)
 // Read receiver levels without creating another microphone stream.
 const meter=window.setInterval(()=>{
  if(!stream||bar.offsetParent===null)return
  for(const item of Array.from(members.querySelectorAll<HTMLElement>('span'))){
   const link=links.get(item.dataset.id!)
   if(link?.pc.connectionState!=='connected')continue
   const source=link.pc.getReceivers()[0]?.getSynchronizationSources?.()[0]
   item.classList.toggle('talking',(source?.audioLevel??0)>.015)
  }
 },180)
 const unload=()=>stop()
 window.addEventListener('pagehide',unload)
 async function play(link:Link){
  try{await link.audio.play();link.blocked=false}catch{link.blocked=true}
  listen.hidden=![...links.values()].some(l=>l.blocked)
 }
 listen.onclick=()=>links.forEach(l=>void play(l))
 async function negotiate(peer:Peer,active:string){
  const caller=self<peer.id,signal=peer.signal
  let link=links.get(peer.id)
  if(link&&(link.session!==peer.session||(!caller&&signal?.kind==='offer'&&signal.call!==link.call)||
    link.pc.connectionState==='failed'||(caller&&link.pc.connectionState!=='connected'&&Date.now()-link.started>18000))){
   drop(peer.id);link=undefined
  }
  if(link){
   if(caller&&signal?.kind==='answer'&&signal.call===link.call&&link.pc.signalingState==='have-local-offer'){
    await link.pc.setRemoteDescription({type:'answer',sdp:signal.sdp})
   }
   return
  }
  if(!caller&&signal?.kind!=='offer')return
  const pc=new RTCPeerConnection({iceServers})
  const audio=new Audio()
  const current={pc,audio,session:peer.session,call:caller?crypto.randomUUID():signal!.call,started:Date.now(),blocked:false}
  links.set(peer.id,current)
  pc.ontrack=e=>{
   if(e.track.kind!=='audio'||session!==active)return
   audio.srcObject=new MediaStream([e.track])
   void play(current)
  }
  pc.addTrack(stream!.getAudioTracks()[0],stream!)
  if(!caller)await pc.setRemoteDescription({type:'offer',sdp:signal!.sdp})
  await pc.setLocalDescription()
  // Batch ICE candidates into one description per participant pair.
  if(pc.iceGatheringState!=='complete')await new Promise<void>(resolve=>{
   const timeout=setTimeout(resolve,2400)
   pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete'){clearTimeout(timeout);resolve()}}
  })
  if(session!==active||links.get(peer.id)!==current)return
  await request(caller?'offer':'answer',{target:peer.id,destination:peer.session,call:current.call,sdp:pc.localDescription!.sdp})
 }
 async function sync(active:string){
  try{
   const {peers}:{peers:Peer[]}=await request('sync')
   if(session!==active)return
   lastOk=Date.now()
   for(const id of links.keys())if(!peers.some(p=>p.id===id))drop(id)
   const connected=peers.filter(p=>links.get(p.id)?.pc.connectionState==='connected').length
   status.textContent=peers.length?connected===peers.length?'Voice connected · '+(connected+1)+' players':'Connecting · '+connected+' of '+peers.length+' linked':'Voice joined · Waiting for others'
   members.replaceChildren(...peers.map(p=>{
    const item=document.createElement('span')
    item.dataset.id=p.id
    item.textContent=p.name+(p.muted?' · muted':links.get(p.id)?.pc.connectionState==='connected'?'':' · linking')
    return item
   }))
   await Promise.all(peers.map(p=>negotiate(p,active).catch(()=>{if(session===active)drop(p.id)})))
  }catch(error){
   if(session!==active)return
   if(String(error).includes('400')||String(error).includes('403')||Date.now()-lastOk>15000)return stop('Voice disconnected. Join again.')
   status.textContent='Reconnecting voice…'
  }
  if(session===active)timer=window.setTimeout(()=>void sync(active),1200)
 }
 join.onclick=async()=>{
  if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)return stop('Voice needs a supported browser and HTTPS.')
  const active=session=crypto.randomUUID()
  join.disabled=true
  leave.hidden=false
  status.textContent='Allow microphone access to join.'
  try{
   const mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false})
   if(session!==active){mic.getTracks().forEach(t=>t.stop());return}
   stream=mic
   mic.getAudioTracks()[0].onended=()=>{if(session===active)stop('Microphone disconnected.')}
   const config=await request('join')
   if(session!==active)return
   iceServers=config.iceServers
   lastOk=Date.now()
   join.hidden=true
   mute.hidden=quick.hidden=false
   controls()
   void sync(active)
  }catch(error){
   if(session===active)stop(stream?'Could not join voice. Try again.':error instanceof DOMException&&error.name==='NotAllowedError'?'Allow microphone access in your browser to join.':'Check your microphone and try again.')
  }
 }
 return ()=>{clearInterval(meter);window.removeEventListener('pagehide',unload);document.removeEventListener('keydown',key,true);stop()}
}
