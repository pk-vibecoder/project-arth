# CFO — Personal Finance PWA

A calm, dark-mode-first Progressive Web App for Indian personal finance, built with **React + TypeScript + Vite + Tailwind CSS + Recharts + IndexedDB**.

## Architecture

- **`src/engine/`** — Pure TypeScript financial engine (zero UI or storage dependencies). All money values are stored and calculated as **integer paise** (no floating-point arithmetic):
  - `money.ts`: `rupeesToPaise`, `formatINR` (Indian grouping `₹1,25,000`), `formatCompactINR`.
  - `categorize.ts`: Keyword rules + learned merchant memory + UPI `< ₹100` individual transfers → `Small and Habit`.
  - `calculations.ts`: `computeTodaySummary`, `computePositionSummary`, `computeSpendSummary`.
  - `statementParser.ts`: HDFC, ICICI, SBI, Axis, generic column-mapper CSV, and extracted PDF line parser.
- **`src/storage/db.ts`** — Local-first IndexedDB persistence (`idb`) for profile, loans, assets, transactions, and learned merchant rules.
- **`src/components/`** — Mobile-first Copilot/CRED-inspired dark UI with bottom tab bar (`Today`, `Position`, `Spend`), Onboarding modal, and CSV/PDF Statement Importer.

## Run Locally

```bash
npm install
npm run dev
```

Run unit tests and production build:

```bash
npm test
npm run build
```

## Deploy as an Installable iPhone PWA

Because **CFO** stores all data locally in IndexedDB and requires no backend:

1. **Vercel / Netlify / Cloudflare Pages:**
   - Connect this repository (or drag-and-drop the `dist/` folder after `npm run build` into **Netlify Drop** at `app.netlify.com/drop`).
   - Build command: `npm run build` | Output directory: `dist`.
2. **Install on iPhone:**
   - Open your deployed `https://...` URL in **Safari**.
   - Tap the **Share** button (`□↑`) → **Add to Home Screen** → **Add**.
   - Launch **CFO** from your home screen in standalone full-screen mode.
