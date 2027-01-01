<div align="center">

# ME<span>.</span>

**A weather-reactive pixel portfolio and resume for Piyush Shukla.**

The sky behind the page follows the real weather where you are, with pixel sun, moon, clouds, rain, snow and mist.

<p>
  <a href="https://zogratis.vercel.app"><img src="https://img.shields.io/badge/LIVE_SITE-zogratis.vercel.app-38BDF8?style=for-the-badge&logo=vercel&logoColor=black" alt="Live site" /></a>
</p>
<p>
  <img src="https://img.shields.io/badge/Next.js_16-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/React_19-20232A?style=flat-square&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS_4-0F172A?style=flat-square&logo=tailwindcss&logoColor=38BDF8" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/Motion-0F172A?style=flat-square&logo=framer&logoColor=white" alt="Motion" />
  <img src="https://img.shields.io/badge/Open--Meteo-0F172A?style=flat-square&logo=icloud&logoColor=4ADE80" alt="Open-Meteo" />
</p>

<a href="https://zogratis.vercel.app"><img src="docs/screenshots/home.webp" alt="Portfolio home page at night: pixel moon, stars and the headline 'I push pixels until they push back.'" width="100%" /></a>

</div>

## ✦ What's inside

| Feature | What it does |
|---|---|
| 🌦️ **Live weather sky** | A canvas scene driven by [Open-Meteo](https://open-meteo.com): real sun position, moon phase, cloud cover, rain, snow and fog for the visitor's location. You can also preview any condition from the header menu. |
| 🗂️ **Engineering index** | Every project in one archive, with category tabs and keyword search, at `/work`. |
| 🔧 **Open source** | Pull requests to game engines on the home page. Merged or open comes from GitHub, asked at most once an hour. |
| 📄 **Case studies** | A page per project: the problem, how it works, real code from the repository, and what it can't do yet. |
| ⌨️ **Command palette** | <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd> to jump anywhere, copy the email address, download the resume or print the page. |
| 👾 **Pixel intro** | A pixel "ME" that pops in and dissolves block by block, once per visit. It is skipped for visitors who prefer reduced motion. |
| 🛡️ **Owner curation** | New public GitHub repos wait in a private review queue. They appear on the site only after you approve them. |
| 🖨️ **Print layout** | A clean, light print stylesheet, so the page doubles as a printable resume. |

## ✦ Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/home-day.webp" alt="Home page on a clear day with a pixel sun and clouds" /></td>
    <td width="50%"><img src="docs/screenshots/home-rain.webp" alt="Home page in the rain" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Clear day</sub></td>
    <td align="center"><sub>Rain</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/work.webp" alt="Engineering index with filters and search" /></td>
    <td width="50%"><img src="docs/screenshots/case-study.webp" alt="PolyExecution Studio case study page" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Engineering index · <code>/work</code></sub></td>
    <td align="center"><sub>Case study · <code>/projects/[id]</code></sub></td>
  </tr>
</table>

<div align="center">
  <img src="docs/screenshots/mobile.webp" alt="Home page on a phone" width="260" />
  <br /><sub>On a phone</sub>
</div>

## ✦ Pages

| Route | What it is |
|---|---|
| `/` | Home: hero, featured work, open-source pull requests, tech stack, competitive programming, timeline and contact |
| `/work`, `/projects` | Engineering index with category tabs and search |
| `/projects/[id]` | Case study for one project, e.g. [`/projects/voyage`](https://zogratis.vercel.app/projects/voyage) |
| `/contact` | Email, LinkedIn, GitHub and LeetCode, plus a quick note form that opens Gmail |
| `/ME.pdf` | The downloadable resume |

## ✦ Getting started

Requires Node.js 20 or newer.

```bash
npm install
npm run dev        # http://localhost:3000
```

| Script | Does |
|---|---|
| `npm run dev` | Starts the development server |
| `npm run build` | Builds for production |
| `npm start` | Serves the production build |
| `npm run lint` | Runs ESLint |
| `npm test` | Runs the Node test suite in `tests/` |
| `npm run check:snippets` | Compares every code snippet with the file it links to on GitHub (needs a network connection) |

## ✦ Configuration

Everything is optional: the site runs with no environment variables. Put any you need in `.env.local`.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | Public origin for the sitemap and link previews. On Vercel the production domain is used when this is unset. |
| `NEXT_PUBLIC_CONTACT_EMAIL` | Contact address (defaults to the built-in one) |
| `NEXT_PUBLIC_LEETCODE_USERNAME` | LeetCode handle (defaults to the built-in one) |
| `NEXT_PUBLIC_X_URL` | Your X profile URL; adds X to the character's link menu |
| `ADMIN_TOKEN` | Bearer token for the owner curation drawer and the sync endpoint |
| `GITHUB_USERNAME` | Account to scan for repositories (defaults to `piyushshukla11`) |
| `GITHUB_TOKEN` | Optional GitHub token for higher API rate limits |
| `GITHUB_WEBHOOK_SECRET` | HMAC SHA-256 secret for the GitHub webhook |
| `STAGING_ENCRYPTION_KEY` | A 32-byte-or-longer secret used to encrypt the curation store |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Durable Upstash/Vercel KV store for curation state |

### Weather and location

- On first load the site uses the visitor's approximate IP location, falling back to Bengaluru. It never shows a location prompt on its own.
- If the visitor has already allowed location access, their precise location is used. **Use my location** in the weather menu asks for it.
- The menu shows the live reading (e.g. *Live 29° Clear*), and the weather refreshes every 15 minutes while the page is open.
- Preview modes (Rain, Snow, …) last only for the current visit; a new visit starts on live weather.
- The sky is calculated from the weather and the clock, so every page and tab shows the same scene at the same moment.
- Click the character under the cherry tree: he turns to you and shows LinkedIn, GitHub and Mail (and X, if `NEXT_PUBLIC_X_URL` is set).

## ✦ GitHub curation

New repositories never go live automatically.

1. Add a GitHub webhook for `push` and `repository` events pointing at `/api/github/sync`, using `GITHUB_WEBHOOK_SECRET`. Events only add repository metadata to the review queue.
2. Open the owner drawer with <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Shift</kbd> + <kbd>M</kbd> and enter `ADMIN_TOKEN`. From there you can approve, customize or permanently ignore each repository.
3. Approved repositories appear in the engineering index and link to GitHub.

An authenticated `GET /api/github/sync` (`Authorization: Bearer <ADMIN_TOKEN>`) polls all public repositories, so a scheduled job can keep the queue up to date.

> [!IMPORTANT]
> In production, set `KV_REST_API_URL`, `KV_REST_API_TOKEN` and a strong `STAGING_ENCRYPTION_KEY`. Curation state is encrypted with AES-256-GCM before storage. Without a durable encrypted store the project routes fail closed and serve no curated projects. In local development, state falls back to a permission-restricted file at `data/pipeline.json`.

## ✦ Resume export

The resume is written in LaTeX in `resume/ME.tex`. `resume/build.sh` builds it with [Tectonic](https://tectonic-typesetting.github.io), checks that it fits on one page, and updates `public/ME.pdf`.

- **Resume PDF** in the header, or **Download resume (PDF)** in the command palette, downloads `public/ME.pdf`.
- **Export page as PDF** in the command palette prints the page with its print stylesheet. Choose *Save as PDF* in the browser's print dialog.

## ✦ Project layout

```text
app/
  page.tsx               home
  work/, projects/       engineering index and case studies
  contact/               contact page
  api/                   weather, projects, GitHub sync, admin curation
  globals.css            all styles, including the print stylesheet
components/              portfolio, weather canvas, command palette, intro, drawers
lib/
  projects.ts            project and case-study content (edit this to add a project)
  contributions.ts       open-source pull requests
  weather*.ts            weather fetching, sky state and clouds
  github-sync.ts         repository ingestion and webhook verification
  project-store.ts       encrypted curation store
resume/ME.tex            source of the resume
public/ME.pdf            the resume
tests/                   node:test suite
```

<div align="center">
  <br />
  <sub>❖ KEEP ON BUILDING ❖</sub>
  <br />
  <a href="https://zogratis.vercel.app">Portfolio</a> ·
  <a href="https://github.com/piyushshukla11">GitHub</a> ·
  <a href="https://www.linkedin.com/in/piyush-shukla-dev">LinkedIn</a> ·
  <a href="https://leetcode.com/u/zogratis_775314/">LeetCode</a>
</div>
