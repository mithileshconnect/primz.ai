# Primz AI Clip Studio

Primz automatically finds strong short-form moments from long videos and authorised Twitch clips.

## Workflow
1. Supabase email/password authentication.
2. Paste a YouTube video URL, upload a local video, load a direct media / HLS VOD URL, or import an authorised Twitch clip.
3. For YouTube URLs, Apify extracts timestamped English SRT subtitles; Groq ranks moments from those timestamps.
4. For local files, direct media URLs and authorised Twitch clips, the browser captures audio and Groq Whisper transcribes it before Groq ranks moments.
5. YouTube clips are cut by the Apify Fractal clipper and returned as MP4. Local/Twitch clips keep the browser-based WebM export.

## Twitch clip import setup

Twitch import uses Twitch OAuth Authorization Code with PKCE and the official Twitch Helix Clips Download endpoint. It is limited to clips the connected broadcaster/editor account is authorised to download; it is not a general downloader for arbitrary channels or VODs.

1. Register a Twitch developer application at the Twitch Developer Console.
2. Choose **Public** as the client type (PKCE; no client secret is used by this app).
3. Add the exact redirect URL for your deployment, for example `https://primz.pages.dev/`.
4. Add these Cloudflare Pages variables:
   - `VITE_TWITCH_CLIENT_ID`: Twitch application's Client ID (build-time variable).
   - `TWITCH_CLIENT_ID`: the same Client ID (Pages Function runtime variable).
5. Redeploy the Pages project after adding the build-time variable.
6. In Primz, open **Paste URL**, click **Connect Twitch**, authorise clip-management access, and paste a Twitch clip URL.

The access and refresh tokens are held in the current browser session. Primz validates the access token server-side before each import and uses the official Twitch API to obtain a temporary download URL. The temporary media is streamed through a same-origin Pages Function so the browser can load it without third-party CORS restrictions.

Twitch import supports Twitch clip links, not general channel pages or arbitrary Twitch VOD pages. The connected user must be the broadcaster or an authorised editor for the clip's channel. A normal viewer's connection cannot download another channel's clip unless Twitch grants that permission.

## Cloudflare Pages production variables / secrets

- `VITE_SUPABASE_URL`: Supabase project URL.
- `VITE_SUPABASE_ANON_KEY`: Supabase publishable/anon key.
- `SUPABASE_URL`: same project URL for the Pages Function.
- `SUPABASE_ANON_KEY`: same publishable/anon key for session validation.
- `GROQ_API_KEY`: Groq API key, configured as a secret. Never expose with a VITE_ prefix.
- `VITE_TWITCH_CLIENT_ID`: Twitch Client ID, available to the frontend.
- `TWITCH_CLIENT_ID`: same Twitch Client ID, available to Pages Functions.
- Optional `GROQ_TEXT_MODEL`: defaults to `openai/gpt-oss-120b`.
- `APIFY_API_TOKEN`: Apify API token (secret).
- `APIFY_TRANSCRIPT_ACTOR_ID`: optional override; defaults to `streamers~youtube-scraper`.
- `APIFY_CLIPPER_ACTOR_ID`: optional override; defaults to `fractalai~youtube-video-clipper`.
- `B2_KEY_ID`, `B2_APPLICATION_KEY`: Backblaze B2 S3-compatible credentials (secrets).
- `B2_BUCKET`: private B2 bucket name.
- `B2_S3_ENDPOINT`: regional endpoint, e.g. `https://s3.us-west-004.backblazeb2.com`.

## New integration endpoints

- `GET /api/config`: reports which integrations are configured (never returns credentials).
- `POST /api/apify`: authenticated YouTube transcript extraction (`{ "kind": "transcript", "url": "..." }`) or MP4 clip generation (`{ "kind": "clipper", "input": { "videoUrl": "...", "clips": [...] } }`). Actor IDs default to the selected Apify Store Actors.
- `POST /api/analyze-transcript`: validates and ranks Apify SRT subtitles with Groq.
- `POST /api/apify-download`: authenticated same-origin proxy for generated Apify MP4 files.
- `POST /api/storage`: authenticated B2 S3 pre-signed URL service. Send `{ "action": "upload", "filename": "source.mp4", "contentType": "video/mp4" }` to receive a private upload URL. Send `{ "action": "download", "key": "users/<your-user-id>/..." }` for a short-lived download URL. Browser uploads go directly to B2.

The browser workflow now optionally uploads local/Twitch source files to private B2 before analysis and saves detected job/clip metadata to Supabase when the schema below is installed. It still uses Groq Whisper + GPT-OSS for transcription/moment ranking and browser WebM export. Apify is available as an authenticated Actor-runner endpoint, but the selected Actor schemas and result formats must be wired before it can replace those steps.

### Database setup

Run `supabase/schema.sql` in the SQL editor of the dedicated Primz Supabase project. This creates per-user job and clip history tables with row-level security. Configure the same project's URL and publishable/anon key in both the Pages build variables and runtime variables.

### Backblaze bucket CORS

For browser uploads, configure the private B2 bucket's CORS rules to allow `PUT` from your production app origin (and any preview origin you intend to test), with the `Content-Type` request header. Do not make the bucket public; uploads and downloads use short-lived signed URLs.

Never commit API keys or Twitch client secrets. The Twitch public Client ID is not a secret.

## Limitations

- Local files and direct media URLs are supported in modern Chrome/Edge. URL source must permit playback and audio capture via CORS.
- HLS support depends on browser compatibility and source CORS policy.
- Twitch clip import is authorised and limited to clips the connected broadcaster/editor can download through Twitch's official API.
- YouTube support requires available captions and is limited to videos the Actors can access. The Fractal clipper uses stream-copy cutting and does not reframe to 9:16; local/Twitch browser exports retain the app's 9:16 or square crop.
- DRM, private streams and sources that block browser access are unsupported; this app does not bypass access controls.
- Live streams are not supported in the AI analysis flow; use a finite VOD or imported Twitch clip.
- Up to 30 minutes per video and 24 MB captured audio per analysis.
- Groq moment ranking uses `openai/gpt-oss-120b` by default. Local/Twitch video rendering runs in the browser and exports WebM; YouTube clips are MP4.
- Vertical crop is centered; automatic face tracking and word-level animated captions are not included yet.
