const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
export async function onRequestPost({request,env}){
 try{
  if(!env.GROQ_API_KEY)return json({error:'Groq is not connected. Add GROQ_API_KEY as a Cloudflare Pages production secret.'},503);
  const auth=request.headers.get('Authorization')||'',token=auth.startsWith('Bearer ')?auth.slice(7):'';
  const supa=env.SUPABASE_URL,anon=env.SUPABASE_ANON_KEY||env.VITE_SUPABASE_ANON_KEY;
  if(!token||!supa||!anon)return json({error:'Please sign in again.'},401);
  const check=await fetch(new URL('/auth/v1/user',supa),{headers:{apikey:anon,Authorization:'Bearer '+token}});
  if(!check.ok)return json({error:'Your session expired. Sign in again.'},401);
  const form=await request.formData(),audio=form.get('audio'),duration=Number(form.get('duration')||0);
  if(!(audio instanceof File)||!audio.size)return json({error:'No audio received.'},400);
  if(audio.size>24*1024*1024)return json({error:'Audio is larger than 24 MB. Try a shorter source.'},413);
  if(!Number.isFinite(duration)||duration<=0||duration>1800)return json({error:'Video must be between 1 second and 30 minutes.'},400);
  const fd=new FormData();fd.append('file',audio,audio.name||'primz-audio.webm');fd.append('model','whisper-large-v3-turbo');fd.append('response_format','verbose_json');fd.append('timestamp_granularities[]','segment');
  const tr=await fetch('https://api.groq.com/openai/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+env.GROQ_API_KEY},body:fd});
  const transcript=await tr.json().catch(()=>({}));
  if(!tr.ok)return json({error:transcript.error?.message||'Groq transcription failed.'},502);
  const segments=(transcript.segments||[]).filter(s=>Number.isFinite(s.start)&&Number.isFinite(s.end)&&s.text).map(s=>({start:Number(s.start.toFixed(2)),end:Number(s.end.toFixed(2)),text:String(s.text).slice(0,500)}));
  if(!segments.length)return json({error:'No timestamped speech detected. Try a video with clearer speech.'},422);
  const prompt='You are Primz, an expert short-form video editor. Select up to 6 of the most engaging, self-contained moments from this timestamped transcript. Prioritize compelling hooks, surprising claims, useful advice, humour, emotional turns, stories and debate. Avoid intros, dead air, repeated points and contextless fragments. Each clip must be 15 to 60 seconds and use the supplied timestamps. Do not invent dialogue. Avoid overlap. Return JSON only: {"clips":[{"start":12.3,"end":47.5,"title":"Punchy short title","hook":"What makes this moment engaging","reason":"Why it works","score":92}]}. Scores 1-100.';
  const cr=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+env.GROQ_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({model:env.GROQ_TEXT_MODEL||'llama-3.3-70b-versatile',temperature:.25,max_tokens:1800,response_format:{type:'json_object'},messages:[{role:'system',content:prompt},{role:'user',content:'Video duration: '+duration+' seconds. Transcript:\n'+segments.map(s=>'['+s.start+'-'+s.end+'] '+s.text).join('\n')}]})});
  const completion=await cr.json().catch(()=>({}));if(!cr.ok)return json({error:completion.error?.message||'Groq could not rank the moments.'},502);
  let parsed={};try{parsed=JSON.parse(completion.choices?.[0]?.message?.content||'{}')}catch{return json({error:'AI returned an invalid clip list. Try again.'},502)}
  const clips=(Array.isArray(parsed.clips)?parsed.clips:[]).map(c=>{const start=Math.max(0,Number(c.start)||0),end=Math.min(duration,Number(c.end)||0);return{start:Number(start.toFixed(2)),end:Number(end.toFixed(2)),title:String(c.title||'Highlight').slice(0,90),hook:String(c.hook||'').slice(0,160),reason:String(c.reason||'').slice(0,180),score:Math.max(1,Math.min(100,Math.round(Number(c.score)||75)))}}).filter(c=>c.end>c.start&&c.end-c.start>=12&&c.end-c.start<=65).sort((a,b)=>b.score-a.score).slice(0,6);
  return json({clips,language:transcript.language||null});
 }catch(e){return json({error:e?.message||'Unexpected analysis error.'},500)}
}