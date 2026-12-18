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
"You are Primz's first-pass short-form moment detector. Scan this transcript section and identify at most TWO moments that genuinely deserve to become social clips. Returning NONE is normal and preferable to weak picks.",
"Find moments, not merely interesting topics. A candidate needs a concrete event or complete thought: a setup followed by a turn, punchline, reveal, useful conclusion, or clear reaction. A stranger should understand why the moment is interesting without knowing the rest of the stream.",
"Eligible moment types include: a genuinely funny exchange with a punchline; a surprising or unusually relatable reaction; a complete short story with a satisfying ending; a strong and specific opinion with a clear reason; a lively disagreement that reaches a point; an unexpected reveal; a memorable failure or win only when the transcript itself explains it; or a concise, unusually useful insight.",
"Reject routine conversation, greetings, stream housekeeping, reading names or donations, repeated jokes, filler, rambling, vague topics, incomplete thoughts, context-dependent references, ordinary gameplay narration, and anything that is only interesting because the subject is unusual. Loudness, profanity, or energy alone is not a highlight.",
"Use only evidence in the transcript. Never invent gameplay, facial expressions, visual events, laughter, chat reactions, or a punchline. Transcript-only evidence cannot prove a silent visual highlight, so do not guess.",
"Choose tight clip boundaries: include only the setup needed to understand the moment, the full turn/payoff, and a brief beat after it. Prefer 15-45 seconds; allow 12-60 seconds only when the full moment needs it. Do not cut off a sentence or payoff.",
"Give a preliminary score from 1-100 using hook, payoff, standalone clarity, emotional/funny/insight value, and pacing. This is only a first-pass estimate; be conservative. Return candidates only when the moment appears to score at least 72.",
"Titles must describe the actual moment, not just its topic. Keep titles specific and short. Add a concise reason identifying the exact payoff or memorable element.",
"Output ONLY one candidate per line in this exact format: CLIP|start_seconds|end_seconds|preliminary_score|category|short_title|why_it_is_a_clip. Category must be one of FUNNY, REACTION, STORY, HOT_TAKE, DEBATE, INSIGHT, GAMEPLAY, OTHER. Use absolute timestamps from the original video. No pipe characters inside fields. Return at most 2 lines. No markdown or explanations. If no good candidates exist, output exactly: NONE."
].join(" ");}

function parseClip(raw){
 if(!raw||raw.trim().toUpperCase()==="NONE")return [];
 const cleaned=raw.replace(/[\u200B-\u200D\uFEFF]/g,"").replace(/[｜¦]/g,"|");
 const lines=cleaned.split(/\r?\n/).map(x=>x.trim().replace(/^[\x60]+|[\x60]+$/g,"").replace(/^["']|["']$/g,"")).filter(x=>/^CLIP\s*\|/i.test(x));
 const clips=[];
 for(const line of lines.slice(0,2)){
  const fields=line.split("|").map(x=>x.trim()),start=Number(fields[1]),end=Number(fields[2]),score=Number(fields[3]),category=String(fields[4]||"OTHER").toUpperCase(),title=String(fields[5]||"").slice(0,90),reason=fields.slice(6).join("|").trim().slice(0,180);
  if(fields.length<7||!Number.isFinite(start)||!Number.isFinite(end)||!Number.isFinite(score)||!title||!reason)continue;
  if(end<=start||end-start<12||end-start>60||score<72)continue;
  clips.push({start,end,score,title,category,hook:reason,reason});
 }
 return clips;
}
async function requestGroq(apiKey,model,batch,duration){
 const response=await fetch("https://api.groq.com/openai/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify({model,temperature:0,max_completion_tokens:512,reasoning_effort:"low",include_reasoning:false,messages:[{role:"system",content:makePrompt()},{role:"user",content:"Video duration: "+duration+" seconds. This batch covers "+batch.start+" to "+batch.end+" seconds. Timestamps are absolute seconds in the original video. Transcript:\n"+batch.segments.map(s=>"["+s.start+"-"+s.end+"] "+s.text).join("\n")}]})});
 const data=await response.json().catch(()=>({}));if(!response.ok){const e=new Error(data.error?.message||"Groq request failed ("+response.status+").");e.status=response.status;e.retryAfter=Number(response.headers.get("retry-after"))||0;throw e}
 const raw=String(data.choices?.[0]?.message?.content||"").trim();if(data.choices?.[0]?.finish_reason==="length")throw new Error("Groq cut off its response. The current batch can be retried.");return parseClip(raw);
}

function overlapRatio(a,b){const overlap=Math.max(0,Math.min(a.end,b.end)-Math.max(a.start,b.start));return overlap/Math.max(1,Math.min(a.end-a.start,b.end-b.start))}
function buildShortlist(candidates,batches,duration){
 const groups=new Map();
 for(const raw of candidates){
  let start=Number(raw.start)||0,end=Number(raw.end)||0,section=Number(raw._chunkStart);
  if(!Number.isFinite(section))section=Math.floor(start/CHUNK_SECONDS)*CHUNK_SECONDS;
  if(section>0&&start<section&&end<=CHUNK_SECONDS+65){start+=section;end+=section}
  start=Math.max(section,start);end=Math.min(duration,section+CHUNK_SECONDS,end);
  if(end<=start||end-start<12||end-start>60)continue;
  const c={...raw,start,end,_chunkStart:section,_chunkEnd:Math.min(duration,section+CHUNK_SECONDS)};
  if(!groups.has(section))groups.set(section,[]);
  groups.get(section).push(c);
 }
 const chosen=[];
 for(const group of groups.values()){
  group.sort((a,b)=>(Number(b.score)||0)-(Number(a.score)||0));
  const local=[];
  for(const c of group){
   if(local.every(x=>overlapRatio(x,c)<0.3&&Math.abs(x.start-c.start)>25))local.push(c);
   if(local.length>=2)break;
  }
  chosen.push(...local);
 }
 const segments=(batches||[]).flatMap(b=>Array.isArray(b.segments)?b.segments:[]).sort((a,b)=>a.start-b.start);
 return chosen.sort((a,b)=>a.start-b.start).slice(0,24).map((c,i)=>{
  const contextStart=Math.max(c._chunkStart,c.start-20),contextEnd=Math.min(c._chunkEnd,c.end+15);
  const nearby=segments.filter(s=>s.end>=contextStart&&s.start<=contextEnd);
  const context=nearby.map(s=>"["+s.start+"-"+s.end+"] "+String(s.text||"").slice(0,300)).join("\n").slice(0,1700);
  return {...c,id:i+1,contextStart,contextEnd,context:context||"(No nearby transcript lines available.)"};
 });
}
async function requestRankingGroq(apiKey,model,shortlist,duration){
 const prompt=[
  "You are Primz's chief short-form editor. A first-pass model found these candidate moments. Your job is to reject weak candidates and select only the strongest clips from the ENTIRE stream.",
  "Do not trust the first-pass score or title. Independently inspect the candidate's actual transcript window and nearby context. The nearby context may explain a reference, but the final clip itself must contain the hook and payoff.",
  "Keep only moments a stranger would genuinely watch and share: a real punchline or funny exchange, a memorable reaction, a complete story, a specific hot take with a point, a debate that reaches a satisfying turn, an unexpected reveal, or a concise valuable insight. It must feel like a moment, not a random sentence or topic.",
  "Reject filler, casual chat, weak jokes, slow setup, unfinished ideas, repetitive points, unsupported claims of a visual event, and clips where the interesting part happens outside the proposed cut. Never infer a kill, win, facial expression, laugh, chat spike, or other visual event from text alone.",
  "Score each candidate strictly: hook 0-20, payoff 0-25, standalone clarity 0-20, humour/emotion/surprise/insight 0-20, pacing and clean boundaries 0-15. Keep only scores of 80 or higher. If only one or two are good, return only those. Returning NONE is better than padding the list.",
  "You may tighten the start/end using the supplied transcript context, but keep the cut within the candidate's context_start and context_end, preserve the complete thought/payoff, and keep duration between 12 and 60 seconds. Use absolute timestamps.",
  "Choose no more than 8 clips for the full stream. Avoid duplicate moments and overlapping clips. Write a specific, truthful title and a one-sentence reason that names the actual hook/payoff.",
  "Output ONLY lines in this exact format: KEEP|candidate_id|start_seconds|end_seconds|final_score|short_title|reason. At most 8 lines. No markdown, JSON, numbering, or explanation. If none qualify, output exactly NONE."
 ].join(" ");
 const response=await fetch("https://api.groq.com/openai/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify({model,temperature:0,max_completion_tokens:1400,reasoning_effort:"low",include_reasoning:false,messages:[{role:"system",content:prompt},{role:"user",content:"Full video duration: "+duration+" seconds. Evaluate these candidates globally:\n"+shortlist.map(c=>"CANDIDATE "+c.id+" | window "+c.start+"-"+c.end+" | context bounds "+c.contextStart+"-"+c.contextEnd+" | first-pass score "+c.score+" | type "+(c.category||"OTHER")+" | title "+c.title+" | first-pass reason "+(c.reason||"")+"\nTRANSCRIPT CONTEXT:\n"+c.context).join("\n\n---\n\n")}]})});
 const data=await response.json().catch(()=>({}));
 if(!response.ok){const e=new Error(data.error?.message||"Global clip ranking failed ("+response.status+").");e.status=response.status;e.retryAfter=Number(response.headers.get("retry-after"))||0;throw e}
 const raw=String(data.choices?.[0]?.message?.content||"").trim();
 if(data.choices?.[0]?.finish_reason==="length")throw new Error("Global clip ranking response was cut off. Retry the ranking step.");
 return parseRankedClips(raw,shortlist,duration);
}
function parseRankedClips(raw,shortlist,duration){
 if(!raw||raw.trim().toUpperCase()==="NONE")return [];
 const byId=new Map(shortlist.map(c=>[Number(c.id),c])),lines=raw.replace(/[\u200B-\u200D\uFEFF]/g,"").replace(/[｜¦]/g,"|").split(/\r?\n/).map(x=>x.trim().replace(/^[\x60]+|[\x60]+$/g,"")).filter(x=>/^KEEP\s*\|/i.test(x));
 const ranked=[];
 for(const line of lines.slice(0,8)){
  const f=line.split("|").map(x=>x.trim()),id=Number(f[1]),c=byId.get(id),start=Number(f[2]),end=Number(f[3]),score=Number(f[4]),title=String(f[5]||"").slice(0,90),reason=f.slice(6).join("|").trim().slice(0,180);
  if(!c||!Number.isFinite(start)||!Number.isFinite(end)||!Number.isFinite(score)||score<80||!title||!reason)continue;
  if(start<c.contextStart||end>c.contextEnd||end<=start||end-start<12||end-start>60)continue;
  ranked.push({...c,start:Number(start.toFixed(2)),end:Number(end.toFixed(2)),score:Math.round(score),title,hook:reason,reason});
 }
 ranked.sort((a,b)=>b.score-a.score);
 const selected=[];
 for(const c of ranked){
  if(selected.every(x=>overlapRatio(x,c)<0.25&&Math.abs(x.start-c.start)>35))selected.push(c);
  if(selected.length>=8)break;
 }
 return selected;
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
  const batches=job.batches||[],index=Number(job.completed_batches)||0,model=env.GROQ_TEXT_MODEL||"openai/gpt-oss-120b";
  if(job.status==="ranking"||index>=batches.length){
   if(job.status!=="ranking")await db(ctx.url,ctx.anon,ctx.token,"primz_analysis_jobs?id=eq."+job.id,"PATCH",{status:"ranking"});
   const last=job.last_request_at?Date.parse(job.last_request_at):0,wait=Math.max(0,MIN_GROQ_INTERVAL_MS-(Date.now()-last));
   if(wait>0)return json({waiting:true,retryAfterMs:wait,stage:"ranking",completed:index,total:batches.length,previewClips:finalClips(job.candidates||[],job.duration_seconds)},202);
   const shortlist=buildShortlist(job.candidates||[],batches,job.duration_seconds);
   let ranked=[];
   if(shortlist.length){
    try{ranked=await requestRankingGroq(keys[0],model,shortlist,job.duration_seconds)}
    catch(e){
     if(keys.length>1){try{ranked=await requestRankingGroq(keys[1],model,shortlist,job.duration_seconds)}catch(retry){if(retry.status===429)return json({waiting:true,retryAfterMs:Math.max(60000,retry.retryAfter*1000),stage:"ranking",completed:index,total:batches.length,previewClips:finalClips(job.candidates||[],job.duration_seconds)},202);throw retry}}
     else if(e.status===429)return json({waiting:true,retryAfterMs:Math.max(60000,e.retryAfter*1000),stage:"ranking",completed:index,total:batches.length,previewClips:finalClips(job.candidates||[],job.duration_seconds)},202);
     else throw e;
    }
   }
   await db(ctx.url,ctx.anon,ctx.token,"primz_analysis_jobs?id=eq."+job.id,"PATCH",{status:"completed",candidates:ranked,last_request_at:new Date().toISOString(),error:null});
   return json({status:"completed",completed:index,total:batches.length,clips:finalClips(ranked,job.duration_seconds)});
  }
  const last=job.last_request_at?Date.parse(job.last_request_at):0,wait=Math.max(0,MIN_GROQ_INTERVAL_MS-(Date.now()-last));if(wait>0)return json({waiting:true,retryAfterMs:wait,completed:index,total:batches.length,previewClips:finalClips(job.candidates||[],job.duration_seconds)},202);
  const batch=batches[index];let found;
  try{found=await requestGroq(keys[batch.keyIndex%keys.length],model,batch,job.duration_seconds)}catch(e){
   if((e.status===429||e.status>=500)&&keys.length>1){try{found=await requestGroq(keys[(batch.keyIndex+1)%keys.length],model,batch,job.duration_seconds)}catch(retry){if(retry.status===429)return json({waiting:true,retryAfterMs:Math.max(60000,retry.retryAfter*1000),completed:index,total:batches.length,previewClips:finalClips(job.candidates||[],job.duration_seconds)},202);throw retry}}
   else if(e.status===429)return json({waiting:true,retryAfterMs:Math.max(60000,e.retryAfter*1000),completed:index,total:batches.length,previewClips:finalClips(job.candidates||[],job.duration_seconds)},202);
   else throw e;
  }
  const candidates=[...(job.candidates||[]),...found.map(c=>({...c,_chunkStart:Math.floor(batch.start/CHUNK_SECONDS)*CHUNK_SECONDS,_chunkEnd:Math.min(job.duration_seconds,(Math.floor(batch.start/CHUNK_SECONDS)+1)*CHUNK_SECONDS)}))],completed=index+1,status=completed>=batches.length?"ranking":"processing";
  await db(ctx.url,ctx.anon,ctx.token,"primz_analysis_jobs?id=eq."+job.id,"PATCH",{candidates,completed_batches:completed,last_request_at:new Date().toISOString(),status,error:null});
  return json({status,completed,total:batches.length,previewClips:finalClips(candidates,job.duration_seconds)});
 }catch(e){return json({error:e?.message||"Transcript analysis failed."},e?.status||500)}
}
