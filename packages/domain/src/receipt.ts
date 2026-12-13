import { Events, Schema, State } from '@livestore/livestore'
import { identifier } from './preparation-schema'

export const resultsReceived = Events.synced({name:'v1.ResultsReceived',schema:Schema.Struct({
  clientId:identifier, runIds:Schema.Array(identifier).check(Schema.isMinLength(1),Schema.isMaxLength(100)),
})})
export const resultReceipts = State.SQLite.table({name:'result_receipts',columns:{
  clientId:State.SQLite.text({primaryKey:true}),runId:State.SQLite.text({primaryKey:true}),
}})
