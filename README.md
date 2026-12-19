This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Local development with Docker Compose

On a fresh checkout, copy `.env.example` to `.env` and set `DB_PASSWORD`
to the output of `openssl rand -hex 24`. Keep the values URL-safe because
Compose inserts them directly into `DATABASE_URL`. Keep `.env` private.

```sh
docker compose up
```

After PostgreSQL passes its health check, the app installs dependencies
and starts Next.js at [http://localhost:3000](http://localhost:3000).
Source edits reload automatically. Restart the app with
`docker compose restart app` after changing the lockfile.

The app connects to `db:5432` over the Compose network. From a host SQL
client, use `127.0.0.1:5432` with the same credentials. To open a SQL shell
from another terminal, run

```sh
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

`docker compose down` stops the stack and preserves the `pgdata` volume.
PostgreSQL uses the initial credentials when creating that volume. Editing
`.env` alone won't update an existing database.

## Running Next.js without Docker

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
