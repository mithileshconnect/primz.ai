const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
export async function onRequestGet({env}){
 return json({
  groq:!!env.GROQ_API_KEY,
  groqModel:env.GROQ_TEXT_MODEL||"openai/gpt-oss-120b",
  supabase:!!(env.SUPABASE_URL&& (env.SUPABASE_ANON_KEY||env.VITE_SUPABASE_ANON_KEY)),
  apify:!!env.APIFY_API_TOKEN,
  transcriptActor:!!env.APIFY_TRANSCRIPT_ACTOR_ID,
  clipperActor:!!env.APIFY_CLIPPER_ACTOR_ID,
  backblaze:!!(env.B2_KEY_ID&&env.B2_APPLICATION_KEY&&env.B2_BUCKET&&env.B2_S3_ENDPOINT),
  twitch:!!env.TWITCH_CLIENT_ID
 });
}
