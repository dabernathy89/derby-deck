import type { RosterRow } from '@derby-deck/domain'

const requiredColumns = ['den', 'racer', 'car'] as const
const columnNames = ['pack', ...requiredColumns, 'description', 'photo', 'racerKey', 'carKey'] as const
const photoLimit = 64_000
const fileLimit = 32 * 1024 * 1024
type MutableRow = { -readonly [Key in keyof RosterRow]: RosterRow[Key] }

function rosterRow(values: unknown, rowNumber: number): RosterRow {
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    throw new Error(`Row ${rowNumber} must contain a racer, den and car.`)
  }
  const source = values as Record<string, unknown>
  const row: MutableRow = { den: '', racer: '', car: '' }
  for (const key of columnNames) {
    const value = source[key]
    if (value === undefined || value === null) continue
    if (typeof value !== 'string') throw new Error(`Enter text in the ${key} column of row ${rowNumber}.`)
    if (value.trim()) row[key] = value.trim()
  }
  for (const required of requiredColumns) {
    if (!row[required]) throw new Error(`Add a ${required} to row ${rowNumber}.`)
  }
  return row
}

/** Parse quoted cells, doubled quotation marks and line breaks within a cell. */
function csvRecords(text: string) {
  const records: string[][] = []
  let cells: string[] = []
  let cell = ''
  let quoted = false
  let closed = false
  function finishCell() {
    cells.push(cell)
    cell = ''
    closed = false
  }
  function finishRecord() {
    finishCell()
    if (cells.some(item => item.trim())) records.push(cells)
    cells = []
  }
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (quoted) {
      if (char !== '"') cell += char
      else if (text[index + 1] === '"') { cell += '"'; index++ }
      else { quoted = false; closed = true }
    } else if (char === ',') finishCell()
    else if (char === '\r' || char === '\n') {
      finishRecord()
      if (char === '\r' && text[index + 1] === '\n') index++
    } else if (char === '"' && !cell && !closed) quoted = true
    else {
      if (closed || char === '"') throw new Error('Check the quotation marks in the roster file.')
      cell += char
    }
  }
  if (quoted) throw new Error('Close the quoted cell at the end of the roster file.')
  finishRecord()
  return records
}

export function parseRosterCsv(text: string): RosterRow[] {
  const [headers, ...records] = csvRecords(text.replace(/^\uFEFF/, ''))
  if (!headers || !records.length) throw new Error('Include a header row and at least one car in the roster file.')
  const columns = headers.map(header => {
    const name = header.trim().toLowerCase().replace(/[ _-]/g, '')
    return columnNames.find(key => key.toLowerCase() === name ||
      (['racer', 'car', 'den', 'pack'].includes(key) && key + 'name' === name))
  })
  if (requiredColumns.some(key => !columns.includes(key))) throw new Error('Include the den, racer and car columns in the roster file.')
  const known = columns.filter(Boolean)
  if (new Set(known).size !== known.length) throw new Error('Use each roster column once.')
  return records.map((cells, index) => {
    if (cells.length !== headers.length) throw new Error(`Row ${index + 2} has a different number of cells from the header. Put values containing commas in quotation marks.`)
    const values: Record<string, string> = {}
    for (const [col, key] of columns.entries()) if (key) values[key] = cells[col]!
    return rosterRow(values, index + 2)
  })
}

export async function prepareCarPhoto(file: Blob): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPEG, PNG or WebP photo.')
  if (file.size > fileLimit) throw new Error('Choose a photo smaller than 32 MB.')
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('The photo could not be opened. Choose another image.') })
  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('This browser could not resize the photo. Try another browser.')
    for (const edge of [600, 480, 360, 240, 160]) {
      const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      context.fillStyle = 'white'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const data = canvas.toDataURL('image/jpeg', 0.78)
      if (data.startsWith('data:image/jpeg;base64,') && data.length <= photoLimit) return data
    }
    throw new Error('The photo could not be resized. Choose a smaller image.')
  } finally { bitmap.close() }
}

async function embeddedPhoto(value: string) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([a-z0-9+/]+=*)$/i.exec(value)
  if (!match) throw new Error('Use an embedded JPEG, PNG or WebP photo.')
  const binary = atob(match[2]!)
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0))
  return prepareCarPhoto(new Blob([bytes], { type: match[1]!.toLowerCase() }))
}

export async function readRosterText(text: string): Promise<RosterRow[]> {
  const source = text.trim()
  if (source.length > fileLimit) throw new Error('Split the roster into files smaller than 32 MB.')
  let rows: RosterRow[]
  if (source.startsWith('[') || source.startsWith('{')) {
    let values: unknown
    try { values = JSON.parse(source) } catch { throw new Error('Check the JSON formatting in the roster file.') }
    if (!Array.isArray(values) || !values.length) throw new Error('Provide a JSON array with at least one car.')
    rows = values.map((value, index) => rosterRow(value, index + 1))
  } else rows = parseRosterCsv(source)
  // Decode one photo at a time to bound memory on check-in tablets.
  for (const [index, row] of rows.entries()) {
    if (!row.photo) continue
    try { rows[index] = { ...row, photo: await embeddedPhoto(row.photo) } }
    catch { throw new Error(`Choose a valid embedded JPEG, PNG or WebP photo for ${row.car} (roster item ${index + 1}).`) }
  }
  return rows
}

export async function readRosterFile(file: File) {
  if (file.size > fileLimit) throw new Error('Split the roster into files smaller than 32 MB.')
  return readRosterText(await file.text())
}
