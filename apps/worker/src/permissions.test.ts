import { describe, expect, it } from 'vitest'
import { accessHeaders, assertAccess, validatePush } from './permissions'

const storeId = 'aa9ebe166b8005eec87ed04107911fe0_71ef847f-3f54-4d78-ae48-fa53f58be0d3'
const headers = (role: string, expires = Date.now() / 1000 + 60) => new Map([
  [accessHeaders.role, role], [accessHeaders.expires, String(expires)], [accessHeaders.store, storeId],
])
const created = { name: 'v1.EventCreated', args: { id: storeId, name: 'Rehearsal' } }
describe('Durable Object authorization hooks', () => {
  it('allows operators to submit valid events for their event', () => {
    expect(() => validatePush({ batch: [created] }, { storeId, headers: headers('operator') })).not.toThrow()
    const district = { name: 'v2.EventCreated', args: { ...created.args, kind: 'district' } }
    expect(() => validatePush({ batch: [district] }, { storeId, headers: headers('operator') })).not.toThrow()
    expect(() => validatePush({ batch: [{ ...district, args: { ...district.args, id: 'another-event' } }] },
      { storeId, headers: headers('operator') })).toThrow()
  })
  it('requires matching store, unexpired session and server-derived role', () => {
    expect(() => assertAccess({ storeId }, false)).toThrow()
    expect(() => assertAccess({ storeId: 'another-store', headers: headers('operator') }, false)).toThrow()
    expect(() => assertAccess({ storeId, headers: headers('operator', 1) }, false)).toThrow()
    expect(() => assertAccess({ storeId, headers: headers('viewer') }, false)).not.toThrow()
    expect(() => validatePush({ batch: [created] }, { storeId, headers: headers('viewer') })).toThrow()
  })
  it('rejects the whole batch for unknown event types, wrong identifiers or malformed fields', () => {
    for (const bad of [{ name: 'Unknown', args: {} }, { ...created, args: { id: storeId, name: 12 } },
      { ...created, args: { id: 'other', name: 'Wrong event' } }]) {
      expect(() => validatePush({ batch: [created, bad] }, { storeId, headers: headers('operator') })).toThrow()
    }
  })
})
