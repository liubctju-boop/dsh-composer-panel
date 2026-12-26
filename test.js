import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// The client is a loader script, not an ESM entry. Exercise its pure ordering functions without a UI runtime.
const client = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const ordering = client.slice(client.indexOf('const usage ='), client.indexOf('const css ='))
const { usage, rows, orderedIds, moveId, layoutStore, dragPosition } = await import('data:text/javascript,' +
  encodeURIComponent(ordering + '\nexport { usage, rows, orderedIds, moveId, layoutStore, dragPosition }'))

test('dragging uses the correct edge, keeps a neutral center and cancels outside', () => {
  const box = { left: 0, right: 48, top: 50, bottom: 150 }
  assert.deepEqual(dragPosition(true, box, 24, 51), { axis: 24, shift: 0 })
  assert.deepEqual(dragPosition(true, box, 47, 60), { axis: 47, shift: 1 })
  assert.deepEqual(dragPosition(false, box, 47, 60), { axis: 60, shift: -1 })
  assert.deepEqual(dragPosition(false, box, 24, 153), { axis: 153, shift: 1 })
  assert.equal(dragPosition(false, box, -20, 60), null)
  assert.equal(dragPosition(true, box, 47, 170), null)
})

test('usage order migrates without overwriting preferences or affecting rows', () => {
  const data = new Map([['v5flash.panel.usage.order.v1', '["b","a"]']])
  const storage = () => ({ getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) })
  const store = layoutStore(usage, storage)
  assert.deepEqual(store.read(), ['b', 'a'])
  assert.equal(data.size, 1)
  assert.deepEqual(layoutStore(rows, storage).read(), [])
  store.save(['a', 'b'])
  assert.deepEqual(layoutStore(usage, storage).read(), ['a', 'b'])
  data.set(`${rows}.order.v1`, '{broken')
  assert.deepEqual(layoutStore(rows, storage).read(), [])
})

test('unavailable storage retains order in memory and releases subscriptions', () => {
  const store = layoutStore(rows, () => { throw Error('storage unavailable') })
  let calls = 0
  const off = store.subscribe(() => calls++)
  store.save(['b', 'a'])
  assert.deepEqual(store.read(), ['b', 'a'])
  off()
  store.save(['a', 'b'])
  assert.equal(calls, 1)
})

test('panel orders survive reload and reconcile with added, missing or duplicated entries', () => {
  const live = ['codex', 'deepseek', 'kling']
  for (const invalid of [null, {}, 'codex', 2]) assert.deepEqual(orderedIds(live, invalid), live)
  const saved = JSON.parse(JSON.stringify(moveId(live, 2, 0)))
  assert.deepEqual(orderedIds(live, saved), ['kling', 'codex', 'deepseek'])
  assert.deepEqual(orderedIds(['deepseek', 'kling', 'new'], [...saved, 'kling', 1]), ['kling', 'deepseek', 'new'])
  assert.deepEqual(orderedIds(['switch'], ['sync', 'queue', 'switch']), ['switch'])
})

test('panel moves in both directions without mutating the source or wrapping at edges', () => {
  const live = Object.freeze(['switch', 'sync', 'queue'])
  assert.deepEqual(moveId(live, 0, 2), ['sync', 'queue', 'switch'])
  assert.deepEqual(moveId(live, 2, 1), ['switch', 'queue', 'sync'])
  for (const [from, to] of [[-1, 1], [0, -1], [1, 1], [2, 3]]) assert.deepEqual(moveId(live, from, to), live)
})
