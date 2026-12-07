import { authenticate } from './auth'
import { makeHandler } from './handler'
export { DerbySync } from './sync'
export default makeHandler(authenticate)
