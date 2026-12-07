/**
 * Sets `data-revealed` on every reveal element while it is in view and clears it once it leaves,
 * so the CSS in site.css plays the reveal again on the next pass. Elements that islands render
 * later are picked up as they are added.
 */
const SELECTOR = '.reveal, .reveal-box, .reveal-pop'

/** Share of the element that must be on screen before it reveals. */
const THRESHOLD = 0.15

const observer = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (entry.intersectionRatio >= THRESHOLD) {
        entry.target.setAttribute('data-revealed', '')
      } else if (!entry.isIntersecting) {
        entry.target.removeAttribute('data-revealed')
      }
    }
  },
  { threshold: [0, THRESHOLD] },
)

function observeWithin(root: ParentNode) {
  if (root instanceof Element && root.matches(SELECTOR)) observer.observe(root)
  for (const element of root.querySelectorAll(SELECTOR)) observer.observe(element)
}

observeWithin(document)

new MutationObserver((records) => {
  for (const record of records) {
    for (const node of record.addedNodes) {
      if (node instanceof Element) observeWithin(node)
    }
  }
}).observe(document.body, { childList: true, subtree: true })
