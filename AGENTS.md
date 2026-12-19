# Repository Guidelines

**Read [GOAL.md](GOAL.md) before starting any work on this project.**

## Project Structure & Module Organization

This project uses the Next.js App Router, React, and TypeScript. Edit `app/page.tsx` for the home page and `app/layout.tsx` for shared markup, fonts, and metadata. Add routes under `app/` following the folder structure of the URL. For example, `app/routes/page.tsx` serves `/routes`.

Keep Tailwind imports, theme variables, and global styles in `app/globals.css`. Place static assets in `public/` and reference them from the site root, as in `/next.svg`. Leave generated files in `.next/` and `next-env.d.ts` untouched.

## Build, Test, and Development Commands

Use Docker Compose for local development. On a fresh checkout, copy `.env.example` to `.env` and set a URL-safe `DB_PASSWORD`.

- `docker compose up` starts PostgreSQL 16 and Next.js. The app uses `DATABASE_URL` with `db:5432`. Host SQL clients use `127.0.0.1:5432`.
- `docker compose down` stops both services and preserves the `pgdata` volume.

Run npm commands from the repository root.

- `npm ci` installs dependencies from `package-lock.json`.
- `npm run dev` starts the development server at `http://localhost:3000`.
- `npm run lint` checks the code with ESLint’s Next.js Core Web Vitals and TypeScript rules.
- `npm run build` creates a production build.
- `npm start` serves the most recent production build.

## Coding Style & Naming Conventions

Follow the existing two-space indentation, double quotes, and semicolons. Use PascalCase for React components and camelCase for functions and variables. Keep Next.js filenames such as `page.tsx` and `layout.tsx` lowercase.

TypeScript runs in strict mode. Use `import type` for type-only imports. The `@/` alias resolves from the repository root. Check `node_modules/next/dist/docs/app/` for guidance specific to the installed Next.js version.

Use HeroUI v3 for UI components. Import components directly, for example `import { Button } from "@heroui/react";`. Use Tailwind utilities for layout and custom styling. Keep the `@heroui/styles` import after `tailwindcss` in `app/globals.css`.

## Testing Guidelines

There is no test runner, test naming convention, or coverage threshold yet. For application changes, run `npm run lint` and `npm run build`, then exercise affected routes locally. For UI changes, check mobile and desktop widths in both light and dark modes.

## Commit & Pull Request Guidelines

Use short, imperative commit subjects such as `Add route search to the home page`.

In each pull request, explain the change and its purpose, link related issues when applicable, and list the checks you ran. Include screenshots for visible changes and reproduction steps for bug fixes.
