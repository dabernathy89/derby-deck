import { authenticate } from './auth'
import { makeHandler } from './handler'
export { DerbySync } from './sync'
export { EventOutputs } from './outputs'
export default makeHandler(authenticate)
