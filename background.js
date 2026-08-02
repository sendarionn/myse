chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL("graph.html") })
})

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type !== "getSuggestions") return false

  const query = String(message.query || "").trim()
  if (!query) {
    sendResponse({ suggestions: [] })
    return false
  }

  const url = new URL("https://suggestqueries.google.com/complete/search")
  url.searchParams.set("client", "chrome")
  url.searchParams.set("hl", "ja")
  url.searchParams.set("q", query)

  fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return response.json()
    })
    .then((data) => {
      const suggestions = Array.isArray(data?.[1]) ? data[1].slice(0, 10) : []
      sendResponse({ suggestions })
    })
    .catch(() => sendResponse({ suggestions: [], error: "サジェストを取得できませんでした" }))

  return true
})
