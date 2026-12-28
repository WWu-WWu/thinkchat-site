import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

// Fixed server-side work factor. Never accept KDF parameters from a login request.
const derive = promisify(scrypt)
const cost = { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 }
const format = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{64})$/
const digest = value => createHash('sha256').update(value).digest()
const user = value => typeof value === 'string' && value.length > 0 &&
  value.length <= 64 && value === value.trim()
const password = value => typeof value === 'string' && value.length >= 8 && value.length <= 256

export function accountConfigured(env) {
  return user(env.PANEL_USERNAME) && format.test(env.PANEL_PASSWORD_HASH || '')
}

export async function hashPassword(value) {
  if (!password(value)) throw new Error('Expected a password of 8 to 256 characters')
  const salt = randomBytes(16)
  const result = await derive(value, salt, 32, cost)
  return ['scrypt-v1', salt.toString('hex'), result.toString('hex')].join(':')
}

export async function verifyAccount(body, env) {
  if (!accountConfigured(env) || !user(body?.username) || !password(body?.password)) return false
  const [, salt, expected] = format.exec(env.PANEL_PASSWORD_HASH)
  const actual = await derive(body.password, Buffer.from(salt, 'hex'), 32, cost)
  const sameUser = timingSafeEqual(digest(body.username), digest(env.PANEL_USERNAME))
  return timingSafeEqual(actual, Buffer.from(expected, 'hex')) && sameUser
}

// Replacing either credential must also revoke cookies signed before the change.
export function sessionScope(env) {
  return JSON.stringify(['panel-v2', env.PANEL_USERNAME, env.PANEL_PASSWORD_HASH])
}
