export type AccessRole = 'operator' | 'viewer'

/** A person the event's creator added from the app. Configured deployment grants are not listed. */
export interface VolunteerGrant {
  email: string
  role: AccessRole
  addedBy: string
  addedAt: number
}
export interface VolunteerList {
  volunteers: VolunteerGrant[]
  /** False when the deployment's sign-in list names each allowed email, so a new volunteer also needs a deploy. */
  signInOpen: boolean
}

export const volunteerLimit = 200
export const normalizeEmail = (email: string) => email.trim().toLowerCase()
export function validEmail(email: string) {
  return email.length <= 254 && /^[^\s@"<>(),;:\\[\]]+@[^\s@"<>(),;:\\[\]]+\.[^\s@"<>(),;:\\[\]]+$/.test(email)
}
