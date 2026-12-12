// The mountain is a collection of folded particle sheets. Coordinates are
// specified relative to the hero's 1600 × 460 design plane at camera rest.
const ridges = [
  [0,340, 250,339, 410,310, 530,289, 605,275, 708,226, 755,237, 902,151, 980,174, 1038,114, 1072,129, 1101,107, 1133,117, 1240,72, 1300,95, 1480,140, 1610,163],
  [0,410, 360,360, 558,305, 670,250, 758,282, 823,266, 887,221, 930,214, 962,186, 1025,232, 1070,241, 1166,175, 1252,119, 1294,92, 1350,84, 1435,108, 1490,146, 1610,158],
  [0,400, 212,410, 282,421, 506,311, 592,347, 691,372, 788,340, 858,308, 915,313, 998,285, 1102,215, 1178,128, 1206,129, 1263,87, 1291,94, 1350,58, 1377,83, 1410,109, 1470,135, 1515,160, 1610,189],
  [0,382, 120,374, 253,410, 364,396, 543,337, 592,357, 698,368, 757,383, 861,322, 947,332, 997,355, 1085,275, 1160,296, 1214,290, 1293,236, 1340,243, 1438,156, 1506,179, 1610,233],
  [0,390, 130,405, 284,424, 500,404, 540,411, 686,381, 830,432, 946,392, 1076,333, 1212,295, 1322,322, 1403,327, 1540,385, 1610,398]
]

// The four paths share a trailhead, then follow separate folds of the
// terrain. The z coordinate of the last point matches its particle sheet.
const trailhead = [543,408]
const ascents = {
  paper:   {z:-1, path:[...trailhead, 597,344, 630,323, 674,253, 708,226, 750,235, 785,218, 843,180, 870,176, 902,151]},
  contest: {z:-1, path:[...trailhead, 634,368, 691,329, 751,315, 796,284, 841,276, 884,226, 932,213, 970,174, 1012,164, 1038,123, 1072,129, 1101,107]},
  project: {z:0,  path:[...trailhead, 631,398, 699,372, 753,383, 815,344, 858,310, 918,317, 998,290, 1065,256, 1110,243, 1178,168, 1215,146, 1263,87, 1291,94, 1350,58]},
  pr:      {z:.47,path:[...trailhead, 632,419, 706,407, 778,425, 830,432, 943,391, 1008,372, 1085,333, 1150,327, 1212,295, 1245,284, 1293,236, 1340,243, 1398,192, 1438,156]}
}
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

// Interpolate by screen distance, so the pins and travelling light remain
// on the moving polyline and keep their separation on narrow screens.
function along(points,distance) {
  let i = 1
  while (i < points.length - 1 && distance > points[i].distance) i++
  const a = points[i-1], b = points[i]
  const t = clamp((distance-a.distance)/(b.distance-a.distance))
  return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}
}

function strokePath(ctx,points,color,size,alpha) {
  ctx.beginPath()
  for (const p of points) ctx.lineTo(p.x,p.y)
  ctx.strokeStyle = color
  ctx.lineWidth = size
  ctx.globalAlpha = alpha
  ctx.stroke()
}

function glint(ctx,points,pulse,time,scale,alpha) {
  if (time < pulse.start) return
  const t = (time-pulse.start)/pulse.duration
  if (t >= 1) {
    pulse.start = time+1.8+Math.random()*5.2
    pulse.duration = 2.5+Math.random()*2.1
    return
  }
  const length = points.at(-1).distance
  const front = length*t, back = Math.max(0,front-length*.16)
  const head = along(points,front), tail = along(points,back)
  const light = ctx.createLinearGradient(tail.x,tail.y,head.x,head.y)
  light.addColorStop(0,'transparent')
  light.addColorStop(.85,'white')
  light.addColorStop(1,'transparent')
  const segment = [tail,...points.filter(p=>p.distance>back && p.distance<front),head]
  strokePath(ctx,segment,light,3*scale,alpha*.88*sin(Math.PI*t))
}

function halo(ctx,x,y,r,color,alpha) {
  const light = ctx.createRadialGradient(x,y,0,x,y,r)
  light.addColorStop(0,color)
  light.addColorStop(1,'transparent')
  ctx.fillStyle = light
  ctx.globalAlpha = alpha
  ctx.fillRect(x-r,y-r,r*2,r*2)
}

function caption(ctx,text,x,y,color,alpha) {
  ctx.globalAlpha = alpha
  ctx.lineWidth = 4
  ctx.strokeStyle = '#050505'
  ctx.strokeText(text,x,y)
  ctx.fillStyle = color
  ctx.fillText(text,x,y)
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
  // Reserve headroom for the three counters above the leftmost ascent.
  const sy = height / (compact ? 775 : 460 + 170*clamp((980-width)/150))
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
  const pulses = new Map()
  let datePosition = null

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

  function trace({path,z}) {
    const points = []
    let distance = 0
    for (let i=0; i<path.length; i+=2) {
      project(path[i],path[i+1],z*i/(path.length-2))
      const prev = points.at(-1)
      if (prev) distance += Math.hypot(screenX-prev.x,screenY-prev.y)
      points.push({x:screenX,y:screenY,distance})
    }
    return points
  }

  return function render({time,intro,pointer,records,activeId,hover,category='all',routes=[]}) {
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

    const reveal = clamp(1-intro*4)
    const nodes = []
    const selected = hover?.type === 'record' ? hover.id : activeId
    const focus = hover?.type === 'peak' ? hover.id : records.find(r=>r.id===selected)?.kind
    const trails = []
    ctx.globalCompositeOperation = 'source-over'
    ctx.lineJoin = ctx.lineCap = 'round'
    for (const route of routes) {
      const {id,color} = route
      const points = trace(ascents[id])
      const highlighted = focus === id || category === id
      const alpha = reveal * (highlighted ? 1 : category!=='all' ? .31 : focus ? .62 : .96)
      const weight = scale*(highlighted ? 2.8 : 1.95)
      strokePath(ctx,points,'black',weight+2*scale,.65*alpha)
      strokePath(ctx,points,color,weight*4,.075*alpha)
      strokePath(ctx,points,color,weight*2,.14*alpha)
      strokePath(ctx,points,color,weight,alpha)
      if (!pulses.has(id)) pulses.set(id,{start:Math.random()*6,duration:2.6+Math.random()*2})
      glint(ctx,points,pulses.get(id),time,scale,alpha)
      trails.push({route,points,alpha,highlighted})
    }

    // Data pins never coincide with the four permanent, clickable summits.
    let activePin = null
    for (const {route,points,alpha} of trails) {
      const entries = records.filter(record=>record.kind===route.id)
      const count = entries.length
      const length = points.at(-1).distance
      const spacing = Math.min(.21,.59/Math.max(1,count-1))
      const radius = Math.max(1.8,Math.min(4.7,spacing*length*.22))*scale
      entries.forEach((record,index)=>{
        const fraction = .555 + ((count-1)*.5-index)*spacing
        const {x,y} = along(points,length*fraction)
        nodes.push({x,y,id:record.id,type:'record'})
        if (record.id===selected) activePin = {record,x,y,color:route.color}
        if (radius>2.5) halo(ctx,x,y,15*scale,route.color,alpha*.42)
        ctx.globalAlpha = alpha
        ctx.fillStyle = 'white'
        ctx.lineWidth = 1.6*scale
        ctx.strokeStyle = route.color
        circle(ctx,x,y,radius,true)
        circle(ctx,x,y,radius,false)
      })
    }

    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.font = '600 '+Math.round(17*scale)+'px "Microsoft YaHei", sans-serif'
    for (const {route,points,alpha,highlighted} of trails) {
      const {x,y} = points.at(-1)
      const {id,color,label} = route
      const halfWidth = ctx.measureText(label).width/2
      const radius = (highlighted ? 11 : 8.5)*scale
      const side = compact && (narrow ? id==='contest' : id==='paper')
      const up = narrow && !(id==='project' && width<375)
      const labelX = side ? x+23*scale+halfWidth : up ? x : Math.min(width-12*scale-halfWidth,x+34*scale+halfWidth)
      const leaderEnd = labelX-halfWidth-4*scale
      const labelY = side ? y : Math.max(15*scale,y-(narrow ? 29 : 31)*scale)
      const labelAlpha = Math.max(alpha,.68*reveal)
      const leader = side ?
        [{x:x+radius,y},{x:leaderEnd,y}] : up ?
        [{x,y:y-radius},{x,y:labelY+12*scale}] :
        [{x:x+radius*.7,y:y-radius*.7},{x:x+24*scale,y:labelY},{x:leaderEnd,y:labelY}]
      strokePath(ctx,leader,color,scale,labelAlpha)
      halo(ctx,x,y,32*scale,color,alpha*(.46+.09*sin(time*1.8+y*.03)))
      ctx.globalAlpha = alpha
      ctx.fillStyle = '#06080c'
      circle(ctx,x,y,radius,true)
      ctx.lineWidth = scale*1.6
      ctx.strokeStyle = ctx.fillStyle = color
      circle(ctx,x,y,radius,false)
      circle(ctx,x,y,4.5*scale,true)
      caption(ctx,label,labelX,labelY,color,labelAlpha)
      nodes.push({x,y,id,type:'peak'},{x:labelX,y:labelY,id,type:'peak',halfWidth})
    }

    if (activePin) {
      const {x,y,color,record} = activePin
      halo(ctx,x,y,24*scale,color,.68*reveal)
      ctx.globalAlpha = reveal
      ctx.strokeStyle = ctx.fillStyle = 'white'
      ctx.lineWidth = 1.3*scale
      circle(ctx,x,y,5*scale,true)
      circle(ctx,x,y,10*scale,false)
      if (record.date) {
        const date = record.date.slice(0,7).replace('-','.')
        ctx.font = Math.round(17*scale)+'px Consolas, monospace'
        // Choose a free space once on focus. Re-evaluating every frame
        // would make the date jump while the underlying terrain moves.
        if (datePosition?.id!==record.id) {
          const hw = ctx.measureText(date).width*.5+9*scale
          const candidates = [[0,-28],[0,28],[-56,0],[56,0],[-44,-25],[44,25],[-44,25],[44,-25]]
          const offset = candidates.find(([a,b])=>{
            const cx = x+a*scale, cy = y+b*scale
            if (cx<hw || cx>width-hw || cy>height-12*scale) return false
            if (compact && cy<height*.58) return false
            if (!compact && cx<width*.42+hw && cy<height*.64) return false
            return !nodes.some(node=>Math.abs(node.y-cy)<20*scale &&
              Math.abs(node.x-cx)<hw+(node.halfWidth || 0))
          })
          datePosition = {id:record.id,offset}
        }
        if (datePosition.offset) {
          const [a,b] = datePosition.offset
          caption(ctx,date,x+a*scale,y+b*scale,'white',reveal)
        }
      }
    } else datePosition = null
    return nodes
  }
}
