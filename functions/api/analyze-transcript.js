const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const CHUNK_SECONDS=30*60;
const MAX_DURATION=6*60*60;
const MAX_TRANSCRIPT_CHARS=8_000_000;
const MAX_BATCH_CHARS=6500;
const MAX_BATCH_SECONDS=7.5*60;
const MIN_GROQ_INTERVAL_MS=20_000;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function parseSrt(srt,duration){
 const blocks=srt.replace(/\r/g,"").split(/\n\s*\n/).map(block=>block.trim()).filter(Boolean);
 const segments=[];
 for(const block of blocks){
  const lines=block.split("\n"),idx=lines.findIndex(x=>x.includes("-->"));if(idx<0)continue;
  const m=lines[idx].match(/(\d{2,}:\d{2}:\d{2}[,.]\d{3})\s*-->\s*(\d{2,}:\d{2}:\d{2}[,.]\d{3})/);if(!m)continue;
  const sec=t=>{const [h,mi,ss]=t.replace(",",".").split(":");return Number(h)*3600+Number(mi)*60+Number(ss)};
  const start=sec(m[1]),end=sec(m[2]),text=lines.slice(idx+1).join(" ").replace(/<[^>]*>/g,"").trim();
  if(text&&end>start&&start<duration)segments.push({start:Number(start.toFixed(2)),end:Number(Math.min(end,duration).toFixed(2)),text:text.slice(0,500)});
 }
 return segments;
}
function makePrompt(){
 return 'Find the single best short-form moment in this transcript batch. Choose a complete, engaging 15-60 second moment. Prefer a strong hook, useful insight, surprising claim, funny exchange or story. Stay within the batch timestamps; do not invent anything. Reply with ONE compact JSON object only. No markdown, no explanation. Use exactly this schema: {"clips":[{"start":12.5,"end":38.0,"title":"Brief title","score":85}]}. If nothing qualifies, reply {"clips":[]}. Keep title under 8 words. start/end are numbers; score is an integer 1-100.';
}
function splitIntoBatches(chunk){
 const batches=[];let current=[],chars=0,batchStart=chunk.start;
 for(const segment of chunk.segments){
  const length=segment.text.length+40;
  const exceeds=current.length&&(chars+length>MAX_BATCH_CHARS||segment.end-batchStart>MAX_BATCH_SECONDS);
  if(exceeds){batches.push({start:batchStart,end:current[current.length-1].end,segments:current});current=[];chars=0;batchStart=segment.start;}
  current.push(segment);chars+=length;
 }
 if(current.length)batches.push({start:batchStart,end:Math.min(chunk.end,current[current.length-1].end),segments:current});
 return batches;
}
async function requestGroq(apiKey,model,chunk,duration){
 const response=await fetch("https://api.groq.com/openai/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify({model,temperature:0,max_tokens:220,messages:[{role:"system",content:makePrompt()},{role:"user",content:"Video duration: "+duration+" seconds. This batch covers "+chunk.start+" to "+chunk.end+" seconds. Timestamps are absolute seconds in the original video. Transcript:\n"+chunk.segments.map(s=>"["+s.start+"-"+s.end+"] "+s.text).join("\n")}]})});
 const data=await response.json().catch(()=>({}));
 if(!response.ok){const error=new Error(data.error?.message||"Groq request failed ("+response.status+").");error.status=response.status;throw error}
 const raw=String(data.choices?.[0]?.message?.content||"").trim();
 const start=raw.indexOf("{"),end=raw.lastIndexOf("}");
 if(start<0||end<=start){
  const reason=data.choices?.[0]?.finish_reason==="length"?"Groq cut off its response at the output-token limit.":"Groq did not return a complete JSON object.";
  throw new Error(reason+" Response preview: "+raw.slice(0,180));
 }
 let parsed;try{parsed=JSON.parse(raw.slice(start,end+1))}catch{throw new Error("Groq returned incomplete or malformed JSON. Finish reason: "+String(data.choices?.[0]?.finish_reason||"unknown")+". Preview: "+raw.slice(0,180))}
 if(!Array.isArray(parsed.clips))throw new Error("Groq JSON did not contain a clips array.");
 return parsed.clips.filter(c=>c&&Number.isFinite(Number(c.start))&&Number.isFinite(Number(c.end))).map(c=>({...c,hook:String(c.hook||""),reason:String(c.reason||"")}));
}
export async function onRequestPost({request,env}){
 try{
  const keys=[env.GROQ_API_KEY,env.GROQ_API_KEY_2].filter(Boolean);
  if(!keys.length)return json({error:"Groq is not configured. Add GROQ_API_KEY to Cloudflare Pages production secrets."},503);
  const auth=request.headers.get("Authorization")||"",token=auth.startsWith("Bearer ")?auth.slice(7):"";
  const supa=env.SUPABASE_URL,anon=env.SUPABASE_ANON_KEY||env.VITE_SUPABASE_ANON_KEY;
  if(!token||!supa||!anon)return json({error:"Please sign in again."},401);
  const check=await fetch(new URL("/auth/v1/user",supa),{headers:{apikey:anon,Authorization:"Bearer "+token}});
  if(!check.ok)return json({error:"Your session expired. Sign in again."},401);
  const body=await request.json().catch(()=>null),duration=Number(body?.duration),srt=String(body?.transcript||"");
  if(!Number.isFinite(duration)||duration<=0||duration>MAX_DURATION||!srt||srt.length>MAX_TRANSCRIPT_CHARS)return json({error:"Transcript or video duration is invalid. Maximum supported duration is 6 hours."},400);
  const segments=parseSrt(srt,duration);
  if(!segments.length)return json({error:"The subtitles did not contain readable timestamps."},422);
  const chunks=[];
  for(let start=0;start<duration;start+=CHUNK_SECONDS){
   const end=Math.min(duration,start+CHUNK_SECONDS);
   const inChunk=segments.filter(s=>s.start<end&&s.end>start);
   if(inChunk.length)chunks.push({index:chunks.length,start,end,segments:inChunk});
  }
  if(!chunks.length)return json({error:"No subtitle sections could be created from this transcript."},422);
  const model=env.GROQ_TEXT_MODEL||"openai/gpt-oss-120b",candidates=[];
  const work=chunks.map(chunk=>({chunk,batches:splitIntoBatches(chunk)}));
  const totalBatches=work.reduce((n,x)=>n+x.batches.length,0);
  let completed=0,lastRequestAt=0;
  for(const {chunk,batches} of work){
   // Keep key rotation at the original 30-minute chunk level.
   const primary=chunk.index%keys.length;
   for(let batchIndex=0;batchIndex<batches.length;batchIndex++){
    const batch=batches[batchIndex];
    const elapsed=Date.now()-lastRequestAt;
    if(lastRequestAt&&elapsed<MIN_GROQ_INTERVAL_MS)await sleep(MIN_GROQ_INTERVAL_MS-elapsed);
    try{
     const found=await requestGroq(keys[primary],model,batch,duration);
     candidates.push(...found.map(c=>({...c,_chunkStart:batch.start,_chunkEnd:batch.end})));
    }catch(error){
     const retryable=error.status===429||error.status>=500;
     if(keys.length<2||!retryable)throw new Error("AI analysis failed for 30-minute section "+(chunk.index+1)+" of "+chunks.length+", batch "+(batchIndex+1)+" of "+batches.length+": "+error.message);
     try{
      const retryElapsed=Date.now()-lastRequestAt;
      if(lastRequestAt&&retryElapsed<MIN_GROQ_INTERVAL_MS)await sleep(MIN_GROQ_INTERVAL_MS-retryElapsed);
      const found=await requestGroq(keys[(primary+1)%keys.length],model,batch,duration);
      candidates.push(...found.map(c=>({...c,_chunkStart:batch.start,_chunkEnd:batch.end})));
     }catch(retryError){throw new Error("Both Groq keys failed for section "+(chunk.index+1)+", batch "+(batchIndex+1)+": "+retryError.message)}
    }
    lastRequestAt=Date.now();completed++;
   }
  }
  const clips=candidates.map(c=>{
   let rawStart=Number(c.start)||0,rawEnd=Number(c.end)||0;
   // Some models return section-relative timestamps despite the absolute-time instruction.
   if(c._chunkStart>0&&rawStart<c._chunkStart&&rawEnd<=CHUNK_SECONDS+65){rawStart+=c._chunkStart;rawEnd+=c._chunkStart}
   const start=Math.max(c._chunkStart,0,rawStart),end=Math.min(duration,c._chunkEnd,rawEnd);
   return{start:Number(start.toFixed(2)),end:Number(end.toFixed(2)),title:String(c.title||"Highlight").slice(0,90),hook:String(c.hook||"").slice(0,160),reason:String(c.reason||"").slice(0,180),score:Math.max(1,Math.min(100,Math.round(Number(c.score)||75)))};
  }).filter(c=>c.end>c.start&&c.end-c.start>=12&&c.end-c.start<=65)
   .sort((a,b)=>b.score-a.score);
  const selected=[];
  for(const clip of clips){
   if(selected.every(existing=>clip.end<=existing.start||clip.start>=existing.end))selected.push(clip);
   if(selected.length>=12)break;
  }
  selected.sort((a,b)=>a.start-b.start);
  return json({clips:selected,language:"en",chunksProcessed:chunks.length,batchesProcessed:completed,chunkDurationSeconds:CHUNK_SECONDS,batchMaxChars:MAX_BATCH_CHARS});
 }catch(e){return json({error:e?.message||"Transcript analysis failed."},500)}
}
