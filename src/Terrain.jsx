import { useEffect, useRef } from 'react'
import { createTerrain } from './mountain.js'

export function Terrain({records, activeId, onSelect, paused}) {
  const canvas = useRef(null)
  const controls = useRef()
  const wake = useRef()

  useEffect(() => {
    controls.current = {records, activeId, onSelect, paused}
    wake.current?.()
  }, [records, activeId, onSelect, paused])

  useEffect(() => {
    const surface = canvas.current
    const ctx = surface.getContext('2d', {alpha:false})
    if (!ctx) return
    const pointer = {x:0, y:0, strength:0}
    const target = {x:0, y:0, strength:0}
    let visible = true, frame = null, previous = 0, time = 0, age = 0
    let render, nodes = [], hoverId = null

    function schedule() {
      if (visible && render && frame === null) frame = requestAnimationFrame(draw)
    }

    function draw(now) {
      frame = null
      const {paused, records, activeId} = controls.current
      const stopped = paused
      // Aim for film-like cadence. Never catch up after a background tab.
      const delta = now - previous
      if (!stopped && delta < 31) {
        schedule()
        return
      }
      previous = now
      const dt = Math.min(.06,delta/1000)
      if (stopped) {
        age = 1
        pointer.strength = 0
      } else {
        age += dt
        time += dt
        const ease = 1 - Math.exp(-9*dt)
        pointer.x += (target.x-pointer.x)*ease
        pointer.y += (target.y-pointer.y)*ease
        pointer.strength += (target.strength-pointer.strength)*ease
      }
      nodes = render({time, intro:Math.max(0,1-age)**3, pointer, records, activeId, hoverId})
      if (!stopped) schedule()
    }

    function resize() {
      const width = surface.clientWidth, height = surface.clientHeight
      if (!width || !height) return
      const ratio = Math.min(2,window.devicePixelRatio || 1, Math.sqrt(3000000/(width*height)))
      const w = Math.round(width*ratio), h = Math.round(height*ratio)
      if (render && w===surface.width && h===surface.height) return
      surface.width = w
      surface.height = h
      ctx.setTransform(w/width,0,0,h/height,0,0)
      render = createTerrain(ctx,width,height)
      schedule()
    }

    function hit(event) {
      let distance = event.pointerType==='touch' ? 29 : 21
      let id = null
      for (const node of nodes) {
        const gap = Math.hypot(node.x-event.offsetX,node.y-event.offsetY)
        if (gap < distance) {
          id = node.id
          distance = gap
        }
      }
      return id
    }
    function move(event) {
      target.x = event.offsetX
      target.y = event.offsetY
      if (pointer.strength < .005) Object.assign(pointer,target)
      target.strength = 1
      hoverId = hit(event)
      surface.style.cursor = hoverId == null ? '' : 'pointer'
      schedule()
    }
    function leave() {
      target.strength = 0
      hoverId = null
      schedule()
    }
    function click(event) {
      const id = hit(event)
      if (id != null) controls.current.onSelect(id)
    }
    const size = new ResizeObserver(resize)
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) schedule()
    })
    wake.current = schedule
    visibility.observe(surface)
    size.observe(surface)
    surface.addEventListener('pointermove',move)
    surface.addEventListener('pointerleave',leave)
    surface.addEventListener('click',click)
    return () => {
      wake.current = null
      size.disconnect()
      visibility.disconnect()
      cancelAnimationFrame(frame)
      surface.removeEventListener('pointermove',move)
      surface.removeEventListener('pointerleave',leave)
      surface.removeEventListener('click',click)
    }
  }, [])

  return <canvas ref={canvas} aria-hidden="true" style={{position:'absolute', inset:0, width:'100%',height:'100%',background:'#000'}}/>
}
