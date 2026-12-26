window.__ModuleLoader__.load({
  id: 'dsh-composer-panel',
  factory(require) {
    const { createElement: h, useRef, useState, useLayoutEffect, useId, useSyncExternalStore } = require('react')
    const usage = 'composer.panel.usage'

    function orderedIds(ids, saved) {
      const live = new Set(ids)
      const known = Array.isArray(saved) ? saved.filter(id => live.has(id)) : []
      return [...new Set([...known, ...ids])]
    }
    function moveId(ids, from, to) {
      const next = [...ids]
      if (from >= 0 && from < ids.length && to >= 0 && to < ids.length) {
        next.splice(to, 0, ...next.splice(from, 1))
      }
      return next
    }
    function layoutStore(name, storage = () => localStorage) {
      const key = `${name}.order.v1`
      let saved = []
      try {
        const current = storage().getItem(key)
        // Retain the order from the original embedded usage strip on first use.
        const legacy = current === null && name === usage ? storage().getItem('v5flash.panel.usage.order.v1') : null
        const ids = JSON.parse(current ?? legacy ?? '[]')
        if (Array.isArray(ids)) saved = ids.filter(id => typeof id === 'string')
      } catch { /* Default order. */ }
      const listeners = new Set()
      return {
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
        read: () => saved,
        save(ids) {
          saved = ids
          try { storage().setItem(key, JSON.stringify(ids)) } catch { /* Keep the in-memory order. */ }
          for (const notify of listeners) notify()
        },
      }
    }
    const rows = 'composer.panel.rows'
    function dragPosition(horizontal, bounds, x, y) {
      const outside = x < bounds.left - 16 || x > bounds.right + 16 ||
        y < bounds.top - 16 || y > bounds.bottom + 16
      if (outside) return null
      const axis = horizontal ? x : y
      const start = horizontal ? bounds.left : bounds.top
      const end = horizontal ? bounds.right : bounds.bottom
      const edge = Math.min(20, (end - start) / 3)
      const shift = axis < start + edge ? -1 : axis > end - edge ? 1 : 0
      return { axis, shift }
    }
    const css = `
      .dcp { display:inline-grid;grid-template-columns:minmax(0,1fr);vertical-align:top;min-width:0;max-width:100%;white-space:normal;font:inherit;font-size:12px;line-height:1.45;color:var(--dsw-alias-label-secondary) }
      .dcp-bar { display:flex;align-items:center;gap:4px;min-width:0 }
      .dcp-bar > .dcp-fold { display:inline-flex;align-items:center;gap:3px;flex:none;min-height:26px;border:0;background:none;color:inherit;cursor:pointer;font:inherit;padding:0 4px;border-radius:6px }
      .dcp-fold:hover { color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1) }
      .dcp-fold:focus-visible { outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px }
      .dcp-fold[aria-expanded=true] svg { transform:rotate(180deg) }
      .dcp-track { display:flex;gap:3px;min-width:0;max-width:100%;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;font-variant-numeric:tabular-nums }
      .dcp-track.dcp-x { align-items:center;white-space:nowrap;padding-block:3px }
      .dcp-track.dcp-y { flex-direction:column;max-height:min(26vh,180px);overflow-wrap:anywhere }
      .dcp-cell { display:flex;align-items:center;flex:none;border-radius:6px }
      .dcp-y > .dcp-cell + .dcp-cell { border-top:1px solid var(--dsw-alias-border-l2);border-radius:0;padding-top:2px }
      .dcp-cell > .dcp-content { flex:1;min-width:0 }
      .dcp-cell > .dcp-grip { display:grid;place-items:center;width:18px;min-height:24px;flex:none;cursor:grab;touch-action:none;user-select:none;border:0;border-radius:5px;padding:0;background:none;color:var(--dsw-alias-label-secondary);opacity:.55 }
      @media (any-pointer:coarse) { .dcp-cell > .dcp-grip { width:28px;min-height:32px } }
      .dcp-cell:hover > .dcp-grip,.dcp-grip:focus-visible { opacity:1;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1) }
      .dcp-cell > .dcp-grip:focus-visible { outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px;opacity:1 }
      .dcp-cell[data-moving] > .dcp-grip { cursor:grabbing;opacity:1;color:var(--dsw-alias-brand-primary) }
      .dcp-cell[data-moving] { background:var(--dsw-alias-bg-layer-1) }
      .dcp-cell[data-target] { outline:2px dashed var(--dsw-alias-brand-primary);outline-offset:-2px }
      .dcp-live { position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%) }
    `
    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = (zh, en) => ctx.locale.resolveText({ zh, en })
        const layouts = { [usage]: layoutStore(usage), [rows]: layoutStore(rows) }
        function useItems(name, renderSlot, props) {
          useSyncExternalStore(fn => ctx.slots.subscribe(name, fn), () => ctx.slots.getVersion(name))
          return ctx.slots.entriesOfSlot(name).map(({ options: { id, label } }) => ({
            id, label: (typeof label === 'function' ? label() : label) || id,
            content: renderSlot(name, props, { only: id }),
          }))
        }
        function Sortable({ name, items, bodyId }) {
          const horizontal = name === usage
          const store = layouts[name]
          const saved = useSyncExternalStore(store.subscribe, store.read)
          const byId = new Map(items.map(item => [item.id, item]))
          const ids = orderedIds([...byId.keys()], saved)
          const track = useRef(null)
          const cells = useRef(new Map())
          const gesture = useRef(null)
          const [preview, setPreview] = useState(null)
          const [message, setMessage] = useState('')
          const reveal = useRef(null)
          const handles = useRef(new Map())
          useLayoutEffect(() => {
            const id = reveal.current
            if (!id) return
            reveal.current = null
            handles.current.get(id)?.focus({ preventScroll: true })
            cells.current.get(id)?.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' })
          }, [saved])
          function move(id, index) {
            const from = ids.indexOf(id)
            if (from < 0 || index < 0 || index >= ids.length || index === from) return
            reveal.current = id
            store.save(moveId(ids, from, index))
            setMessage(`${byId.get(id).label} · ${index + 1} / ${ids.length}`)
          }
          function stopDrag() {
            const drag = gesture.current
            if (drag?.frame != null) cancelAnimationFrame(drag.frame)
            gesture.current = null
            if (drag?.handle.hasPointerCapture(drag.pointer)) drag.handle.releasePointerCapture(drag.pointer)
          }
          function cancel() {
            stopDrag()
            setPreview(null)
          }
          // Do not keep scrolling after unmount or a change in registered widgets.
          const itemKey = JSON.stringify(ids)
          useLayoutEffect(() => {
            setPreview(null)
            return stopDrag
          }, [itemKey])
          function updateTarget(drag, tick) {
            const node = track.current
            if (!node || gesture.current !== drag) return
            const pos = dragPosition(horizontal, node.getBoundingClientRect(), drag.x, drag.y)
            if (tick != null && pos?.shift) {
              const distance = Math.max(1, Math.min(12, (tick - drag.time) * 0.32))
              node[horizontal ? 'scrollLeft' : 'scrollTop'] += pos.shift * distance
            }
            const end = horizontal ? 'right' : 'bottom'
            const target = pos && (ids.find(id => pos.axis <= cells.current.get(id)?.getBoundingClientRect()[end]) ?? ids.at(-1))
            if (target !== drag.target) {
              drag.target = target
              setPreview({ id: drag.id, target })
            }
            const offset = horizontal ? node.scrollLeft : node.scrollTop
            const max = horizontal ? node.scrollWidth - node.clientWidth : node.scrollHeight - node.clientHeight
            if (drag.frame == null && ((pos?.shift === -1 && offset > 0) || (pos?.shift === 1 && offset < max))) {
              drag.time = tick ?? performance.now()
              drag.frame = requestAnimationFrame(time => {
                drag.frame = null
                updateTarget(drag, time)
              })
            }
          }
          function aim(e) {
            const drag = gesture.current
            if (!drag || e.pointerId !== drag.pointer) return
            if (!drag.started && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return
            drag.started = true
            drag.x = e.clientX
            drag.y = e.clientY
            updateTarget(drag)
          }
          function grip(id, label) {
            const hint = t(`移动组件：${label}，拖动或按${horizontal ? '左右' : '上下'}方向键`,
              `Move ${label}: drag or use ${horizontal ? 'left/right' : 'up/down'} arrows`)
            return h('button', { type: 'button', className: 'dcp-grip', title: hint, 'aria-label': hint,
              ref(node) { if (node) handles.current.set(id, node); else handles.current.delete(id) },
              onPointerDown(e) {
                if (!e.isPrimary || e.button !== 0 || gesture.current) return
                e.stopPropagation()
                e.currentTarget.focus({ preventScroll: true })
                e.currentTarget.setPointerCapture(e.pointerId)
                gesture.current = { id, pointer: e.pointerId, target: id, x: e.clientX, y: e.clientY, handle: e.currentTarget }
                setPreview({ id, target: id })
              },
              onPointerMove: aim, onPointerCancel: cancel, onLostPointerCapture: cancel,
              onPointerUp(e) {
                const drag = gesture.current
                if (!drag || drag.pointer !== e.pointerId) return
                const inside = dragPosition(horizontal, track.current.getBoundingClientRect(), e.clientX, e.clientY)
                cancel()
                if (drag.started && inside && drag.target) move(id, ids.indexOf(drag.target))
              },
              onKeyDown(e) {
                if (e.key === 'Escape' && gesture.current) { e.stopPropagation(); cancel(); return }
                const delta = e.key === (horizontal ? 'ArrowLeft' : 'ArrowUp') ? -1
                  : e.key === (horizontal ? 'ArrowRight' : 'ArrowDown') ? 1 : 0
                if (!delta) return
                e.preventDefault(); e.stopPropagation()
                move(id, ids.indexOf(id) + delta)
              },
            }, h('svg', { width: 10, height: 16, viewBox: '0 0 10 16', 'aria-hidden': true },
              [3, 8, 13].flatMap(y => [3, 7].map(x => h('circle', { key: `${x}-${y}`, cx: x, cy: y, r: 1.15, fill: 'currentColor' })))))
          }
          if (!ids.length) return null
          return h('div', { className: `dcp-track ${horizontal ? 'dcp-x' : 'dcp-y'}`, ref: track, id: bodyId,
            role: 'group', 'aria-label': horizontal ? t('用量统计', 'Usage') : t('扩展行', 'Panel rows') },
            ids.map(id => h('div', { key: id, className: 'dcp-cell',
              ref(node) { if (node) cells.current.set(id, node); else cells.current.delete(id) },
              'data-moving': preview?.id === id || undefined,
              'data-target': preview?.target === id && preview.id !== id || undefined },
              ids.length > 1 && grip(id, byId.get(id).label),
              h('div', { className: 'dcp-content' }, byId.get(id).content))),
            h('span', { className: 'dcp-live', role: 'status' }, message))
        }

        function Panel({ sessionId, renderSlot }) {
          const widgets = useItems(usage, renderSlot, { compact: true })
          const details = useItems(rows, renderSlot, { compact: false })
          const bodyId = useId()
          const key = `composer.panel.collapsed.${sessionId}`
          const [expanded, setExpanded] = useState(() => {
            try { return localStorage.getItem(key) !== '1' } catch { return true }
          })
          function toggle() {
            setExpanded(!expanded)
            try { localStorage.setItem(key, expanded ? '1' : '0') } catch { /* In-memory only. */ }
          }
          if (!widgets.length && !details.length) return null
          const label = expanded ? t('收起扩展行', 'Collapse rows') : t('展开扩展行', 'Expand rows')
          return h('div', { className: 'dcp', role: 'group', 'aria-label': t('输入框面板', 'Composer panel') },
            h('style', null, css),
            h('div', { className: 'dcp-bar' },
              h(Sortable, { name: usage, items: widgets }),
              details.length > 0 && h('button', { className: 'dcp-fold', type: 'button', title: label,
                'aria-label': label, 'aria-controls': bodyId, 'aria-expanded': expanded, onClick: toggle },
                expanded ? t('收起', 'Less') : t('展开', 'More'),
                h('svg', { width: 12, height: 12, viewBox: '0 0 12 12', 'aria-hidden': true },
                  h('path', { d: 'M2 4l4 4 4-4', stroke: 'currentColor', strokeWidth: 1.5, fill: 'none' })))),
            details.length > 0 && h('div', { id: bodyId, hidden: !expanded },
              expanded && h(Sortable, { name: rows, items: details })))
        }
        const dock = 'conversation.composer.dock'
        ctx.slots.inject(dock, () => ctx.slots.register({
          name: dock, id: 'dsh-composer-panel', order: 1.5,
          children: {
            [usage]: { kind: 'list', scope: 'session' },
            [rows]: { kind: 'list', scope: 'session' },
          },
        }, props => h(Panel, { ...props, key: props.sessionId })))
      },
    }
  },
})
