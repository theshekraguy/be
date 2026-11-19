# Admin SPA

The v0.1 admin shell (`20 §5.3`, T-070b). Sign-in, a signed-in layout, and
placeholder routes for the five screens. The screens themselves are T-071…T-074.

Vite dev server proxies `/v1` to `http://localhost:3000`, so the httpOnly
`__Host-boro_admin` cookie is same-origin. The SPA never reads that cookie. Every
request sends `x-boro-admin: 1`.

## Run it locally

The API has to be up first, with the admin surface turned on. Without
`ADMIN_SESSION_SECRET` every admin route answers 404.

```sh
# from the repo root, once: Postgres, a dev JWT key, the session secret
pnpm db:up
pnpm --filter @boro/api keys:dev >> apps/api/.env
# 32+ characters. openssl rand -base64 48
echo 'ADMIN_SESSION_SECRET=replace-with-32-plus-characters' >> apps/api/.env

# seed one admin. The password is read from the environment, never from argv.
# It must be at least 16 characters. Re-running resets it and signs that admin out.
DATABASE_URL=postgres://postgres:postgres@localhost:5432/boro \
  ADMIN_EMAIL=you@example.com \
  ADMIN_PASSWORD='a-long-password' \
  pnpm --filter @boro/api admin:seed

pnpm --filter @boro/api dev
pnpm --filter @boro/admin dev
```

Open the URL Vite prints (port 5173 unless that port is taken). Sign in with the
seeded email and password.

`DATABASE_URL` above matches the default in `infra/docker-compose.yml`. Point it
at whatever database you actually migrated.

Deploying the static bundle is T-010. The built app calls `/v1` on its own origin.
