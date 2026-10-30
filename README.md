# PaperLens — AI Study Workspace

A responsive PDF study workspace built with Vite, vanilla JavaScript and PDF.js.

## What's improved

- **More detailed summaries:** Short, Medium, Detailed and Very Detailed modes. The local summarizer scores sentences using document-wide term importance, definition cues, structure cues and redundancy reduction, then builds a separate summary for each detected section.
- **Better PDF text layout:** PDF.js extraction preserves line breaks based on text positions so headings and section boundaries are easier to detect.
- **Richer flashcards:** Cards are drawn from definitions, explanatory statements, comparisons, applications and conceptual sentences. Choose Easy, Medium, Hard or Mixed difficulty and 10, 20, 30 or 50 cards. Cards can be shuffled, flipped, and marked Know this or Need practice.
- **Export:** Copy or download the expanded study notes.

## Requirements

- Node.js 18+ recommended
- npm

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (usually http://localhost:5173).

## Production build

```bash
npm run build
npm run preview
```

The production website is generated in `dist/`.

## Deploy to Vercel

1. Push this folder to a GitHub repository.
2. Import the repository in Vercel.
3. Framework preset: Vite.
4. Build command: `npm run build`.
5. Output directory: `dist`.

## Important accuracy notes

- The improved summarizer and flashcard generator currently run locally in the browser. They are stronger, document-wide text-analysis tools, **not a connected generative AI model**. They do not require an API key and do not send your PDF to a third party.
- A true LLM-powered mode requires a server-side API integration and a provider API key. Do not put secret keys in frontend files or in `VITE_` variables.
- Scanned/image-only PDFs need OCR. The app detects when selectable text is missing and shows a message.
- Very complex multi-column PDFs, tables and mathematical notation may need manual checking because PDF text extraction can vary by file.
- Documents remain in the browser session; they are not uploaded to a server.
