import { type RefObject, useLayoutEffect, useRef } from 'react'

const VERTEX = `
attribute vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }
`

/*
 * Hot air bends light. The picture is not moved: each pixel looks at a slightly wrong place in it,
 * and the air that decides where drifts upward. The nearer the ground the letters stand on, the hotter.
 */
const FRAGMENT = `
precision highp float;
uniform vec2 uSize;     // CSS px
uniform float uScale;   // device px per CSS px
uniform float uTime;
uniform vec4 uBox;      // the picture: x, y, w, h in CSS px, y down
uniform float uBase;    // where the letters stand, as a share of the picture's height
uniform vec3 uInk;
uniform sampler2D uMark;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y) * 2.0 - 1.0;
}
float mark(vec2 p) {
  vec2 q = (p - uBox.xy) / uBox.zw;
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 0.0;
  return texture2D(uMark, q).a;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uSize.y * uScale - gl_FragCoord.y) / uScale;
  float unit = uBox.z / 300.0;
  vec2 s = p / unit;
  float ground = uBox.y + uBox.w * uBase;

  // The heat comes and goes
  float breath = 0.5 - 0.5 * cos(uTime * 6.2832 / 9.0);
  float force = mix(0.12, 0.36, breath * breath);

  float up = uTime * 34.0;
  float slow = noise(vec2(s.x * 0.011, (s.y + up) * 0.030));
  float mid = noise(vec2(s.x * 0.024 + 7.0, (s.y + up * 1.5) * 0.072));
  float fine = noise(vec2(s.x * 0.060 + 31.0, (s.y + up * 2.1) * 0.170));
  float air = slow + 0.55 * mid + 0.22 * fine;

  float above = clamp((p.y - uBox.y) / (ground - uBox.y), 0.0, 1.0);
  float heat = force * mix(0.05, 1.0, above * above);

  vec2 bend = vec2(air * 11.0, (mid + 0.6 * slow) * 5.0) * unit * heat;
  float grain = hash(floor(gl_FragCoord.xy));
  float smear = 4.0 * unit * heat * (0.4 + abs(mid));
  float ink = 0.0;
  for (int i = 0; i < 7; i++) {
    float k = (float(i) + grain) / 3.5 - 1.0;
    ink += mark(p + bend + vec2(0.35 * k * air, k) * smear);
  }
  ink /= 7.0;

  gl_FragColor = vec4(uInk * ink, ink);
}
`

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null
}

const CONTEXT: WebGLContextAttributes = {
  alpha: true,
  antialias: false,
  powerPreference: 'low-power'
}

/** Returns a function that draws one moment, or null where WebGL is missing */
function createHaze(
  canvas: HTMLCanvasElement,
  picture: HTMLImageElement,
  place: HTMLElement,
  base: number
) {
  const gl = canvas.getContext('webgl', CONTEXT)
  if (!gl) return null
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX)
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)
  const program = gl.createProgram()
  if (!vertex || !fragment || !program) return null
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  // biome-ignore lint/correctness/useHookAtTopLevel: WebGL's useProgram is not a React hook
  gl.useProgram(program)

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const corner = gl.getAttribLocation(program, 'a')
  gl.enableVertexAttribArray(corner)
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)

  gl.enable(gl.SCISSOR_TEST)

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  // Brought down near the size it is shown at: a small logo would otherwise come out ragged
  const shown = place.getBoundingClientRect().width * Math.min(window.devicePixelRatio || 1, 2)
  const sized = document.createElement('canvas')
  sized.width = Math.min(picture.naturalWidth, Math.ceil(shown * 2))
  sized.height = Math.round((sized.width * picture.naturalHeight) / picture.naturalWidth)
  const pen = sized.getContext('2d')
  if (!pen) return null
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(picture, 0, 0, sized.width, sized.height)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sized)

  const at = (name: string) => gl.getUniformLocation(program, name)
  const [uSize, uScale, uTime, uBox] = [at('uSize'), at('uScale'), at('uTime'), at('uBox')]
  gl.uniform1f(at('uBase'), base)
  const ink =
    getComputedStyle(canvas)
      .color.match(/[\d.]+/g)
      ?.map(Number) ?? []
  gl.uniform3f(at('uInk'), (ink[0] ?? 0) / 255, (ink[1] ?? 0) / 255, (ink[2] ?? 0) / 255)

  return (seconds: number) => {
    const frame = canvas.getBoundingClientRect()
    const box = place.getBoundingClientRect()
    const scale = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.round(frame.width * scale)
    const height = Math.round(frame.height * scale)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    gl.viewport(0, 0, width, height)
    // Only the band the haze can reach is worked out
    const top = Math.max(0, box.top - frame.top - box.width * 0.06)
    const bottom = Math.min(frame.height, box.bottom - frame.top + box.width * 0.06)
    gl.scissor(0, height - Math.round(bottom * scale), width, Math.round((bottom - top) * scale))
    gl.uniform2f(uSize, frame.width, height / scale)
    gl.uniform1f(uScale, scale)
    gl.uniform1f(uTime, seconds)
    gl.uniform4f(uBox, box.left - frame.left, box.top - frame.top, box.width, box.height)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
}

const FRAME_MS = 1000 / 30
/** How fast the haze's own clock runs. The times below, but for the rest, are on that clock */
const SPEED = 0.5
/** Where in its cycle the haze is when it appears: plainly there, and still growing */
const STARTS_AT_MS = 2800
/** One cycle; must match the 9.0 in the shader */
const CYCLE_MS = 9000
/** A screen left alone stops drawing after about this long, to spare the battery */
const RESTS_AFTER_MS = 60_000

const WAKES = ['pointermove', 'pointerdown', 'keydown', 'resize'] as const

/**
 * Covers its parent and shows the picture through hot air, from the very first frame. The element
 * in `place` gives the position and the size, and is what is seen instead when motion is unwanted
 * or impossible.
 */
export function HeatHaze({
  place,
  picture,
  base,
  rests = false
}: {
  place: RefObject<HTMLElement | null>
  picture: HTMLImageElement
  base: number
  /** For a screen that may stay open for hours: comes to rest until someone touches it */
  rests?: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  // Before the browser paints, so that the still picture never flashes up first
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    const still = place.current
    if (!canvas || !still) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    // Asked before the still picture is hidden: without WebGL it is all there is to see
    if (!canvas.getContext('webgl', CONTEXT)) return

    let request = 0
    let elapsed = STARTS_AT_MS
    let last = 0
    let touched = elapsed
    let resting = false
    let draw: ((seconds: number) => void) | null = null

    const showStill = () => {
      cancelAnimationFrame(request)
      resting = false
      still.style.opacity = ''
      canvas.hidden = true
    }
    const tick = (now: number) => {
      request = requestAnimationFrame(tick)
      if (now - last < FRAME_MS - 2) return
      // A page brought back from the background goes on from where it was
      elapsed += last ? Math.min(now - last, 100) * SPEED : 0
      last = now
      draw?.(elapsed / 1000)
      // Only where the haze is at its weakest, so that nothing is seen to stop
      if (rests && elapsed - touched > RESTS_AFTER_MS * SPEED && elapsed % CYCLE_MS < 100) {
        cancelAnimationFrame(request)
        resting = true
      }
    }
    const wake = () => {
      touched = elapsed
      if (!resting) return
      resting = false
      last = 0
      request = requestAnimationFrame(tick)
    }
    const start = () => {
      draw = createHaze(canvas, picture, still, base)
      if (!draw) return showStill()
      draw(elapsed / 1000)
      request = requestAnimationFrame(tick)
    }

    canvas.hidden = false
    still.style.opacity = '0'
    if (rests) for (const type of WAKES) window.addEventListener(type, wake)
    canvas.addEventListener('webglcontextlost', showStill)
    picture.addEventListener('error', showStill)
    if (picture.complete) {
      if (picture.naturalWidth > 0) start()
      else showStill()
    } else {
      picture.addEventListener('load', start, { once: true })
    }

    return () => {
      cancelAnimationFrame(request)
      for (const type of WAKES) window.removeEventListener(type, wake)
      canvas.removeEventListener('webglcontextlost', showStill)
      picture.removeEventListener('error', showStill)
      picture.removeEventListener('load', start)
      still.style.opacity = ''
      // Browsers allow only a few of these at a time, and the list comes and goes with every note
      setTimeout(() => {
        if (canvas.isConnected) return
        canvas.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext()
      })
    }
  }, [place, picture, base, rests])

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 h-full w-full text-[var(--kagero-text)]"
    />
  )
}
