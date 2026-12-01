<script setup lang="ts">
// Draws one Mermaid diagram in the browser. The diagrams in docs/ set their own
// light fill colours for GitHub, so each sits on a light card in both themes.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'

const props = defineProps<{ code: string }>()
const card = ref<HTMLElement | null>(null)
const svg = ref('')
const failed = ref(false)
// A diagram wider than its card is shrunk to fit it; its button opens it in a
// lightbox filling the viewport, where the reader zooms and pans to read labels.
const natural = ref({ width: 0, height: 0 })
const fitsCard = ref(true)
const id = `mermaid-${useId()}`

function withNaturalWidth(markup: string): string {
  const width = /max-width:\s*([\d.]+)px/.exec(markup)?.[1]
  if (!width) return markup
  const box = /viewBox="([^"]+)"/
    .exec(markup)?.[1]
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  const ratio = box?.[2] && box[3] ? box[3] / box[2] : 1
  natural.value = { width: Number(width), height: Number(width) * ratio }
  return markup.replace('width="100%"', `width="${width}"`)
}

/** Whether the diagram fits its card's content box at its natural width. */
function measure() {
  const el = card.value
  if (!el) return
  const style = getComputedStyle(el)
  const content =
    el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  fitsCard.value = natural.value.width <= content
  if (!open.value) return
  // The opener is gone once the diagram fits its card, so the lightbox goes too.
  if (fitsCard.value) closeLightbox()
  else if (stageSizeChanged()) fit()
}

// --- Lightbox -------------------------------------------------------------
const dialog = ref<HTMLDialogElement | null>(null)
const opener = ref<HTMLButtonElement | null>(null)
const stage = ref<HTMLElement | null>(null)
const open = ref(false)
const view = ref({ scale: 1, x: 0, y: 0 })
const fitScale = ref(1)
const MAX_SCALE = 3
const PADDING = 24
// The lightbox draws its own copy, so its element ids must not repeat the card's.
const lightboxSvg = computed(() => svg.value.replaceAll(id, `${id}-lightbox`))
const zoomPercent = computed(() => Math.round(view.value.scale * 100))
const atMinZoom = computed(() => view.value.scale <= fitScale.value + 1e-6)
const atMaxZoom = computed(() => view.value.scale >= MAX_SCALE - 1e-6)
// Read out only after a button or key, so wheel and pinch don't flood the screen reader.
const announcement = ref('')
const hintId = `${id}-hint`
// The heading above the diagram names its button and lightbox.
const title = ref('')

function announceZoom() {
  announcement.value = `Zoom ${zoomPercent.value}%`
}

/** The text of the nearest heading before the card, without the anchor mark. */
function headingBefore(el: Element): string {
  for (let node = el.previousElementSibling; node; node = node.previousElementSibling) {
    if (/^H[1-6]$/.test(node.tagName))
      return (node.textContent ?? '').replace(/[\u200b#]/g, '').trim()
  }
  return ''
}

async function openLightbox() {
  open.value = true
  await nextTick()
  dialog.value?.showModal()
  fit()
}

function closeLightbox() {
  dialog.value?.close()
}

function onClose() {
  open.value = false
  pointers.clear()
  ;(opener.value ?? card.value)?.focus()
}

/** A click on the dialog itself, not its content, is a click on the backdrop. */
function onDialogClick(event: MouseEvent) {
  if (event.target === dialog.value) closeLightbox()
}

// Mobile browsers fire resize when their toolbars slide; only a new stage size refits.
let stageSize = ''
function stageSizeChanged(): boolean {
  const el = stage.value
  const size = el ? `${el.clientWidth}x${el.clientHeight}` : ''
  const changed = size !== stageSize
  stageSize = size
  return changed
}

/** Shows the whole diagram, centred, as large as the viewport allows. */
function fit() {
  const el = stage.value
  if (!el || el.clientWidth <= 2 * PADDING || el.clientHeight <= 2 * PADDING) return
  const { width, height } = natural.value
  const scale = Math.min(
    (el.clientWidth - 2 * PADDING) / width,
    (el.clientHeight - 2 * PADDING) / height,
    1,
  )
  stageSizeChanged()
  fitScale.value = scale
  view.value = {
    scale,
    x: (el.clientWidth - width * scale) / 2,
    y: (el.clientHeight - height * scale) / 2,
  }
}

function fitAndAnnounce() {
  fit()
  announceZoom()
}

/** Zooms by `factor`, keeping the stage point (cx, cy) where it is. */
function zoomAt(factor: number, cx: number, cy: number) {
  const { scale, x, y } = view.value
  const next = Math.min(MAX_SCALE, Math.max(fitScale.value, scale * factor))
  const ratio = next / scale
  view.value = { scale: next, x: cx - (cx - x) * ratio, y: cy - (cy - y) * ratio }
}

function zoomCentre(factor: number) {
  const el = stage.value
  if (el) zoomAt(factor, el.clientWidth / 2, el.clientHeight / 2)
  announceZoom()
}

function panBy(dx: number, dy: number) {
  const { scale, x, y } = view.value
  view.value = { scale, x: x + dx, y: y + dy }
}

function stagePoint(event: { clientX: number; clientY: number }) {
  const rect = stage.value!.getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

function onWheel(event: WheelEvent) {
  // A trackpad pinch arrives as a wheel event with ctrlKey and small deltas.
  const speed = event.ctrlKey ? 0.01 : 0.002
  const p = stagePoint(event)
  zoomAt(Math.exp(-event.deltaY * speed), p.x, p.y)
}

// Safari sends a trackpad pinch as gesture events with a cumulative scale.
let gestureScale = 1
function onGestureStart() {
  gestureScale = 1
}
function onGestureChange(
  event: Event & { scale?: number; clientX?: number; clientY?: number },
) {
  const scale = event.scale ?? 1
  const p = stagePoint({ clientX: event.clientX ?? 0, clientY: event.clientY ?? 0 })
  zoomAt(scale / gestureScale, p.x, p.y)
  gestureScale = scale
}

// One pointer pans; two pointers pinch-zoom around their midpoint.
const pointers = new Map<number, { x: number; y: number }>()

function onPointerDown(event: PointerEvent) {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  stage.value?.setPointerCapture(event.pointerId)
  pointers.set(event.pointerId, stagePoint(event))
}

function onPointerMove(event: PointerEvent) {
  const previous = pointers.get(event.pointerId)
  if (!previous) return
  const current = stagePoint(event)
  if (pointers.size === 1) {
    panBy(current.x - previous.x, current.y - previous.y)
  } else {
    const other = [...pointers].find(([key]) => key !== event.pointerId)?.[1]
    if (other) {
      const before = Math.hypot(previous.x - other.x, previous.y - other.y)
      const after = Math.hypot(current.x - other.x, current.y - other.y)
      const mid = { x: (current.x + other.x) / 2, y: (current.y + other.y) / 2 }
      panBy((current.x - previous.x) / 2, (current.y - previous.y) / 2)
      if (before > 0) zoomAt(after / before, mid.x, mid.y)
    }
  }
  pointers.set(event.pointerId, current)
}

function onPointerUp(event: PointerEvent) {
  pointers.delete(event.pointerId)
}

const STEP = 60
function onStageKey(event: KeyboardEvent) {
  // Leave browser zoom (Ctrl/Cmd with + - 0) and history keys (Alt + arrows) alone.
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const actions: Record<string, () => void> = {
    '+': () => zoomCentre(1.25),
    '=': () => zoomCentre(1.25),
    '-': () => zoomCentre(0.8),
    '0': fitAndAnnounce,
    ArrowLeft: () => panBy(STEP, 0),
    ArrowRight: () => panBy(-STEP, 0),
    ArrowUp: () => panBy(0, STEP),
    ArrowDown: () => panBy(0, -STEP),
  }
  const action = actions[event.key]
  if (!action) return
  event.preventDefault()
  action()
}

onMounted(async () => {
  const { default: mermaid } = await import('mermaid')
  mermaid.initialize({
    startOnLoad: false,
    theme: 'base',
    securityLevel: 'strict',
    themeVariables: {
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: '14px',
      background: '#fbfbfe',
      edgeLabelBackground: '#fbfbfe',
      lineColor: '#9397ab',
      textColor: '#232532',
    },
    flowchart: { wrappingWidth: 260, padding: 14 },
  })
  try {
    svg.value = withNaturalWidth(
      (await mermaid.render(id, decodeURIComponent(props.code))).svg,
    )
  } catch {
    failed.value = true
  }
  await nextTick()
  if (card.value) title.value = headingBefore(card.value)
  measure()
  window.addEventListener('resize', measure)
})

onBeforeUnmount(() => window.removeEventListener('resize', measure))
</script>

<template>
  <div ref="card" class="mermaid-card" tabindex="-1">
    <button
      v-if="svg && !fitsCard"
      ref="opener"
      type="button"
      class="mermaid-button mermaid-open"
      aria-haspopup="dialog"
      :aria-label="title ? `Enlarge diagram: ${title}` : 'Enlarge diagram'"
      @click="openLightbox"
    >
      Enlarge
    </button>
    <div v-if="svg" class="mermaid-diagram" v-html="svg" />
    <pre v-else-if="failed" class="mermaid-failed">{{ decodeURIComponent(code) }}</pre>
    <div v-else class="mermaid-loading">Drawing the diagram…</div>
    <dialog
      v-if="svg"
      ref="dialog"
      class="mermaid-lightbox"
      :aria-label="title ? `Diagram: ${title}` : 'Diagram'"
      @click="onDialogClick"
      @close="onClose"
    >
      <template v-if="open">
        <div
          ref="stage"
          class="mermaid-stage"
          tabindex="0"
          role="group"
          aria-label="Diagram"
          :aria-describedby="hintId"
          @wheel.prevent="onWheel"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerUp"
          @keydown="onStageKey"
          @gesturestart.prevent="onGestureStart"
          @gesturechange.prevent="onGestureChange"
        >
          <div
            class="mermaid-diagram mermaid-zoom"
            :style="{
              width: `${natural.width}px`,
              height: `${natural.height}px`,
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
            }"
            v-html="lightboxSvg"
          />
        </div>
        <span :id="hintId" class="mermaid-sr-only">
          Drag or use the arrow keys to pan; scroll, pinch or the plus and minus keys to
          zoom; 0 to fit.
        </span>
        <span class="mermaid-sr-only" role="status">{{ announcement }}</span>
        <div class="mermaid-toolbar">
          <button
            type="button"
            class="mermaid-button"
            aria-label="Pan left"
            @click="panBy(STEP, 0)"
          >
            ←
          </button>
          <button
            type="button"
            class="mermaid-button"
            aria-label="Pan up"
            @click="panBy(0, STEP)"
          >
            ↑
          </button>
          <button
            type="button"
            class="mermaid-button"
            aria-label="Pan down"
            @click="panBy(0, -STEP)"
          >
            ↓
          </button>
          <button
            type="button"
            class="mermaid-button"
            aria-label="Pan right"
            @click="panBy(-STEP, 0)"
          >
            →
          </button>
          <button
            type="button"
            class="mermaid-button"
            aria-label="Zoom out"
            :aria-disabled="atMinZoom"
            @click="zoomCentre(0.8)"
          >
            −
          </button>
          <span class="mermaid-zoom-level" aria-hidden="true">{{ zoomPercent }}%</span>
          <button
            type="button"
            class="mermaid-button"
            aria-label="Zoom in"
            :aria-disabled="atMaxZoom"
            @click="zoomCentre(1.25)"
          >
            +
          </button>
          <button type="button" class="mermaid-button" @click="fitAndAnnounce">
            Fit
          </button>
          <button type="button" class="mermaid-button" autofocus @click="closeLightbox">
            Close
          </button>
        </div>
      </template>
    </dialog>
  </div>
</template>
