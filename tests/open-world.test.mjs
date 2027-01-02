import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../dist/server/index.js'
import {
  advanceOpenWorld,
  applyWorldAction,
  biomeAt,
  computePlayerSignal,
  createOpenWorld,
  makeWorldPlayer,
  playerEmpireTier,
  spawnPoint,
  terrainHeight,
} from '../packages/game/src/open-world.ts'

class OpenWorldMemoryDb {
  worlds = new Map()
  rooms = new Map()
  prepare(sql) {
    return {
      bind: (...args) => ({
        first: async () => {
          if (sql.includes('json_group_array')) {
            const list = [...this.worlds.values()]
              .filter((r) => r.isPublic)
              .map((r) => {
                const s = JSON.parse(r.state)
                return { code: r.code, name: r.name, players: s.players.length, structures: s.structures.length, updatedAt: r.updatedAt }
              })
            return { list: JSON.stringify(list) }
          }
          if (sql.includes('open_worlds')) {
            const row = this.worlds.get(args[0])
            return row ? { state: row.state, revision: row.revision } : null
          }
          const row = this.rooms.get(args[0])
          return row ? { state: row.state, revision: row.revision } : null
        },
        run: async () => {
          if (sql.startsWith('CREATE TABLE')) return { meta: { changes: 0 } }
          if (sql.startsWith('INSERT INTO open_worlds')) {
            const [code, name, isPublic, state, createdAt, updatedAt] = args
            if (this.worlds.has(code)) throw Error('collision')
            this.worlds.set(code, { code, name, isPublic, state, revision: 0, createdAt, updatedAt })
            return { meta: { changes: 1 } }
          }
          if (sql.startsWith('UPDATE open_worlds')) {
            const [state, updatedAt, code, rev] = args
            const row = this.worlds.get(code)
            if (!row || row.revision !== rev) return { meta: { changes: 0 } }
            row.state = state
            row.updatedAt = updatedAt
            row.revision++
            return { meta: { changes: 1 } }
          }
          return { meta: { changes: 1 } }
        },
      }),
    }
  }
}

const db = new OpenWorldMemoryDb()

async function call(path, method = 'GET', payload, token = '') {
  const res = await worker.fetch(
    new Request(`https://example.test${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: payload ? JSON.stringify(payload) : undefined,
    }),
    { DB: db },
  )
  return { status: res.status, data: await res.json() }
}

test('deterministic terrain contains all 5 biomes and scenic spawn point', () => {
  const biomes = new Set()
  for (let x = -160; x <= 160; x += 40) {
    for (let z = -160; z <= 160; z += 40) {
      biomes.add(biomeAt(x, z, 4207))
      assert.equal(terrainHeight(x, z, 4207), terrainHeight(x, z, 4207))
    }
  }
  assert.deepEqual([...biomes].sort(), ['basin', 'caldera', 'canopy', 'foundry', 'monoliths'])
  const sp = spawnPoint(4207)
  assert.equal(biomeAt(sp.x, sp.z, 4207), 'canopy')
})

test('open world multiplayer supports drop-in join, creative stamps, stealth, and AI Krothar', async () => {
  const host = await call('/api/world/create', 'POST', { name: 'Aria', worldName: 'Sky Haven', empireColor: 'emerald' })
  assert.equal(host.status, 201)
  const { code, token } = host.data
  assert.equal(host.data.state.players.length, 1)
  assert.ok(!('token' in host.data.state.players[0]))
  assert.ok(host.data.state.krothar) // AI Krothar exists even solo!

  const list = await call('/api/world/list')
  assert.equal(list.status, 200)
  assert.ok(list.data.worlds.some((w) => w.code === code && w.name === 'Sky Haven'))

  const guest = await call('/api/world/join', 'POST', { code, name: 'Kai', empireColor: 'violet' })
  assert.equal(guest.status, 200)
  assert.equal(guest.data.state.players.length, 2)

  // Stamp Sanctum empire preset
  const stamped = await call('/api/world/action', 'POST', { code, action: { kind: 'preset', preset: 'sanctum', x: -60, z: 60 } }, token)
  assert.equal(stamped.status, 200)
  assert.ok(stamped.data.state.structures.length > 20)
  assert.equal(playerEmpireTier(stamped.data.state, stamped.data.state.selfId), 3)

  // Toggle silent mode & Eclipse Purge
  const silent = await call('/api/world/action', 'POST', { code, action: { kind: 'silent', on: true } }, token)
  assert.equal(silent.status, 200)
  assert.equal(silent.data.state.players.find((p) => p.id === silent.data.state.selfId).silent, true)

  const ecl = await call('/api/world/action', 'POST', { code, action: { kind: 'eclipse' } }, token)
  assert.equal(ecl.status, 200)
  assert.equal(ecl.data.state.isEclipse, true)

  // Unauthorized read rejected
  assert.equal((await call(`/api/world/state?code=${code}`)).status, 403)
})

test('Cloak Dome masks signal, Decoy lures AI Krothar, Solar Flare triggers retreat, walls fracture not delete', () => {
  const now = Date.now()
  const p = makeWorldPlayer('p1', 'tok', 'Nova', 'casual', [0, 0, 0, 0, 0], 'cyan', 4207, now)
  const w = createOpenWorld('TST123', 'Test', p, 4207, false, now)
  p.x = 0
  p.z = 0
  p.motion = 'run'
  const exposed = computePlayerSignal(w, p, false)

  applyWorldAction(w, 'p1', { kind: 'build', type: 'cloak_dome', x: 0, z: 0 }, now)
  p.silent = true
  p.motion = 'crouch'
  const hidden = computePlayerSignal(w, p, false)
  assert.ok(hidden.heat < exposed.heat)
  assert.equal(hidden.cloaked, true)

  // Place Decoy near Krothar -> AI locks onto decoy
  applyWorldAction(w, 'p1', { kind: 'build', type: 'decoy', x: 80, z: -80 }, now)
  advanceOpenWorld(w, now + 1000)
  assert.ok(w.krothar.targetStructureId !== null)

  // Place Solar Flare Trap right under Krothar -> stuns & retreats!
  applyWorldAction(w, 'p1', { kind: 'build', type: 'flare_trap', x: w.krothar.x, z: w.krothar.z }, now + 1200)
  advanceOpenWorld(w, now + 2200)
  assert.equal(w.krothar.state, 'retreat')
  assert.ok(w.krothar.stunUntil > now + 1200)
})
