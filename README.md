# Primz AI

A React + Vite Instagram automation SaaS starter for Cloudflare Pages (with Pages Functions Advanced Mode), Supabase, Meta's official Instagram Login/API, and Groq.

## What this project deploys

The production build creates both:

- `dist/` — the React/Vite website.
- `dist/_worker.js` — a bundled Cloudflare Pages Advanced Mode Module Worker containing the API, Instagram OAuth callback, webhook handling, and automation backend.

Cloudflare Pages detects `_worker.js` in the build output and runs it for requests. The Worker forwards non-API requests to the Pages static asset binding (`env.ASSETS.fetch(request)`), so the frontend and `/api/*` backend share one origin and one `*.pages.dev` URL.

## 1. Create Supabase project

1. Create a Supabase project.
2. Open SQL Editor and run `supabase/migrations/202612150001_initial_schema.sql`.
3. In Authentication → URL Configuration, add your Pages production URL and local callback URLs to the allowed redirect URLs.
4. Copy the project URL and publishable/anon key. The publishable/anon key is browser-safe only when RLS is enabled; never expose the service-role key.

The migration enables RLS on public tables. Instagram tokens and webhook-event records are accessed by the server Worker only.

## 2. Push the project to GitHub

1. Extract the ZIP.
2. Create or open a GitHub repository (the repository name and GitHub username do not determine the Pages URL).
3. Upload the **contents** of the `primz-ai` folder to the repository root and commit them.
4. Ensure `package.json`, `vite.config.ts`, `wrangler.jsonc`, `src/`, and `worker/` are at the repository root, not nested inside another `primz-ai/` folder.

## 3. Create the free Pages project

1. Open the Cloudflare dashboard → Workers & Pages.
2. Choose Create application → Pages → Connect to Git.
3. Authorize GitHub and select the repository.
4. Set Project name to `primz` (if available). This gives `https://primz.pages.dev`. Project name, not GitHub username/repository name, determines the Pages hostname.
5. Production branch: `main`.
6. Framework preset: None (or React/Vite; either way, override the build settings below).
7. Build command: `npm run build`.
8. Build output directory: `dist`.
9. Root directory: `/` / blank if project files are at repository root.
10. Save and deploy.

The build command runs TypeScript checking, Vite production build, and esbuild bundling of `worker/index.ts` into `dist/_worker.js`. The `_worker.js` output activates Pages Advanced Mode. Do not use only `vite build`; that would omit the API Worker.

## 4. Configure Pages build variables

In Cloudflare → Workers & Pages → `primz` → Settings → Builds & deployments → Environment variables (build-time variables), add:

- `VITE_SUPABASE_URL` = your Supabase project URL
- `VITE_SUPABASE_ANON_KEY` = your Supabase publishable/anon key
- `VITE_SUPPORT_EMAIL` = optional public support email

These `VITE_` values are compiled into the browser bundle. Only use the public Supabase key here. Save and trigger a new deployment after adding/changing them.

## 5. Configure Pages runtime variables and secrets

In Cloudflare → Workers & Pages → `primz` → Settings → Functions → Environment variables, configure Production (and Preview separately if needed).

Text variables:

- `SUPABASE_URL` = Supabase project URL
- `SUPABASE_ANON_KEY` = Supabase publishable/anon key
- `META_APP_ID` = Meta app ID
- `META_LOGIN_CONFIG_ID` = Facebook Login for Business configuration ID from Instagram API setup with Unified Login
- `META_REDIRECT_URI` = `https://primz.pages.dev/api/instagram/callback` (replace hostname if your project name differs)
- `META_WEBHOOK_VERIFY_TOKEN` = same verification token you enter in Meta webhook settings
- `META_GRAPH_VERSION` = API version supported by your Meta app
- `GROQ_MODEL` = `llama-3.3-70b-versatile` (or a model currently available to your Groq account)
- `APP_URL` = `https://primz.pages.dev`
- `ADMIN_EMAILS` = comma-separated admin email addresses

Secrets (use Cloudflare's Secret type):

- `SUPABASE_SERVICE_ROLE_KEY`
- `META_APP_SECRET`
- `OAUTH_STATE_SECRET` (long, random, unique secret)
- `IG_TOKEN_ENCRYPTION_KEY` (base64-encoded 32-byte key)
- `GROQ_API_KEY`

Do not put secrets in GitHub, source code, `VITE_` variables, or screenshots. Pages Functions runtime variables/secrets are configured separately from build-time variables. Configure both Production and Preview environments only if you intend to use previews.

## 6. Configure Meta

1. Configure the central Primz Meta developer app and the Instagram API use case with Unified Login.
2. Create a Facebook Login for Business configuration using a System-user access token, Never expiration, and `instagram_basic`, `instagram_manage_messages`, and `instagram_manage_comments`.
3. Add the exact OAuth redirect URI: `https://primz.pages.dev/api/instagram/callback`.
4. Set `META_LOGIN_CONFIG_ID` to the configuration ID shown by Meta.
5. Configure webhook callback URL: `https://primz.pages.dev/api/instagram/webhook` and use the same `META_WEBHOOK_VERIFY_TOKEN` value in Meta.
6. Subscribe to the required supported messaging/comment webhook fields and complete Meta App Review/Advanced Access and business verification where applicable.

With Unified Login, each customer must select and share an eligible Instagram professional account from a business portfolio during authorization. The current Primz workspace implementation accepts one assigned Instagram account per workspace.

Customers authorize Primz's central app; they do not create their own Meta developer apps. This code does not bypass Meta eligibility, App Review, Advanced Access, or messaging-window policies.

## 7. Verify deployment

After a successful Git deployment, test:

- `https://primz.pages.dev/` — landing page
- `https://primz.pages.dev/dashboard` — SPA route
- `https://primz.pages.dev/api/health` — should return JSON `{ "ok": true, ... }`

If `/api/health` returns a static HTML page or 404, inspect the Pages build log and confirm `dist/_worker.js` was generated. The build must use `npm run build`, not just `vite build`.

## 8. Updating the site

Push changes to the production branch. Cloudflare Pages Git integration rebuilds and deploys automatically. After changing build-time `VITE_` values, trigger a new build so Vite recompiles the frontend. Runtime secrets can be changed in Pages settings without committing them; follow the dashboard's deployment prompt if it asks for a new deployment.

## Local development

Install dependencies with `npm install`, configure `.env` and `.dev.vars` using the example files, then run:

```bash
npm run build
npm run worker:dev
```

For UI-only work, `npm run dev` starts Vite, but API calls require the Worker runtime.

## Alternative: deploy as a Worker

The original `wrangler.jsonc` still supports the Cloudflare Workers Static Assets deployment path. For that route use the Worker deployment instructions and Wrangler secrets instead of the Pages dashboard setup above. Do not create both deployments unless you intentionally want two separate production hosts.

## Important limitations

- Instagram connection requires a centrally configured Meta app and eligible professional accounts; Meta may require App Review, Advanced Access, and business verification.
- The AI features require a valid Groq API key and current model access.
- The manual billing workflow records payment references and requires admin verification; it does not process automatic payments or recurring charges.
- Confirm current Meta API version, scopes, and policies in Meta's developer dashboard before accepting customers.
