// Hand-drawn figures on a 68 × 100 grid. The first three faces share a skeleton.
export const names = ['标准', '圆体', '镂版', '衬线', '粗衬线', '双线']

const sans = [
  'M34 7 C16 7 7 23 7 50 S16 93 34 93 S61 77 61 50 S52 7 34 7Z',
  'M10 25 L34 8 Q39 5 39 10 V93',
  'M8 26 C10 14 20 7 34 7 C49 7 59 16 59 29 Q59 42 43 57 L10 89 Q7 92 11 92 H61',
  'M8 28 C10 15 20 7 34 7 C49 7 58 16 58 28 C58 40 48 48 34 48 H27 M34 48 C51 48 61 56 61 69 C61 84 49 93 33 93 C18 93 9 85 7 73',
  'M48 100 V8 H44 L6 64 V67 H68',
  'M62 8 H14 L11 48 C17 42 23 39 33 39 C50 39 61 50 61 65 S50 93 33 93 C19 93 10 86 7 74',
  'M59 26 C56 14 47 7 35 7 C17 7 7 24 7 52 C7 80 17 93 35 93 C50 93 61 82 61 66 S51 40 35 40 S8 51 8 67',
  'M3 8 H60 V11 L21 97',
  'M34 7 C20 7 10 16 10 28 C10 40 20 48 34 48 S58 40 58 28 S48 7 34 7 Z M34 48 C18 48 7 56 7 70 C7 84 18 93 34 93 S61 84 61 70 S50 48 34 48 Z',
  'M9 74 C12 86 21 93 33 93 C51 93 61 76 61 48 C61 20 51 7 33 7 C18 7 7 18 7 34 S17 60 33 60 S60 49 60 33',
]
const rounded = [...sans]
rounded[4] = 'M48 92 V9 Q48 5 44 10 L8 63 Q5 67 10 67 H61'
rounded[5] = sans[5].replace('M62', 'M55')
rounded[7] = 'M9 8 H58 Q62 8 60 12 L23 92'

const one = 'M15 18 L38 2 Q40 1 42 1 H51 Q54 1 54 4 V97 Q54 100 51 100 H41 Q38 100 38 97 V19 L17 33 Q13 35 13 31 V22 Q13 19 15 18Z'
const two = 'M1 29 C2 11 16 0 35 0 C54 0 67 11 67 28 Q67 43 49 60 L23 86 H65 Q68 86 68 89 V97 Q68 100 65 100 H5 Q2 100 2 97 V89 Q2 86 5 83 L39 49 Q51 37 51 29 C51 19 45 14 34 14 Q19 14 17 29 Q17 32 14 32 H4 Q1 32 1 29Z'

// Bridges split the stencil at the crown, baseline and selected junctions.
const bridges = [
  'M34 -2 V18 M34 82 V102', 'M35.8 0 V36', 'M35 -2 V18 M9 103 L31 81',
  'M34 -2 V18 M34 82 V102', 'M38.3 52 V80 M57.7 52 V80', 'M34 -2 V18 M34 82 V102',
  'M34 29 V51 M34 82 V102', 'M34 -2 V18', 'M34 -2 V18 M34 37 V60 M34 82 V102',
  'M34 -2 V18 M34 49 V71',
]

// Thin hairlines, tapered stems and bracketed feet.
const serif = [
  'M34 0 C13 0 0 20 0 50 S13 100 34 100 S68 80 68 50 S55 0 34 0Z M34 7 C47 7 51 25 51 50 S47 93 34 93 S17 75 17 50 S21 7 34 7Z',
  'M9 16 L34 2 Q37 1 40 1 H43 V84 Q43 92 58 93 V100 H9 V93 Q25 92 25 84 V19 L10 23 Q6 24 6 20 Q6 18 9 16Z',
  'M3 27 C6 10 19 0 36 0 C55 0 65 11 65 27 Q65 45 46 61 L18 83 H64 Q67 83 67 86 L65 100 H3 V89 L31 61 Q47 44 47 28 C47 15 41 10 31 10 Q18 10 11 27 Q10 30 7 30 Q2 30 3 27Z',
  'M5 23 C9 8 21 0 36 0 C54 0 63 10 63 23 Q63 40 42 47 C58 49 67 57 67 70 C67 89 51 100 32 100 Q8 100 1 79 L8 76 Q16 92 31 92 C43 92 49 84 49 71 Q49 52 28 52 H21 V45 Q46 44 46 24 C46 14 41 9 31 9 Q19 9 12 26Z',
  'M2 64 L43 1 H56 V64 H68 V74 H56 V87 Q56 93 66 93 V100 H28 V93 Q39 93 39 87 V74 H2Z M12 64 H39 V22Z',
  'M13 2 H63 L60 17 H20 L17 40 C44 32 66 43 66 66 C66 87 51 100 31 100 Q9 100 2 80 L9 77 Q16 92 30 92 C42 92 48 82 48 69 Q48 41 8 50Z',
  'M60 6 C32 14 20 31 18 49 Q27 39 41 39 C57 39 67 51 67 68 C67 87 54 100 34 100 C13 100 1 84 1 59 Q1 11 59 0Z M18 61 C18 80 23 93 35 93 C45 93 50 84 50 69 C50 55 45 48 35 48 Q25 48 18 58Z',
  'M3 2 H66 V10 C47 45 39 72 36 100 H17 Q23 65 54 17 H21 Q12 17 9 32 H2Z',
  'M44 44 C74 28 63 0 35 0 C16 0 5 11 5 26 Q5 41 23 51 C-12 67 -3 100 32 100 C53 100 66 88 66 71 Q66 55 44 44Z M37 41 Q19 32 19 21 C19 13 25 7 34 7 C52 7 54 28 37 41Z M30 55 Q51 65 51 77 C51 87 43 93 33 93 C13 93 10 69 30 55Z',
  '', // Rotated six
]
const slabOne = 'M7 17 L31 2 H42 V88 H59 V100 H7 V88 H24 V21 L7 29Z'
const slabTwo = 'M2 25 C2 10 17 0 36 0 C55 0 67 11 67 28 Q67 45 46 62 L19 85 H56 V73 H68 V100 H2 V86 L29 61 Q48 43 48 29 C48 16 42 11 31 11 Q22 11 17 16 C25 25 20 35 12 35 Q2 35 2 25Z'

// Parallel rails have open ends and staggered breaks on the 1 and 2.
const rails = [
  'M14 22 L33 9 M14 31 L33 18 M41 2 V98 M49 2 V98',
  'M3 31 Q5 9 29 9 C62 9 65 34 46 53 L9 90 H65 M11 31 Q13 17 29 17 C53 17 55 34 40 48 L2 86 M30 1 C67 1 78 32 52 59 L28 83 M3 98 H65',
]

const path = (data: string) => new Path2D(data)
function figure(ctx: CanvasRenderingContext2D, face: number, n: number) {
  ctx.lineJoin = 'round'
  if (face === 3 || face === 4) {
    const bold = face === 4
    if (n === 9) {
      ctx.translate(68, 100)
      ctx.rotate(Math.PI)
      n = 6
    }
    const outline = path(bold && n === 1 ? slabOne : bold && n === 2 ? slabTwo : serif[n])
    ctx.fill(outline, 'evenodd')
    ctx.lineWidth = bold && n !== 1 && n !== 2 ? 4 : 1
    ctx.stroke(outline)
    return
  }
  if (face === 5) {
    ctx.lineCap = 'round'
    if (n === 1 || n === 2) {
      ctx.lineWidth = 5
      ctx.stroke(path(rails[n - 1]))
    } else {
      const shape = path(rounded[n])
      ctx.lineWidth = 14
      ctx.stroke(shape)
      ctx.globalCompositeOperation = 'destination-out'
      ctx.lineWidth = 4.5
      ctx.stroke(shape)
    }
    return
  }
  if (face === 1) {
    ctx.lineCap = 'round'
    ctx.lineWidth = 14
    ctx.stroke(path(rounded[n]))
  } else if (n === 1 || n === 2) {
    ctx.fill(path(n === 1 ? one : two))
  } else {
    ctx.lineWidth = 15
    ctx.stroke(path(sans[n]))
  }
  if (face === 2) {
    ctx.globalCompositeOperation = 'destination-out'
    ctx.lineWidth = 4.5
    ctx.stroke(path(bridges[n]))
  }
}

// Keep time slots fixed as seconds change. Space the narrow leading 1
// optically against the next digit, as in the two-digit picker samples.
const insetOne = [11, 18, 11, 8, 12, 12]
const step = 79, colon = 32, height = 108
export function ratio(text: string) {
  return [...text].reduce((w, c) => w + (c === ':' ? colon : step), 0) / height
}

export function draw(canvas: HTMLCanvasElement, width: number, face: number, text: string, color: string, alpha = 1) {
  canvas.width = Math.ceil(width)
  const aspect = ratio(text)
  canvas.height = Math.ceil(width / aspect)
  const ctx = canvas.getContext('2d')!
  ctx.scale(canvas.width / (aspect * height), canvas.height / height)
  ctx.translate(text === '12' ? -insetOne[face] : 0, 4)
  ctx.fillStyle = ctx.strokeStyle = color
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === ':') {
      for (const y of [31, 73]) {
        ctx.beginPath()
        ctx.arc(colon / 2, y, face === 4 ? 10 : 8.5, 0, 2 * Math.PI)
        if (face === 5) {
          ctx.lineWidth = 4.5
          ctx.stroke()
        } else ctx.fill()
      }
      ctx.translate(colon, 0)
    } else {
      ctx.save()
      const shift = char === '1' && (i === 0 || text[i - 1] === ':') ? insetOne[face] : 0
      ctx.translate((step - 68) / 2 + shift, 0)
      figure(ctx, face, Number(char))
      ctx.restore()
      ctx.translate(step, 0)
    }
  }
  // Apply opacity once, including where strokes overlap.
  if (alpha < 1) {
    ctx.resetTransform()
    ctx.globalCompositeOperation = 'destination-in'
    ctx.globalAlpha = alpha
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
}
