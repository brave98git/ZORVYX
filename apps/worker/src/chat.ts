type RequestChat=(code:string,token:string,data:Record<string,unknown>)=>Promise<Response>
// Only broadcast invalidations. Every history read rechecks current room membership.
// Other Worker instances discover the same sequence through normal game snapshots.
const rooms=new Map<string,Set<WebSocket>>()
export function notifyChat(code:string,seq:number){
  for(const peer of rooms.get(code)??[]){
    // A closing or isolated peer must never turn a committed send into an error.
    try{if(peer.readyState===1)peer.send(JSON.stringify({seq}))}catch{rooms.get(code)?.delete(peer)}
  }
}
export function attachChat(socket:WebSocket,request:RequestChat){
  let code='',token='',authenticating=false
  const timeout=setTimeout(()=>{if(!code)socket.close(1008,'Sign in required')},8000)
  function cleanup(){
    clearTimeout(timeout)
    const peers=rooms.get(code)
    peers?.delete(socket)
    if(!peers?.size)rooms.delete(code)
  }
  socket.addEventListener('close',cleanup)
  socket.addEventListener('error',cleanup)
  socket.addEventListener('message',async event=>{
    if(typeof event.data!=='string'||event.data.length>2048)return socket.close(1009,'Invalid message')
    try{
      if(!code&&authenticating)return socket.close(1008,'Wait for sign in')
      if(!code)authenticating=true
      const data=JSON.parse(event.data)
      const room=code||String(data.code??'')
      const key=token||String(data.token??'')
      if(!/^[A-Z0-9]{6}$/.test(room)||!key)return socket.close(1008,'Invalid session')
      const response=await request(room,key,data)
      if(socket.readyState!==1)return
      if(response.status===403)return socket.close(1008,'Session expired')
      if(!code&&response.ok){
        clearTimeout(timeout)
        code=room
        token=key
        const peers=rooms.get(code)??new Set<WebSocket>()
        rooms.set(code,peers)
        peers.add(socket)
      }
      const result=await response.json()
      socket.send(JSON.stringify({...result,nonce:data.nonce}))
    }catch{socket.close(1011,'Chat unavailable')}
  })
}
