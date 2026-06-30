# Repository Guidelines

## Project Structure & Module Organization

This repository is a frontend-only Next.js MVP for analyzing uploaded meeting text files.

- `app/page.tsx`: Main client UI for file upload, preview, and analysis results.
- `app/layout.tsx`: Root layout and page metadata.
- `app/globals.css`: Global styles for the MVP interface.
- `lib/analyzeMeetingText.ts`: Rule-based meeting text analysis utility.
- `README.md`: Product scope and local usage notes.

There is no backend, database, API route, or persistent storage layer in the current scope. Keep new analysis logic in `lib/` and UI behavior in `app/` unless the project grows enough to justify a `components/` directory.

## Build, Test, and Development Commands

- `npm install`: Install project dependencies.
- `npm run dev`: Start the local Next.js dev server on port `3200`.
- `npm run build`: Create a production build and run Next.js compile checks.
- `npm run lint`: Run TypeScript validation with `tsc --noEmit`.

Use `http://localhost:3200` for local manual testing.

## Coding Style & Naming Conventions

Use TypeScript and React function components. Prefer clear, descriptive names such as `analyzeMeetingText`, `ResultList`, and `UploadedFile`.

- Use 2-space indentation.
- Use `camelCase` for variables and functions.
- Use `PascalCase` for React components and TypeScript object-like types.
- Keep browser-only behavior inside client components marked with `"use client"`.
- Keep analysis utilities pure and independent from React.

The project currently uses TypeScript checks instead of a formatter or ESLint setup. Avoid unrelated formatting churn.

## Testing Guidelines

No automated test framework is configured yet. For now, validate changes with:

```bash
npm run lint
npm run build
```

Manually test uploads with `.txt` and `.md` files. Cover empty files, unsupported extensions, Korean meeting notes with decision/action keywords, and files with few or no matching keywords.

## Commit & Pull Request Guidelines

This directory is not currently initialized as a git repository, so there is no existing commit history to follow.

When git is added, use concise imperative commit messages, for example `Add text upload dashboard` or `Refine meeting analysis rules`. Pull requests should include a short summary, validation commands run, screenshots for UI changes, and any known MVP limitations.

## Agent-Specific Instructions

Do not add backend services, database setup, or external AI/API calls unless the project scope changes. The MVP should remain frontend-only and session-only.
