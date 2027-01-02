import {createRoot} from 'react-dom/client'
import {useEffect,useRef,useState} from 'react'
import {MotionConfig,motion,useReducedMotion} from 'framer-motion'
import {Viewer,previews,download,type LightPreset,type ModelInfo} from './viewer'
import {catalog,heroes,heights,roles,items} from './catalog'
import {OUTFITS} from '../../../packages/game/src/index'
import {plans,names,lifts,doors} from '../../../packages/game/src/manor'
import art from '../assets/krothar.webp'
import portraits from '../assets/roster.webp'
import display from '@fontsource-variable/cinzel/files/cinzel-latin-wght-normal.woff2'
import body from '@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2'
import mono from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2'
import css from './showcase.css'
const fonts=[display,body,mono].map((url,i)=>'@font-face{font-family:'+['Cinzel','Jakarta','JetBrains'][i]+';font-weight:100 900;font-display:swap;src:url('+url+')}').join('')
const ease=[.22,1,.36,1] as const
const reveal=(i:number)=>({initial:{opacity:0,y:18},whileInView:{opacity:1,y:0},viewport:{once:true},transition:{duration:.62,delay:i*.06,ease}})
function Icon({name='cube'}:{name?:string}){
 const paths:Record<string,string>={cube:'M12 2 2 7v10l10 5 10-5V7L12 2Zm0 10L2 7m10 5 10-5M12 12v10',play:'M6 3v18l15-9z',next:'M3 12h18m-7-7 7 7-7 7',down:'M12 3v18m-6-6 6 6 6-6',spin:'M3 12a9 9 0 1 1 3 7M3 5v7h7',save:'M12 2v13m-5-5 5 5 5-5M3 15v6h18v-6',close:'M5 5l14 14M19 5 5 19',menu:'M2 6h20M2 12h20M2 18h20'}
 return <svg width="19" height="19" viewBox="0 0 24 24" fill={name==='play'?'currentColor':'none'} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d={paths[name]}/></svg>
}
function Logo(){return <a className="sigil" href="#top"><img src="/zorvyx.svg" alt="ZORVYX"/></a>}
export const lobbyTheme=fonts
export const monsterPortrait={backgroundImage:'url('+art+')',backgroundSize:'340% auto',backgroundPosition:'74% 13%'}
export const portrait=(i:number)=>({backgroundImage:'url(/assets/portraits/'+heroes[i].toLowerCase()+'.jpg)',backgroundSize:'cover',backgroundPosition:'50% 10%',backgroundRepeat:'no-repeat'})
type Props={chart:(f:number)=>string,enter:(mode:'create'|'join')=>void,enterWorld?:(mode:'create'|'join',codeOverride?:string)=>void,playerName:string,light:string,setLight:(v:'day'|'night')=>void}
function Manor({chart}:Pick<Props,'chart'>){
 const [map,setMap]=useState<'manor'|'city'>('manor')
 const [f,floor]=useState(0),[note,select]=useState('Select a marker to see the route.')
 const spots=[...lifts.map(p=>({...p,color:'#38bdf8',desc:'Lift · Stand on the blue platform. E goes up and Q goes down.'})),...doors.filter(d=>d.floor===f).map(p=>({...p,color:'#ff6a1a',desc:'Barricade · Walk up and press F to smash the wooden door.'}))]
 plans[f]?.forEach((row,j)=>[...row].forEach((c,i)=>{if('^+'.includes(c))spots.push({x:i*7+3.5,z:j*7+5.7,color:'#d4b55c',desc:names[c]+' · Walk '+(f===(c==='^'?0:1)?'north to climb.':'south to go down.')})}))
 return <section id="manor"><h2>Explore the maps</h2><div className="map-selector" role="group" aria-label="Game maps"><button aria-pressed={map==='manor'} onClick={()=>setMap('manor')}>01 Grand Oakwood Manor <span>Playable</span></button><button aria-pressed={map==='city'} onClick={()=>setMap('city')}>02 City District <span>Playable</span></button></div>{map==='city'?<div className="city-demo"><div className="city-plan" dangerouslySetInnerHTML={{__html:chart(0).replaceAll('Oakwood floor plan','City District route map')}}/><div className="city-detail"><span>Playable multiplayer map</span><h3>City District</h3><p>Explore station streets, a market level and connected rooftops. The city uses the same chase controls and room chat as the manor.</p><p>Create a room and choose City District to play.</p></div></div>:<>
 <div className="switches">{['Floor 1','Floor 2','Floor 3',...(__DEVELOPER__?['3D Cutaway']:[])].map((v,i)=><button key={v} aria-pressed={f===i} onClick={()=>{floor(i);select('Select a marker to see the route.')}}>{v}</button>)}</div>
 <div className="maprow"><div className="blueprint">{__DEVELOPER__&&f===3?<Viewer id={-1}/>:<><div dangerouslySetInnerHTML={{__html:chart(f)}}/>{spots.map((p,i)=><button key={i} title={p.desc} aria-label={p.desc} className="hotspot" style={{left:p.x/63*100+'%',top:p.z/42*100+'%',color:p.color}} onClick={()=>select(p.desc)}/>)}</>}</div>
 <div><h3>{['Ground floor','Upper suites','Attic & observatory','All three floors'][f]}</h3><p>{__DEVELOPER__&&f===3?'Drag to orbit the estate. Scroll to zoom.':note}</p>{['Lift','Breakable door','Stairs','Garden & terrace','Secret passage'].map((v,i)=><div className="legend" key={v}><i style={{background:['#38bdf8','#ff6a1a','#d4b55c','#43856d','#9463a1'][i]}}/>{v}</div>)}</div></div></>}</section>
}
function Showcase({chart,enter,enterWorld,playerName,light,setLight}:Props){
 const reduce=useReducedMotion()
 const [selectedMap,setSelectedMap]=useState<'manor'|'city'|'open-world'>('open-world')
 const [publicWorlds,setPublicWorlds]=useState<{code:string;name:string;players:number;structures:number}[]>([])
 const [filter,setFilter]=useState(0),[selected,pick]=useState(0),[looks,setLooks]=useState(()=>heroes.map(()=>[0,0,0,0,0])),[modal,open]=useState(''),[id,change]=useState(0),[turn,spin]=useState(!reduce),[wire,mesh]=useState(false),[live,toggle]=useState(false),[images,ready]=useState<string[]>([]),[navigation,menu]=useState(false)
 const dialog=useRef<HTMLDialogElement>(null),arm=useRef<HTMLElement>(null),rosterRail=useRef<HTMLDivElement>(null)
 useEffect(()=>{if(!__DEVELOPER__)return;const io=new IntersectionObserver(([e])=>{if(e.isIntersecting){io.disconnect();try{ready(previews())}catch{}}},{rootMargin:'350px'});io.observe(arm.current!);return ()=>io.disconnect()},[])
 useEffect(()=>{if(modal)dialog.current?.showModal();else dialog.current?.close()},[modal])
 useEffect(()=>{if(modal==='play'&&selectedMap==='open-world'){fetch('/api/world/list').then(r=>r.json()).then(d=>setPublicWorlds(Array.isArray(d.worlds)?d.worlds:[])).catch(()=>{})}},[modal,selectedMap])
 useEffect(()=>{
  const rail=rosterRail.current
  if(!rail)return
  const first=rail.querySelector<HTMLElement>('.tile[data-copy="0"]')
  const second=rail.querySelector<HTMLElement>('.tile[data-copy="1"]')
  if(!first||!second)return
  const cycle=second.offsetLeft-first.offsetLeft
  const cards=Array.from(rail.querySelectorAll<HTMLElement>('.tile'))
  const cardCenter=(card:HTMLElement)=>card.offsetLeft-first.offsetLeft+card.clientWidth/2-rail.clientWidth/2
  const nearest=()=>cards.reduce((best,card)=>Math.abs(cardCenter(card)-rail.scrollLeft)<Math.abs(cardCenter(best)-rail.scrollLeft)?card:best)
  let focused=-1
  const markCenter=()=>{const centered=nearest();for(const card of cards){if(card===centered)card.dataset.centered='true';else delete card.dataset.centered}const index=Number(centered.dataset.hero);if(index!==focused){focused=index;pick(index)}}
  rail.scrollLeft=cardCenter(second)
  markCenter()
  let target=rail.scrollLeft,frame=0
  const clamp=(left:number)=>Math.max(0,Math.min(left,rail.scrollWidth-rail.clientWidth))
  const wrap=()=>{
   if(rail.scrollLeft<cycle*.5){rail.scrollLeft+=cycle;target+=cycle;if(drag)drag.startLeft+=cycle}
   else if(rail.scrollLeft>cycle*1.5){rail.scrollLeft-=cycle;target-=cycle;if(drag)drag.startLeft-=cycle}
   markCenter()
  }
  const animate=()=>{
   const remaining=target-rail.scrollLeft
   if(Math.abs(remaining)<1.5){rail.scrollLeft=target;wrap();frame=0;return}
   rail.scrollLeft+=remaining*(reduce?.32:.18)
   wrap()
   frame=requestAnimationFrame(animate)
  }
  const moveTo=(left:number)=>{
   target=clamp(left)
   rail.style.scrollSnapType='none'
   if(!frame)frame=requestAnimationFrame(animate)
  }
  const settle=()=>moveTo(cardCenter(cards.reduce((best,card)=>Math.abs(cardCenter(card)-target)<Math.abs(cardCenter(best)-target)?card:best)))
  const step=(event:Event)=>{const direction=Math.sign((event as CustomEvent<number>).detail);moveTo(cardCenter(cards.reduce((best,card)=>Math.abs(cardCenter(card)-(target+direction*first.clientWidth))<Math.abs(cardCenter(best)-(target+direction*first.clientWidth))?card:best)))}
  let wheelTimer=0
  const wheel=(event:WheelEvent)=>{
   if(event.ctrlKey||event.metaKey)return
   const raw=Math.abs(event.deltaX)>Math.abs(event.deltaY)?event.deltaX:event.deltaY
   if(!raw)return
   event.preventDefault()
   const amount=event.deltaMode===1?raw*32:event.deltaMode===2?raw*rail.clientWidth:raw
   moveTo(target+Math.sign(amount)*(Math.abs(amount)>=80?Math.max(first.clientWidth*.65,Math.abs(amount)*1.3):Math.abs(amount)*1.3))
   window.clearTimeout(wheelTimer)
   wheelTimer=window.setTimeout(settle,160)
  }
  let drag: {id:number,startX:number,startLeft:number,moved:boolean}|null=null
  const pointerDown=(event:PointerEvent)=>{
   if(event.button!==2)return
   event.preventDefault()
   window.clearTimeout(wheelTimer)
   target=rail.scrollLeft
   drag={id:event.pointerId,startX:event.clientX,startLeft:rail.scrollLeft,moved:false}
   rail.classList.add('dragging')
   rail.style.scrollSnapType='none'
   rail.setPointerCapture(event.pointerId)
  }
  const pointerMove=(event:PointerEvent)=>{
   if(!drag||event.pointerId!==drag.id)return
   const distance=event.clientX-drag.startX
   if(Math.abs(distance)>3)drag.moved=true
   moveTo(drag.startLeft-distance*.85)
  }
  const pointerEnd=(event:PointerEvent)=>{
   if(!drag||event.pointerId!==drag.id)return
   const moved=drag.moved
   drag=null
   if(rail.hasPointerCapture(event.pointerId))rail.releasePointerCapture(event.pointerId)
   rail.classList.remove('dragging')
   if(moved)settle()
   if(!moved&& !frame)rail.style.scrollSnapType=''
  }
  const contextMenu=(event:MouseEvent)=>event.preventDefault()
  const centerClick=(event:MouseEvent)=>{const card=(event.target as HTMLElement).closest<HTMLElement>('.tile');if(card)moveTo(cardCenter(card))}
  const nativeScroll=()=>{if(!frame&&!drag)wrap()}
  rail.addEventListener('scroll',nativeScroll,{passive:true})
  rail.addEventListener('roster-step',step)
  rail.addEventListener('wheel',wheel,{passive:false})
  rail.addEventListener('click',centerClick)
  rail.addEventListener('pointerdown',pointerDown)
  rail.addEventListener('pointermove',pointerMove)
  rail.addEventListener('pointerup',pointerEnd)
  rail.addEventListener('pointercancel',pointerEnd)
  rail.addEventListener('contextmenu',contextMenu)
  return ()=>{cancelAnimationFrame(frame);window.clearTimeout(wheelTimer);rail.style.scrollSnapType='';rail.removeEventListener('scroll',nativeScroll);rail.removeEventListener('roster-step',step);rail.removeEventListener('wheel',wheel);rail.removeEventListener('click',centerClick);rail.removeEventListener('pointerdown',pointerDown);rail.removeEventListener('pointermove',pointerMove);rail.removeEventListener('pointerup',pointerEnd);rail.removeEventListener('pointercancel',pointerEnd);rail.removeEventListener('contextmenu',contextMenu)}
 },[filter])
 const inspect=(i:number)=>{change(i);open('viewer')}
 const [running,setRunning]=useState(0)
 const [grid,setGrid]=useState(true)
 const [skeleton,setSkeleton]=useState(false)
 const [speed,setSpeed]=useState(1)
 const [lightPreset,setLightPreset]=useState<LightPreset>('studio')
 const [resetKey,setResetKey]=useState(0)
 const [info,setInfo]=useState<ModelInfo|null>(null)
 const hasAttack=Boolean(info?.clips.some(c=>c.toLowerCase().includes('attack')))
 useEffect(()=>{if(running===-1&&!hasAttack)setRunning(0)},[hasAttack,running])
 const studioControls=(isChar:boolean)=>!__DEVELOPER__?null:<div className="tool-groups">
  {isChar&&<div className="tool-block">
   <span className="tool-label">ANIMATION</span>
   <div className={'switches '+(hasAttack?'seg4':'seg3')}>
    <button aria-pressed={running===0} onClick={()=>setRunning(0)}>Idle</button>
    <button aria-pressed={running===1.6} onClick={()=>setRunning(1.6)}>Walk</button>
    <button aria-pressed={running===3.8} onClick={()=>setRunning(3.8)}>Run</button>
    {hasAttack&&<button aria-pressed={running===-1} onClick={()=>setRunning(-1)}>Attack</button>}
   </div>
   <label className="slider-row"><span>Speed</span><input type="range" min="0.25" max="2" step="0.05" value={speed} onChange={e=>setSpeed(+e.target.value)}/><b>{speed.toFixed(2)}×</b></label>
   {info&&<div className={'rig-badge '+(info.rigged?'ready':'static')}>{info.rigged?`Skeletal rig · ${info.clips.length} clips`:'Static mesh · needs rigging for walk/run'}</div>}
  </div>}
  <div className="tool-block">
   <span className="tool-label">DISPLAY</span>
   <div className="switches grid2">
    <button aria-pressed={turn} onClick={()=>spin(!turn)}><Icon name="spin"/>Turntable</button>
    <button aria-pressed={wire} onClick={()=>mesh(!wire)}><Icon/>Wireframe</button>
    <button aria-pressed={grid} onClick={()=>setGrid(!grid)}>Floor Grid</button>
    <button onClick={()=>setResetKey(k=>k+1)}>Reset View</button>
   </div>
   {info?.rigged&&<button className="outline sm-btn" aria-pressed={skeleton} onClick={()=>setSkeleton(!skeleton)}>{skeleton?'Hide Skeleton':'Show Skeleton'}</button>}
  </div>
  <div className="tool-block">
   <span className="tool-label">LIGHTING</span>
   <div className="switches grid2">
    {(['studio','rim','day','night'] as LightPreset[]).map(p=><button key={p} aria-pressed={lightPreset===p} onClick={()=>setLightPreset(p)}>{p[0].toUpperCase()+p.slice(1)}</button>)}
   </div>
  </div>
  {info&&<div className="tool-block stats-grid">
   <div><span>HEIGHT</span><b>{info.height.toFixed(2)}m</b></div>
   <div><span>WIDTH</span><b>{info.width.toFixed(2)}m</b></div>
   <div><span>DEPTH</span><b>{info.depth.toFixed(2)}m</b></div>
   <div><span>TRIS</span><b>{info.tris.toLocaleString()}</b></div>
  </div>}
 </div>
 const dims=<div className="dimensions">{['3.85','2.90','4.20'].map((n,i)=><div key={n}><span>{['HEIGHT','WIDTH','LENGTH'][i]}</span>{n}<em>m</em></div>)}</div>
 const save=(i:number)=>!__DEVELOPER__?null:<button className="outline export-btn" onClick={()=>download(i,looks[i-1])}><Icon name="save"/>Export .GLB</button>
 return <MotionConfig reducedMotion="user"><div id="top" className="zx" onPointerMove={e=>{const el=(e.target as HTMLElement).closest<HTMLElement>('.tile');if(el){const r=el.getBoundingClientRect();el.style.setProperty('--x',e.clientX-r.x+'px');el.style.setProperty('--y',e.clientY-r.y+'px')}}}>
 <style>{fonts+__utilities+css}</style>
 <header><div className="bar flex items-center justify-between"><Logo/><span className="edition">{__DEVELOPER__?"Developer":"Beta"}</span><nav className={navigation?'expanded':''}>{(__DEVELOPER__?[['Roster','roster'],['Krothar','krothar'],['Maps','manor'],['Armory','armory']]:[['Survivors','roster'],['How to play','krothar'],['Maps','manor']]).map(([n,id])=><a key={n} onClick={()=>menu(false)} href={'#'+id}>{n}</a>)}</nav>{__DEVELOPER__?<button className="launch" onClick={()=>inspect(0)}><Icon/>3D Studio</button>:<button className="launch" onClick={()=>open("play")}>Choose a map</button>}<button className="mobile" aria-label="Menu" onClick={()=>menu(!navigation)}><Icon name="menu"/></button></div></header>
 <div className="cover" style={{backgroundImage:'url('+art+')'}}>
 {!reduce&&Array.from({length:32},(_,i)=><i className="ember" key={i} style={{left:(i*37%100)+'%',animationDelay:-i*.63+'s',animationDuration:(6+i%7)+'s'}}/>)}
 {__DEVELOPER__&&live&&<div className="live"><Viewer id={0} rotate={turn}/></div>}
 <motion.div initial="off" animate="on" variants={{on:{transition:{staggerChildren:.1}}}} className="title">
 {[<h1>Krothar</h1>,<p>Escape the beast in Grand Oakwood Manor, City District, or build stealth empires against AI Krothar in Aether Reach Open World.</p>,<div className="flex flex-wrap gap-3"><button className="launch ow-cta" onClick={()=>{setSelectedMap('open-world');open('play')}}><Icon name="play"/>Open World · Aether Reach</button><button className="outline" onClick={()=>{setSelectedMap('manor');open('play')}}>Classic Hunt</button><a href="#manor" className="outline">Explore maps</a></div>].map((child,i)=><motion.div key={i} variants={{off:{y:reduce?0:12,opacity:0},on:{y:0,opacity:1,transition:{duration:.68,ease}}}}>{child}</motion.div>)}
 </motion.div>
 <div className="base"><a href="#manor"><Icon name="down"/>Explore both maps</a>{__DEVELOPER__&&<button className="orbit" onClick={()=>toggle(!live)}><Icon name="spin"/>{live?'SHOW ART':'VIEW IN 3D'}</button>}</div>
 </div>
 <section id="roster"><div className="roster-heading"><div><h2>Survivors</h2><p>Scroll to bring a survivor into focus. You can also right-click and drag.</p></div><div className="roster-tools"><div className="switches">{['All','Male','Female'].map((v,i)=><button key={v} aria-pressed={i===filter} onClick={()=>setFilter(i)}>{v}</button>)}</div><div className="roster-arrows"><button aria-label="Scroll survivors left" onClick={()=>rosterRail.current?.dispatchEvent(new CustomEvent('roster-step',{detail:-1}))}>&larr;</button><button aria-label="Scroll survivors right" onClick={()=>rosterRail.current?.dispatchEvent(new CustomEvent('roster-step',{detail:1}))}>&rarr;</button></div></div></div>
 <div className="roster-carousel"><div className="roster-rail" ref={rosterRail}>{[0,1,2].flatMap(copy=>heroes.map((v,i)=>filter&&filter!==(i<4?1:2)?null:<motion.button {...reveal(i%4)} className="tile" data-copy={copy} data-hero={i} aria-pressed={selected===i} key={copy+'-'+v} onClick={()=>pick(i)}><div className="portrait" style={portrait(i)}/><div className="label"><strong>{v}</strong><span>{roles[i]} · {heights[i]} cm</span></div></motion.button>))}</div></div><div className="roster-selection"><span>{heroes[selected]} selected</span><button className="launch" onClick={()=>open('play')}>Play as {heroes[selected]}</button></div></section>
 {__DEVELOPER__?<section id="krothar" className="boss"><div className="viewport"><Viewer id={0} rotate={turn} wire={wire} grid={grid} skeleton={skeleton} running={running} speed={speed} lightPreset={lightPreset} resetKey={resetKey} onInfo={setInfo}/><div className="stage-hint">Drag to orbit · Scroll to zoom</div></div><div className="boss-tools"><h2>Krothar</h2><p>Bone horns, interlocking armour and a trail of molten cracks.</p>{dims}{studioControls(true)}{save(0)}</div></section>:
 <section id="krothar" className="rules">
  <div><h2>How to play</h2><button className="launch" onClick={()=>open('play')}>Create or join a room</button></div>
  <div><h3>Survivors</h3><p>Use your eight-second head start to get away. Take the stairs, ride a lift or slip through a secret passage. Stay free for two minutes to win.</p>
  <h3>Krothar</h3><p>Follow the survivors across three floors. Smash doors and get close to catch everyone before time runs out.</p></div>
 </section>}
 <Manor chart={chart}/>
 {__DEVELOPER__&&<section id="armory" ref={arm}><h2>Armory</h2><div className="arsenal grid grid-cols-2 lg:grid-cols-4 gap-4">{items.map((v,i)=><motion.button {...reveal(i%4)} className="tile" key={v} onClick={()=>inspect(i+9)}>{images[i]&&<img src={images[i]} alt=""/>}<div className="label"><strong>{v}</strong><Icon/></div></motion.button>)}</div></section>}
 <footer className="flex items-center justify-between gap-4 flex-wrap"><Logo/><span>GRAND OAKWOOD MANOR</span>{__DEVELOPER__?<a href="/">Player beta</a>:<a href="#top">Back to top</a>}</footer>
 <dialog className={modal||'closed'} ref={dialog} onCancel={()=>open('')} onClick={e=>{if(e.target===dialog.current)open('')}}>{__DEVELOPER__&&modal==='viewer'?<div className="studio-layout">
 <div className="studio-stage">
  <Viewer id={id} look={looks[id-1]} rotate={turn} wire={wire} grid={grid} skeleton={skeleton} running={running} speed={speed} lightPreset={lightPreset} resetKey={resetKey} onInfo={setInfo}/>
  <div className="stage-badge"><b>{catalog[id]}</b>{id>0&&id<=8&&<span>{roles[id-1]} · {heights[id-1]} cm</span>}{id===0&&<span>Apex Behemoth · 385 cm</span>}</div>
  <div className="stage-hint">Drag to orbit · Scroll to zoom</div>
 </div>
 <aside className="studio-panel">
  <div className="panel-top"><small>3D STUDIO</small><button className="dismiss-inline" aria-label="Close" onClick={()=>open('')}><Icon name="close"/></button></div>
  <select aria-label="Choose a model" value={id} onChange={e=>change(+e.target.value)}>{catalog.map((v,i)=><option key={v} value={i}>{v}</option>)}</select>
  {studioControls(id<=8)}
  <div className="panel-footer">{save(id)}</div>
 </aside>
 </div>:<div className="inner"><button className="dismiss" aria-label="Close" onClick={()=>open('')}><Icon name="close"/></button>
 {modal==='play'?<><div className="casting">
  <div key={selected} className="casting-art" style={portrait(selected)}/>
  <div><strong>{heroes[selected]}</strong><span>{roles[selected]}</span></div>
 </div>
 <div className="entry-form">
 <h3>{selectedMap==='open-world'?'Aether Reach · Open World':'Enter the hunt'}</h3><p>{selectedMap==='open-world'?'Creative multiplayer (1–16 players). Build empires & cloak camps — AI Krothar hunts automatically.':'5 to 12 players, including any bots you add.'}</p>
 <div className="casting-options">{heroes.map((hero,i)=><button key={hero} aria-label={hero} title={hero} aria-pressed={selected===i} style={{...portrait(i),backgroundSize:"210% auto",backgroundPosition:"50% 5%"}} onClick={()=>pick(i)}/>)}</div>
 <div className="room-map-choice"><strong>Choose your mode</strong><select id="map-choice" aria-label="Map" value={selectedMap} onChange={e=>setSelectedMap(e.target.value as 'manor'|'city'|'open-world')}><option value="open-world">Aether Reach (Open World · AI Krothar)</option><option value="manor">Grand Oakwood Manor</option><option value="city">City District</option></select><div className="room-map-options ow-map-grid3"><button className="ow-mode-card" aria-pressed={selectedMap==='open-world'} onClick={()=>setSelectedMap('open-world')}>Aether Reach<small>Creative open world · empires &amp; AI Krothar</small></button><button aria-pressed={selectedMap==='manor'} onClick={()=>setSelectedMap('manor')}>Grand Oakwood Manor<small>Classic 3-floor chase · lifts &amp; passages</small></button><button aria-pressed={selectedMap==='city'} onClick={()=>setSelectedMap('city')}>City District<small>Streets · market level · rooftops</small></button></div><a href="#manor" onClick={()=>open('')}>See map details</a></div>
 <label>Your name<input id="player-name" placeholder="Enter your name" maxLength={20} defaultValue={playerName}/></label>
 <label>Hero<select id="outfit" value={OUTFITS[selected]} onChange={e=>pick(e.target.selectedIndex)}>{heroes.map((v,i)=><option key={v} value={OUTFITS[i]}>{v}</option>)}</select></label>
 <input type="hidden" id="look" value={JSON.stringify(looks[selected])}/>
 {selectedMap==='open-world'?<>
  <div className="ow-entry-row">
   <label>World name<input id="world-name" placeholder="Aether Reach" maxLength={28} defaultValue="Aether Reach"/></label>
   <label>Empire color<select id="empire-color" defaultValue="cyan"><option value="cyan">Aether Cyan</option><option value="amber">Solar Amber</option><option value="emerald">Bio Emerald</option><option value="violet">Rift Violet</option><option value="crimson">Apex Crimson</option><option value="pearl">Nova Pearl</option></select></label>
  </div>
  <button className="launch ow-cta" onClick={()=>enterWorld?.('create')}>Launch Open World</button>
  <div className="flex gap-3"><input id="room-code" placeholder="World code" maxLength={6} aria-label="World code"/><button className="outline" onClick={()=>enterWorld?.('join')}>Join world</button></div>
  {publicWorlds.length>0&&<div className="ow-shard-list"><small>LIVE PUBLIC SHARDS</small>{publicWorlds.slice(0,4).map(w=><button key={w.code} onClick={()=>enterWorld?.('join',w.code)}><b>{w.name}</b><span>{w.players}/16 · {w.structures} pieces · {w.code}</span></button>)}</div>}
 </>:<>
  <label>Lighting<select defaultValue={light} onChange={e=>setLight(e.target.value as 'day'|'night')}><option value="day">Day</option><option value="night">Night</option></select></label>
  <button className="launch" onClick={()=>enter('create')}>Create a room</button><div className="flex gap-3"><input id="room-code" placeholder="Room code" maxLength={6} aria-label="Room code"/><button className="outline" onClick={()=>enter('join')}>Join room</button></div>
 </>}
 </div></>:null}
 </div>}</dialog>
 </div></MotionConfig>
}
export function mount(el:HTMLElement,props:Props){
 const root=createRoot(el);root.render(<Showcase {...props}/>);return ()=>root.unmount()
}
