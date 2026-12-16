# Primz Clip Studio

A browser-based video clipping studio built with Vite, Supabase Auth and hls.js.

## Features
- Email/password sign-up and sign-in with Supabase.
- Import local video files or paste a direct media URL.
- HLS (.m3u8) playback when the stream permits browser access.
- Manual start/end selection, vertical 9:16 or square framing, caption overlay.
- Browser-side WebM export.

## Setup
1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env.local` and set your Supabase project URL and publishable/anon key.
3. In Supabase Auth, configure the site URL and allowed redirect URLs for your deployed domain.
4. Run `npm run dev`; build with `npm run build`.

## URL support and limitations
The URL importer expects a direct media URL (for example MP4/WebM) or an HLS manifest ending in `.m3u8`. The media host must allow browser playback and cross-origin access for canvas export. Platform watch-page URLs, DRM-protected streams, private streams, and sources that block CORS are not supported. The app does not bypass access controls. Live streams are previewable when supported, but exporting a live stream requires a finite clip window and is not a rolling-buffer recorder.

All editing and export happen in the user's browser. Files are not uploaded by this app.
