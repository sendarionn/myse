const canvas = document.querySelector("#graph")
const ctx = canvas.getContext("2d")
const form = document.querySelector("#search-form")
const input = document.querySelector("#query")
const resetButton = document.querySelector("#reset")
const empty = document.querySelector("#empty")
const status = document.querySelector("#status")

const state = {
  nodes: [],
  edges: [],
  nodeByPath: new Map(),
  camera: { x: 0, y: 0, scale: 1 },
  dragging: null,
  panning: false,
  pointer: { x: 0, y: 0 },
  pointerStart: { x: 0, y: 0 },
  lastClick: { node: null, time: 0 }
}

function resize() {
  const ratio = window.devicePixelRatio || 1
  const rect = canvas.getBoundingClientRect()
  canvas.width = rect.width * ratio
  canvas.height = rect.height * ratio
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
}

function normalize(value) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("ja")
}

function addNode(label, parent = null, query = null) {
  const key = `${parent?.id || "root"}\0${normalize(label)}`
  if (state.nodeByPath.has(key)) return state.nodeByPath.get(key)

  const angle = Math.random() * Math.PI * 2
  const distance = parent ? 110 + Math.random() * 50 : 0
  const node = {
    id: crypto.randomUUID(), label, x: (parent?.x || 0) + Math.cos(angle) * distance,
    y: (parent?.y || 0) + Math.sin(angle) * distance, vx: 0, vy: 0,
    root: !parent, expanded: false, loading: false,
    query: query || (parent ? `${parent.query} ${label}` : label)
  }
  state.nodes.push(node)
  state.nodeByPath.set(key, node)
  if (parent) state.edges.push({ source: parent, target: node })
  empty.hidden = true
  return node
}

function addSuggestionPath(suggestion, parent) {
  const value = suggestion.trim()
  const prefix = `${parent.query} `

  if (!value.toLocaleLowerCase("ja").startsWith(prefix.toLocaleLowerCase("ja"))) {
    return addNode(value, parent, value)
  }

  const suffix = value.slice(prefix.length).trim().split(/\s+/).filter(Boolean)
  let endNode = parent
  suffix.forEach((part) => {
    endNode = addNode(part, endNode, `${endNode.query} ${part}`)
  })
  return endNode
}

async function expandNode(node) {
  if (node.loading) return
  node.loading = true
  status.textContent = `「${node.query}」のサジェストを取得中`

  try {
    const result = await chrome.runtime.sendMessage({ type: "getSuggestions", query: node.query })
    if (result.error) throw new Error(result.error)
    result.suggestions
      .filter((item) => normalize(item) !== normalize(node.query))
      .forEach((item) => addSuggestionPath(item, node))
    node.expanded = true
    status.textContent = result.suggestions.length ? "" : "サジェストが見つかりませんでした"
  } catch (error) {
    status.textContent = error.message || "サジェストを取得できませんでした"
  } finally {
    node.loading = false
  }
}

function worldPoint(event) {
  const rect = canvas.getBoundingClientRect()
  return {
    x: (event.clientX - rect.left - rect.width / 2 - state.camera.x) / state.camera.scale,
    y: (event.clientY - rect.top - rect.height / 2 - state.camera.y) / state.camera.scale
  }
}

function nodeAt(event) {
  const point = worldPoint(event)
  for (let i = state.nodes.length - 1; i >= 0; i--) {
    const node = state.nodes[i]
    const radius = node.root ? 11 : 8
    if (Math.hypot(point.x - node.x, point.y - node.y) < radius + 9) return node
  }
  return null
}

function simulate() {
  for (let i = 0; i < state.nodes.length; i++) {
    for (let j = i + 1; j < state.nodes.length; j++) {
      const a = state.nodes[i], b = state.nodes[j]
      let dx = b.x - a.x, dy = b.y - a.y
      const distance2 = Math.max(dx * dx + dy * dy, 100)
      const force = 900 / distance2
      const distance = Math.sqrt(distance2)
      dx /= distance; dy /= distance
      a.vx -= dx * force; a.vy -= dy * force
      b.vx += dx * force; b.vy += dy * force
    }
  }

  state.edges.forEach(({ source, target }) => {
    const dx = target.x - source.x, dy = target.y - source.y
    const distance = Math.max(Math.hypot(dx, dy), 1)
    const force = (distance - 125) * .004
    source.vx += dx / distance * force; source.vy += dy / distance * force
    target.vx -= dx / distance * force; target.vy -= dy / distance * force
  })

  state.nodes.forEach((node) => {
    if (state.dragging === node) return
    node.vx *= .84; node.vy *= .84
    node.x += node.vx; node.y += node.vy
  })
}

function draw() {
  simulate()
  const rect = canvas.getBoundingClientRect()
  ctx.clearRect(0, 0, rect.width, rect.height)
  ctx.save()
  ctx.translate(rect.width / 2 + state.camera.x, rect.height / 2 + state.camera.y)
  ctx.scale(state.camera.scale, state.camera.scale)

  ctx.strokeStyle = "rgba(136, 143, 158, .34)"
  ctx.lineWidth = 1 / state.camera.scale
  state.edges.forEach(({ source, target }) => {
    ctx.beginPath(); ctx.moveTo(source.x, source.y); ctx.lineTo(target.x, target.y); ctx.stroke()
  })

  state.nodes.forEach((node) => {
    const radius = node.root ? 10 : 7
    ctx.beginPath(); ctx.arc(node.x, node.y, radius, 0, Math.PI * 2)
    ctx.fillStyle = node.loading ? "#e9b872" : node.root ? "#a393ff" : node.expanded ? "#72c6b8" : "#aeb5c4"
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = node.root ? 16 : 8; ctx.fill(); ctx.shadowBlur = 0
    ctx.fillStyle = "#e8eaf0"; ctx.font = `${node.root ? 13 : 12}px Inter, sans-serif`
    ctx.textAlign = "center"; ctx.fillText(node.label, node.x, node.y + radius + 17)
  })

  ctx.restore()
  requestAnimationFrame(draw)
}

form.addEventListener("submit", async (event) => {
  event.preventDefault()
  const query = input.value.trim()
  if (!query) return
  const node = addNode(query)
  input.value = ""
  if (node) await expandNode(node)
})

resetButton.addEventListener("click", () => {
  state.nodes.length = 0; state.edges.length = 0; state.nodeByPath.clear()
  state.camera = { x: 0, y: 0, scale: 1 }; empty.hidden = false; status.textContent = ""
})

canvas.addEventListener("pointerdown", (event) => {
  state.pointer = { x: event.clientX, y: event.clientY }
  state.pointerStart = { ...state.pointer }
  state.dragging = nodeAt(event)
  state.panning = !state.dragging
  canvas.classList.add("dragging")
  canvas.setPointerCapture(event.pointerId)
})

canvas.addEventListener("pointermove", (event) => {
  if (state.dragging) {
    const point = worldPoint(event); state.dragging.x = point.x; state.dragging.y = point.y
    state.dragging.vx = 0; state.dragging.vy = 0
  } else if (state.panning) {
    state.camera.x += event.clientX - state.pointer.x
    state.camera.y += event.clientY - state.pointer.y
  }
  state.pointer = { x: event.clientX, y: event.clientY }
})

canvas.addEventListener("pointerup", async (event) => {
  const clicked = state.dragging
  const moved = Math.hypot(event.clientX - state.pointerStart.x, event.clientY - state.pointerStart.y) > 4
  state.dragging = null; state.panning = false; canvas.classList.remove("dragging")
  if (!clicked || moved) return

  const now = Date.now()
  if (state.lastClick.node === clicked && now - state.lastClick.time < 350) {
    chrome.tabs.create({ url: `https://www.google.com/search?q=${encodeURIComponent(clicked.query)}` })
    state.lastClick = { node: null, time: 0 }
  } else {
    state.lastClick = { node: clicked, time: now }
    setTimeout(() => {
      if (state.lastClick.node === clicked) expandNode(clicked)
    }, 360)
  }
})

canvas.addEventListener("wheel", (event) => {
  event.preventDefault()
  state.camera.scale = Math.min(2.5, Math.max(.35, state.camera.scale * Math.exp(-event.deltaY * .001)))
}, { passive: false })

window.addEventListener("resize", resize)
resize()
draw()
input.focus()
