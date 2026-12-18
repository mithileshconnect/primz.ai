const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
export async function onRequestPost({request,env}){
 try{
  if(!env.GROQ_API_KEY)return json({error:"Groq is not configured."},503);
  const auth=request.headers.get("Authorization")||"",token=auth.startsWith("Bearer ")?auth.slice(7):"";
  const supa=env.SUPABASE_URL,anon=env.SUPABASE_ANON_KEY||env.VITE_SUPABASE_ANON_KEY;
  if(!token||!supa||!anon)return json({error:"Please sign in again."},401);
  const check=await fetch(new URL("/auth/v1/user",supa),{headers:{apikey:anon,Authorization:"Bearer "+token}});
  if(!check.ok)return json({error:"Your session expired. Sign in again."},401);
  const body=await request.json().catch(()=>null),duration=Number(body?.duration),srt=String(body?.transcript||"");
  if(!Number.isFinite(duration)||duration<=0||duration>1800||!srt||srt.length>1500000)return json({error:"Transcript or video duration is invalid. Limit: 30 minutes."},400);
  const blocks=srt.replace(/\r/g,"").split(/\n\s*\n/).map(block=>block.trim()).filter(Boolean);
  const segments=[];
  for(const block of blocks){
   const lines=block.split("\n"),idx=lines.findIndex(x=>x.includes("-->"));if(idx<0)continue;
   const m=lines[idx].match(/(\d{2}:\d{2}:\d{2}[,.]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[,.]\d{3})/);if(!m)continue;
   const sec=t=>{const [h,mi,ss]=t.replace(",",".").split(":");return Number(h)*3600+Number(mi)*60+Number(ss)};
   const start=sec(m[1]),end=sec(m[2]),text=lines.slice(idx+1).join(" ").replace(/<[^>]*>/g,"").trim();
   if(text&&end>start&&start<duration)segments.push({start:Number(start.toFixed(2)),end:Number(Math.min(end,duration).toFixed(2)),text:text.slice(0,500)});
  }
  if(!segments.length)return json({error:"The subtitles did not contain readable timestamps."},422);
  const prompt='You are Primz, an expert short-form video editor. Select up to 6 compelling, self-contained moments from this timestamped transcript. Prioritize hooks, surprising claims, useful advice, humour, emotional turns, stories and debate. Avoid intros, dead air, repeated points and contextless fragments. Use only supplied timestamps. Each clip must be 15 to 60 seconds, avoid overlap, and never invent dialogue. Return JSON only: {"clips":[{"start":12.3,"end":47.5,"title":"Short title","hook":"Why the opening grabs attention","reason":"Why this moment works","score":92}]}. Scores 1-100.';
  const cr=await fetch("https://api.groq.com/openai/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+env.GROQ_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({model:env.GROQ_TEXT_MODEL||"openai/gpt-oss-120b",temperature:.2,max_tokens:1600,response_format:{type:"json_object"},messages:[{role:"system",content:prompt},{role:"user",content:"Video duration: "+duration+" seconds. Timestamped subtitles:\n"+segments.map(s=>"["+s.start+"-"+s.end+"] "+s.text).join("\n")}]})});
  const completion=await cr.json().catch(()=>({}));if(!cr.ok)return json({error:completion.error?.message||"Groq could not rank the moments."},502);
  let parsed;try{parsed=JSON.parse(completion.choices?.[0]?.message?.content||"{}")}catch{return json({error:"Groq returned an invalid clip list."},502)}
  const clips=(Array.isArray(parsed.clips)?parsed.clips:[]).map(c=>{const start=Math.max(0,Number(c.start)||0),end=Math.min(duration,Number(c.end)||0);return{start:Number(start.toFixed(2)),end:Number(end.toFixed(2)),title:String(c.title||"Highlight").slice(0,90),hook:String(c.hook||"").slice(0,160),reason:String(c.reason||"").slice(0,180),score:Math.max(1,Math.min(100,Math.round(Number(c.score)||75)))}}).filter(c=>c.end>c.start&&c.end-c.start>=12&&c.end-c.start<=65).sort((a,b)=>b.score-a.score).slice(0,6);
  return json({clips,language:"en"});
 }catch(e){return json({error:e?.message||"Transcript analysis failed."},500)}
}
