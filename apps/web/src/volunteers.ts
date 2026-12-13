import type { AccessRole, VolunteerList } from '@derby-deck/domain'
import { outputBody, outputRequest } from './displays'

const path = (storeId: string) => '/api/events/' + encodeURIComponent(storeId) + '/volunteers'
export const listVolunteers = (storeId: string) => outputRequest<VolunteerList>(path(storeId))
export const saveVolunteer = (storeId: string, email: string, role: AccessRole) =>
  outputRequest<VolunteerList>(path(storeId), outputBody('PUT', { email, role }))
export const removeVolunteer = (storeId: string, email: string) =>
  outputRequest<VolunteerList>(path(storeId) + '?email=' + encodeURIComponent(email), { method: 'DELETE' })

/** The creator's events carry their namespace. Only they can change the volunteer list; the server enforces this. */
export const ownsEvent = (storeId: string, grant: { namespace: string; role: string | null }) =>
  grant.role === 'operator' && storeId.startsWith(grant.namespace + '_')

export const roleNames: Record<AccessRole, string> = { operator: 'Runs races', viewer: 'View only' }
