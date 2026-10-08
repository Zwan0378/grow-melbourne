const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')
const ts = require('typescript')

process.env.TZ = 'Australia/Sydney'
const root = path.resolve(__dirname, '../src')
const memory = new Map()
const modules = new Map()
const dependencies = new Map()
const storage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) }
function load(file) {
  if (modules.has(file)) return modules.get(file)
  const exports = {}
  modules.set(file, exports)
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(code, {
    exports, Date, URLSearchParams, localStorage: storage,
    location: { origin: 'https://example.test', pathname: '/' },
    require: (id) => id.startsWith('@/') ? load(`${id.slice(2)}.ts`) : dependencies.get(id) ?? require(id),
  }, { filename: file })
  return exports
}
const planted = load('library/planted.ts')
const calendar = load('library/calendar.ts')
const plain = (value) => JSON.parse(JSON.stringify(value))
const record = (values = {}) => ({
  id: 'correa-alba', name: 'White Correa', scientificName: 'Correa alba', form: 'shrub', soil: 'moist',
  planted: new Date(2026, 8, 25, 9).toISOString(), watered: [], ...values,
})

test('legacy storage and links preserve the plant and its local watering day', () => {
  const legacy = record({ watered: '2026-10-07T14:30:00.000Z' })
  delete legacy.soil
  const other = { ...legacy, id: 'other-plant', watered: null }
  memory.set('gm-planted', JSON.stringify([legacy, other]))
  const records = planted.load()
  assert.equal(records.length, 2)
  assert.equal(records[0].soil, 'moist')
  assert.deepEqual(plain(records[0].watered), ['2026-10-08'])
  assert.deepEqual(plain(records[1].watered), [])
  const link = `https://example.test/#/plant?${new URLSearchParams({
    tree: legacy.id, name: legacy.name, sci: legacy.scientificName, form: legacy.form,
    planted: legacy.planted, watered: legacy.watered,
  })}`
  assert.deepEqual(plain(planted.parseLinks(link)), plain([records[0]]))
  assert.equal(planted.parseLinks(link.replace(/&watered=.*/, '')).length, 1)
  planted.save(records)
  assert.deepEqual(plain(planted.load()), plain(records))
})

test('imports merge histories, including repeated links, without changing local metadata', () => {
  const current = record({ soil: 'dry', watered: ['2026-10-03', '2026-10-06'] })
  const old = record({ watered: ['2026-10-02', '2026-10-03'] })
  const merged = planted.upsert([current], old)[0]
  assert.equal(merged.soil, 'dry')
  assert.deepEqual(plain(merged.watered), ['2026-10-02', '2026-10-03', '2026-10-06'])
  assert.deepEqual(plain(planted.upsert([merged], record())[0]), plain(merged))
  assert.deepEqual(plain(planted.parseLinks(`${planted.linkOf(old)}\n${planted.linkOf(current)}`)[0].watered), plain(merged.watered))
  assert.equal(current.watered.length, 2, 'merging must not mutate the current record')
})

test('the 30-day link limit never truncates an existing full history on import', () => {
  const days = Array.from({ length: 40 }, (_, i) => planted.dayOf(new Date(2026, 7, 1 + i).getTime()))
  const current = record({ watered: days })
  const imported = planted.parseLinks(planted.linkOf(current))[0]
  assert.equal(imported.watered.length, 30)
  assert.deepEqual(plain(planted.upsert([current], imported)[0].watered), days)
})

test('real dates are required in links and damaged saved history is recovered', () => {
  for (const day of ['2026-99-99', '2026-02-30', '2026-02-29', '2026-00-10', '2026-10-00']) {
    assert.equal(planted.isWateringDay(day), false, day)
    assert.equal(planted.parseLinks(planted.linkOf(record({ watered: [day] }))).length, 0, day)
  }
  assert.equal(planted.isWateringDay('2028-02-29'), true)
  memory.set('gm-planted', JSON.stringify([record({ watered: ['2026-10-06', '2026-99-99', '2026-10-03', '2026-10-06'] })]))
  const recovered = planted.load()[0]
  assert.deepEqual(plain(recovered.watered), ['2026-10-03', '2026-10-06'])
  assert.ok(Number.isFinite(calendar.lastWatered(recovered)))
  assert.equal(calendar.lastWatered(record({ watered: ['2026-99-99'] })), Date.parse(record().planted))
})

test('watering stays ordered and repeated watering on one day changes nothing', () => {
  const current = record({ watered: ['2026-10-06'] })
  const updated = planted.waterToday(current, new Date(2026, 9, 3).getTime())
  assert.deepEqual(plain(updated.watered), ['2026-10-03', '2026-10-06'])
  assert.equal(planted.waterToday(updated, new Date(2026, 9, 3, 22).getTime()), updated)
})

test('negative catalogue wording does not increase watering frequency', () => {
  const catalog = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../backend/plants/data/plants.json'), 'utf8'))
  for (const id of ['themeda-triandra', 'geranium-retrorsum']) {
    assert.equal(planted.soilOf(catalog.find((plant) => plant.id === id)), 'moist', id)
    const saved = record({ id, soil: 'wet', watered: ['2026-10-06'] })
    memory.set('gm-planted', JSON.stringify([saved]))
    assert.equal(planted.load()[0].soil, 'moist')
    assert.deepEqual(plain(planted.load()[0].watered), saved.watered)
    assert.equal(planted.parseLinks(planted.linkOf(saved))[0].soil, 'moist')
  }
  assert.equal(planted.soilOf({ lightAndSoil: 'Sun; wet or boggy ground.' }), 'wet')
  assert.equal(planted.soilOf({ lightAndSoil: 'Sun; dry, draining soil.' }), 'dry')
})

test('relative days follow the local calendar, including daylight-saving changes', () => {
  const time = (year, month, day, hour) => new Date(year, month - 1, day, hour).getTime()
  assert.equal(calendar.calendarDaysBetween(time(2026, 10, 8, 9), time(2026, 10, 8, 12)), 0)
  assert.equal(calendar.calendarDaysBetween(time(2026, 10, 8, 23), time(2026, 10, 9, 12)), -1)
  assert.equal(calendar.calendarDaysBetween(time(2026, 10, 4, 12), time(2026, 10, 3, 12)), 1)
  assert.equal(calendar.calendarDaysBetween(time(2026, 4, 5, 12), time(2026, 4, 4, 12)), 1)
})

test('calendar events last 15 minutes and use a valid phase when the next watering crosses its boundary', () => {
  const event = calendar.wateringEvent(record({ watered: ['2026-10-08'] }), new Date(2026, 9, 8, 9).getTime(), null)
  assert.match(event.text, /DTSTART:20261011T190000/)
  assert.match(event.text, /DTEND:20261011T191500/)
  assert.equal(event.every, 3)
  const start = /DTSTART:(\d+T\d+)/.exec(event.text)[1]
  const until = /UNTIL=(\d+T\d+)/.exec(event.text)[1]
  assert.ok(until >= start)
  const ordinary = calendar.wateringEvent(record({ planted: new Date(2026, 9, 7, 9).toISOString() }), new Date(2026, 9, 8, 9).getTime(), null)
  assert.equal(ordinary.every, 2)
  assert.match(ordinary.text, /DTSTART:20261009T190000/)
  assert.match(ordinary.text, /DTEND:20261009T191500/)
})

test('calendar boundaries stay ordered at every care-stage transition', () => {
  const plantedAt = new Date(2025, 8, 25, 9).getTime()
  for (const age of [12, 13, 14, 88, 89, 90, 363, 364, 365]) {
    const now = plantedAt + age * 864e5
    const event = calendar.wateringEvent(record({ planted: new Date(plantedAt).toISOString(), watered: [planted.dayOf(now)] }), now, null)
    const start = /DTSTART:(\d+T\d+)/.exec(event.text)[1]
    const until = /UNTIL=(\d+T\d+)/.exec(event.text)?.[1]
    assert.ok(!until || until >= start, `age ${age}`)
    assert.ok(!event.text.includes('NaN'))
  }
})

test('disposing foliage releases seasonal material references while live foliage stays registered', async () => {
  const THREE = await import('three')
  dependencies.set('three', THREE)
  const seasons = load('library/garden/season.ts')
  const manager = new seasons.Seasons()
  const live = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial())
  manager.foliage(live, 0.45, false)
  for (let i = 0; i < 100; i++) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial())
    manager.foliage(mesh, 0.45, false)
    mesh.geometry.dispose()
    mesh.material.dispose()
    mesh.customDepthMaterial.dispose()
  }
  assert.equal(manager.materials.size, 1)
  assert.ok(manager.materials.has(live.material))
  live.geometry.dispose()
  live.material.dispose()
  live.customDepthMaterial.dispose()
  assert.equal(manager.materials.size, 0)
})


test('page and calendar share rain and heat adjustments', () => {
  const now = new Date(2026, 9, 8, 13).getTime()
  const cases = [
    { watered: '2026-10-03', weather: { rain48: 0, hottest: 35, hotDay: 'today' }, expected: '2026-10-08' },
    { watered: '2026-10-01', weather: { rain48: 20, hottest: 20, hotDay: 'today' }, expected: '2026-10-14' },
  ]
  for (const { watered, weather, expected } of cases) {
    const plant = record({ planted: new Date(2026, 4, 1).toISOString(), watered: [watered] })
    const next = calendar.nextWater(plant, now, weather)
    const event = calendar.wateringEvent(plant, now, weather)
    assert.equal(planted.dayOf(next.due), expected)
    assert.equal(planted.dayOf(event.start.getTime()), expected)
    assert.equal(event.start.getHours(), 19)
  }
})

test('reminders use the new season when due after its start and end before another cadence change', () => {
  const plant = record({ planted: new Date(2024, 9, 1).toISOString(), watered: ['2026-03-31'] })
  const now = new Date(2026, 2, 31, 13).getTime()
  const next = calendar.nextWater(plant, now, null)
  const event = calendar.wateringEvent(plant, now, null)
  assert.equal(planted.dayOf(next.due), '2026-05-30')
  assert.equal(event.every, 60)
  assert.match(event.text, /DTSTART:20260530T190000/)
  assert.match(event.text, /UNTIL=20260930T190000/)
  assert.equal(planted.dayOf(event.start.getTime()), planted.dayOf(next.due))

  const autumn = calendar.wateringEvent({ ...plant, watered: ['2026-03-01'] }, new Date(2026, 2, 30, 13).getTime(), null)
  assert.equal(autumn.every, 30)
  assert.match(autumn.text, /UNTIL=20260331T190000/)
  const spring = calendar.nextWater({ ...plant, watered: ['2026-09-01'] }, new Date(2026, 8, 30, 13).getTime(), null)
  assert.equal(planted.dayOf(spring.due), '2026-10-01')
})

test('first-year stage and calendar start agree across a phase boundary and DST', () => {
  const plant = record({ watered: ['2026-10-08'] })
  const now = new Date(2026, 9, 8, 9).getTime()
  assert.equal(planted.dayOf(calendar.nextWater(plant, now, null).due), '2026-10-11')
  for (const month of [3, 9]) {
    const p = record({ form: 'pot', planted: new Date(2025, 1, 1).toISOString(), watered: [month === 3 ? '2026-04-01' : '2026-10-01'] })
    const at = new Date(2026, month, 1, 13).getTime()
    const event = calendar.wateringEvent(p, at, null)
    assert.equal(event.start.getHours(), 19)
    assert.equal(planted.dayOf(event.start.getTime()), month === 3 ? '2026-04-08' : '2026-10-08')
    assert.equal(planted.dayOf(calendar.nextWater(p, at, null).due), planted.dayOf(event.start.getTime()))
  }
})

