// Draws the last six months of GitHub contributions as a dive log (SVG).
// Usage: GITHUB_TOKEN=... node scripts/dive-log.mjs <login> <output.svg>
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

const [login, output = 'dist/dive-log.svg'] = process.argv.slice(2)
const token = process.env.GITHUB_TOKEN
if (!login || !token) throw new Error('Needs a login argument and GITHUB_TOKEN')

const response = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    query: `query($login: String!) { user(login: $login) { contributionsCollection {
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
    } } }`,
    variables: { login },
  }),
})
const body = await response.json()
const calendar = body.data?.user?.contributionsCollection.contributionCalendar
if (!calendar) throw new Error(`GitHub answered ${response.status}: ${JSON.stringify(body.errors ?? body)}`)

const recent = calendar.weeks.slice(-26)
const days = recent.flatMap((week) => week.contributionDays)
const weeks = recent.map((week) => ({
  start: week.contributionDays[0].date,
  count: week.contributionDays.reduce((sum, day) => sum + day.contributionCount, 0),
}))
const total = weeks.reduce((sum, week) => sum + week.count, 0)
const bestDay = days.reduce((best, day) => (day.contributionCount > best.contributionCount ? day : best))
const deepest = weeks.reduce((best, week, i) => (week.count > weeks[best].count ? i : best), 0)
const activeDays = days.filter((day) => day.contributionCount > 0).length

const date = (iso, options) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(new Date(`${iso}T00:00:00Z`))
const shortDate = (iso) => date(iso, { month: 'short', day: 'numeric' })

const W = 840, H = 440, SURFACE = 150, FLOOR = 372, LEFT = 52, RIGHT = 800
const top = Math.max(weeks[deepest].count, 1)
const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((size) => top / size <= 4) ?? 1000
const x = (i) => LEFT + (i * (RIGHT - LEFT)) / (weeks.length - 1)
const y = (count) => SURFACE + (count / top) * (FLOOR - SURFACE - 34)
const n = (value) => value.toFixed(1)

let track = `M${n(x(0))},${n(y(weeks[0].count))}`
for (let i = 1; i < weeks.length; i++) {
  const middle = n((x(i - 1) + x(i)) / 2)
  track += ` C${middle},${n(y(weeks[i - 1].count))} ${middle},${n(y(weeks[i].count))} ${n(x(i))},${n(y(weeks[i].count))}`
}
const explored = `${track} L${RIGHT},${SURFACE} L${LEFT},${SURFACE} Z`

const grid = Array.from({ length: Math.floor(top / step) }, (_, i) => (i + 1) * step)
  .map((count) => `<line x1="${LEFT}" x2="${RIGHT}" y1="${n(y(count))}" y2="${n(y(count))}" class="grid"/>
    <text x="${LEFT - 10}" y="${n(y(count) + 5)}" class="axis" text-anchor="end">${count}</text>`).join('\n')

let lastLabel = -Infinity
const months = weeks.map((week, i) => {
  const isNew = i > 0 && week.start.slice(0, 7) !== weeks[i - 1].start.slice(0, 7)
  if (!isNew || x(i) - lastLabel < 44 || x(i) > RIGHT - 16) return ''
  lastLabel = x(i)
  return `<text x="${n(x(i))}" y="420" class="axis" text-anchor="middle">${date(week.start, { month: 'short' })}</text>`
}).join('')

const stat = (right, value, label) =>
  `<text x="${right}" y="58" class="value" text-anchor="end">${value}</text>
   <text x="${right}" y="82" class="label" text-anchor="end">${label}</text>`

const onLeft = x(deepest) > W / 2
const noteX = x(deepest) + (onLeft ? -28 : 28)
const note = total === 0 ? '' : `
  <circle cx="${n(x(deepest))}" cy="${n(y(top))}" r="6" fill="#ffd166"/>
  <circle cx="${n(x(deepest))}" cy="${n(y(top))}" r="6" class="ping"/>
  <text x="${n(noteX)}" y="${n(y(top) - 2)}" class="note" text-anchor="${onLeft ? 'end' : 'start'}">Deepest dive: ${top} in a week</text>
  <text x="${n(noteX)}" y="${n(y(top) + 17)}" class="axis" text-anchor="${onLeft ? 'end' : 'start'}">week of ${shortDate(weeks[deepest].start)}</text>`

const wave = (height) => {
  let path = `M-80,${SURFACE}`
  for (let at = -80; at < W + 80; at += 80) path += ` q20,${-height} 40,0 t40,0`
  return `${path} V${SURFACE + 14} H-80 Z`
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d">
<title id="t">Chee Eun's dive log</title>
<desc id="d">${total} GitHub contributions in the last six months over ${activeDays} active days. The busiest week had ${top}.</desc>
<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1b1f4b"/><stop offset="1" stop-color="#4a4e9c"/></linearGradient>
  <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1c6f9e"/><stop offset=".5" stop-color="#0d3b66"/><stop offset="1" stop-color="#061a33"/></linearGradient>
  <linearGradient id="lit" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#7be0ea" stop-opacity=".5"/><stop offset="1" stop-color="#7be0ea" stop-opacity=".12"/></linearGradient>
  <clipPath id="card"><rect width="${W}" height="${H}" rx="16"/></clipPath>
</defs>
<style>
  text { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; fill: #fff }
  .title { font-size: 26px; font-weight: 700 }
  .label { font-size: 15px; fill: #d3d8ff }
  .value { font-size: 30px; font-weight: 700; fill: #ffd166 }
  .axis { font-size: 14px; fill: #a9cbe3 }
  .note { font-size: 16px; font-weight: 600 }
  .grid { stroke: #fff; stroke-opacity: .1; stroke-dasharray: 2 6 }
  .ping { fill: none; stroke: #ffd166; stroke-width: 2; opacity: 0; transform-box: fill-box; transform-origin: center; animation: ping 2.6s ease-out infinite }
  .wave { animation: drift 7s linear infinite }
  .sub { offset-path: path('${track}'); offset-rotate: 0deg; offset-distance: 100%; animation: dive 28s linear infinite }
  .bubble { fill: #d8f6ff; opacity: 0; animation: rise 2.4s ease-out infinite }
  .b2 { animation-delay: .8s } .b3 { animation-delay: 1.6s }
  @keyframes ping { from { transform: scale(1); opacity: .9 } to { transform: scale(3.4); opacity: 0 } }
  @keyframes drift { to { transform: translateX(80px) } }
  @keyframes dive { 0% { offset-distance: 0%; opacity: 0 } 3% { opacity: 1 } 90% { offset-distance: 100%; opacity: 1 } 97% { offset-distance: 100%; opacity: 1 } 100% { offset-distance: 100%; opacity: 0 } }
  @keyframes rise { 0% { transform: translateY(0); opacity: .8 } 100% { transform: translateY(-30px); opacity: 0 } }
  @media (prefers-reduced-motion: reduce) { .ping, .wave, .sub, .bubble { animation: none } }
</style>
<g clip-path="url(#card)">
  <rect width="${W}" height="${SURFACE + 10}" fill="url(#sky)"/>
  <rect y="${SURFACE}" width="${W}" height="${H - SURFACE}" fill="url(#sea)"/>
  <path d="${wave(9)}" class="wave" fill="#1c6f9e"/>
  <text x="32" y="56" class="title">Chee Eun's dive log</text>
  <text x="32" y="82" class="label">Last 6 months · busier week, deeper dive</text>
  ${stat(540, total, 'contributions')}
  ${stat(656, activeDays, 'active days')}
  ${stat(808, bestDay.contributionCount, `best day, ${shortDate(bestDay.date)}`)}
  ${grid}
  <path d="${explored}" fill="url(#lit)"/>
  <path d="${track}" fill="none" stroke="#8ff0f5" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M0,${H} V392 Q110,376 220,390 T440,388 T660,391 T${W},384 V${H} Z" fill="#04122a"/>
  ${months}
  ${note}
  <g class="sub">
    <circle class="bubble" cx="-20" cy="-8" r="3"/><circle class="bubble b2" cx="-25" cy="-5" r="2"/><circle class="bubble b3" cx="-16" cy="-10" r="2.4"/>
    <path d="M-17,0 l-8,-6 v12 z" fill="#e0913a"/>
    <path d="M-3,-9 v-7 h8 v7 M5,-16 h5" fill="none" stroke="#ffd166" stroke-width="3.5" stroke-linejoin="round"/>
    <rect x="-19" y="-10" width="38" height="20" rx="10" fill="#ffd166"/>
    <circle cx="8" cy="-1" r="5" fill="#0d3b66" stroke="#fff" stroke-width="1.8"/>
    <circle cx="-5" cy="-1" r="3" fill="#0d3b66" stroke="#fff" stroke-width="1.4"/>
  </g>
</g>
</svg>
`
await mkdir(dirname(output), { recursive: true })
await writeFile(output, svg)
console.log(`Wrote ${output}: ${total} contributions, ${activeDays} active days`)
