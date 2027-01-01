import {voiceChat} from './voice'
import type {ChatLine} from '../../../packages/game/src/index'
import css from './chat.css'

const style=document.createElement('style')
style.textContent=css
document.head.append(style)

export function roomChat(code:string,token:string,self:string,stopMoving:()=>void){
 const root=document.createElement('aside')
 root.className='room-chat'
 root.innerHTML=`<button class="chat-toggle" aria-expanded="false" aria-controls="chat-panel">
 <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 4h16v13H10l-6 4zM8 9h8m-8 4h5"/></svg>Chat <b hidden></b></button>
 <section hidden id="chat-panel" aria-label="Room chat">
 <header><strong>Room chat</strong><span></span><button aria-label="Close chat">×</button></header>
 <div class="chat-log" role="log" aria-live="polite"></div>
 <div class="chat-quick"><button>Follow me</button><button>Beast nearby!</button><button>Good game</button></div>
 <form><input aria-label="Message everyone" maxlength="200" autocomplete="off" placeholder="Message everyone…" required><button>Send</button></form>
 <small role="status">Everyone in the room can read this.</small></section>`
 document.body.append(root)
 const toggle=root.querySelector('button')!,panel=root.querySelector('section')!
 const count=root.querySelector('b')!,status=root.querySelector('header span')!,hint=root.querySelector('small')!
 const log=root.querySelector<HTMLElement>('.chat-log')!,input=root.querySelector('input')!
 let socket:WebSocket|undefined,live=false,closed=false,unread=0,seq=0,wanted=0,reading=false
 let retry=0,delay=1000,handshake=0,readTimer=0
 const destroyVoice=voiceChat(root,code,token,self)
 const pending=new Map<string,{timer:number;text:string}>()
 function show(open:boolean){
  panel.hidden=!open
  toggle.setAttribute('aria-expanded',String(open))
  if(open){
   stopMoving()
   unread=0
   count.hidden=true
   if(!matchMedia('(pointer: coarse)').matches)input.focus()
   log.scrollTop=log.scrollHeight
  }else input.blur()
 }
 toggle.onclick=()=>show(panel.hidden)
 panel.querySelector('button')!.onclick=()=>show(false)
 function key(e:KeyboardEvent){
  if(e.isComposing)return
  if(!panel.hidden&&e.key==='Escape'){show(false);e.stopImmediatePropagation();return}
  if(panel.hidden&&e.key.toLowerCase()==='t'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat){
   e.preventDefault();e.stopImmediatePropagation();show(true)
  }
 }
 document.addEventListener('keydown',key,true)
 root.onkeydown=root.onkeyup=e=>e.stopPropagation()
 function receive(data:{lines?:ChatLine[];error?:string;nonce?:string}){
  if(closed)return
  const job=data.nonce&&pending.get(data.nonce)
  if(job&&data.nonce){
   clearTimeout(job.timer)
   pending.delete(data.nonce)
   hint.textContent=data.error||'Everyone in the room can read this.'
   if(data.error&&!input.value)input.value=job.text
  }
  const follow=log.scrollHeight-log.clientHeight-log.scrollTop<32
  for(const line of data.lines??[]){
   if(line.seq<=seq)continue
   seq=line.seq
   const row=document.createElement('p'),name=document.createElement('strong')
   name.textContent=line.sender===self?'You':line.name
   row.append(name,document.createTextNode(line.text))
   log.append(row)
   if(log.childElementCount>40)log.firstElementChild?.remove()
   if(panel.hidden&&line.sender!==self){count.hidden=false;count.textContent=String(++unread)}
   if(follow||line.sender===self)log.scrollTop=log.scrollHeight
  }
 }
 async function http(text?:string,nonce?:string){
  try{
   const response=await fetch('/api/chat',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},
    body:JSON.stringify({code,text,nonce}),signal:AbortSignal.timeout(6000)})
   receive({...await response.json(),nonce})
  }catch{if(nonce)receive({nonce,error:'Could not send. Try again.'})}
 }
 async function sync(latest:number){
  wanted=Math.max(wanted,latest)
  if(closed||reading||seq>=wanted)return
  reading=true
  if(live&&socket?.readyState===WebSocket.OPEN){
   socket.send('{}')
   readTimer=window.setTimeout(async()=>{
    if(!closed&&seq<wanted)await http()
    reading=false
   },2000)
  }else{
   await http()
   reading=false
  }
 }
 function connect(){
  if(closed)return
  status.textContent='Room sync'
  try{
   const url=new URL('/api/chat/socket',location.href)
   url.protocol=location.protocol==='https:'?'wss:':'ws:'
   const ws=socket=new WebSocket(url)
   handshake=window.setTimeout(()=>ws.close(),5000)
   ws.onopen=()=>ws.send(JSON.stringify({code,token}))
   ws.onmessage=e=>{
    if(closed||ws!==socket)return
    const data=JSON.parse(e.data)
    if(data.lines){
     if(!data.nonce){clearTimeout(readTimer);reading=false}
     clearTimeout(handshake)
     live=true;delay=1000;status.textContent='Live'
    }
    if(data.seq)void sync(data.seq)
    else receive(data)
   }
   ws.onclose=()=>{
    clearTimeout(handshake)
    live=false
    status.textContent='Room sync'
    if(!closed){retry=window.setTimeout(connect,delay);delay=Math.min(60000,delay*2)}
   }
  }catch{status.textContent='Room sync'}
 }
 function send(value:string){
  const text=value.trim()
  if(!text||pending.size>=4)return
  const nonce=crypto.randomUUID()
  const useSocket=live&&socket?.readyState===WebSocket.OPEN
  const fallback=()=>void http(text,nonce)
  pending.set(nonce,{text,timer:useSocket?window.setTimeout(fallback,2500):0})
  if(useSocket)socket!.send(JSON.stringify({text,nonce}))
  else fallback()
  if(input.value===value)input.value=''
  input.focus()
 }
 root.querySelector('form')!.onsubmit=e=>{e.preventDefault();send(input.value)}
 root.querySelectorAll<HTMLButtonElement>('.chat-quick button').forEach(b=>b.onclick=()=>send(b.textContent!))
 connect()
 return {code,self,sync,place(){
  const header=document.querySelector('.lobby-shell .site-header')
  if(header)header.insertBefore(toggle,header.lastElementChild)
  else if(toggle.parentElement!==root)root.prepend(toggle)
 },destroy(){
  closed=true
  destroyVoice()
  document.removeEventListener('keydown',key,true)
  clearTimeout(retry);clearTimeout(handshake);clearTimeout(readTimer)
  pending.forEach(job=>clearTimeout(job.timer))
  socket?.close();toggle.remove();root.remove()
 }}
}
