# Primz AI Clip Studio

Primz automatically finds strong short-form moments from long videos and authorised Twitch clips.

## Workflow
1. Supabase email/password authentication.
2. Upload a local video, load a direct media / HLS VOD URL, or import a Twitch clip where the connected Twitch account has broadcaster/editor clip permissions.
3. Browser captures source audio.
4. Cloudflare Pages Function verifies the Supabase session and sends audio to Groq Whisper for timestamped transcription.
5. Groq chat model selects and scores short-form moments.
6. User previews the suggested moments and exports selected clips as 720p WebM with optional captions.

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
- Optional `GROQ_TEXT_MODEL`: defaults to `llama-3.3-70b-versatile`.

Never commit API keys or Twitch client secrets. The Twitch public Client ID is not a secret.

## Limitations

- Local files and direct media URLs are supported in modern Chrome/Edge. URL source must permit playback and audio capture via CORS.
- HLS support depends on browser compatibility and source CORS policy.
- Twitch clip import is authorised and limited to clips the connected broadcaster/editor can download through Twitch's official API.
- YouTube watch-page importing is not implemented. Use a local video export for content you are authorised to process.
- DRM, private streams and sources that block browser access are unsupported; this app does not bypass access controls.
- Live streams are not supported in the AI analysis flow; use a finite VOD or imported Twitch clip.
- Up to 30 minutes per video and 24 MB captured audio per analysis.
- AI audio transcription and moment selection use Groq. Video rendering runs in the browser and exports WebM.
- Vertical crop is centered; automatic face tracking and word-level animated captions are not included yet.
