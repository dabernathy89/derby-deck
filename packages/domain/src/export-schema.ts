import { Events, Schema, State } from '@livestore/livestore'
import { identifier } from './preparation-schema'

const grouping = Schema.Literals(['overall','den','pack'])
const format = Schema.Literals(['csv','pdf'])
export type ExportGroup = typeof grouping.Type
export type ExportFormat = typeof format.Type
export const resultsExported = Events.synced({name:'v1.ResultsExported',schema:Schema.Struct({
  id:identifier, raceId:identifier, group:grouping, groupId:Schema.NullOr(identifier), format,
  filename:Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(255)), at:Schema.String.check(Schema.isPattern(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)),
  fingerprint:Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
})})
const sql=State.SQLite
export const resultExports=sql.table({name:'result_exports',columns:{
  id:sql.text({primaryKey:true}), raceId:sql.text(), group:sql.text({schema:grouping}), groupId:sql.text({nullable:true}),
  format:sql.text({schema:format}), filename:sql.text(), at:sql.text(), fingerprint:sql.text(),
}})
