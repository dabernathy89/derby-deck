import { describe, expect, it } from 'vitest'
import { identify, roleFor, type PolicyBindings } from './auth'

const storeId = 'aa9ebe166b8005eec87ed04107911fe0_71ef847f-3f54-4d78-ae48-fa53f58be0d3'
const env = (grants: Record<string, 'operator' | 'viewer'>, creators: string[] = []): PolicyBindings => ({
  ACCESS_ISSUER: 'https://derby.cloudflareaccess.com', ACCESS_AUD: 'aud', CREATORS: creators, EVENT_GRANTS: { [storeId]: grants },
})
const later = () => Date.now() / 1000 + 60

describe('event roles', () => {
  it('matches granted emails whatever their capitalization', async () => {
    const volunteer = await identify('Pat.Lee@Example.com', later())
    expect(roleFor(volunteer, storeId, env({ 'Pat.Lee@example.COM': 'viewer' }))).toBe('viewer')
    expect(roleFor(volunteer, storeId, env({ ' pat.lee@example.com ': 'operator' }))).toBe('operator')
    expect(roleFor(volunteer, storeId, env({ 'someone@example.com': 'operator' }))).toBeNull()
  })
  it('gives the stronger role when one email is granted twice', async () => {
    const volunteer = await identify('pat.lee@example.com', later())
    expect(roleFor(volunteer, storeId, env({ 'Pat.Lee@example.com': 'viewer', 'pat.lee@example.com': 'operator' }))).toBe('operator')
  })
  it('recognizes creators whatever their capitalization', async () => {
    const creator = await identify('Owner@Example.com', later())
    expect(roleFor(creator, null, env({}, ['OWNER@example.com']))).toBe('operator')
    expect(roleFor(creator, null, env({}, []))).toBe('viewer')
  })
})
