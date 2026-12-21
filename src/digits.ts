// Custom centre lines in a 68 × 100 design box. Digits use fixed advances.
// Regular and serif are drawn through system font APIs. No font files are copied.
const round = [
  'M34 7 C16 7 7 24 7 50 S16 93 34 93 S61 76 61 50 S52 7 34 7Z',
  'M15 25 L38 8 H41 V92',
  'M9 31 C10 16 21 7 35 7 C50 7 59 16 59 29 Q59 42 45 56 L9 92 H60',
  'M10 27 C12 15 20 7 35 7 C50 7 58 16 58 28 C58 40 48 48 35 48 H29 M35 48 C51 48 61 56 61 69 C61 83 50 93 34 93 C20 93 10 86 7 73',
  'M47 92 V8 H43 L6 64 V67 H62',
  'M57 8 H14 L11 48 C17 42 23 39 33 39 C50 39 60 50 60 65 S50 93 33 93 C20 93 11 86 7 75',
  'M57 25 C53 13 45 7 34 7 C16 7 7 24 7 52 C7 80 16 93 34 93 C50 93 61 82 61 66 S50 40 35 40 S8 51 8 67',
  'M8 8 H60 V11 L23 92',
  'M34 7 C20 7 10 16 10 28 C10 40 20 48 34 48 S58 40 58 28 S48 7 34 7 Z M34 48 C18 48 7 56 7 70 C7 84 18 93 34 93 S61 84 61 70 S50 48 34 48 Z',
  'M11 75 C15 87 23 93 34 93 C52 93 61 76 61 48 C61 20 52 7 34 7 C18 7 7 18 7 34 S18 60 33 60 S60 49 60 33',
]

const square = [
  'M24 7 H44 Q61 7 61 24 V76 Q61 93 44 93 H24 Q7 93 7 76 V24 Q7 7 24 7Z',
  'M11 26 L30 8 H38 V92 M12 92 H62',
  'M7 31 V24 Q7 7 24 7 H44 Q61 7 61 24 V33 Q61 49 44 49 H24 Q7 49 7 66 V92 H67',
  'M7 27 V24 Q7 7 24 7 H44 Q61 7 61 24 V32 Q61 49 44 49 H24 M44 49 Q61 49 61 66 V76 Q61 93 44 93 H24 Q7 93 7 76 V73',
  'M48 99 V1 M6 1 V61 H67',
  'M65 8 H8 V48 H44 Q61 48 61 65 V76 Q61 93 44 93 H24 Q7 93 7 76 V72',
  'M61 26 V24 Q61 7 44 7 H24 Q7 7 7 24 V76 Q7 93 24 93 H44 Q61 93 61 76 V64 Q61 47 44 47 H24 Q7 47 7 64',
  'M2 8 H60 V30 L25 96',
  'M24 49 H44 Q60 49 60 33 V24 Q60 7 43 7 H25 Q8 7 8 24 V33 Q8 49 24 49 Q7 49 7 66 V76 Q7 93 24 93 H44 Q61 93 61 76 V66 Q61 49 44 49',
  'M7 74 V76 Q7 93 24 93 H44 Q61 93 61 76 V24 Q61 7 44 7 H24 Q7 7 7 24 V36 Q7 53 24 53 H44 Q61 53 61 36',
]

const narrow = [
  'M34 7 C16 7 9 16 9 30 V70 C9 84 16 93 34 93 S59 84 59 70 V30 C59 16 52 7 34 7 Z',
  'M7 27 L33 8 H41 V99',
  'M9 33 V28 Q9 7 34 7 Q59 7 59 28 Q59 38 49 49 L10 86 V92 H66',
  'M9 29 Q9 7 34 7 Q59 7 59 28 Q59 49 36 49 H22 M36 49 Q59 49 59 71 Q59 93 34 93 Q9 93 9 70',
  'M49 99 V43 M39 4 L6 68 H67',
  'M64 8 H12 V44 L20 41 Q59 31 59 61 V71 Q59 93 34 93 Q9 93 9 70',
  'M49 5 L16 49 Q9 58 9 68 V72 Q9 93 34 93 Q59 93 59 72 V65 Q59 43 34 43 Q21 43 16 50',
  'M2 8 H59 V19 L23 98',
  'M34 7 Q10 7 10 28 Q10 49 34 49 Q58 49 58 28 Q58 7 34 7 Z M34 49 Q9 49 9 71 Q9 93 34 93 Q59 93 59 71 Q59 49 34 49Z',
  'M19 95 L52 51 Q59 42 59 32 V28 Q59 7 34 7 Q9 7 9 28 V35 Q9 57 34 57 Q47 57 52 50',
]

export const names = ['标准', '纤细', '圆体', '衬线', '紧凑', '方正']
const designs = [
  { step: 76, colon: 31, dot: 9, font: '600 200px system-ui, sans-serif' },
  { step: 77, colon: 30, dot: 5, paths: round, weight: 5, width: 1 },
  { step: 79, colon: 33, dot: 10, paths: round, weight: 18, width: .98 },
  { step: 76, colon: 31, dot: 8, font: '500 200px "Bodoni 72", ui-serif, Georgia, serif' },
  { step: 56, colon: 25, dot: 8, paths: narrow, weight: 15, width: .7 },
  { step: 80, colon: 32, dot: 8, paths: square, weight: 13, width: 1 },
]

export function ratio(index: number, text: string) {
  const { step, colon } = designs[index]
  return (text.includes(':') && text.length > 5 ? 6 * step + 2 * colon : 4 * step + colon) / 104
}

export function draw(canvas: HTMLCanvasElement, width: number, index: number, text: string, color: string, alpha = 1) {
  const style = designs[index]
  canvas.width = Math.ceil(width)
  canvas.height = Math.ceil(width / ratio(index, text))
  const ctx = canvas.getContext('2d')!
  ctx.scale(canvas.height / 104, canvas.height / 104)
  ctx.translate(0, 2)
  ctx.fillStyle = ctx.strokeStyle = color
  ctx.globalAlpha = alpha
  if (style.font) ctx.font = style.font
  for (const char of text) {
    if (char === ':') {
      for (const y of [30, 72]) {
        ctx.beginPath()
        if (style.paths === square) ctx.roundRect(style.colon / 2 - 7, y - 7, 14, 14, 2)
        else ctx.arc(style.colon / 2, y, style.dot, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.translate(style.colon, 0)
      continue
    }
    ctx.save()
    if (style.font) {
      const m = ctx.measureText(char)
      const height = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
      const x = -m.actualBoundingBoxLeft, w = m.actualBoundingBoxRight - x
      ctx.translate(style.step * .5, 50)
      ctx.scale(Math.min(68 / w, 103 / height), 98 / height)
      ctx.fillText(char, -x - w / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2)
    } else {
      const r = style.paths === round
      ctx.translate(style.step / 2, 50)
      ctx.scale(style.width!, r ? 99 / (86 + style.weight!) : .98)
      ctx.translate(-34, -50)
      ctx.lineCap = r ? 'round' : 'butt'
      ctx.lineJoin = r ? 'round' : 'miter'
      ctx.lineWidth = style.weight!
      ctx.stroke(new Path2D(style.paths![+char]))
    }
    ctx.restore()
    ctx.translate(style.step, 0)
  }
}
