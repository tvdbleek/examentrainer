# VWO Examentrainer — Eindexamen Vraagbank, Toetsgenerator & Oefenplatform (PWA)

A Progressive Web App (PWA), Python ETL pipeline, and Model Context Protocol (MCP) server for Dutch **VWO** students to practice with official previous final exams from [Examenblad.nl](https://www.examenblad.nl) across all **8 subjects** (**134 exams / 4,119 questions**, 2015–2026).

- **Live Web App (GitHub Pages):** https://tvdbleek.github.io/examentrainer/
- **Repository:** https://github.com/tvdbleek/examentrainer

---

## Features

### 1. Searchable & Filterable Question Bank (`Vragenbank` & `Voltooid`)
- Covers all **8 VWO subjects** with official syllabus domain taxonomies:
  - **Science:** `Natuurkunde`, `Scheikunde`, `Wiskunde B`, `Wiskunde D`, `Biologie`
  - **Languages:** `Nederlands`, `Engels` (independent scrollable split-screen source texts with paragraph/line numbers and automatic exclusion of `copyright_restricted` items)
  - **BSM:** Syllabus-based practice generator (`/api/generate-bsm` + offline/static fallback)
- **Fine-grained 1–10 difficulty scale** (computed from CvTE p-values where available, or calibrated 1–10 anchors) with sorting by year (`year DESC/ASC`) or difficulty (`1 → 10` / `10 → 1`).
- **Action & Concept Tags + Context-Aware Search:** 3,900+ questions tagged with task/action tags (`Lijnen tekenen`, `Tekenen & Construeren`, `Uitwerkbijlage`, `Grafiek tekenen`, `Grafiek aflezen`, `Berekenen`, `Bewijzen & Afleiden`, `Verklaren & Uitleggen`, `Structuurformule tekenen`, `Reactievergelijking`, `Meerkeuzevraag`, `Citeervraag`) plus multi-word, context/rubric, and Dutch synonym/typo-tolerant search.
- **Uncapped Topic Practice:** Practice every available question for a chosen subject & syllabus domain across all years in a single session.

### 2. Authentic CvTE Exam Generator & Dual A4 PDF Exports
- Assemble a unique practice exam per session (`balanced`, `custom` topics, or `topic_practice`) with sequential numbering (`1..N`), exact point totals, recommended duration, and **5.5 pass thresholds** for N-terms `0.5`, `1.0`, and `1.5`.
- **Two separate A4 CvTE-styled PDFs:**
  - **PDF 1 (`VWO-[Vak]-Toets-[ID].pdf`):** Questions booklet without answers, with `uitwerkbijlage` pages appended at the back.
  - **PDF 2 (`VWO-[Vak]-Antwoorden-[ID].pdf`):** Full `Correctievoorschrift` with model solutions, rubric points, and score-to-grade conversion table highlighting the `5,5` pass threshold.

### 3. Official Timed Mock Exams & Subject Tools
- Take complete official exams with countdown timer and official **CvTE N-term** grade calculation (`1,0`–`10,0`).
- **KaTeX + `mhchem`** rendering for math, physics units, and chemical reactions (`\ce{...}`).
- **Interactive HTML5 Canvas** for annotating `uitwerkbijlage` worksheets.
- **Reference Sidebars:** Interactive **Wiskunde Formulekaart** (Wiskunde B/D) and **Binas** table lookup (Natuurkunde/Scheikunde/Biologie).

### 4. Study Tools: Digital Highlighter & Personal Notes
- **Digital Text Highlighter:** Highlight text directly inside source texts, introductions, and questions in **4 colors** (Yellow, Green, Blue, Pink) while keeping KaTeX formulas intact; highlights persist per question.
- **Personal Study Notes (`Mijn notities & leerpunten`):** Save takeaways for each question (with quick templates, a *"Met mijn notities"* filter in the Question Bank, and automatic cloud sync).

### 5. Multi-Provider AI Tutor & Cloud Accounts
- **AI Tutor Sidebar:** Connect **Gemini (Google)**, **ChatGPT (OpenAI)**, or **Claude (Anthropic)** directly from the browser (works on static GitHub Pages without server API routes), with live model refresh, custom model IDs, and an optional toggle to include the active exam question/context.
- **Firebase Accounts & Cloud Sync:** Sign in with Email/Password or Google (Firebase Auth + Firestore in `europe-west4` with strict owner-only `firestore.rules`) to sync API keys, models, completed questions, notes, and mock exam scores across devices.

### 6. Design Themes & Settings Menu
- Minimalist header with a subtle **Settings (⚙️)** modal supporting **Light**, **Dark**, and **Dyslexia / High Contrast** color modes alongside three design themes:
  - **`Studio` (Default):** Airy modern layout with `Inter`, soft `rounded-2xl` cards, glassmorphism, and indigo/cobalt accents.
  - **`Simpel`:** Industrial, high-contrast minimalism with flat `1px` borders, `JetBrains Mono` on headings/timers/grades, and signal orange accents.
  - **`Coder (JS)`:** VS Code / JavaScript IDE aesthetic with `JetBrains Mono` and JS syntax highlighting colors (`#F7DF1E` JS yellow, cyan variables, green comments).

### 7. Built-in MCP Server (No API Keys Needed)
- Connect **Claude Desktop**, **Antigravity**, **Gemini CLI**, **Cursor**, or **ChatGPT** directly to all 134 VWO exams, dataset statistics, and your Firebase account progress without needing API keys. See [mcp/README.md](mcp/README.md) for full setup instructions.

---

## Tech Stack

- **Frontend / PWA:** Next.js 15 (App Router), TypeScript (strict), Tailwind CSS, `lucide-react`, `react-markdown`, `remark-math`, `rehype-katex`, `katex` (`mhchem`), Firebase Web SDK (Auth + Firestore)
- **MCP Server:** `@modelcontextprotocol/sdk`, `zod`, `tsx` (`stdio` + Streamable HTTP transports)
- **Python ETL Pipeline:** Python 3.11+, `PyMuPDF` (`fitz`), `Pillow`, `pydantic` v2, `google-genai`
- **Testing:** Vitest, Testing Library, Playwright E2E, Pytest

---

## Project Structure

```text
├── data/exams/                 # 134 schema-validated VWO exam JSONs (2015–2026)
├── public/
│   ├── exam-assets/            # 2,100+ cropped figures & uitwerkbijlage PNGs
│   ├── icons/                  # PWA app icons
│   └── manifest.json           # PWA manifest
├── src/
│   ├── app/                    # Next.js App Router pages, print routes & API routes
│   ├── components/             # UI views, PDF components, AI Tutor, Account/Settings modals, sidebars
│   ├── lib/                    # Question bank, CvTE grading, AI providers, Firebase cloud sync, highlighter
│   └── types/                  # Strict TypeScript data models (1-to-1 with Pydantic)
├── mcp/                        # VWO Examentrainer MCP server (stdio + Streamable HTTP)
├── etl/                        # Python Examenblad.nl scraper, PDF parser, tag enricher & pytest suite
├── scripts/build-gh-pages.mjs  # Static export bundler for GitHub Pages
├── firestore.rules             # Strict owner-only Firestore Security Rules
└── tests/                      # Vitest unit/component tests, Playwright E2E & static smoke tests
```

---

## Quick Start

### 1. Install Dependencies & Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### 2. Static GitHub Pages Build

```bash
npm run build:gh-pages
```

Outputs the complete static site (with bundled `exams-bundle.json` and `.nojekyll`) to `out/`.

### 3. Run Verification & Tests

```bash
npm run typecheck
npm test
npm run test:e2e
```

### 4. Python ETL Pipeline

```bash
pip install -r etl/requirements.txt
python -m etl.run_etl --validate-only
python -m pytest etl/tests -v
```

### 5. Run the MCP Server (Claude Desktop / Antigravity / Cursor / ChatGPT)

Add to your MCP config (e.g. `mcp_config.json` or `claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "vwo-examentrainer": {
      "command": "npx",
      "args": ["tsx", "mcp/server.ts"],
      "cwd": "C:\\Users\\tim\\OneDrive\\code\\examen app",
      "env": {
        "EXAMENTRAINER_EMAIL": "your@email.com",
        "EXAMENTRAINER_PASSWORD": "your-password"
      }
    }
  }
}
```

Or start the Streamable HTTP transport (`http://127.0.0.1:3100/mcp`):

```bash
npm run mcp:http
```
