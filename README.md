# Primz AI Clip Studio

Primz automatically finds strong short-form moments from a long video.

## Workflow
1. Supabase email/password authentication.
2. Upload a local video or load a direct media / HLS VOD URL.
3. Browser captures source audio.
4. Cloudflare Pages Function verifies the Supabase session and sends audio to Groq Whisper for timestamped transcription.
5. Groq chat model selects and scores short-form moments.
6. User previews the suggested moments and exports selected clips as 720p WebM with optional captions.

## Cloudflare Pages production variables / secrets
- \`VITE_SUPABASE_URL\`: Supabase project URL.
- \`VITE_SUPABASE_ANON_KEY\`: Supabase publishable/anon key.
- \`SUPABASE_URL\`: same project URL for the Pages Function.
- \`SUPABASE_ANON_KEY\`: same publishable/anon key for session validation.
- \`GROQ_API_KEY\`: Groq API key, configured as a secret. Never expose with a VITE_ prefix.
- Optional \`GROQ_TEXT_MODEL\`: defaults to \`llama-3.3-70b-versatile\`.

Set GROQ_API_KEY in Cloudflare Pages > primz > Settings > Variables and Secrets > Production, then redeploy. Never commit API keys.

## Limitations
- Local files and direct media URLs are supported in modern Chrome/Edge. URL source must permit playback and audio capture via CORS.
- HLS support depends on browser compatibility and source CORS policy.
- Platform watch pages, DRM, private streams and sources that block browser access are unsupported; this app does not bypass access controls.
- Live streams are not supported in this first AI analysis flow; use a finite VOD.
- Up to 30 minutes per video and 24 MB captured audio per analysis.
- AI audio transcription and moment selection use Groq. Video rendering runs in the browser and exports WebM.
- Vertical crop is centered; automatic face tracking and word-level animated captions are not included yet.
