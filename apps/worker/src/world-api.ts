import type { Db } from './index'
import { randomSeed, type EmpireColor } from '../../../packages/game/src/open-world'
import { OUTFITS } from '../../../packages/game/src/index'
import { getWorldSilo, GrainError, isValidEmpireColor } from './world-grains'

const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
const err = (message: string, status = 400) => json({ error: message }, status)

function cleanName(value: unknown, fallback = 'Explorer'): string {
  const s = String(value ?? '').trim().replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 20)
  return s.length >= 2 ? s : fallback
}

function cleanWorldName(value: unknown): string {
  const s = String(value ?? '').trim().replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 28)
  return s.length >= 2 ? s : 'Aether Reach'
}

function cleanCode(value: unknown): string {
  const c = String(value ?? '').toUpperCase().trim()
  if (!/^[A-Z0-9]{6}$/.test(c)) throw new GrainError('Enter a six-character world code', 400)
  return c
}

function cleanOutfit(value: unknown): string {
  return OUTFITS.includes(value as (typeof OUTFITS)[number]) ? (value as string) : OUTFITS[0]
}

function cleanColor(value: unknown): EmpireColor {
  return isValidEmpireColor(value) ? value : 'cyan'
}

function parseSinceSeq(value: string | null): number | null {
  if (value === null || value === '') return null
  if (!/^\d+$/.test(value)) throw new GrainError('Invalid sinceSeq parameter', 400)
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < 0) throw new GrainError('Invalid sinceSeq parameter', 400)
  return parsed
}

function tokenOf(request: Request): string {
  return request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text()
  if (text.length > 16384) throw new GrainError('World request too large', 400)
  const parsed = JSON.parse(text) as Record<string, unknown>
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new GrainError('Invalid request', 400)
  return parsed
}

export async function handleWorldRequest(request: Request, url: URL, db: Db): Promise<Response> {
  const silo = getWorldSilo(db)
  await silo.ensureTable()
  try {
    if (request.method === 'GET' && url.pathname === '/api/world/list') {
      const worlds = await silo.listPublicWorlds()
      return json({ worlds })
    }

    if (request.method === 'POST' && url.pathname === '/api/world/create') {
      const data = await readBody(request)
      const seed = Number.isInteger(Number(data.seed)) && Number(data.seed) > 0 ? Number(data.seed) : randomSeed()
      const created = await silo.createWorld({
        worldName: cleanWorldName(data.worldName),
        playerName: cleanName(data.name),
        outfit: cleanOutfit(data.outfit),
        look: data.look,
        empireColor: cleanColor(data.empireColor),
        seed,
        isPublic: data.isPublic !== false,
      })
      return json(created, 201)
    }

    if (request.method === 'POST' && url.pathname === '/api/world/join') {
      const data = await readBody(request)
      const code = cleanCode(data.code)
      const shard = silo.getShardGrain(code)
      const joined = await shard.join({
        name: cleanName(data.name),
        outfit: cleanOutfit(data.outfit),
        look: data.look,
        empireColor: cleanColor(data.empireColor),
      })
      return json(joined)
    }

    if (request.method === 'GET' && url.pathname === '/api/world/state') {
      const code = cleanCode(url.searchParams.get('code'))
      const token = tokenOf(request)
      const sinceSeq = parseSinceSeq(url.searchParams.get('sinceSeq'))
      const includeZones = url.searchParams.get('zones') === '1' || url.searchParams.get('zones') === 'true'
      const shard = silo.getShardGrain(code)
      const snapshot = await shard.getState({ token, sinceSeq, includeZones })
      return json(snapshot)
    }

    if (request.method === 'POST' && url.pathname === '/api/world/action') {
      const data = await readBody(request)
      const code = cleanCode(data.code)
      const token = tokenOf(request)
      const action = data.action as Record<string, unknown>
      if (!action || typeof action !== 'object' || Array.isArray(action)) {
        throw new GrainError('Invalid world action', 400)
      }
      const shard = silo.getShardGrain(code)
      const updated = await shard.applyAction({ token, action })
      return json(updated)
    }

    return err('World endpoint not found', 404)
  } catch (cause) {
    if (cause instanceof GrainError) return err(cause.message, cause.status)
    return err(cause instanceof Error ? cause.message : 'World request failed', 400)
  }
}
