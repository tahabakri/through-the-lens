import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'

import portraitSvg from './assets/portrait.svg?raw'
import revealImage from './assets/reveal.jpg'
import './style.css'

const SVG_NS = 'http://www.w3.org/2000/svg'
const XLINK_NS = 'http://www.w3.org/1999/xlink'
const VIEWBOX = 1254 // the illustration is 1254 × 1254

// Knobs worth tweaking.
const settings = {
  image: revealImage, // what fades in inside the lenses — swap for any image
  glares: 3, // light streaks swept across each lens
  zoom: 8, // final scale of the portrait as we push into the glasses
  background: '#e8553a', // warm coral spotlight backdrop
  lensColor: '#e8553a', // lenses recoloured to the backdrop → read as empty glass
  tint: '#ef5a3c', // coral wash laid over the revealed scene so it stays on-brand
  tintStrength: 0.82, // how strongly the wash recolours the scene (0–1)
}

gsap.registerPlugin(ScrollTrigger)

function init() {
  const stage = document.getElementById('stage')
  const line = document.getElementById('reveal-line')
  if (!stage) return

  // ---------------------------------------------------------------------------
  // Inject the illustration, then wrap everything in a zoom group so we can
  // scale toward the glasses in SVG user-space (via GSAP's svgOrigin).
  // ---------------------------------------------------------------------------
  stage.innerHTML = portraitSvg
  const svg = stage.querySelector('svg')
  if (!svg) return
  svg.setAttribute('preserveAspectRatio', 'xMidYMax meet') // bottom-anchor: she stands on the floor

  // Warm coral backdrop — recolour the illustration's built-in yellow fill so
  // the spotlight reads coral (per the effect).
  const bgPath = svg.querySelector('path[fill="#fdc502"]')
  if (bgPath) bgPath.setAttribute('fill', settings.background)

  const zoom = document.createElementNS(SVG_NS, 'g')
  while (svg.firstChild) zoom.appendChild(svg.firstChild)
  const defs = document.createElementNS(SVG_NS, 'defs')
  svg.appendChild(defs)
  svg.appendChild(zoom)
  zoom.style.willChange = 'transform' // promote the zoom group to its own layer

  // ---------------------------------------------------------------------------
  // Find the two lenses (marked class="lens" in the asset) and measure them.
  // ---------------------------------------------------------------------------
  let lenses = Array.from(svg.querySelectorAll('path.lens'))
  if (lenses.length === 0) lenses = Array.from(svg.querySelectorAll('path[fill="#010100"]'))

  // Root-space box = local getBBox + the path's own (pure-translate) transform.
  const measured = lenses.map((lens) => {
    const bb = lens.getBBox()
    const m = lens.transform.baseVal.consolidate()?.matrix
    const tx = m ? m.e : 0
    const ty = m ? m.f : 0
    return { lens, box: { x: bb.x + tx, y: bb.y + ty, w: bb.width, h: bb.height } }
  })

  // Zoom focus = midpoint between the two lens centres.
  const centers = measured.map(({ box }) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 }))
  const focus = centers.length
    ? {
        x: centers.reduce((s, c) => s + c.x, 0) / centers.length,
        y: centers.reduce((s, c) => s + c.y, 0) / centers.length,
      }
    : { x: VIEWBOX / 2, y: VIEWBOX * 0.42 }

  // ONE continuous scene behind the glasses: the reveal image spans the union of
  // both lenses, so each lens is a window onto its own slice of the same image
  // (left lens = left of the view, right lens = right) — not two identical copies.
  const minX = Math.min(...measured.map((d) => d.box.x))
  const minY = Math.min(...measured.map((d) => d.box.y))
  const maxX = Math.max(...measured.map((d) => d.box.x + d.box.w))
  const maxY = Math.max(...measured.map((d) => d.box.y + d.box.h))
  const scene = { x: minX, y: minY, w: maxX - minX, h: maxY - minY }

  // ---------------------------------------------------------------------------
  // Rebuild each lens into a clipped "window": the dark lens stays as the closed
  // state, with the shared scene image + sweeping glares clipped to its outline.
  // ---------------------------------------------------------------------------
  const images = []
  const glareEls = []
  const glares = []

  measured.forEach(({ lens, box }, i) => {
    // Recolour the lens to the coral backdrop so it reads as empty glass until
    // the scene fades in (per the effect — not a black sunglass lens).
    lens.setAttribute('fill', settings.lensColor)

    // Clip path: a clone of the real lens outline (keep its transform).
    const clip = document.createElementNS(SVG_NS, 'clipPath')
    const clipId = `lens-clip-${i}`
    clip.setAttribute('id', clipId)
    const clone = lens.cloneNode(true)
    clone.removeAttribute('class')
    clip.appendChild(clone)
    defs.appendChild(clip)

    const group = document.createElementNS(SVG_NS, 'g')
    group.setAttribute('clip-path', `url(#${clipId})`)
    group.style.isolation = 'isolate' // keep blend modes contained to this lens

    // The revealed scene — positioned to the SHARED scene box so the two lenses
    // show one continuous image. Hidden until we're deep in.
    const img = document.createElementNS(SVG_NS, 'image')
    img.setAttributeNS(XLINK_NS, 'xlink:href', settings.image)
    img.setAttribute('href', settings.image)
    img.setAttribute('x', scene.x)
    img.setAttribute('y', scene.y)
    img.setAttribute('width', scene.w)
    img.setAttribute('height', scene.h)
    img.setAttribute('preserveAspectRatio', 'xMidYMid slice')
    group.appendChild(img)
    images.push(img)

    // Coral wash over the scene — recolours it to the brand tone (the look in
    // the reference). `color` blend keeps the scene's light/shade, swaps its hue.
    const tintRect = document.createElementNS(SVG_NS, 'rect')
    tintRect.setAttribute('x', scene.x)
    tintRect.setAttribute('y', scene.y)
    tintRect.setAttribute('width', scene.w)
    tintRect.setAttribute('height', scene.h)
    tintRect.setAttribute('fill', settings.tint)
    tintRect.setAttribute('fill-opacity', settings.tintStrength)
    tintRect.style.mixBlendMode = 'color'
    group.appendChild(tintRect)
    images.push(tintRect) // fades in together with the image

    // Sweeping glare bands (per lens).
    const bandW = box.w * 0.16
    const sweep = box.w + bandW * 3 // travel fully across + off both edges
    const cx = box.x + box.w / 2
    const cy = box.y + box.h / 2
    for (let g = 0; g < settings.glares; g++) {
      const rect = document.createElementNS(SVG_NS, 'rect')
      const startX = box.x - bandW * 2 + (g * box.w) / settings.glares
      rect.setAttribute('x', startX)
      rect.setAttribute('y', box.y - box.h * 0.4)
      rect.setAttribute('width', bandW)
      rect.setAttribute('height', box.h * 1.8)
      rect.setAttribute('fill', '#ffffff')
      rect.setAttribute('transform', `rotate(-18 ${cx} ${cy})`)
      group.appendChild(rect)
      glareEls.push(rect)
      glares.push({ el: rect, startX, sweep })
    }

    // Drop the window in right after the lens (keeps the dark glass beneath).
    lens.after(group)
  })

  // Hide the things we'll reveal (set before first paint to avoid a flash).
  gsap.set(images, { opacity: 0 })
  gsap.set(glareEls, { opacity: 0 })

  // Headline → individual words.
  let words = []
  if (line) {
    const parts = line.textContent.trim().split(/\s+/)
    line.innerHTML = parts.map((w) => `<span class="word">${w}</span>`).join(' ')
    words = line.querySelectorAll('.word')
  }

  // ---------------------------------------------------------------------------
  // Reduced-motion / no-rig fallback: show a static, partly-zoomed end state.
  // ---------------------------------------------------------------------------
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    gsap.set(zoom, { scale: 2.2, svgOrigin: `${focus.x} ${focus.y}` })
    gsap.set(images, { opacity: 1 })
    gsap.set(words, { opacity: 1, yPercent: 0 })
    return
  }

  // ---------------------------------------------------------------------------
  // Smooth scroll (Lenis) wired to GSAP's ticker + ScrollTrigger.
  // ---------------------------------------------------------------------------
  const lenis = new Lenis({ lerp: 0.1, smoothWheel: true })
  lenis.on('scroll', ScrollTrigger.update)
  gsap.ticker.add((t) => lenis.raf(t * 1000))
  gsap.ticker.lagSmoothing(0)

  gsap.set(words, { opacity: 0, yPercent: 60 })

  // ---------------------------------------------------------------------------
  // One scrubbed timeline pinned across a few screens of scroll.
  // ---------------------------------------------------------------------------
  const tl = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: {
      trigger: '#spotlight',
      start: 'top top',
      end: '+=420%',
      pin: true,
      scrub: true,
      anticipatePin: 1,
    },
  })

  // Glares sweep across the glass and finish a touch early.
  glares.forEach(({ el, startX, sweep }) => {
    tl.fromTo(
      el,
      { attr: { x: startX }, opacity: 0 },
      { attr: { x: startX + sweep }, opacity: 0.55, duration: 0.5, ease: 'power1.inOut' },
      0,
    )
    tl.to(el, { opacity: 0, duration: 0.16 }, 0.42)
  })

  // Push the whole portrait into the glasses.
  tl.to(zoom, { scale: settings.zoom, svgOrigin: `${focus.x} ${focus.y}`, ease: 'power2.in', duration: 1 }, 0)

  // The scene inside the lens fades in across the back half.
  tl.to(images, { opacity: 1, duration: 0.42 }, 0.5)

  // Headline reveals word by word near the very end.
  tl.to(words, { opacity: 1, yPercent: 0, stagger: 0.05, duration: 0.25 }, 0.78)

  window.addEventListener('resize', () => ScrollTrigger.refresh())
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init)
} else {
  init()
}
