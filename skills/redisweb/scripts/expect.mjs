// Read-only checks in the main document, on entry and optionally during scroll.
const allowed = new Set(['selector', 'text', 'href', 'actionable', 'inView', 'throughout'])
const limits = { selector: 512, text: 4096, href: 2048 }

export function validateExpectations(input) {
  if (!Array.isArray(input) || !input.length || input.length > 64) {
    throw Error('Expected an array of 1–64 page checks')
  }
  return input.map((item, index) => {
    const fail = reason => { throw Error('Page check ' + (index + 1) + ': ' + reason) }
    if (!item || typeof item !== 'object' || Array.isArray(item) ||
        !Object.hasOwn(item, 'selector') || Object.keys(item).some(k => !allowed.has(k))) {
      fail('Use selector with optional text, href, actionable, inView and throughout')
    }
    const check = {}
    for (const [key, value] of Object.entries(item)) {
      if (key === 'actionable' || key === 'inView' || key === 'throughout') {
        if (typeof value !== 'boolean') fail(key + ' must be a boolean')
        check[key] = value
      } else {
        if (typeof value !== 'string' || !value.trim() || value.length > limits[key]) {
          fail(key + ' must be a nonempty string up to ' + limits[key] + ' characters')
        }
        check[key] = value.trim()
      }
    }
    if (check.href) {
      let url
      try { url = new URL(check.href, 'https://local.invalid/') } catch { fail('Invalid href') }
      if (!['https:', 'http:', 'mailto:', 'tel:'].includes(url.protocol) || url.username || url.password) {
        fail('Expected a path, HTTP(S), mailto or tel destination without credentials')
      }
    }
    return check
  })
}

export async function checkExpectations(page, checks, duringScroll=false) {
  const failures = await page.evaluate(items => {
    const normalize = s => s.replace(/\s+/gu, ' ').trim()
    const viewport = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
    const area = r => r.right > r.left && r.bottom > r.top
    const intersect = (r, box, x = true, y = true) => ({
      left: x ? Math.max(r.left, box.left) : r.left,
      top: y ? Math.max(r.top, box.top) : r.top,
      right: x ? Math.min(r.right, box.right) : r.right,
      bottom: y ? Math.min(r.bottom, box.bottom) : r.bottom
    })
    function visibleRects(node) {
      if (getComputedStyle(node).visibility !== 'visible') return []
      let rects = [...node.getClientRects()].filter(area)
      for (let p = node; p && rects.length; p = p.parentElement) {
        const style = getComputedStyle(p)
        if (Number(style.opacity) === 0 || style.contentVisibility === 'hidden') return []
        if (p === node || p === document.documentElement || p === document.body) continue
        const x = style.overflowX !== 'visible'
        const y = style.overflowY !== 'visible'
        if (x || y) {
          const box = p.getBoundingClientRect()
          rects = rects.map(r => intersect(r, box, x, y)).filter(area)
        }
      }
      return rects
    }
    function sameLink(node, expected) {
      const actual = node.getAttribute('href')
      if (!actual?.trim()) return false
      try {
        // A <base> can change a relative link. Compare to the requested document destination.
        const here = location.href === 'about:blank' ? 'https://local.invalid/' : location.href
        const base = document.baseURI === 'about:blank' ? here : document.baseURI
        return new URL(actual, base).href === new URL(expected, here).href
      } catch { return false }
    }
    function problem(node, check) {
      const rects = visibleRects(node)
      if (!rects.length) return [1, 'hidden']
      const onScreen = rects.map(r => intersect(r, viewport)).filter(area)
      if (check.inView && !onScreen.length) return [2, 'outside viewport']
      if (node instanceof HTMLImageElement && (node.complete || onScreen.length) && !node.naturalWidth) {
        return [3, 'image not loaded']
      }
      if (check.text && normalize(node.innerText ?? node.textContent) !== normalize(check.text)) {
        return [4, 'text mismatch']
      }
      if (check.href && !sameLink(node, check.href)) return [5, 'href mismatch']
      if (check.actionable) {
        if (node.matches(':disabled,[disabled]') || node.closest('[inert],[aria-disabled="true" i]')) {
          return [6, 'disabled']
        }
        if (getComputedStyle(node).pointerEvents === 'none') return [7, 'pointer events disabled']
        // Hit-test only visible pieces of the element. Do not scroll, click or submit anything.
        if (onScreen.length && !onScreen.some(r => {
          const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)
          return hit && node.contains(hit)
        })) return [8, 'covered at center']
      }
      return null
    }
    return items.map(check => {
      if (!check) return null
      let nodes
      try { nodes = document.querySelectorAll(check.selector) } catch { return 'invalid CSS selector' }
      let best = [0, 'missing']
      for (const node of nodes) {
        const error = problem(node, check)
        if (!error) return null
        if (error[0] > best[0]) best = error
      }
      return best[1]
    })
  }, duringScroll ? checks.map(c=>c.throughout ? c : null) : checks)
  // Keep locator context without logging expected values, live text or link destinations.
  return failures.flatMap((failure, i) => {
    if (!failure) return []
    const label = checks[i].selector
      .replace(/\[([^\]=]+)=[^\]]*\]/g, '[$1=…]')
      .replace(/(?:https?:)?\/\/\S+|(?:mailto|tel):\S+/gi, '…')
      .replace(/\s+/g, ' ').slice(0, 100)
    return ['Check ' + (i + 1) + ' (' + label + '): ' + failure]
  })
}
