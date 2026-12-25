export const STATIONS = [
  { id: 'command', name: 'Command Center', x: -20, z: -10, color: 0x67a6ff, task: 'Align the navigation array' },
  { id: 'reactor', name: 'Reactor Core', x: -10, z: -10, color: 0xffa455, task: 'Stabilize reactor output' },
  { id: 'medical', name: 'Medical Bay', x: 0, z: -10, color: 0x68e1c4, task: 'Calibrate the biomed scanner' },
  { id: 'lab', name: 'Research Lab', x: 10, z: -10, color: 0xbf9dff, task: 'Decode the unknown signal' },
  { id: 'security', name: 'Security Room', x: 20, z: -10, color: 0x7fd3ff, task: 'Restore camera telemetry' },
  { id: 'engineering', name: 'Engineering', x: -20, z: 10, color: 0xffcd74, task: 'Reroute auxiliary power' },
  { id: 'quarters', name: 'Crew Quarters', x: -10, z: 10, color: 0xff9ebc, task: 'Verify crew manifests' },
  { id: 'comms', name: 'Communications', x: 0, z: 10, color: 0x6dcfff, task: 'Repair transmission uplink' },
  { id: 'airlock', name: 'Airlock', x: 10, z: 10, color: 0xff8a88, task: 'Inspect pressure seals' },
  { id: 'observation', name: 'Observation Deck', x: 20, z: 10, color: 0x99b4ff, task: 'Survey the anomaly' }
] as const;

export type Faction = 'crew' | 'infiltrator' | 'rogue-ai' | 'independent';
export type Phase = 'lobby' | 'active' | 'meeting' | 'ended';
export const FACES = ['smile', 'wink', 'silly', 'cool', 'surprised'] as const;
export const SUIT_COLORS = ['sunny', 'pink', 'mint', 'blue', 'purple'] as const;
export type Face = typeof FACES[number];
export type SuitColor = typeof SUIT_COLORS[number];
export type Player = { id: string; token: string; name: string; x: number; z: number; alive: boolean; bot?: boolean; botTarget?: string; face?: Face; suitColor?: SuitColor; faction?: Faction; role?: string; lastMove: number; cooldown: number; voted?: boolean; disconnected?: boolean };
export type Message = { id: string; by: string; text: string; at: number };
export type GameState = { code: string; host: string; phase: Phase; players: Player[]; tasks: string[]; sabotaged: string | null; meetingEnds: number; votes: Record<string, string>; messages: Message[]; winner: string | null; event: string | null; eventEnds: number; startedAt: number; updatedAt: number };
export type Action = { kind: string; x?: number; z?: number; station?: string; target?: string; text?: string };

export function createRoom(code: string, player: Player, now: number): GameState {
  return { code, host: player.id, phase: 'lobby', players: [player], tasks: [], sabotaged: null, meetingEnds: 0, votes: {}, messages: [], winner: null, event: null, eventEnds: 0, startedAt: 0, updatedAt: now };
}

export function makePlayer(id: string, token: string, name: string, now: number, bot = false, face: Face = 'smile', suitColor: SuitColor = 'sunny'): Player {
  return { id, token, name: name.trim().slice(0, 20), x: 0, z: 0, alive: true, lastMove: now, cooldown: 0, bot, face, suitColor };
}

export function canOccupy(x: number, z: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > 24 || Math.abs(z) > 14) return false;
  if (Math.abs(z) <= 3) return true;
  const center = [-20, -10, 0, 10, 20].find(value => Math.abs(x - value) <= 4);
  if (center === undefined) return false;
  return Math.abs(z) >= 3 && Math.abs(z) <= 14;
}
export function canMove(from: {x:number;z:number}, to: {x:number;z:number}): boolean {
  const steps = Math.max(1,Math.ceil(Math.hypot(to.x-from.x,to.z-from.z)/.2));
  for (let i=1;i<=steps;i++) {
    const x=from.x+(to.x-from.x)*i/steps,z=from.z+(to.z-from.z)*i/steps;
    if (!canOccupy(x,z)) return false;
    if (Math.abs(z)>3 && Math.abs(z)<3.25 && Math.abs(x-Math.round(x/10)*10)>2.2) return false;
  }
  return true;
}

export function publicState(state: GameState, viewer: string) {
  const self = state.players.find(p => p.id === viewer);
  return {
    ...state,
    players: state.players.map(p => ({ id: p.id, name: p.name, x: p.x, z: p.z, alive: p.alive, bot: !!p.bot, face: p.face ?? 'smile', suitColor: p.suitColor ?? 'sunny', voted: !!p.voted,
      ...(p.id === viewer || state.phase === 'ended' ? { faction: p.faction, role: p.role } : {}) })),
    votes: Object.fromEntries(Object.entries(state.votes).map(([id]) => [id, true])),
    selfId: viewer,
    isHost: state.host === viewer,
    cooldown: self?.cooldown ?? 0
  };
}

function distance(a: {x:number;z:number}, b: {x:number;z:number}) { return Math.hypot(a.x-b.x, a.z-b.z); }
function selectRole(index: number, count: number): [Faction, string] {
  if (index === 0 || (count >= 9 && index === 1)) return ['infiltrator', index === 0 ? 'Saboteur' : 'Phantom'];
  if (count >= 7 && index === 2) return ['rogue-ai', 'System Manipulator'];
  if (index === count - 1) return ['independent', 'Survivor'];
  const roles = ['Commander', 'Engineer', 'Detective', 'Medic', 'Hacker', 'Observer'];
  return ['crew', roles[(index - 1) % roles.length]];
}

export function startMatch(state: GameState, actor: Player, now: number) {
  if (state.phase !== 'lobby' || state.host !== actor.id) throw new Error('Only the host can start from the lobby');
  if (state.players.length < 5 || state.players.length > 12) throw new Error('A match needs 5–12 players');
  const shuffled = [...state.players];
  for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
  shuffled.forEach((p, index) => { const [faction, role] = selectRole(index, shuffled.length); p.faction = faction; p.role = role; p.alive = true; p.x = ((index % 6) - (Math.min(shuffled.length,6)-1)/2)*1.15; p.z = Math.floor(index/6)*1.2-.6; p.cooldown = 0; p.voted = false; p.lastMove = now; });
  state.phase = 'active'; state.startedAt = now; state.tasks = []; state.sabotaged = null; state.winner = null; state.messages = [];
  state.updatedAt = now;
}

function finishMeeting(state: GameState) {
  const counts = new Map<string, number>();
  for (const target of Object.values(state.votes)) if (target !== 'skip') counts.set(target, (counts.get(target) ?? 0) + 1);
  const ordered = [...counts].sort((a,b) => b[1]-a[1]);
  const target = ordered.length && (ordered.length === 1 || ordered[0][1] > ordered[1][1]) && ordered[0][1] > Object.values(state.votes).filter(v => v === 'skip').length ? ordered[0][0] : null;
  const eliminated = state.players.find(p => p.id === target);
  if (eliminated) eliminated.alive = false;
  state.messages.push({ id: crypto.randomUUID(), by: 'SYSTEM', text: eliminated ? `${eliminated.name} was ejected.` : 'The vote was inconclusive.', at: Date.now() });
  state.phase = 'active'; state.votes = {}; state.players.forEach(p => p.voted = false);
  checkWinner(state);
}

export function advance(state: GameState, now: number) {
  if (state.phase === 'meeting' && now >= state.meetingEnds) finishMeeting(state);
  if (state.event && now >= state.eventEnds) { state.event = null; state.eventEnds = 0; }
  if (state.phase === 'active') {
    const bots = state.players.filter(p => p.bot && p.alive);
    for (const [index, bot] of bots.entries()) {
      const remaining = STATIONS.filter(s => !state.tasks.includes(s.id));
      if (!remaining.length) break;
      const target = remaining.find(s => s.id === bot.botTarget) ?? remaining[index % remaining.length];
      bot.botTarget = target.id;
      const seconds = Math.min(1.2, Math.max(0, (now - bot.lastMove) / 1000));
      bot.lastMove = now;
      const step = seconds * 2.8;
      const approach = (from: number, to: number) => from + Math.sign(to - from) * Math.min(step, Math.abs(to - from));
      if (Math.abs(bot.z) > 0.05) bot.z = approach(bot.z, 0);
      else if (Math.abs(bot.x - target.x) > 0.05) bot.x = approach(bot.x, target.x);
      else bot.z = approach(bot.z, target.z);
      if (distance(bot, target) < 0.25 && bot.faction === 'crew') {
        state.tasks.push(target.id);
        bot.botTarget = undefined;
      }
    }
    checkWinner(state);
  }
  if (state.phase === 'active' && !state.event && now - state.startedAt > 45000 && Math.random() < 0.025) {
    state.event = ['Total blackout', 'Oxygen leakage', 'Security lockdown', 'Reactor instability'][Math.floor(Math.random()*4)];
    state.eventEnds = now + 20000;
  }
}

export function checkWinner(state: GameState) {
  if (state.phase === 'ended') return;
  const alive = state.players.filter(p => p.alive);
  const infiltrators = alive.filter(p => p.faction === 'infiltrator').length;
  const crew = alive.filter(p => p.faction === 'crew').length;
  if (state.tasks.length >= STATIONS.length || infiltrators === 0) state.winner = 'Crew';
  else if (infiltrators >= crew) state.winner = 'Infiltrators';
  if (state.winner) state.phase = 'ended';
}

export function act(state: GameState, actorId: string, action: Action, now: number) {
  const actor = state.players.find(p => p.id === actorId);
  if (!actor || actor.bot) throw new Error('Player unavailable');
  if (action.kind === 'start') { startMatch(state, actor, now); return; }
  if (action.kind === 'add-bot') {
    if (state.phase !== 'lobby' || state.host !== actor.id || state.players.length >= 12) throw new Error('Cannot add training agent');
    const number = state.players.filter(p => p.bot).length + 1;
    state.players.push(makePlayer(crypto.randomUUID(), '', `Unit ${String(number).padStart(2,'0')}`, now, true)); return;
  }
  if (action.kind === 'chat') {
    const message = String(action.text ?? '').trim().slice(0, 240);
    if (!message) throw new Error('Message is empty');
    if (state.phase !== 'lobby' && state.phase !== 'meeting') throw new Error('Chat is available in the lobby and meetings');
    if (!actor.alive && state.phase === 'meeting') throw new Error('Eliminated players cannot speak');
    state.messages.push({ id: crypto.randomUUID(), by: actor.name, text: message, at: now });
    state.messages = state.messages.slice(-60); return;
  }
  if (state.phase === 'meeting') {
    if (action.kind !== 'vote' || !actor.alive || actor.voted) throw new Error('Vote unavailable');
    const target = action.target === 'skip' ? 'skip' : state.players.find(p => p.id === action.target && p.alive)?.id;
    if (!target) throw new Error('Invalid vote');
    state.votes[actor.id] = target; actor.voted = true;
    if (state.players.filter(p => p.alive && !p.bot).every(p => p.voted)) finishMeeting(state);
    return;
  }
  if (state.phase !== 'active' || !actor.alive) throw new Error('Action unavailable');
  if (action.kind === 'move') {
    const x = Number(action.x), z = Number(action.z);
    if (!canMove(actor,{x,z})) throw new Error('Movement blocked');
    const max = Math.max(0.9, Math.min(3.2, (now - actor.lastMove) * 0.007));
    if (distance(actor, {x,z}) > max) throw new Error('Movement too fast');
    actor.x = x; actor.z = z; actor.lastMove = now; return;
  }
  if (action.kind === 'task') {
    const station = STATIONS.find(s => s.id === action.station);
    if (!station || distance(actor, station) > 4) throw new Error('Move closer to the terminal');
    if (actor.faction !== 'crew' && actor.faction !== 'independent') throw new Error('Your role cannot complete crew tasks');
    if (state.tasks.includes(station.id)) throw new Error('Task already complete');
    state.tasks.push(station.id);
    if (state.sabotaged === station.id) state.sabotaged = null;
    checkWinner(state); return;
  }
  if (action.kind === 'sabotage') {
    const station = STATIONS.find(s => s.id === action.station);
    if (actor.faction !== 'infiltrator' && actor.faction !== 'rogue-ai') throw new Error('Ability unavailable');
    if (!station || distance(actor,station) > 4 || now < actor.cooldown) throw new Error('Sabotage unavailable');
    state.sabotaged = station.id; actor.cooldown = now + 30000; state.event = 'System sabotage'; state.eventEnds = now + 20000; return;
  }
  if (action.kind === 'eliminate') {
    if (actor.faction !== 'infiltrator' || now < actor.cooldown) throw new Error('Ability unavailable');
    const target = state.players.find(p => p.id === action.target && p.alive && p.id !== actor.id);
    if (!target || distance(actor,target) > 2.5) throw new Error('Target out of range');
    target.alive = false; actor.cooldown = now + 35000; checkWinner(state); return;
  }
  if (action.kind === 'meeting') {
    if (now < actor.cooldown) throw new Error('Ability cooling down');
    state.phase = 'meeting'; state.meetingEnds = now + 60000; state.votes = {}; state.players.forEach(p => p.voted = false);
    actor.cooldown = now + 90000;
    state.messages.push({ id: crypto.randomUUID(), by: 'SYSTEM', text: `${actor.name} called an emergency meeting.`, at: now }); return;
  }
  throw new Error('Unknown action');
}
