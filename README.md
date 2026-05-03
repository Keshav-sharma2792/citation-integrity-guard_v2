# T&F Citation Integrity Guard & Formatting Auditor

Next.js + Supabase dashboard that helps researchers:
- verify DOI existence using Crossref,
- detect likely AI citation hallucinations and duplicate references,
- flag simulated retraction risk,
- and export submission-ready citation files.

## Core Features

- **Authentication**: Supabase email/password and Google OAuth.
- **Integrity Guard**:
  - Crossref verification via `https://api.crossref.org/works/{doi}`
  - `404` => `Potential Hallucination`
  - duplicate detection in current run and stored history
  - simulated `Retracted` status when DOI contains `1103`
- **Bulk Audit**: Up to 100 DOIs processed sequentially with a 120ms throttle.
- **Persistence**:
  - `sessions` table for audit runs
  - `citations` table for per-DOI outcomes and metadata
- **Formatter + Export**:
  - live style toggle (APA / MLA / Chicago)
  - download `.bib` and `.docx`

## Setup

1. Install dependencies:
```bash
npm install
```

2. Copy environment variables:
```bash
cp .env.example .env.local
```

3. Fill `.env.local`:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (reserved for future server-side admin workflows)

4. Apply database schema in Supabase SQL editor:
- `supabase/schema.sql`

5. Enable Google provider in Supabase Auth if you want OAuth sign-in.

6. Run development server:
```bash
npm run dev
```

Open `http://localhost:3000`.
