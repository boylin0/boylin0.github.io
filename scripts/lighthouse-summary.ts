/**
 * Prints the median Lighthouse run of every page and form factor that `pnpm perf` wrote to
 * .lighthouse/, as one table.
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const REPORT_DIR = path.join(ROOT, '.lighthouse')
const FORM_FACTORS = ['mobile', 'desktop']

type ManifestEntry = {
  url: string
  isRepresentativeRun: boolean
  jsonPath: string
  htmlPath: string
}
type Lhr = {
  categories: Record<string, { score: number | null }>
  audits: Record<string, { numericValue?: number }>
}

const score = (lhr: Lhr, key: string) => Math.round((lhr.categories[key]?.score ?? 0) * 100)
const metric = (lhr: Lhr, key: string) => lhr.audits[key]?.numericValue ?? Number.NaN
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`

const rows = []
const reports: string[] = []
for (const form of FORM_FACTORS) {
  const manifestPath = path.join(REPORT_DIR, form, 'manifest.json')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as ManifestEntry[]
  for (const entry of manifest.filter((run) => run.isRepresentativeRun)) {
    const lhr = JSON.parse(await readFile(entry.jsonPath, 'utf8')) as Lhr
    reports.push(path.relative(ROOT, entry.htmlPath))
    rows.push({
      Page: new URL(entry.url).pathname,
      Form: form,
      Performance: score(lhr, 'performance'),
      FCP: seconds(metric(lhr, 'first-contentful-paint')),
      LCP: seconds(metric(lhr, 'largest-contentful-paint')),
      TBT: `${Math.round(metric(lhr, 'total-blocking-time'))} ms`,
      CLS: Number(metric(lhr, 'cumulative-layout-shift').toFixed(3)),
      Accessibility: score(lhr, 'accessibility'),
      'Best practices': score(lhr, 'best-practices'),
      SEO: score(lhr, 'seo'),
    })
  }
}

console.table(rows)
console.log(`HTML reports:\n${reports.map((report) => `  ${report}`).join('\n')}`)
