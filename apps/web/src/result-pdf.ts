import { PDFDocument, rgb, type PDFPage, type PDFFont } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import type { ResultFile } from './result-file'

function wrap(text:string,width:number,size:number,font:PDFFont,characters:ReadonlySet<number>) {
  const lines:string[]=[]
  let line=''
  // Fontkit otherwise substitutes .notdef and the PDF looks like a successful export.
  for(const word of text.normalize('NFC').replace(/[\u0000-\u001f]/g,' ').split(/\s+/)) {
    if(Array.from(word).some(character=>!characters.has(character.codePointAt(0)!))) {
      throw new Error(`The PDF font cannot display “${word}”. Choose CSV in Format and select Export results to keep the original text.`)
    }
    const next=line?line+' '+word:word
    if(font.widthOfTextAtSize(next,size)<=width) {line=next;continue}
    if(line) lines.push(line)
    line=''
    for(const character of word) {
      if(line && font.widthOfTextAtSize(line+character,size)>width) {lines.push(line);line=''}
      line+=character
    }
  }
  lines.push(line)
  return lines
}
export async function pdfResults(file:ResultFile) {
  const pdf=await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  const response=await fetch('/fonts/atkinsonhyperlegiblenext.ttf')
  if(!response.ok) throw new Error('The report font is unavailable. Reopen online or choose CSV.')
  const font=await pdf.embedFont(await response.arrayBuffer(),{subset:true})
  const characters=new Set(font.getCharacterSet())
  pdf.setTitle(file.title.event+' · '+file.title.race)
  pdf.setCreator('Derby Deck')
  const widths=[44,43,135,145,116,115,44,76,68]
  const columns=['Place','Car #','Car','Racer','Den','Pack','Heats',file.title.format==='time'?'Time (s)':'Points','Overall']
  let page:PDFPage
  let y=0
  function writeLine(text:string,size:number) {
    for(const part of wrap(text,776,size,font,characters)) {page.drawText(part,{x:32,y,font,size});y-=size+4}
  }
  function newPage(groupName:string) {
    page=pdf.addPage([850,600])
    y=561
    writeLine(file.title.event+' · '+file.title.race,18)
    writeLine(groupName+' · '+file.title.method+' · '+file.title.status,11)
    y-=12
    let x=32
    for(const [i,column] of columns.entries()) {page.drawText(column,{x,y,font,size:10});x+=widths[i]!}
    y-=5;page.drawLine({start:{x:32,y},end:{x:818,y},color:rgb(.55,.6,.6),thickness:1});y-=15
    page.drawText(String(pdf.getPageCount()),{x:806,y:18,font,size:9})
  }
  for(const group of file.divisions) {
    newPage(group.name)
    for(const row of group.rows) {
      const cells=[String(row.place??'—')+(row.tied?' (tie)':''),String(row.number??'—'),row.car,row.racer,row.den,row.pack,String(row.heats),row.score,String(row.overallPlace??'—')]
      const lines=cells.map((c,i)=>wrap(c,widths[i]!-5,10,font,characters))
      const height=Math.max(...lines.map(l=>l.length))*13+6
      if(y-height<28) newPage(group.name)
      let x=32
      for(const [i,cell] of lines.entries()) {
        for(const [j,line] of cell.entries()) page!.drawText(line,{x,y:y-13*j,font,size:10})
        x+=widths[i]!
      }
      y-=height
    }
  }
  if(!pdf.getPageCount()) {newPage(file.title.group);writeLine('No cars entered.',12)}
  const bytes=await pdf.save()
  return new Blob([new Uint8Array(bytes)],{type:'application/pdf'})
}
