const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')
const ts = require('typescript')

const root = path.resolve(__dirname, '../src')
const noop = () => {}
const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
function load(file, dependencies = {}) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText
  vm.runInNewContext(code, {
    exports,
    require(id) {
      if (id in dependencies) return dependencies[id]
      if (id === 'lucide-react') return new Proxy({}, { get: (_, name) => name })
      if (id.startsWith('@/components/') || id.startsWith('@/pages/')) {
        const name = id.split('/').at(-1)
        return { [name]: name }
      }
      throw new Error(`Unmocked dependency: ${id}`)
    },
    window: { matchMedia: () => ({ matches: true }), location: {}, innerHeight: 900 },
    document: { getElementById: () => ({ focus: noop }) },
  }, { filename: file })
  return exports
}

// Runs real component functions with deterministic state/ref/effect lifecycles.
// Child UI and map/network boundaries are stubs; no DOM, HTTP or backend is used.
function component(file, name, props, dependencies = {}) {
  const slots = []
  const effects = new Map()
  let cursor = 0, dirty = false, tree
  const changed = (before, after) => !before || !after || after.some((value, i) => value !== before[i])
  const react = {
    useState(initial) {
      const at = cursor++
      if (!slots[at]) {
        const state = { value: typeof initial === 'function' ? initial() : initial }
        state.set = (value) => {
          const next = typeof value === 'function' ? value(state.value) : value
          if (!Object.is(next, state.value)) { state.value = next; dirty = true }
        }
        slots[at] = state
      }
      return [slots[at].value, slots[at].set]
    },
    useRef(initial) { return slots[cursor++] ??= { current: initial } },
    useEffect(fn, deps) {
      const at = cursor++, previous = slots[at]
      if (changed(previous?.deps, deps)) {
        slots[at] = { deps, cleanup: previous?.cleanup }
        effects.set(at, fn)
      }
    },
    useMemo(fn, deps) {
      const at = cursor++
      if (changed(slots[at]?.deps, deps)) slots[at] = { deps, value: fn() }
      return slots[at].value
    },
    useCallback(fn, deps) { return react.useMemo(() => fn, deps) },
  }
  const jsx = (type, values) => {
    if (values?.ref && !values.ref.current) values.ref.current = { focus: noop, scrollIntoView: noop }
    return { type, props: values }
  }
  const render = load(file, { ...dependencies, react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' } })[name]
  function flush() {
    let attempts = 0
    do {
      if (++attempts > 30) throw new Error('Render did not settle')
      dirty = false
      cursor = 0
      tree = render(props)
      if (dirty) continue
      const pending = [...effects]
      effects.clear()
      for (const [at, fn] of pending) { slots[at].cleanup?.(); slots[at].cleanup = fn() }
    } while (dirty)
    return tree
  }
  function nodes(value = tree, found = []) {
    if (Array.isArray(value)) value.forEach((item) => nodes(item, found))
    else if (value && typeof value === 'object' && value.type) {
      found.push(value)
      if (value.props?.children !== undefined) nodes(value.props.children, found)
      if (value.props?.actions !== undefined) nodes(value.props.actions, found)
    }
    return found
  }
  const api = {
    props, flush, nodes,
    get: (type) => nodes().find((node) => node.type === type || node.type.name === type),
    button: (text) => nodes().find((node) => node.type === 'button' && JSON.stringify(node.props.children).includes(text)),
    async tick() { await Promise.resolve(); await Promise.resolve(); flush() },
  }
  flush()
  return api
}

class FakeMap {
  listeners = new Map()
  zoom = 16
  settled = true
  screen = { x: 100, y: 100 }
  building = false
  flights = []
  sources = Object.fromEntries(['overture', 'openmaptiles'].map((id) => [id, {
    maxzoom: 14, tileSize: 512, url: `${id}.json`,
    setUrl: () => this.emit('sourcedataloading', { sourceId: id }),
  }]))
  on(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, new Set()); this.listeners.get(type).add(fn); return this }
  off(type, fn) { this.listeners.get(type)?.delete(fn); return this }
  emit(type, data = {}) { for (const fn of [...(this.listeners.get(type) ?? [])]) fn({ type, ...data }) }
  getSource(id) { return this.sources[id] }
  getZoom() { return this.zoom }
  loaded() { return this.settled }
  getLayer(id) { return { id } }
  getStyle() { return { layers: [{ id: 'road', type: 'line', 'source-layer': 'transportation' }] } }
  queryRenderedFeatures(_point, options) { return this.building && options.layers.includes('building') ? [{}] : [] }
  project() { return this.screen }
  getCanvas() { return { clientWidth: 500, clientHeight: 400 } }
  getCenter() { return { lat: -37.81, lng: 144.96 } }
  triggerRepaint() {}
  jumpTo() {}
  flyTo(options) { this.flights.push(options) }
}
class Marker {
  setLngLat() { return this }
  addTo() { return this }
  remove() {}
}
const A = { lat: -37.81, lng: 144.96 }
const B = { lat: -37.92, lng: 145.13 }
function tileAt(point = A, z = 14, state = 'loaded') {
  const scale = 2 ** z
  return { state, uses: 1, aborted: false, tileID: { canonical: {
    z, x: Math.floor((point.lng + 180) / 360 * scale),
    y: Math.floor((1 - Math.asinh(Math.tan(point.lat * Math.PI / 180)) / Math.PI) / 2 * scale),
  } } }
}
function tileData(map, id, tile) { map.emit('sourcedata', { sourceId: id, tile }) }
function ready(map, point = A) {
  for (const id of ['overture', 'openmaptiles']) {
    map.emit('sourcedata', { sourceId: id, sourceDataType: 'metadata' })
    tileData(map, id, tileAt(point))
  }
  map.emit('idle')
}
function stacked(base = new FakeMap(), green = new FakeMap()) {
  const values = { baseContainer: { current: null }, greenContainer: { current: null }, baseMap: { current: base }, greenMap: { current: green } }
  let initialized = false
  return { base, green, useStackedMaps(options) {
    if (!initialized) { initialized = true; options.onMap?.(base); options.onMap?.(green) }
    return values
  } }
}
const { watchLocationTiles } = load('library/map/locationTiles.ts')

test('tile validation needs successful local coverage, not MapLibre loaded()', () => {
  const map = new FakeMap(), check = watchLocationTiles(map)
  assert.equal(check.status(A), 'loading')
  map.emit('error', { sourceId: 'overture', error: new Error('TileJSON failed') })
  assert.equal(map.loaded(), true)
  assert.equal(check.status(A), 'failed')
  ready(map)
  assert.equal(check.status(A), 'ready')
  const broken = tileAt(A, 14, 'errored')
  map.emit('error', { sourceId: 'overture', tile: broken })
  assert.equal(check.status(A), 'failed')
  broken.state = 'loaded'
  tileData(map, 'overture', broken)
  assert.equal(check.status(A), 'ready')
  map.emit('error', { error: new Error('sprite unavailable') })
  map.emit('error', { sourceId: 'canopy', error: new Error('unrelated source') })
  assert.equal(check.status(A), 'ready')
  assert.equal(check.status(B), 'loading')
})

test('cached, unloaded and coarse parent tiles do not establish current pin coverage', () => {
  const map = new FakeMap(), check = watchLocationTiles(map)
  ready(map, B)
  for (const id of ['overture', 'openmaptiles']) {
    tileData(map, id, tileAt(A, 13))
    tileData(map, id, { ...tileAt(), uses: 0 })
    tileData(map, id, tileAt(A, 14, 'unloaded'))
  }
  assert.equal(check.status(A), 'loading')
  ready(map)
  assert.equal(check.status(A), 'ready')
})

test('road tile failure can recover independently, and a source reload discards old successful coverage', () => {
  const map = new FakeMap(), check = watchLocationTiles(map)
  ready(map)
  const road = tileAt(A, 14, 'errored')
  map.emit('error', { sourceId: 'openmaptiles', tile: road })
  assert.equal(check.status(A), 'failed')
  for (const id of ['overture', 'openmaptiles']) map.emit('sourcedataloading', { sourceId: id })
  for (const id of ['overture', 'openmaptiles']) map.emit('sourcedata', { sourceId: id, sourceDataType: 'metadata' })
  assert.equal(check.status(A), 'loading', 'metadata alone cannot reuse cleared tile coverage')
  tileData(map, 'overture', tileAt())
  assert.equal(check.status(A), 'loading')
  tileData(map, 'openmaptiles', tileAt())
  assert.equal(check.status(A), 'ready')
})

test('location keeps failed pins refused and checks the active map', () => {
  const maps = stacked(), refusals = []
  const props = { point: null, green: false, open: true, jump: '', setJump: noop, setGreen: noop,
    from: { current: null }, duplicates: [], actions: null, onRefusal: (value) => refusals.push(value),
    setPoint: (point) => { props.point = point } }
  const ui = component('pages/report/StepLocation.tsx', 'StepLocation', props, {
    'maplibre-gl': { Marker }, '@/components/map/useStackedMaps': maps,
    '@/library/map/locationTiles': { watchLocationTiles }, '@/library/animation': { prefersReducedMotion: () => true },
    '@/library/map/mapSetup': { TILT_ZOOM: 14, dropElement: noop }, '@/library/search/placeSearch': {},
  })
  ready(maps.base)
  maps.green.emit('error', { sourceId: 'overture' })
  props.green = true
  ui.flush()
  maps.green.emit('click', { lngLat: A, point: { x: 100, y: 100 } })
  ui.flush()
  assert.equal(refusals.at(-1), true)
  ready(maps.base)
  ui.flush()
  assert.equal(refusals.at(-1), true, 'base success must not authorize the failed active green map')
  ready(maps.green)
  ui.flush()
  assert.equal(refusals.at(-1), false)
  const failed = tileAt(A, 14, 'errored')
  maps.green.emit('error', { sourceId: 'overture', tile: failed })
  ui.flush()
  assert.equal(refusals.at(-1), true)
  failed.state = 'loaded'
  tileData(maps.green, 'overture', failed)
  maps.green.emit('idle')
  ui.flush()
  assert.equal(refusals.at(-1), false)
  maps.green.building = true
  maps.green.emit('idle')
  ui.flush()
  assert.equal(refusals.at(-1), true, 'successful geometry still rejects buildings')
  props.green = false
  ui.flush()
  assert.equal(refusals.at(-1), false)
  maps.base.building = true
  maps.base.emit('click', { lngLat: B, point: { x: 110, y: 110 } })
  ui.flush()
  assert.equal(refusals.at(-1), true)
  maps.base.building = false // subsequent idle rechecks the old, legal A pin
  maps.base.emit('idle')
  ui.flush()
  assert.equal(refusals.at(-1), true, 'idle must not erase a rejected click by checking the previous valid pin')
  maps.base.emit('click', { lngLat: A, point: { x: 100, y: 100 } })
  ui.flush()
  assert.equal(refusals.at(-1), false, 'a new valid click clears the refusal')
  maps.base.settled = false
  maps.base.emit('click', { lngLat: A, point: { x: 100, y: 100 } })
  ui.flush()
  assert.equal(refusals.at(-1), true, 'successful cached geometry does not bypass pending rendering')
  maps.base.settled = true
  maps.base.emit('idle')
  ui.flush()
  assert.equal(refusals.at(-1), false)
  maps.base.screen = { x: -20, y: 100 }
  maps.base.emit('idle')
  ui.flush()
  assert.equal(refusals.at(-1), true)
  maps.base.screen = { x: 100, y: 100 }
  maps.base.zoom = 13
  maps.base.emit('click', { lngLat: A, point: { x: 100, y: 100 } })
  maps.base.emit('idle')
  ui.flush()
  assert.equal(refusals.at(-1), true, 'zooming out must not make a failed or uncheckable pin usable')
})

test('editing plant description discards pending and completed recommendations', async () => {
  const pending = [], calls = []
  let found = 0
  const ui = component('pages/plant/StepWhat.tsx', 'StepWhat', {
    hidden: false, space: 'bed', hoverSpace: null, onSpace: noop, onHoverSpace: noop, onFound: () => found++,
  }, {
    '@/data/plantGuide': { SPACES: [] }, '@/library/animation': { prefersReducedMotion: () => true },
    '@/library/api': { findPlants: (request) => { calls.push(request); const next = deferred(); pending.push(next); return next.promise } },
  })
  const edit = (value) => { ui.get('textarea').props.onChange({ target: { value } }); ui.flush() }
  edit('Full sun and draining soil')
  const first = ui.button('Find plants').props.onClick()
  ui.flush()
  edit('Full shade and permanently wet soil')
  pending[0].resolve([{ id: 'sun-plant' }])
  await first
  ui.flush()
  assert.equal(ui.get('PlantCard'), undefined)
  assert.equal(found, 0)
  const second = ui.button('Find plants').props.onClick()
  pending[1].resolve([{ id: 'shade-plant' }])
  await second
  ui.flush()
  assert.equal(ui.get('PlantCard').props.plant.id, 'shade-plant')
  assert.equal(calls[1].description, 'Full shade and permanently wet soil')
  edit('Full sun again with sandy soil')
  assert.equal(ui.get('PlantCard'), undefined)
})

test('report locks navigation while sending and shows the submitted suburb snapshot', async () => {
  const request = deferred(), drafts = []
  const props = { open: false, canopy: false, query: '', from: { current: null }, point: A, spots: [],
    setPoint: (point) => { props.point = point }, onSubmitted: noop }
  const ui = component('pages/report/ReportPage.tsx', 'ReportPage', props, {
    '@/library/api': { submitReport: (draft) => { drafts.push(draft); return request.promise } },
    '@/data/reportReasons': { REASON_SEP: '; ' }, '@/library/search/addressSearch': { streetAt: async () => 'A street' },
    '@/library/map/mapSetup': { withinMelbourne: () => true },
    '@/library/search/suburbSearch': { suburbForReport: async (point) => ({ name: point === A ? 'Suburb A' : 'Suburb B' }), reportKey: (suburb) => suburb.name },
  })
  await ui.tick()
  props.open = true
  ui.flush()
  ui.get('StepLocation').props.onRefusal(false)
  ui.flush()
  ui.button('Continue').props.onClick()
  ui.flush()
  ui.get('StepDescribe').props.setReasons(['Need shade'])
  ui.flush()
  ui.button('Continue').props.onClick()
  ui.flush()
  const sending = ui.button('Submit report').props.onClick()
  await ui.tick()
  assert.equal(ui.button('Back').props.disabled, true)
  for (const node of ui.nodes().filter((node) => node.type === 'button')) assert.equal(node.props.disabled, true)
  request.resolve({ reference: 'REF-A' })
  await sending
  props.point = B // a later parent point must not change the success context
  ui.flush()
  assert.equal(drafts[0].suburbKey, 'Suburb A')
  assert.equal(ui.get('ReportSubmitted').props.suburb, 'Suburb A')
  assert.equal(ui.get('ReportSubmitted').props.reference, 'REF-A')
  props.open = false
  ui.flush()
  assert.equal(ui.get('ReportSubmitted'), undefined, 'closing still resets the report')
})

function explore(green) {
  const maps = stacked(), reverse = deferred(), forward = deferred(), located = deferred()
  const ui = component('pages/explore/ExplorePage.tsx', 'ExplorePage', { green, reportOpen: false }, {
    'maplibre-gl': { Marker }, '@/components/map/useStackedMaps': maps,
    '@/library/animation': { prefersReducedMotion: () => true },
    '@/library/api': { fetchSpots: async () => [] },
    '@/library/map/mapSetup': { MELBOURNE_CENTRE: A, dropElement: noop, pickElement: noop, flyTo: (map, options) => map.flyTo(options) },
    '@/library/map/canopyLayers': { highlightBlocks: noop, setBlocks: noop, setFocus: noop },
    '@/library/map/canopyScore': { RADIUS_M: 300, fetchCanopyBlocks: async () => ({}), neighbourhoodCanopy: () => ({ score: 50 }) },
    '@/library/search/addressSearch': { addressAt: () => reverse.promise, geocode: () => forward.promise },
    '@/library/search/placeSearch': { locatePlace: () => located.promise, flyToPlace: (map, target) => map.flyTo(target), PLACE_NOTES: {} },
    '@/library/search/suburbSearch': { lookupSuburb: () => ({ kind: 'unknown' }), suburbAt: () => null },
    '@/library/petitionPdf': {},
  })
  return { ui, maps, reverse, forward, located }
}
for (const green of [false, true]) {
  test(`new ${green ? 'canopy' : 'reported-location'} search ignores a late map reverse lookup`, async () => {
    const { ui, maps, reverse, forward, located } = explore(green)
    await ui.tick()
    const picking = ui.get('ReportPage').props.setPoint(A)
    ui.flush()
    let searching
    if (green) {
      ui.get('CanopyPanel').props.onQuery('New address B')
      ui.flush()
      searching = ui.get('CanopyPanel').props.onSearch('New address B')
    } else {
      ui.get('PlaceSearch').props.onChange('New address B')
      ui.flush()
      searching = ui.get('PlaceSearch').props.onSubmit('New address B')
    }
    ui.flush()
    reverse.resolve('Old map point A')
    await picking
    ui.flush()
    forward.resolve({ ...B, displayName: 'New address B' })
    located.resolve({ kind: 'found', target: B })
    await searching
    await ui.tick()
    assert.equal(ui.get('ReportPage').props.point, null)
    assert.equal(ui.get('ReportPage').props.query, 'New address B')
    assert.equal((green ? maps.green : maps.base).flights.length, 1)
  })
}
test('map-driven canopy search preserves the map pin and does not create a second flight', async () => {
  const { ui, maps, reverse } = explore(true)
  await ui.tick()
  const picking = ui.get('ReportPage').props.setPoint(A)
  ui.flush()
  reverse.resolve('Map point A')
  await picking
  await ui.tick()
  assert.equal(ui.get('ReportPage').props.point, A)
  assert.equal(ui.get('CanopyPanel').props.state.kind, 'covered')
  assert.equal(maps.green.flights.length, 0)
})
test('a new map pick also cancels an older pending typed-place flight', async () => {
  const { ui, maps, reverse, located } = explore(false)
  await ui.tick()
  const locating = ui.get('PlaceSearch').props.onSubmit('Old typed address')
  ui.flush()
  const picking = ui.get('ReportPage').props.setPoint(B)
  ui.flush()
  located.resolve({ kind: 'found', target: A })
  reverse.resolve('New map point B')
  await Promise.all([locating, picking])
  await ui.tick()
  assert.equal(ui.get('ReportPage').props.point, B)
  assert.equal(ui.get('ReportPage').props.query, 'New map point B')
  assert.equal(maps.base.flights.length, 0)
})
