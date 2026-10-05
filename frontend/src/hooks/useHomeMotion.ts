import { useLayoutEffect, useRef } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

// 90% of the drawn size, like the CSS (postcss.config.js)
const RING_CARD_WIDTH = 468
const RING_GAP = 48
const SINK = 56
const CARD_SCROLL = 300
const FLY_GAP = 40
const RING_LENGTH = 3.6
const SCRUB = 1
const DRIVE_LENGTH = 500
const DRIVE_DEPTH = 800
const DRIVE_PERSPECTIVE = 1200

function layoutTop(element: HTMLElement) {
  let top = 0
  let current: HTMLElement | null = element
  while (current) {
    top += current.offsetTop
    current = current.offsetParent instanceof HTMLElement ? current.offsetParent : null
  }
  return top
}

function children(element: HTMLElement) {
  return Array.from(element.children) as HTMLElement[]
}

function flyThrough(section: HTMLElement, grid: HTMLElement, next: HTMLElement) {
  const cards = children(grid)
  const rest = Array.from(section.querySelectorAll<HTMLElement>('[data-home-fade]'))
  const slot = section.querySelector<HTMLElement>('[data-home-slot]')!
  gsap.set(section, { zIndex: 2, pointerEvents: 'none' })
  // each card, the suburb switcher and the notes stay clickable until they fade out below
  gsap.set([...cards, slot, ...rest], { pointerEvents: 'auto' })
  const tail = grid.getBoundingClientRect().bottom - section.getBoundingClientRect().top + FLY_GAP
  const length = cards.length * CARD_SCROLL + tail
  gsap.set(next, { marginTop: () => -section.offsetHeight })
  gsap.set(grid, { perspective: 1200 })
  gsap.set(cards, { transformOrigin: '50% 50%' })
  const timeline = gsap.timeline({
    scrollTrigger: {
      trigger: section,
      start: 'top top',
      end: `+=${length}`,
      pin: true,
      scrub: SCRUB,
      anticipatePin: 1,
      invalidateOnRefresh: true,
    },
  })
  gsap.set(section.parentElement, { pointerEvents: 'none' })
  timeline.to(rest, { opacity: 0, ease: 'power1.in', duration: CARD_SCROLL }, 0)
  timeline.set(rest, { pointerEvents: 'none' }, CARD_SCROLL / 2)
  cards.forEach((card, index) => {
    const at = index * CARD_SCROLL
    timeline.to(card, { z: 900, y: -40, ease: 'power2.in', duration: CARD_SCROLL }, at)
    timeline.to(card, { opacity: 0, filter: 'blur(16px)', ease: 'power1.in', duration: CARD_SCROLL * 0.6 }, at + CARD_SCROLL * 0.4)
    timeline.set(card, { pointerEvents: 'none' }, at + CARD_SCROLL * 0.7)
  })
  timeline.to({}, { duration: tail })
  const travel = () => {
    const navTop = document.querySelector('.navbar')!.getBoundingClientRect().top
    return slot.getBoundingClientRect().top - section.getBoundingClientRect().top - navTop
  }
  gsap.to(slot, {
    y: () => -travel(),
    ease: 'none',
    scrollTrigger: {
      trigger: section,
      start: 'top top',
      end: () => `+=${travel()}`,
      scrub: true,
      invalidateOnRefresh: true,
    },
  })
}

function dealIn(container: HTMLElement) {
  const cards = children(container)
  const clear = () => gsap.set(cards, { clearProps: 'transform,opacity,transition,willChange' })
  const moving = () => gsap.set(cards, { transition: 'none', willChange: 'transform,opacity' })
  gsap.set(container, { position: 'relative' })
  moving()
  const timeline = gsap.timeline({
    onStart: moving,
    scrollTrigger: {
      trigger: container,
      start: () => layoutTop(container) - window.innerHeight,
      end: () => layoutTop(container) - window.innerHeight * 0.65,
      scrub: 0.45,
      invalidateOnRefresh: true,
      onEnter: moving,
      onEnterBack: moving,
    },
  })
  timeline.fromTo(
    cards,
    {
      x: (index: number, card: HTMLElement) =>
        container.clientWidth / 2 - card.offsetLeft - card.offsetWidth / 2 + (index - (cards.length - 1) / 2) * 22,
      y: (index: number, card: HTMLElement) => cards[0].offsetTop - card.offsetTop + 24 + index * 20,
      rotation: (index: number) => (index - (cards.length - 1) / 2) * 5,
      rotationX: 9,
      transformPerspective: 1400,
      opacity: 0,
    },
    { opacity: 1, ease: 'power1.out', duration: 0.4, stagger: 0.05 },
    0,
  )
  timeline.to(
    cards,
    { x: 0, y: 0, rotation: 0, rotationX: 0, ease: 'power2.out', duration: 1, stagger: 0.055, onComplete: clear },
    0.4,
  )
  const finish = () => {
    timeline.scrollTrigger!.kill(false, true)
    timeline.progress(1)
    clear()
  }
  container.addEventListener('focusin', finish)
  return () => container.removeEventListener('focusin', finish)
}

function driveIn(section: HTMLElement, grid: HTMLElement) {
  const wrappers = Array.from(grid.querySelectorAll<HTMLElement>(':scope > .reveal'))
  gsap.set(grid, { perspective: DRIVE_PERSPECTIVE })
  gsap.set(wrappers, {
    y: 0,
    opacity: 1,
    transition: 'none',
    willChange: 'transform, filter',
    transformOrigin: '50% 50%',
  })
  const side = (index: number) => (index === 0 ? -1 : 1)
  const shrink = DRIVE_PERSPECTIVE / (DRIVE_PERSPECTIVE + DRIVE_DEPTH)
  const offscreen = (index: number, wrapper: HTMLElement) =>
    side(index) * (window.innerWidth / shrink / 2 + wrapper.offsetWidth)

  const timeline = gsap.timeline({
    scrollTrigger: {
      trigger: section,
      start: 'top 40px',
      end: `+=${DRIVE_LENGTH}`,
      pin: true,
      scrub: SCRUB,
      anticipatePin: 1,
      invalidateOnRefresh: true,
    },
  })
  timeline.fromTo(
    wrappers,
    {
      x: offscreen,
      y: 180,
      z: -DRIVE_DEPTH,
      rotationY: (index: number) => side(index) * 55,
      rotationZ: (index: number) => side(index) * -24,
      opacity: 0.55,
      filter: 'blur(3px)',
    },
    { x: 0, ease: 'power2.out', duration: 0.8 },
    0,
  )
  timeline.to(wrappers, { z: 0, ease: 'power1.inOut', duration: 0.75, stagger: 0.04 }, 0)
  timeline.to(wrappers, { y: 0, ease: 'sine.inOut', duration: 0.7, stagger: 0.04 }, 0.05)
  timeline.to(wrappers, { opacity: 1, filter: 'blur(0px)', ease: 'power1.out', duration: 0.3 }, 0.05)
  timeline.to(
    wrappers,
    { rotationY: 0, rotationZ: 0, ease: 'power2.inOut', duration: 0.75, stagger: { each: 0.05, from: 'end' } },
    0.05,
  )
  timeline.fromTo(
    wrappers,
    { rotationX: 0 },
    { rotationX: (index: number) => side(index) * 9, ease: 'sine.inOut', duration: 0.12, yoyo: true, repeat: 5, immediateRender: false },
    0,
  )
  timeline.to(wrappers, { rotationX: 0, ease: 'power2.out', duration: 0.1 }, 0.72)
}

function sinkUnder(outgoing: HTMLElement, section: HTMLElement, incoming: HTMLElement) {
  gsap.set(section, { clipPath: 'inset(0 -64px 0 -64px)' })
  gsap.fromTo(outgoing, { y: 0 }, {
    y: SINK,
    ease: 'none',
    immediateRender: false,
    scrollTrigger: {
      trigger: incoming,
      start: 'top 80%',
      end: 'top 25%',
      scrub: 0.45,
      invalidateOnRefresh: true,
    },
  })
}

function spinRing(section: HTMLElement, stage: HTMLElement, ring: HTMLElement) {
  const cards = children(ring)
  const last = cards.length - 1

  gsap.set(stage.parentElement, {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.5fr)',
    alignItems: 'center',
    columnGap: 48,
  })
  gsap.set(stage, { marginTop: 0, perspective: 1600 })
  gsap.set(cards, {
    position: 'absolute',
    top: 0,
    left: '50%',
    width: Math.min(RING_CARD_WIDTH, stage.clientWidth),
    xPercent: -50,
    backfaceVisibility: 'hidden',
    transition: 'none',
  })
  const height = Math.max(...cards.map((card) => card.offsetHeight))
  const radius = height / 2 + RING_GAP
  cards.forEach((card, index) => {
    const angle = -index * 90
    const radians = (angle * Math.PI) / 180
    gsap.set(card, {
      y: -radius * Math.sin(radians),
      z: radius * Math.cos(radians),
      rotationX: angle,
      opacity: index === 0 ? 1 : 0,
    })
  })
  gsap.set(ring, {
    display: 'block',
    position: 'relative',
    height,
    transformStyle: 'preserve-3d',
  })

  const turn = 1 / last
  const timeline = gsap.timeline({
    scrollTrigger: {
      trigger: section,
      start: 'center center',
      end: () => `+=${window.innerHeight * RING_LENGTH}`,
      pin: true,
      scrub: SCRUB,
      anticipatePin: 1,
      invalidateOnRefresh: true,
    },
  })
  timeline.to({}, { duration: 0.12 })
  timeline.to(ring, { rotationX: 90 * last, ease: 'none', duration: 1 }, 0.12)
  cards.forEach((card, index) => {
    if (index > 0) timeline.to(card, { opacity: 1, ease: 'sine.out', duration: turn }, 0.12 + (index - 1) * turn)
    if (index < last) timeline.to(card, { opacity: 0, ease: 'sine.in', duration: turn }, 0.12 + index * turn)
  })
  timeline.to({}, { duration: 0.12 })
}

export function useHomeMotion() {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const root = ref.current!

    const media = gsap.matchMedia()
    media.add(
      '(min-width: 1024px) and (min-height: 700px) and (prefers-reduced-motion: no-preference)',
      () => {
        const section = (name: string) => root.querySelector<HTMLElement>(`[data-home-section="${name}"]`)!
        const cards = (name: string) => root.querySelector<HTMLElement>(`[data-home-cards="${name}"]`)!
        const whyStage = root.querySelector<HTMLElement>('[data-home-stage="why"]')!

        flyThrough(section('summary'), cards('summary'), section('comparison'))
        sinkUnder(cards('comparison'), section('comparison'), section('goal'))
        driveIn(section('comparison'), cards('comparison'))
        spinRing(section('why'), whyStage, cards('why'))
        gsap.set(section('next'), { marginTop: -66 })
        const stopDeal = dealIn(cards('next'))
        const normalizer = ScrollTrigger.normalizeScroll(true)

        let frame = 0
        const observer = new ResizeObserver(() => {
          cancelAnimationFrame(frame)
          frame = requestAnimationFrame(() => {
            ScrollTrigger.sort()
            ScrollTrigger.refresh()
          })
        })
        observer.observe(root)

        return () => {
          observer.disconnect()
          cancelAnimationFrame(frame)
          stopDeal()
          normalizer?.kill()
        }
      },
      root,
    )

    return () => media.revert()
  }, [])

  return ref
}
