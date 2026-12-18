const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const CHUNK_SECONDS=30*60,MAX_DURATION=6*60*60,MAX_TRANSCRIPT_CHARS=8_000_000,MAX_BATCH_CHARS=6500,MAX_BATCH_SECONDS=7.5*60,MIN_GROQ_INTERVAL_MS=20_000;
function parseSrt(srt,duration){
 const blocks=srt.replace(/\r/g,"").split(/\n\s*\n/).map(x=>x.trim()).filter(Boolean),segments=[];
 for(const block of blocks){const lines=block.split("\n"),idx=lines.findIndex(x=>x.includes("-->"));if(idx<0)continue;const m=lines[idx].match(/(\d{2,}:\d{2}:\d{2}[,.]\d{3})\s*-->\s*(\d{2,}:\d{2}:\d{2}[,.]\d{3})/);if(!m)continue;const sec=t=>{const [h,mi,ss]=t.replace(",",".").split(":");return Number(h)*3600+Number(mi)*60+Number(ss)};const start=sec(m[1]),end=sec(m[2]),text=lines.slice(idx+1).join(" ").replace(/<[^>]*>/g,"").trim();if(text&&end>start&&start<duration)segments.push({start:Number(start.toFixed(2)),end:Number(Math.min(end,duration).toFixed(2)),text:text.slice(0,500)})}
 return segments;
}
function splitIntoBatches(segments,start,end){
 const batches=[];let current=[],chars=0,batchStart=start;
 for(const s of segments){const len=s.text.length+40,exceeds=current.length&&(chars+len>MAX_BATCH_CHARS||s.end-batchStart>MAX_BATCH_SECONDS);if(exceeds){batches.push({start:batchStart,end:current.at(-1).end,segments:current});current=[];chars=0;batchStart=s.start}current.push(s);chars+=len}
 if(current.length)batches.push({start:batchStart,end:Math.min(end,current.at(-1).end),segments:current});return batches;
}
function makePrompt(){return [
"You are a ruthless senior short-form editor selecting only moments that would make a stranger stop scrolling. Quality is far more important than quantity. Most transcript sections should produce NONE.",
"Find at most 2 exceptional standalone clips in this batch. Do not fill a quota. A clip must have a clear mini-story or moment: setup/context, an interesting escalation or turn, and a payoff/reaction/punchline/reveal. The viewer should understand why the moment matters without seeing the rest of the stream.",
"Prioritise genuinely funny exchanges with a punchline or strong reaction; unexpected or outrageous moments; heated but understandable debate; surprising reveals; impressive skill or meaningful failure; strong opinions with a memorable point; emotional reactions; and chat interactions that build to a payoff. For gaming/streamer footage, prioritise authentic reactions, escalating chaos, funny fails, impressive plays, and exchanges where streamer and chat build to a payoff.",
"Reject ordinary conversation, routine gameplay narration, reading usernames/donations, greetings, filler, repeated jokes, random trivia with no payoff, vague topics, incomplete thoughts, context-dependent references, and moments that are only mildly interesting. An unusual topic is NOT enough. Do not mistake loudness, profanity, or high energy for entertainment.",
"Be faithful to the transcript. Never invent a reaction, visual event, punchline, or context not supported by the words. If the transcript alone does not establish a compelling moment, reject it rather than guessing what the video shows.",
"Score strictly: immediate hook 0-20; satisfying payoff/punchline/reveal 0-25; understandable without prior context 0-20; genuine humour/emotion/surprise/tension/skill 0-20; tight pacing and clean in/out points 0-15. Ordinary conversation should score below 70. A strong topic without a payoff should score below 75.",
"Only return clips scoring 80 or higher. Prefer 15-45 seconds; use up to 60 seconds only when every part is necessary for setup and payoff. Start as late as possible without losing context and end immediately after the payoff. Never cut off a sentence, joke, or reaction. Avoid overlaps and duplicate angles.",
"Titles must be short, specific, curiosity-driven descriptions of what actually happens, not generic topic labels. Do not exaggerate.",
"Output ONLY one candidate per line in this exact format: CLIP|start_seconds|end_seconds|score_1_to_100|short_title. Return at most 2 lines. No numbering, markdown, JSON, explanations, or extra text. If no exceptional moment exists, output exactly: NONE."
].join(" ");}function parseClip(raw){
 if(!raw||raw.trim().toUpperCase()==="NONE")return [];
 const cleaned=raw.replace(/[\\u200B-\\u200D\\uFEFF]/g,"").replace(/[｜¦]/g,"|");
 const lines=cleaned.split(/\\r?\\n/).map(x=>x.trim().replace(/^\x60+|\x60+$/g,"").replace(/^["\']|["\']$/g,"")).filter(x=>/^CLIP\\s*\\|/i.test(x));
 if(!lines.length)throw new Error("Groq returned no readable clip lines. Preview: "+raw.slice(0,180));
 const clips=[];
 for(const line of lines.slice(0,5)){
  const fields=line.split("|").map(x=>x.trim()),start=Number(fields[1]),end=Number(fields[2]),score=Number(fields[3]),title=fields.slice(4).join("|").trim();
  if(fields.length<5||!Number.isFinite(start)||!Number.isFinite(end)||!Number.isFinite(score)||!title)continue;
  if(end<=start||end-start<12||end-start>60||score<80)continue;
  clips.push({start,end,score,title,hook:"",reason:""});
 }
 return clips;
}
async function requestGroq(apiKey,model,batch,duration){
 const response=await fetch("https://api.groq.com/openai/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify({model,temperature:0,max_completion_tokens:512,reasoning_effort:"low",include_reasoning:false,messages:[{role:"system",content:makePrompt()},{role:"user",content:"Video duration: "+duration+" seconds. This batch covers "+batch.start+" to "+batch.end+" seconds. Timestamps are absolute seconds in the original video. Transcript:\n"+batch.segments.map(s=>"["+s.start+"-"+s.end+"] "+s.text).join("\n")}]})});
 const data=await response.json().catch(()=>({}));if(!response.ok){const e=new Error(data.error?.message||"Groq request failed ("+response.status+").");e.status=response.status;e.retryAfter=Number(response.headers.get("retry-after"))||0;throw e}
 const raw=String(data.choices?.[0]?.message?.content||"").trim();if(data.choices?.[0]?.finish_reason==="length")throw new Error("Groq cut off its response. The current batch can be retried.");return parseClip(raw);
}
async function authenticate(request,env){
 const auth=request.headers.get("Authorization")||"",token=auth.startsWith("Bearer ")?auth.slice(7):"",url=env.SUPABASE_URL,anon=env.SUPABASE_ANON_KEY||env.VITE_SUPABASE_ANON_KEY;
 if(!token||!url||!anon)throw Object.assign(new Error("Please sign in again."),{status:401});
 const r=await fetch(new URL("/auth/v1/user",url),{headers:{apikey:anon,Authorization:"Bearer "+token}});if(!r.ok)throw Object.assign(new Error("Your session expired. Sign in again."),{status:401});return{token,url,anon,user:await r.json()};
}
async function db(url,anon,token,path,method="GET",body){
 const r=await fetch(url+"/rest/v1/"+path,{method,headers:{apikey:anon,Authorization:"Bearer "+token,"Content-Type":"application/json",Prefer:"return=representation"},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const raw=await r.text();let data;try{data=raw?JSON.parse(raw):[]}catch{data=[]}if(!r.ok)throw new Error(data?.message||data?.hint||"Database request failed ("+r.status+").");return data;
}
function finalClips(candidates,duration){
 const clips=candidates.map(c=>{let a=Number(c.start)||0,b=Number(c.end)||0;if(c._chunkStart>0&&a<c._chunkStart&&b<=CHUNK_SECONDS+65){a+=c._chunkStart;b+=c._chunkStart}const start=Math.max(c._chunkStart,0,a),end=Math.min(duration,c._chunkEnd,b);return{start:Number(start.toFixed(2)),end:Number(end.toFixed(2)),title:String(c.title||"Highlight").slice(0,90),hook:String(c.hook||"").slice(0,160),reason:String(c.reason||"").slice(0,180),score:Math.max(1,Math.min(100,Math.round(Number(c.score)||75)))}}).filter(c=>c.end>c.start&&c.end-c.start>=12&&c.end-c.start<=65).sort((a,b)=>b.score-a.score);
 const selected=[];for(const c of clips){if(selected.every(x=>c.end<=x.start||c.start>=x.end))selected.push(c);if(selected.length>=8)break}return selected.sort((a,b)=>a.start-b.start);
}
async function getJob(ctx,id){const rows=await db(ctx.url,ctx.anon,ctx.token,"primz_analysis_jobs?id=eq."+encodeURIComponent(id)+"&user_id=eq."+encodeURIComponent(ctx.user.id)+"&select=*");if(!rows.length)throw Object.assign(new Error("Analysis job not found. Start a new analysis."),{status:404});return rows[0]}
export async function onRequestPost({request,env}){
 try{
  const ctx=await authenticate(request,env),keys=[env.GROQ_API_KEY,env.GROQ_API_KEY_2].filter(Boolean);if(!keys.length)return json({error:"Groq is not configured."},503);
  const body=await request.json().catch(()=>null);if(!body)return json({error:"Invalid request."},400);
  if(body.action==="create"){
   const duration=Number(body.duration),srt=String(body.transcript||"");if(!Number.isFinite(duration)||duration<=0||duration>MAX_DURATION||!srt||srt.length>MAX_TRANSCRIPT_CHARS)return json({error:"Transcript or video duration is invalid. Maximum supported duration is 6 hours."},400);
   const segments=parseSrt(srt,duration);if(!segments.length)return json({error:"The subtitles did not contain readable timestamps."},422);
   const batches=[];for(let start=0;start<duration;start+=CHUNK_SECONDS){const end=Math.min(duration,start+CHUNK_SECONDS),part=segments.filter(s=>s.start<end&&s.end>start);if(part.length)for(const b of splitIntoBatches(part,start,end))batches.push({...b,keyIndex:Math.floor(start/CHUNK_SECONDS)%keys.length})}
   if(!batches.length)return json({error:"No subtitle sections could be created."},422);
   const rows=await db(ctx.url,ctx.anon,ctx.token,"primz_analysis_jobs","POST",{user_id:ctx.user.id,status:"processing",duration_seconds:Math.round(duration),batches,candidates:[],completed_batches:0,total_batches:batches.length});
   const job=rows[0];if(!job?.id)throw new Error("Could not create analysis job.");return json({jobId:job.id,status:job.status,completed:0,total:batches.length});
  }
  if(!["step","status"].includes(body.action)||!body.jobId)return json({error:"Unknown analysis action."},400);
  const job=await getJob(ctx,String(body.jobId));
  if(body.action==="status")return json({jobId:job.id,status:job.status,completed:job.completed_batches,total:job.total_batches,previewClips:finalClips(job.candidates||[],job.duration_seconds),error:job.error||null});
  if(job.status==="completed")return json({status:"completed",completed:job.completed_batches,total:job.total_batches,clips:finalClips(job.candidates||[],job.duration_seconds)});
  if(job.status==="failed")return json({error:job.error||"This analysis failed. Start again."},409);
  const index=Number(job.completed_batches)||0,batches=job.batches||[];if(index>=batches.length){const clips=finalClips(job.candidates||[],job.duration_seconds);await db(ctx.url,ctx.anon,ctx.token,"primz_analysis_jobs?id=eq."+job.id,"PATCH",{status:"completed"});return json({status:"completed",completed:index,total:batches.length,clips})}
  const last=job.last_request_at?Date.parse(job.last_request_at):0,wait=Math.max(0,MIN_GROQ_INTERVAL_MS-(Date.now()-last));if(wait>0)return json({waiting:true,retryAfterMs:wait,completed:index,total:batches.length,previewClips:finalClips(job.candidates||[],job.duration_seconds)},202);
  const batch=batches[index],model=env.GROQ_TEXT_MODEL||"openai/gpt-oss-120b";let found;
  try{found=await requestGroq(keys[batch.keyIndex%keys.length],model,batch,job.duration_seconds)}catch(e){
   if((e.status===429||e.status>=500)&&keys.length>1){try{found=await requestGroq(keys[(batch.keyIndex+1)%keys.length],model,batch,job.duration_seconds)}catch(retry){if(retry.status===429)return json({waiting:true,retryAfterMs:Math.max(60000,retry.retryAfter*1000),completed:index,total:batches.length,previewClips:finalClips(job.candidates||[],job.duration_seconds)},202);throw retry}}
   else if(e.status===429)return json({waiting:true,retryAfterMs:Math.max(60000,e.retryAfter*1000),completed:index,total:batches.length,previewClips:finalClips(job.candidates||[],job.duration_seconds)},202);
   else throw e;
  }
  const candidates=[...(job.candidates||[]),...found.map(c=>({...c,_chunkStart:Math.floor(batch.start/CHUNK_SECONDS)*CHUNK_SECONDS,_chunkEnd:Math.min(job.duration_seconds,(Math.floor(batch.start/CHUNK_SECONDS)+1)*CHUNK_SECONDS)}))],completed=index+1,status=completed>=batches.length?"completed":"processing",clips=status==="completed"?finalClips(candidates,job.duration_seconds):undefined;
  await db(ctx.url,ctx.anon,ctx.token,"primz_analysis_jobs?id=eq."+job.id,"PATCH",{candidates,completed_batches:completed,last_request_at:new Date().toISOString(),status,error:null});
  return json({status,completed,total:batches.length,previewClips:finalClips(candidates,job.duration_seconds),clips});
 }catch(e){return json({error:e?.message||"Transcript analysis failed."},e?.status||500)}
}
