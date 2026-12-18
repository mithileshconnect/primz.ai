import { createClient } from '@supabase/supabase-js';
import Hls from 'hls.js';
import './style.css';

const $ = s => document.querySelector(s);
const supabase = import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY ? createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY) : null;
let user=null, hls=null, objectUrl=null, sourceName='', sourceFile=null, sourceStorageKey=null, activeJobId=null, youtubeUrl='', youtubeTranscript='', duration=0, clips=[], selected=null, ratio='9:16', busy=false, rendering=false;
const app=$('#app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const time=s=>{s=Math.max(0,Math.floor(Number(s)||0));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')};
const DEBUG_YOUTUBE_URL='https://www.youtube.com/watch?v=ZIPCptw_Otg';
const DEBUG_TRANSCRIPT_CACHE_KEY='primz_debug_transcript_ZIPCptw_Otg_v1';
function notice(t,type=''){const n=$('#notice');if(n){n.textContent=t;n.dataset.type=type}}
function auth(mode='signup',error=''){
 app.innerHTML='<main class="auth"><a class="brand">p<span>.</span> primz</a><div class="auth-grid"><section><div class="eyebrow">AI CLIP STUDIO</div><h1>Long video.<br><em>Best moments.</em><br>Ready to post.</h1><p>Let AI find the hooks, stories and highlights hiding in your long-form content.</p><div class="pills"><span>✦ AI moment detection</span><span>▣ Auto captions</span><span>↗ Vertical clips</span></div></section><form id="auth"><div class="eyebrow">YOUR CREATOR WORKSPACE</div><h2>'+(mode==='signup'?'Create your account':'Welcome back')+'</h2><p>Sign in to start finding your best moments.</p><label>Email<input name="email" type="email" required placeholder="you@example.com"></label><label>Password<input name="password" type="password" minlength="6" required placeholder="At least 6 characters"></label><div class="error">'+esc(error)+'</div><button class="primary wide">'+(mode==='signup'?'Create account':'Sign in')+' ↗</button><div class="switch">'+(mode==='signup'?'Already have an account?':'New to Primz?')+' <button type="button" id="toggle">'+(mode==='signup'?'Sign in':'Create account')+'</button></div></form></div></main>';
 $('#toggle').onclick=()=>auth(mode==='signup'?'login':'signup');
 $('#auth').onsubmit=async e=>{e.preventDefault();if(!supabase)return;const f=new FormData(e.currentTarget),email=f.get('email'),password=f.get('password');const b=$('button.primary');b.disabled=true;b.textContent='One sec…';const r=mode==='signup'?await supabase.auth.signUp({email,password}):await supabase.auth.signInWithPassword({email,password});if(r.error)return auth(mode,r.error.message);if(r.data.session){user=r.data.user;studio()}else auth('login','Check your email to confirm your account, then sign in.')};
}
function studio(){
 app.innerHTML='<header><a class="brand">p<span>.</span> primz <small>AI CLIP STUDIO</small></a><div><span class="email">'+esc(user?.email||'')+'</span><button id="logout" class="quiet">Sign out</button></div></header><main class="studio"><section class="hero"><div class="eyebrow">YOUR CONTENT, MULTIPLIED</div><h1>Find the <em>moments.</em></h1><p>Drop in a long video. Let AI find the clips worth posting.</p></section><div class="layout"><section class="panel source-panel"><div class="step">01 <div><h2>Bring your video</h2><p>Upload a video or paste a direct media / VOD stream URL.</p></div></div><div class="tabs"><button class="tab active" data-tab="upload">Upload video</button><button class="tab" data-tab="url">Paste URL</button></div><div id="upload"><input id="file" type="file" accept="video/*" hidden><button id="drop" class="drop"><b>↑ Drop your video here</b><span>or browse files · MP4, MOV, WEBM</span><small>YouTube VODs up to 6 hours · analysed in 30-minute sections</small></button></div><div id="url" hidden><div class="urlrow"><input id="urlinput" type="url" placeholder="Paste a YouTube, direct media URL or Twitch clip link"><button id="load" class="secondary">Load video</button></div><div class="twitch-connect-row"><button id="twitch-connect" class="quiet" type="button">Connect Twitch</button><small id="twitch-state">Import clips from channels where you have broadcaster/editor access.</small></div><small class="hint">Paste a YouTube video link for cloud transcript + MP4 clipping. Direct MP4/WebM/HLS and authorised Twitch clips remain supported.</small></div><div id="notice" class="notice"></div><div class="videohead"><span>VIDEO PREVIEW</span><span id="source">NO VIDEO LOADED</span></div><div class="videobox"><video id="video" controls playsinline preload="metadata"></video><div id="empty"><b>▶</b><strong>Your video appears here</strong><span>Upload a video or paste a supported URL</span></div><div id="caption"></div></div><div class="videometa"><span id="duration">00:00</span><span id="status">Waiting for video</span></div><div class="airow"><div><b>✦ Let AI find the best moments</b><p>Groq transcribes the video, then selects the strongest hooks and highlights.</p></div><button id="analyse" class="primary" disabled>✦ Find my clips</button></div><div id="progress" hidden><div><span id="progresslabel">Preparing audio…</span><span id="progressvalue">0%</span></div><i><b id="bar"></b></i></div></section><section class="panel clips-panel"><div class="step">02 <div><h2>Your suggested clips</h2><p>AI-selected highlights. Pick one to preview and export.</p></div><span id="count">0 CLIPS</span></div><div id="results" class="empty"><b>✦</b><strong>Your clips will appear here</strong><span>Load a video and run AI moment detection.</span></div></section><section class="panel export-panel"><div class="step">03 <div><h2>Make it yours</h2><p>Choose your export format and caption.</p></div></div><label class="field">OUTPUT FORMAT</label><div class="ratios"><button class="ratio selected" data-ratio="9:16"><b>9:16</b><small>Reels / Shorts</small></button><button class="ratio" data-ratio="1:1"><b>1:1</b><small>Square feed</small></button></div><label class="field" for="captioninput">CAPTION TEXT</label><textarea id="captioninput" rows="4" placeholder="AI clip title…"></textarea><div class="chosen"><small>SELECTED MOMENT</small><b id="chosen">No clip selected</b><span id="chosentime">Choose a suggested clip</span></div><button id="export" class="primary wide" disabled>↓ Export selected clip</button><div class="hint center">WEBM · 720P · RENDERED IN YOUR BROWSER</div><section class="how"><b>HOW PRIMZ WORKS</b><p><i>01</i> <span><strong>Transcribe</strong><small>Groq Whisper timestamps speech.</small></span></p><p><i>02</i> <span><strong>Understand</strong><small>AI scores hooks, stories and key moments.</small></span></p><p><i>03</i> <span><strong>Clip</strong><small>Selected moments become vertical videos.</small></span></p></section></section></div><footer>PRIMZ / AI CLIP STUDIO <span>Made for moments worth sharing.</span></footer></main>';
 $('#logout').onclick=async()=>{await supabase?.auth.signOut();user=null;reset();auth()};
 const v=$('#video');
 $('#drop').onclick=()=>$('#file').click();
 $('#file').onchange=e=>useFile(e.target.files?.[0]);
 $('#drop').ondragover=e=>{e.preventDefault();$('#drop').classList.add('drag')};
 $('#drop').ondragleave=()=>$('#drop').classList.remove('drag');
 $('#drop').ondrop=e=>{e.preventDefault();$('#drop').classList.remove('drag');useFile(e.dataTransfer.files?.[0])};
 document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>{document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x===b));$('#upload').hidden=b.dataset.tab!=='upload';$('#url').hidden=b.dataset.tab!=='url'});
 $('#urlinput').value=DEBUG_YOUTUBE_URL;$('#load').textContent='Load test video';$('#load').onclick=()=>loadYoutube(DEBUG_YOUTUBE_URL);$('#urlinput').onkeydown=e=>{if(e.key==='Enter')loadYoutube(DEBUG_YOUTUBE_URL)};$('#twitch-connect').onclick=connectTwitch;updateTwitchStatus();
 v.onloadedmetadata=()=>{duration=Number.isFinite(v.duration)?v.duration:0;$('#duration').textContent=time(duration);$('#status').textContent=duration?'Ready for AI analysis':'Unknown duration';$('#empty').hidden=true;$('#analyse').disabled=!(duration>0&&duration<=1800);notice(duration>1800?'Direct uploads and media URLs currently support up to 30 minutes.':'Video ready. Let AI find the strongest moments.',duration>1800?'warning':'')};
 v.onerror=()=>notice('Could not load this source. Check the URL, format and CORS permissions.','error');
 $('#analyse').onclick=analyse;
 $('#captioninput').oninput=e=>$('#caption').textContent=e.target.value;
 document.querySelectorAll('.ratio').forEach(b=>b.onclick=()=>{ratio=b.dataset.ratio;document.querySelectorAll('.ratio').forEach(x=>x.classList.toggle('selected',x===b))});
 $('#export').onclick=exportClip;
 v.addEventListener('timeupdate',()=>{if(selected&&v.currentTime>=selected.end)v.pause()});
}
function cleanup(){hls?.destroy();hls=null;if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=null}
function reset(){cleanup();$('#youtube-preview')?.remove();const v=$('#video');if(v){v.hidden=false;v.pause();v.removeAttribute('src');v.load()}const empty=$('#empty');if(empty){empty.innerHTML='<b>▶</b><strong>Your video appears here</strong><span>Upload a video or paste a supported URL</span>';empty.hidden=false}document.querySelectorAll('.ratio').forEach(b=>b.disabled=false);sourceName='';sourceFile=null;sourceStorageKey=null;activeJobId=null;youtubeUrl='';youtubeTranscript='';duration=0;clips=[];selected=null}
function useFile(f){if(!f)return;reset();sourceFile=f;objectUrl=URL.createObjectURL(f);sourceName=f.name;const v=$('#video');v.removeAttribute('crossorigin');v.src=objectUrl;v.load();$('#source').textContent=f.name;$('#empty').hidden=false;$('#status').textContent='Loading file…';$('#results').className='empty';$('#results').innerHTML='<b>✦</b><strong>Your clips will appear here</strong><span>Run AI moment detection when the video is ready.</span>';$('#count').textContent='0 CLIPS'}
async function loadUrl(){const u=$('#urlinput').value.trim();let parsed;try{parsed=new URL(u);if(!['http:','https:'].includes(parsed.protocol))throw 0}catch{return notice('Enter a valid http(s) video or media URL.','error')}const host=parsed.hostname.toLowerCase(),isTwitch=['clips.twitch.tv','www.twitch.tv','twitch.tv'].includes(host),isYoutube=['youtube.com','www.youtube.com','m.youtube.com','youtu.be'].includes(host);if(isTwitch){const parts=parsed.pathname.split('/').filter(Boolean);if(host!=='clips.twitch.tv'&&!parts.includes('clip'))return notice('Paste a Twitch clip link, not a channel or VOD page.','error');if(!twitchToken)return notice('Connect your Twitch account first.','warning');return loadTwitchClip(u)}if(isYoutube)return loadYoutube(u);reset();sourceName=u;const v=$('#video');v.crossOrigin='anonymous';$('#source').textContent=u;$('#empty').hidden=false;$('#status').textContent='Loading source…';if(parsed.pathname.toLowerCase().endsWith('.m3u8')&&Hls.isSupported()){hls=new Hls();hls.on(Hls.Events.ERROR,(_e,d)=>{if(d.fatal)notice('This HLS source cannot be loaded. It may block browser access.','error')});hls.loadSource(u);hls.attachMedia(v)}else v.src=u;v.load()}
async function loadYoutube(url){
 url=DEBUG_YOUTUBE_URL;
 reset();youtubeUrl=url;sourceName=url;$('#source').textContent='YOUTUBE TEST VIDEO';$('#video').hidden=true;document.querySelectorAll('.ratio').forEach(b=>b.disabled=true);$('#empty').hidden=false;$('#empty').innerHTML='<b>▶</b><strong>YouTube test source connected</strong><span>Temporary Groq debugging mode · reusing the saved Apify transcript.</span>';$('#analyse').disabled=true;
 try{
  let cached=null;try{cached=JSON.parse(localStorage.getItem(DEBUG_TRANSCRIPT_CACHE_KEY)||'null')}catch{}
  if(cached?.transcript&&Number(cached.durationSeconds)>0){
   youtubeTranscript=cached.transcript;duration=Number(cached.durationSeconds);
   $('#status').textContent='Using saved Apify transcript';notice('Cached Apify transcript loaded. Apify was not called.','success');
  }else{
   notice('First test only: extracting subtitles with Apify…');
   const {data}=await supabase.auth.getSession();if(!data.session?.access_token)throw Error('Sign in again to continue.');
   const r=await fetch('/api/apify',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},body:JSON.stringify({kind:'transcript',url})});
   const d=await r.json();if(!r.ok)throw Error(d.error||'Could not extract YouTube subtitles.');
   youtubeTranscript=d.transcript||'';duration=Number(d.durationSeconds)||0;
   if(!youtubeTranscript)throw Error('No timestamped subtitles were returned.');
   try{localStorage.setItem(DEBUG_TRANSCRIPT_CACHE_KEY,JSON.stringify({url,transcript:youtubeTranscript,durationSeconds:duration,savedAt:new Date().toISOString()}))}
   catch(storageError){console.warn('Could not persist the Apify transcript cache:',storageError)}
   $('#status').textContent='Apify transcript saved for reuse';notice('Apify ran once. Transcript saved in this browser for future Groq tests.','success');
  }
  if(!youtubeTranscript)throw Error('No timestamped subtitles were available.');
  $('#duration').textContent=time(duration);$('#analyse').disabled=!(duration>0&&duration<=21600);
 }catch(e){youtubeTranscript='';$('#status').textContent='Transcript unavailable';notice(e.message,'error')}
}
async function loadTwitchClip(url){reset();sourceName=url;$('#source').textContent='TWITCH CLIP';$('#empty').hidden=false;$('#status').textContent='Importing authorised clip…';notice('Requesting a temporary Twitch clip download…');try{let response=await fetch('/api/twitch-clip?url='+encodeURIComponent(url),{headers:{Authorization:'Bearer '+twitchToken}});if(response.status===401&&twitchRefreshToken){await refreshTwitchToken();response=await fetch('/api/twitch-clip?url='+encodeURIComponent(url),{headers:{Authorization:'Bearer '+twitchToken}})}if(!response.ok){const data=await response.json().catch(()=>({}));throw Error(data.error||'Twitch import failed.')}const blob=await response.blob();if(!blob.size)throw Error('Twitch returned an empty clip.');objectUrl=URL.createObjectURL(blob);sourceFile=new File([blob],'twitch-clip.mp4',{type:blob.type||'video/mp4'});const v=$('#video');v.removeAttribute('crossorigin');v.src=objectUrl;v.load();notice('Twitch clip imported. Primz can now analyse it.','success')}catch(e){notice(e.message,'error');$('#status').textContent='Import failed'}}
let twitchToken=sessionStorage.getItem('primz_twitch_access')||'',twitchRefreshToken=sessionStorage.getItem('primz_twitch_refresh')||'';
function updateTwitchStatus(){const s=$('#twitch-state'),b=$('#twitch-connect');if(!s||!b)return;s.textContent=twitchToken?'Twitch connected for this browser session.':'Import clips from channels where you have broadcaster/editor access.';b.textContent=twitchToken?'Reconnect Twitch':'Connect Twitch'}
function base64url(bytes){return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')}
async function connectTwitch(){const clientId=import.meta.env.VITE_TWITCH_CLIENT_ID;if(!clientId)return notice('Twitch is not configured yet. Add VITE_TWITCH_CLIENT_ID in Cloudflare Pages settings.','error');const verifier=base64url(crypto.getRandomValues(new Uint8Array(32)));const challenge=base64url(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));const state=crypto.randomUUID();sessionStorage.setItem('primz_twitch_verifier',verifier);sessionStorage.setItem('primz_twitch_state',state);const redirect=location.origin+location.pathname;const q=new URLSearchParams({response_type:'code',client_id:clientId,redirect_uri:redirect,scope:'editor:manage:clips channel:manage:clips',state,code_challenge:challenge,code_challenge_method:'S256'});location.href='https://id.twitch.tv/oauth2/authorize?'+q.toString()}
async function finishTwitchOAuth(){const params=new URLSearchParams(location.search),code=params.get('code'),state=params.get('state');if(!code)return;if(!state||state!==sessionStorage.getItem('primz_twitch_state')){history.replaceState({},'',location.pathname);notice('Twitch connection could not be verified. Please connect again.','error');return}const verifier=sessionStorage.getItem('primz_twitch_verifier');history.replaceState({},'',location.pathname);try{const r=await fetch('/api/twitch-token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({grant_type:'authorization_code',code,code_verifier:verifier,redirect_uri:location.origin+location.pathname,client_id:import.meta.env.VITE_TWITCH_CLIENT_ID})});const d=await r.json();if(!r.ok)throw Error(d.error||'Twitch authorisation failed.');twitchToken=d.access_token;twitchRefreshToken=d.refresh_token||'';sessionStorage.setItem('primz_twitch_access',twitchToken);sessionStorage.setItem('primz_twitch_refresh',twitchRefreshToken);sessionStorage.removeItem('primz_twitch_verifier');sessionStorage.removeItem('primz_twitch_state');notice('Twitch connected. Paste a clip link to import it.','success')}catch(e){notice(e.message,'error')}}
async function refreshTwitchToken(){const r=await fetch('/api/twitch-token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({grant_type:'refresh_token',refresh_token:twitchRefreshToken,client_id:import.meta.env.VITE_TWITCH_CLIENT_ID})});const d=await r.json();if(!r.ok)throw Error('Twitch session expired. Reconnect Twitch.');twitchToken=d.access_token;twitchRefreshToken=d.refresh_token||twitchRefreshToken;sessionStorage.setItem('primz_twitch_access',twitchToken);sessionStorage.setItem('primz_twitch_refresh',twitchRefreshToken)}

function progress(label,pct){$('#progress').hidden=false;$('#progresslabel').textContent=label;$('#progressvalue').textContent=Math.round(pct)+'%';$('#bar').style.width=Math.max(0,Math.min(100,pct))+'%'}
function seek(v,t){return new Promise((resolve,reject)=>{if(Math.abs(v.currentTime-t)<.05)return resolve();const timer=setTimeout(()=>{v.removeEventListener('seeked',done);reject(new Error('Could not seek to that moment.'))},8000);function done(){clearTimeout(timer);resolve()}v.addEventListener('seeked',done,{once:true});v.currentTime=t})}
async function captureAudio(v){const stream=v.captureStream?.()||v.mozCaptureStream?.();if(!stream)throw Error('Your browser cannot capture audio. Try the latest Chrome or Edge.');const tracks=stream.getAudioTracks();if(!tracks.length)throw Error('No audio track found in this video.');const mime=MediaRecorder.isTypeSupported('audio/webm;codecs=opus')?'audio/webm;codecs=opus':'audio/webm';const rec=new MediaRecorder(new MediaStream(tracks),{mimeType:mime,audioBitsPerSecond:48000});const chunks=[];rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};const done=new Promise((resolve,reject)=>{rec.onerror=()=>reject(Error('Audio capture failed. Try a local video file.'));rec.onstop=()=>resolve(new Blob(chunks,{type:mime}))});v.pause();const seeked=Math.abs(v.currentTime)<.05?Promise.resolve():new Promise(r=>v.addEventListener('seeked',r,{once:true}));v.currentTime=0;rec.start(1000);const playing=v.play();await Promise.all([seeked,playing]);await new Promise((resolve,reject)=>{const tick=()=>{progress('Listening to your video…',v.currentTime/duration*100);if(v.currentTime>=duration||v.ended){v.pause();resolve()}else if(v.error)reject(Error('Video playback stopped during audio capture.'));else requestAnimationFrame(tick)};tick()});if(rec.state!=='inactive')rec.stop();const blob=await done;if(!blob.size)throw Error('No audio captured. Try a different source.');if(blob.size>24*1024*1024)throw Error('Audio is over 24 MB. Try a shorter video.');return blob}
async function storeSource(){
 if(!sourceFile||!supabase)return null;
 const {data}=await supabase.auth.getSession(),token=data.session?.access_token;
 if(!token)return null;
 const sign=await fetch('/api/storage',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'upload',filename:sourceFile.name||'source.mp4',contentType:sourceFile.type||'video/mp4'})});
 if(sign.status===503)return null;
 const signed=await sign.json();if(!sign.ok)throw Error(signed.error||'Could not prepare secure video storage.');
 const uploaded=await fetch(signed.url,{method:'PUT',headers:{'Content-Type':sourceFile.type||'video/mp4'},body:sourceFile});
 if(!uploaded.ok)throw Error('Backblaze upload failed. Check the bucket CORS settings and credentials.');
 sourceStorageKey=signed.key;return signed.key;
}
async function saveHistory(foundClips){
 if(!supabase||!user)return;
 try{
  const job=await supabase.from('primz_jobs').insert({user_id:user.id,source_name:sourceName,source_storage_key:sourceStorageKey,source_duration_seconds:Math.round(duration),status:'ready'}).select('id').single();
  if(job.error)throw job.error;
  activeJobId=job.data.id;
  const rows=foundClips.map(c=>({job_id:activeJobId,user_id:user.id,title:c.title,hook:c.hook||c.reason||null,start_seconds:c.start,end_seconds:c.end,score:c.score||null}));
  const saved=await supabase.from('primz_clips').insert(rows);
  if(saved.error)throw saved.error;
 }catch(e){console.warn('Primz history was not saved:',e.message);notice('Clips found. To enable saved history, run supabase/schema.sql in your Primz Supabase project.','warning')}
}
const DEBUG_ANALYSIS_JOB_KEY='primz_debug_analysis_job_ZIPCptw_Otg_v3';
async function transcriptApi(token,payload){
 const r=await fetch('/api/analyze-transcript',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(payload)});
 const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'AI analysis failed.');return d;
}
async function runTranscriptAnalysis(token){
 let saved=null;try{saved=JSON.parse(localStorage.getItem(DEBUG_ANALYSIS_JOB_KEY)||'null')}catch{}
 let jobId=saved?.url===youtubeUrl&&saved?.duration===duration?saved.jobId:null;
 if(jobId){
  try{const state=await transcriptApi(token,{action:'status',jobId});if(state.status==='failed')jobId=null}
  catch{jobId=null}
 }
 if(!jobId){
  progress('Preparing timestamped transcript batches…',2);
  const created=await transcriptApi(token,{action:'create',duration,transcript:youtubeTranscript});jobId=created.jobId;
  localStorage.setItem(DEBUG_ANALYSIS_JOB_KEY,JSON.stringify({url:youtubeUrl,duration,jobId}));
 }
 let result=null,completed=0,total=0;
 while(true){
  result=await transcriptApi(token,{action:'step',jobId});
  completed=Number(result.completed)||completed;total=Number(result.total)||total;
  const pct=total?Math.min(99,completed/total*100):5;
  if(result.waiting){
   const wait=Math.max(1000,Number(result.retryAfterMs)||1000),until=Date.now()+wait;
   while(Date.now()<until){const left=Math.ceil((until-Date.now())/1000);progress((result.stage==='ranking'?'Comparing the strongest moments across the stream — ':'Groq rate limit — next batch in ')+left+'s · '+completed+'/'+total+' complete',pct);await new Promise(resolve=>setTimeout(resolve,Math.min(1000,until-Date.now())))}
   continue;
  }
  progress(result.status==='ranking'?'Comparing candidates across the full stream…':'Groq analysed batch '+completed+' of '+total+'…',pct);
  if(Array.isArray(result.previewClips)&&result.previewClips.length){
   const previousTitle=selected?.title;
   clips=result.previewClips;
   showClips();
   const keepIndex=previousTitle?clips.findIndex(c=>c.title===previousTitle):-1;
   await choose(keepIndex>=0?keepIndex:0);
   $('#count').textContent=clips.length+' EARLY CLIPS';
  }
  if(result.status==='completed'){localStorage.removeItem(DEBUG_ANALYSIS_JOB_KEY);return result.clips||[]}
 }
}
async function analyse(){
 if(busy)return;
 if(!sourceName||!duration||duration>(youtubeUrl?21600:1800))return notice(youtubeUrl?'Load a YouTube VOD up to 6 hours long first.':'Direct uploads and media URLs currently support up to 30 minutes.','warning');
 if(youtubeUrl&&!youtubeTranscript)return notice('Load a YouTube video with available subtitles first.','warning');
 if(!supabase)return notice('Authentication is not configured.','error');
 busy=true;$('#analyse').disabled=true;$('#analyse').textContent='Analysing…';$('#count').textContent='WORKING';$('#results').className='empty';
 $('#results').innerHTML='<div class="spinner"></div><strong>Finding the good bits…</strong><span>Analysing small transcript batches. Progress is saved automatically, so you can resume if interrupted.</span>';
 try{
  const {data}=await supabase.auth.getSession();if(!data.session?.access_token)throw Error('Session expired. Sign in again.');
  let found;
  if(youtubeUrl){found=await runTranscriptAnalysis(data.session.access_token)}
  else{
   try{await storeSource()}catch(storageError){notice('Cloud storage unavailable; continuing with local processing. '+storageError.message,'warning')}
   const audio=await captureAudio($('#video'));progress('Groq is analysing your video…',100);const fd=new FormData();fd.append('audio',audio,'primz-audio.webm');fd.append('duration',String(duration));
   const r=await fetch('/api/analyze',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token},body:fd});const result=await r.json();if(!r.ok)throw Error(result.error||'AI analysis failed.');found=result.clips||[];
  }
  progress('Combining and ranking moments…',100);clips=found||[];
  if(!clips.length)throw Error('AI did not find enough clear moments. Try a video with more speech or activity.');
  await saveHistory(clips);showClips();choose(0);notice('Found '+clips.length+' potential clips.','success');
 }catch(e){
  $('#results').className='empty';$('#results').innerHTML='<b>!</b><strong>Could not finish analysis</strong><span>'+esc(e.message)+' If this was interrupted, click Find my clips again to resume from the last saved batch.</span>';
  $('#count').textContent='ANALYSIS PAUSED';notice(e.message,'error');
 }finally{$('#video').pause();busy=false;$('#analyse').disabled=false;$('#analyse').textContent='✦ Find my clips'}
}
function showClips(){$('#count').textContent=clips.length+' CLIPS';$('#results').className='cliplist';$('#results').innerHTML=clips.map((c,i)=>'<article class="clip '+(i===0?'active':'')+'" data-i="'+i+'"><button class="clipbtn"><b>'+String(i+1).padStart(2,'0')+'</b><span><strong>'+esc(c.title)+'</strong><small>'+esc(c.hook||c.reason||'AI-selected highlight')+'</small><small class="time">'+time(c.start)+' — '+time(c.end)+' · '+Math.round(c.end-c.start)+' sec</small></span></button><label>'+Math.round(c.score||80)+'<small>AI SCORE</small></label></article>').join('');document.querySelectorAll('.clipbtn').forEach(b=>b.onclick=()=>choose(Number(b.parentElement.dataset.i)))}
async function choose(i){selected=clips[i];document.querySelectorAll('.clip').forEach((e,n)=>e.classList.toggle('active',n===i));$('#chosen').textContent=selected.title;$('#chosentime').textContent=time(selected.start)+' — '+time(selected.end);$('#captioninput').value=selected.title;$('#caption').textContent=selected.title;$('#export').disabled=false;$('#video').pause();if(youtubeUrl){const box=$('.videobox');$('#empty').hidden=true;$('#video').hidden=true;let frame=$('#youtube-preview');if(!frame){frame=document.createElement('iframe');frame.id='youtube-preview';frame.title='Selected YouTube clip preview';frame.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';frame.allowFullscreen=true;box.appendChild(frame)}const id=new URL(youtubeUrl).searchParams.get('v')||youtubeUrl.split('/').pop();frame.src='https://www.youtube-nocookie.com/embed/'+encodeURIComponent(id)+'?start='+Math.floor(selected.start)+'&end='+Math.ceil(selected.end)+'&rel=0';}else try{await seek($('#video'),selected.start)}catch(e){notice(e.message,'error')}}
async function exportYoutubeClip(){
 const btn=$('#export');btn.disabled=true;btn.textContent='Creating MP4…';
 try{
  const {data}=await supabase.auth.getSession();if(!data.session?.access_token)throw Error('Session expired. Sign in again.');
  const fmt=n=>{n=Math.max(0,Math.floor(n));return String(Math.floor(n/3600)).padStart(2,'0')+':'+String(Math.floor(n%3600/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')};
  const r=await fetch('/api/apify',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},body:JSON.stringify({kind:'clipper',input:{videoUrl:youtubeUrl,clips:[{name:(selected.title||'primz-clip').toLowerCase().replace(/[^a-z0-9]+/g,'_').slice(0,50),start:fmt(selected.start),end:fmt(selected.end)}]}})});
  const d=await r.json();if(!r.ok)throw Error(d.error||'Apify could not create the MP4.');
  const clip=d.clips?.[0];if(!clip?.url)throw Error('The clipper returned no MP4 URL.');
  const fileResponse=await fetch('/api/apify-download',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},body:JSON.stringify({url:clip.url})});
  if(!fileResponse.ok){const err=await fileResponse.json().catch(()=>({}));throw Error(err.error||'Could not download the generated MP4.')}
  const blob=await fileResponse.blob();if(!blob.size)throw Error('The generated MP4 was empty.');
  let stored=false;
  const sign=await fetch('/api/storage',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},body:JSON.stringify({action:'upload',filename:'primz-'+Date.now()+'.mp4',contentType:'video/mp4'})});
  if(sign.ok){const signed=await sign.json();const put=await fetch(signed.url,{method:'PUT',headers:{'Content-Type':'video/mp4'},body:blob});if(put.ok){stored=true;if(activeJobId&&supabase)await supabase.from('primz_clips').update({storage_key:signed.key}).eq('job_id',activeJobId).eq('title',selected.title)}}
  const object=URL.createObjectURL(blob),a=document.createElement('a');a.href=object;a.download='primz-'+(selected.title||'clip').toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.mp4';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(object),60000);
  notice(stored?'MP4 ready, downloaded and saved to your private B2 storage.':'MP4 ready and downloaded. Configure Backblaze B2 to enable cloud storage.','success');
 }catch(e){notice(e.message,'error')}
 finally{btn.disabled=!selected;btn.textContent='↓ Export selected clip'}
}
async function exportClip(){if(!selected||rendering)return;if(youtubeUrl)return exportYoutubeClip();rendering=true;const btn=$('#export'),v=$('#video');btn.disabled=true;btn.textContent='Rendering…';try{const w=720,h=ratio==='9:16'?1280:720,canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');const sourceStream=v.captureStream?.()||v.mozCaptureStream?.();const stream=canvas.captureStream(30);sourceStream?.getAudioTracks().forEach(t=>stream.addTrack(t));const mime=MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')?'video/webm;codecs=vp9,opus':'video/webm';const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:4500000});const chunks=[];rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};const stopped=new Promise(r=>rec.onstop=r);v.pause();const seeked=Math.abs(v.currentTime-selected.start)<.05?Promise.resolve():new Promise(r=>v.addEventListener('seeked',r,{once:true}));v.currentTime=selected.start;const playing=v.play();const caption=($('#captioninput').value||selected.title).trim().slice(0,100);const draw=()=>{if(v.readyState<2||!v.videoWidth)return;const scale=Math.max(w/v.videoWidth,h/v.videoHeight),dw=v.videoWidth*scale,dh=v.videoHeight*scale;ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);ctx.drawImage(v,(w-dw)/2,(h-dh)/2,dw,dh);if(caption){ctx.font='bold 42px Arial';ctx.textAlign='center';ctx.textBaseline='middle';const words=caption.split(/\s+/),lines=[];let line='';for(const word of words){const test=line?line+' '+word:word;if(ctx.measureText(test).width>w*.84&&line){lines.push(line);line=word}else line=test}if(line)lines.push(line);lines.forEach((t,i)=>{const y=h*.78+(i-(lines.length-1)/2)*50;ctx.lineWidth=8;ctx.strokeStyle='#000';ctx.fillStyle='#fff';ctx.strokeText(t,w/2,y,w*.86);ctx.fillText(t,w/2,y,w*.86)})}};rec.start(500);await Promise.all([seeked,playing]);await new Promise((resolve,reject)=>{const tick=()=>{draw();if(v.currentTime>=selected.end||v.ended){v.pause();resolve()}else if(v.error)reject(Error('Playback stopped during rendering.'));else requestAnimationFrame(tick)};tick()});if(rec.state!=='inactive')rec.stop();await stopped;const blob=new Blob(chunks,{type:mime});if(!blob.size)throw Error('Export was empty. Try another source.');const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='primz-'+(selected.title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'clip')+'.webm';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);notice('Your clip is ready. Download started.','success')}catch(e){notice(e.message||'Export failed.','error')}finally{rendering=false;btn.disabled=!selected;btn.textContent='↓ Export selected clip'}}
async function boot(){await finishTwitchOAuth();if(!supabase)return auth();const {data}=await supabase.auth.getSession();user=data.session?.user||null;supabase.auth.onAuthStateChange((_e,s)=>{user=s?.user||null;if(user&&!$('#video'))studio();if(!user&&$('#video'))auth()});user?studio():auth()}
boot();