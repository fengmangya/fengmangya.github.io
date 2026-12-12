import { useEffect, useRef } from 'react'
import { createTerrain } from './mountain.js'

export function Terrain({records, activeId, onSelect, category, onCategory, routes}) {
  const canvas = useRef(null)
  const controls = useRef()

  useEffect(() => {
    controls.current = {records, activeId, onSelect, category, onCategory, routes}
  }, [records, activeId, onSelect, category, onCategory, routes])

  useEffect(() => {
    const surface = canvas.current
    const ctx = surface.getContext('2d', {alpha:false})
    if (!ctx) return
    const pointer = {x:0, y:0, strength:0}
    const target = {x:0, y:0, strength:0}
    let visible = true, frame = null, previous = 0, time = 0
    let render, nodes = [], hover = null

    function schedule() {
      if (visible && render && frame === null) frame = requestAnimationFrame(draw)
    }

    function draw(now) {
      frame = null
      if (!visible) return
      const {records, activeId, category, routes} = controls.current
      // Aim for film-like cadence. Never catch up after a background tab.
      const delta = now - previous
      if (delta < 31) {
        schedule()
        return
      }
      previous = now
      const dt = Math.min(.06,delta/1000)
      time += dt
      const ease = 1 - Math.exp(-9*dt)
      pointer.x += (target.x-pointer.x)*ease
      pointer.y += (target.y-pointer.y)*ease
      pointer.strength += (target.strength-pointer.strength)*ease
      nodes = render({time, intro:Math.max(0,1-time)**3, pointer, records, activeId, hover, category, routes})
      schedule()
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
      let closest = null
      for (const node of nodes) {
        const dx = Math.max(0, Math.abs(node.x-event.offsetX) - (node.halfWidth || 0))
        const gap = Math.hypot(dx,node.y-event.offsetY)
        if (gap < distance) {
          closest = node
          distance = gap
        }
      }
      return closest
    }
    function move(event) {
      target.x = event.offsetX
      target.y = event.offsetY
      if (pointer.strength < .005) Object.assign(pointer,target)
      target.strength = 1
      hover = hit(event)
      surface.style.cursor = hover ? 'pointer' : ''
      schedule()
    }
    function leave() {
      target.strength = 0
      hover = null
      schedule()
    }
    function click(event) {
      const node = hit(event)
      if (node?.type === 'peak') controls.current.onCategory(node.id)
      if (node?.type === 'record') controls.current.onSelect(node.id)
    }
    const size = new ResizeObserver(resize)
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) schedule()
    })
    visibility.observe(surface)
    size.observe(surface)
    surface.addEventListener('pointermove',move)
    surface.addEventListener('pointerleave',leave)
    surface.addEventListener('click',click)
    return () => {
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
