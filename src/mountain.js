// The mountain is a collection of folded particle sheets. Coordinates are
// specified relative to the hero's 1600 × 460 design plane at camera rest.
const ridges = [
  [0,340, 250,339, 410,310, 530,289, 605,275, 708,226, 755,237, 902,151, 980,174, 1038,114, 1072,129, 1101,107, 1133,117, 1240,72, 1300,95, 1480,140, 1610,163],
  [0,410, 360,360, 558,305, 670,250, 758,282, 823,266, 887,221, 930,214, 962,186, 1025,232, 1070,241, 1166,175, 1252,119, 1294,92, 1350,84, 1435,108, 1490,146, 1610,158],
  [0,400, 212,410, 282,421, 506,311, 592,347, 691,372, 788,340, 858,308, 915,313, 998,285, 1102,215, 1178,128, 1206,129, 1263,87, 1291,94, 1350,58, 1377,83, 1410,109, 1470,135, 1515,160, 1610,189],
  [0,382, 120,374, 253,410, 364,396, 543,337, 592,357, 698,368, 757,383, 861,322, 947,332, 997,355, 1085,275, 1160,296, 1214,290, 1293,236, 1340,243, 1438,156, 1506,179, 1610,233],
  [0,390, 130,405, 284,424, 500,404, 540,411, 686,381, 830,432, 946,392, 1076,333, 1212,295, 1322,322, 1403,327, 1540,385, 1610,398]
]

const climb = [735,395, 785,376, 855,319, 880,313, 934,317, 1000,297, 1065,256, 1100,246, 1164,230, 1199,193, 1255,180, 1282,153, 1318,94, 1350,58]
const clamp = x => Math.max(0,Math.min(1,x))
const {sin,cos} = Math

function profile(points, x) {
  let i = 2
  while (i < points.length - 2 && x > points[i]) i += 2
  const t = clamp((x-points[i-2])/(points[i]-points[i-2]))
  return points[i-1] * (1-t) + points[i+1] * t
}

function particles(compact) {
  let seed = 101
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const jitter = () => random() - 0.5
  const points = []
  // Bucket line segments by intensity to avoid thousands of state changes.
  const wires = Array.from({length: 9}, () => [])
  const glow = []
  const ambient = []

  for (const [layer, ridge] of ridges.entries()) {
    const front = layer === 4
    const brightness = [0.56,0.52,1.15,0.97,0.92][layer]
    const span = [87,105,210,155,113][layer]
    const z = layer * .49 - 1
    const surface = (u, d) => {
      const s = u * .018 + layer * 3.1
      const x = u + d * (43 * sin(s) + 22 * sin(2.61*s) - (front ? 85 : 28))
      const crags = (2*sin(s*3.1) + 1.5*sin(s*5.7) + sin(s*10.3)) * (front ? .45 : 1)
      const slope = d * (span + 19 * cos(s * 3.2) + 33 * sin(s * 1.4 + d))
      const y = profile(ridge, u) + slope + crags + 5*sin(s*.9 + d*5)
      return {x, y, z:z + .44*d}
    }
    const exposure = (x,y) => {
      let a = brightness * (.47 + .55 * clamp(x/1050)) * clamp((465-y)/55)
      if (layer < 4) {
        const next = profile(ridges[layer+1],x)
        a *= .085 + .915 * clamp((next - y + 22)/50)
      }
      return a
    }
    // Dense strands at the lips of the folds. Particles separate and dim
    // toward the valley floor, leaving large pools of negative space.
    const pitch = compact ? 6.9 : [4.4,5,4.2,5.6,6.4][layer]
    for (let u=-36; u<1680; u+=pitch) {
      const count = span / pitch + 12
      const roughness = .5 + .5*sin(u * .02 + layer)
      for (let v=0; v<count; v++) {
        const d = (v/count) ** 1.55
        const p = surface(u + jitter()*(front ? 4.8 : 1.4), d)
        const a = exposure(p.x,p.y) * (.14 + .95*random()**2) * (.92-d*.69)
        if (a < .035) continue
        const size = .78 + random()**2 * .86 + (front ? 1.1*d : .05)
        points.push({x:p.x,y:p.y,z:p.z,size,a,phase:random()*6})
      }
      if (u > 280 && random() < .48) {
        const p = surface(u, 0)
        glow.push({...p, a:exposure(p.x,p.y) * (.014 + .026*roughness), size: 17 + 72 * random()})
      }
      for (let n=0; n<6; n++) {
        const p = surface(u + jitter()*16, 0)
        const spread = random() ** 2
        p.y += jitter() * (8 + 95 * spread)
        p.x += jitter() * 28 * spread
        p.z += jitter() * .8
        const a = exposure(p.x,p.y) * random()**2 * (1.1 - spread*.7)
        if (a > .045) ambient.push({x:p.x,y:p.y,z:p.z,size:.85 + random()**2*1.25,a,phase:random()*6})
      }
    }
    const wire = (p,q,weight = 1) => {
      const intensity = (exposure(p.x,p.y) + exposure(q.x,q.y)) / 2
      const level = Math.floor(weight * (1 + 8 * random()**2) * intensity * (front ? .27 : .96))
      if (level > 0) wires[Math.min(8,level)].push([p,q])
    }
    // Irregular triangular net draped across the same ridges.
    const step = [34,34,40,53,60][layer]
    let previous = []
    for (let row=0; row<=5; row++) {
      const strip = []
      for (let i=0; i<1700/step; i++) {
        const u = i * step + step * (.7*jitter() + (row%2)*.5)
        const d = row ? ((row + .65*jitter())/5) ** 1.56 : 0
        const p = surface(u,d)
        const a = exposure(p.x,p.y)
        if (i) wire(strip[i-1],p,row === 0 ? 2 : .84)
        if (row) {
          const weight = 1 - row*.09
          wire(previous[i],p,weight)
          const other = previous[i+(row%2 ? 1 : -1)]
          if (other) wire(other,p,weight)
        }
        if (a>.15) points.push({x:p.x,y:p.y,z:p.z,size:1 + random()*1.6,a:a*1.1,phase:random()*6})
        strip.push(p)
      }
      previous = strip
    }
    // Fold the lip back over itself, like snow caught by a shifting wind.
    // Sharper crests near the summit carry more tightly packed strands.
    const count = [3,2,14,7,2][layer]
    for (let strand=0; strand<count; strand++) {
      let prev = null
      const f = strand/count
      const start = strand<2 ? 110 : strand<6 ? 570 : 970
      for (let u=start; u<1630; u+=compact ? 7 : 5) {
        const wave = .7 + .54*sin(u*.017 + 5*f) + .48*cos(.023*u - 4*f)
        const p = surface(u, f*wave*.185)
        const a = exposure(p.x,p.y) * (1-.45*f) * (.84 + .35*sin(u*.019))
        if (prev) wire(prev,p,.57+.42*sin(u*.02 + strand*.7))
        if (a>.1 && random()>.27) {
          points.push({x:p.x,y:p.y,z:p.z,size:.86 + random(),a:a*(.24+random()),phase:random()*6})
        }
        prev = p
      }
    }
  }
  for (let i=0; i<(compact ? 550 : 1200); i++) {
    const x = 1600*random()
    const y = profile(ridges[4],x) + jitter()*135
    const a = (.1 + random()**5*.7) * clamp((460-y)/38)
    ambient.push({x,y,z:1.4+random(),size:1+random()**4*2,a,phase:random()*6})
  }
  return {points,wires,glow,ambient}
}

function circle(ctx,x,y,r,fill) {
  ctx.beginPath()
  ctx.arc(x,y,r,0,2*Math.PI)
  if (fill) ctx.fill()
  else ctx.stroke()
}

function shine(ctx,x,y,r,alpha) {
  const falloff = ctx.createRadialGradient(x,y,0,x,y,r)
  falloff.addColorStop(0,'white')
  falloff.addColorStop(.25,'rgba(255,255,255,.45)')
  falloff.addColorStop(1,'rgba(255,255,255,0)')
  ctx.fillStyle = falloff
  ctx.globalAlpha = alpha
  ctx.fillRect(x-r,y-r,r*2,r*2)
}

export function createTerrain(ctx, width, height) {
  const compact = width<=820
  const narrow = width<=580
  const {points,wires,glow,ambient} = particles(compact)
  const sx = width / (compact ? 1070 : 1600)
  const sy = height / (narrow ? 710 : compact ? 590 : 460)
  const dx = compact ? -470*sx : 0
  const dy = height - 460*sy
  const scale = Math.max(.74,Math.min(1.4,Math.sqrt(sx*sy)))
  // Bake scattered light at low resolution. The moving geometry and dust
  // stay at native resolution, without hundreds of blur passes per frame.
  const haze = document.createElement('canvas')
  haze.width = Math.ceil(width/3)
  haze.height = Math.ceil(height/3)
  const light = haze.getContext('2d')
  light.scale(1/3,1/3)
  light.globalCompositeOperation = 'lighter'
  for (const p of glow) shine(light,dx+p.x*sx,dy+p.y*sy,p.size*scale,p.a)

  // A single additive point buffer avoids a separate draw call and alpha
  // state switch for each particle. Keep sub-pixel coverage for fine dots.
  const pixels = ctx.createImageData(ctx.canvas.width,ctx.canvas.height)
  const buffer = new Uint32Array(pixels.data.buffer)
  const stride = pixels.width
  const rows = pixels.height
  const ratio = stride/width
  let cursorX = -500, cursorY = -500
  let clock = 0, entrance = 0, lookX = 0, lookY = 0, attraction = 0, breeze = 0
  let screenX = 0, screenY = 0

  function project(x,y,z) {
    const phase = x*.008 + z*2.5
    const tide = 4*sin(phase - clock*.43) + 3*cos(.62*phase + breeze) + 2*sin(phase*2.4 + clock*.69)
    const depth = z + .4
    screenX = dx + (x + tide*.42 + depth*lookX)*sx
    screenY = dy + (y + tide + depth*lookY)*sy
  }

  function dot(p,dust) {
    project(p.x,p.y,p.z)
    if (screenX < -8 || screenX > width+8) return
    const shimmer = sin(clock * (dust ? .54 : 1.1) * (1+p.phase*.09) + p.phase)
    if (dust) {
      screenX += 13 * shimmer
      screenY += 8 * cos(clock*.72 + p.phase) + 6*sin(breeze+p.z)
    }
    if (entrance>0) {
      screenY += entrance * (42 + 18*shimmer + 16*p.z)
      screenX += entrance * (p.phase - 3) * 19
    }
    let intensity = p.a * (.9 + .28*shimmer) * (1-entrance)
    if (attraction>.001) {
      const rx = screenX-cursorX, ry = screenY-cursorY
      const gain = attraction * Math.max(0,1-(rx*rx+ry*ry)/18500)**2
      screenX -= gain*rx*.46
      screenY -= gain*ry*.46
      intensity *= 1+gain*2.8
    }
    const radius = p.size * scale * ratio * .5
    const left = screenX * ratio - radius, right = left + radius*2
    const top = screenY * ratio - radius, bottom = top + radius*2
    const value = 255 * Math.min(1,intensity)
    for (let row=Math.max(0,Math.floor(top)); row<bottom && row<rows; row++) {
      const v = value * (Math.min(row+1,bottom) - Math.max(row,top))
      for (let col=Math.max(0,Math.floor(left)); col<right && col<stride; col++) {
        const idx = row*stride + col
        const amount = v * (Math.min(col+1,right) - Math.max(col,left))
        const brightness = Math.min(255,(buffer[idx] & 255) + amount + .5) | 0
        buffer[idx] = 0xff000000 | brightness*0x010101
      }
    }
  }

  return function render({time,intro,pointer,records,activeId,hoverId}) {
    clock = time
    // Incommensurate waves and particle-specific speeds avoid a fixed loop.
    breeze = time/Math.PI + .65*sin(time/Math.sqrt(21))
    entrance = intro
    cursorX = pointer.x
    cursorY = pointer.y
    attraction = pointer.strength
    lookX = attraction*(cursorX/width-.5)*32 + sin(time*.163)*6
    lookY = attraction*(cursorY/height-.5)*13 + cos(time*.19)*3
    buffer.fill(0xff000000)
    for (const point of points) dot(point,false)
    for (const point of ambient) dot(point,true)
    ctx.putImageData(pixels,0,0)
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 1-intro
    ctx.drawImage(haze,0,0,width,height)
    ctx.lineWidth = scale * .74
    ctx.strokeStyle = ctx.fillStyle = 'white'
    for (let i=1; i<wires.length; i++) {
      ctx.beginPath()
      for (const [p,q] of wires[i]) {
        project(p.x,p.y,p.z)
        ctx.moveTo(screenX,screenY)
        project(q.x,q.y,q.z)
        ctx.lineTo(screenX,screenY)
      }
      ctx.globalAlpha = i*.108*(1-intro)**3
      ctx.stroke()
    }

    if (!records.length) return []
    const reveal = Math.max(0,1-intro*4)
    ctx.lineWidth = scale*1.85
    ctx.globalAlpha = reveal
    ctx.lineJoin = 'round'
    ctx.beginPath()
    for (let i=0; i<climb.length; i+=2) {
      project(climb[i],climb[i+1],0)
      ctx.lineTo(screenX,screenY)
    }
    ctx.stroke()
    const nodes = []
    const count = records.length
    const selectedIndex = Math.max(0,records.findIndex(record => record.id===(hoverId ?? activeId)))
    const step = Math.ceil(count/(narrow ? 4 : compact ? 6 : 10))
    // Preserve one hit point per record. Thin the halos as the archive grows.
    for (let i=0; i<count; i++) {
      const record = records[i]
      const selected = i === selectedIndex
      const u = 1350 - 495 * (i/Math.max(1,count-1))**(count>10 ? 1.22 : 1.42)
      project(u,profile(climb,u),0)
      const x = screenX, y = screenY
      nodes.push({x,y,id:record.id})
      if (!selected && (i%step || Math.abs(i-selectedIndex)<step)) {
        ctx.globalAlpha = reveal*.66
        circle(ctx,x,y,2*scale,true)
        continue
      }
      const r = selected ? 6.2 : 5.6
      shine(ctx,x,y,38*scale,(.38 + .09*sin(time*2 + i))*reveal)
      shine(ctx,x,y,15*scale,.57*reveal)
      ctx.fillStyle = 'white'
      ctx.globalAlpha = reveal
      circle(ctx,x,y,r*scale,true)
      if (selected) {
        ctx.lineWidth = scale
        circle(ctx,x,y,10*scale,false)
        circle(ctx,x,y,14*scale,false)
        if (!record.date) continue
        const date = record.date.slice(0,7).replace('-','.')
        ctx.font = Math.round(19*scale)+'px Consolas, monospace'
        ctx.textBaseline = 'middle'
        const space = ctx.measureText(date).width
        const above = narrow && u>1270
        const dir = above || dx+u*sx + 84*scale + space > width ? -1 : 1
        const labelY = Math.max(16,y-(above ? 57 : 33)*scale)
        const labelX = above ? x+space/2 : x+dir*71*scale
        ctx.textAlign = dir===1 ? 'left' : 'right'
        ctx.beginPath()
        if (above) {
          ctx.moveTo(x,y-14*scale)
          ctx.lineTo(x,labelY+14*scale)
        } else {
          ctx.moveTo(x+dir*9*scale,y-10*scale)
          ctx.lineTo(x+dir*27*scale,labelY)
          ctx.lineTo(x+dir*60*scale,labelY)
        }
        ctx.stroke()
        ctx.globalCompositeOperation = 'source-over'
        ctx.lineWidth = 5
        ctx.strokeStyle = 'black'
        ctx.strokeText(date,labelX,labelY)
        ctx.strokeStyle = 'white'
        ctx.fillText(date,labelX,labelY)
        ctx.globalCompositeOperation = 'lighter'
      }
    }
    return nodes
  }
}
