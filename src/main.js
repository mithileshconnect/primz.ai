import { createClient } from '@supabase/supabase-js';
import Hls from 'hls.js';
import './style.css';

const $ = (s) => document.querySelector(s);
const envUrl = import.meta.env.VITE_SUPABASE_URL;
const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = envUrl && envKey ? createClient(envUrl, envKey) : null;
let hls, objectUrl, duration = 0, start = 0, end = 0, ratio = '9:16', sourceName = '';
let user = null;
const app = $('#app');

function shell(content) { app.innerHTML = content; }
function authView(mode = 'signup', error = '') {
  shell(`<main class="auth"><div class="brand"><span class="mark">P</span> primz<span class="dot">.</span></div><section class="auth-grid"><div class="pitch"><div class="eyebrow"><i></i> THE CREATOR WORKSPACE</div><h1>Make every<br><em>second</em> count.</h1><p>Turn long videos and streams into short-form clips. Find the moment, frame it, caption it, export it.</p><div class="features"><span>✂ Precise clip controls</span><span>▣ Vertical 9:16 canvas</span><span>▤ Captions built in</span></div><small>YOUR VIDEO. YOUR MOMENT. YOUR CLIP.</small></div><form id="auth" class="auth-card"><small class="eyebrow">WELCOME TO PRIMZ</small><h2>${mode === 'signup' ? 'Create your account' : 'Welcome back'}</h2><p>${mode === 'signup' ? 'Start making clips in minutes.' : 'Sign in to continue to your studio.'}</p><label>Email address<input name="email" type="email" required autocomplete="email" placeholder="you@example.com"/></label><label>Password<input name="password" type="password" minlength="6" required autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" placeholder="At least 6 characters"/></label><div class="error">${error}</div><button class="primary" ${supabase ? '' : 'disabled'}>${mode === 'signup' ? 'Create account' : 'Sign in'} ↗</button><div class="switch">${mode === 'signup' ? 'Already have an account?' : 'New to Primz?'} <button type="button" id="toggle">${mode === 'signup' ? 'Sign in' : 'Create account'}</button></div>${supabase ? '' : '<p class="error">Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to the production environment.</p>'}<small class="privacy">PRIVATE BY DESIGN · FILES STAY IN YOUR BROWSER</small></form></section></main>`);
  $('#toggle').onclick = () => authView(mode === 'signup' ? 'login' : 'signup');
  $('#auth').onsubmit = async (e) => {
    e.preventDefault(); if (!supabase) return;
    const fd = new FormData(e.currentTarget), email = fd.get('email'), password = fd.get('password');
    const btn = e.currentTarget.querySelector('button.primary'); btn.disabled = true; btn.textContent = 'Please wait…';
    const result = mode === 'signup' ? await supabase.auth.signUp({ email, password }) : await supabase.auth.signInWithPassword({ email, password });
    if (result.error) return authView(mode, result.error.message);
    if (result.data.session) { user = result.data.user; studio(); }
    else authView('login', 'Check your inbox to confirm your email, then sign in.');
  };
}

function studio() {
  shell(`<header class="topbar"><div class="brand"><span class="mark">P</span> primz<span class="dot">.</span><b>CLIP STUDIO</b></div><div class="account">${user?.email || ''}<button id="logout" class="ghost">Sign out ↗</button></div></header><main class="main"><div class="heading"><div><div class="eyebrow"><i></i> CREATOR WORKSPACE</div><h1>Make your next <em>moment.</em></h1><p>Bring in a video, find the moment, and shape it for the feed.</p></div><span class="local">● PROCESSING LOCALLY</span></div><div class="grid"><section class="panel"><div class="panel-title"><span>01</span><div><h3>Bring in your footage</h3><p>Upload a file or paste a direct video / HLS stream URL.</p></div></div><div class="url-row"><input id="url" placeholder="https://…/video.mp4 or stream.m3u8"/><button id="load" class="secondary">Load URL ↗</button></div><div id="drop" class="drop"><input id="file" type="file" accept="video/*" hidden/><strong>Drop a video here or <a id="browse">browse files</a></strong><small>MP4, WebM, MOV · Processed on your device</small></div><div id="message" class="message"></div><div class="preview-label">PREVIEW <span id="source">NO SOURCE SELECTED</span></div><div class="preview"><video id="video" controls playsinline></video><div id="empty" class="empty">▶<small>Your footage appears here</small></div><div id="captionPreview" class="caption-preview"></div></div><div class="trim-head"><div class="panel-title"><span>02</span><h3>Set your clip</h3></div><b id="length">00:00 selected</b></div><div class="times"><label>START (SEC)<input id="start" type="number" min="0" step=".1" value="0"/></label><label>END (SEC)<input id="end" type="number" min="0" step=".1" value="0"/></label><button id="seek" class="secondary">Preview start ▶</button></div></section><aside class="panel settings"><div class="panel-title"><span>03</span><div><h3>Style your clip</h3><p>Shape the final frame.</p></div></div><label class="setting-label">ASPECT RATIO</label><div class="ratios"><button data-ratio="9:16" class="chosen">9:16<small>Reels / Shorts</small></button><button data-ratio="1:1">1:1<small>Square</small></button></div><label class="setting-label" for="caption">CAPTION OVERLAY</label><textarea id="caption" rows="4" placeholder="Add a punchy caption…"></textarea><p class="hint">Text is burned into the exported video.</p><div class="export"><h3>Ready to export?</h3><p>Your clip is rendered in your browser. No upload needed.</p><button id="export" class="primary" disabled>↓ Export clip</button><small>WEBM · 720P CANVAS</small></div></aside></div><footer>PRIMZ CLIP STUDIO / BETA <span>Built for the moments worth sharing.</span></footer></main>`);
  $('#logout').onclick = async () => { await supabase?.auth.signOut(); user = null; cleanup(); authView(); };
  const video = $('#video');
  $('#browse').onclick = () => $('#file').click();
  $('#file').onchange = e => useFile(e.target.files[0]);
  $('#drop').ondragover = e => e.preventDefault();
  $('#drop').ondrop = e => { e.preventDefault(); useFile(e.dataTransfer.files[0]); };
  $('#load').onclick = loadUrl;
  $('#url').onkeydown = e => { if (e.key === 'Enter') loadUrl(); };
  video.onloadedmetadata = () => { duration = Number.isFinite(video.duration) ? video.duration : 0; start = 0; end = duration; updateTimes(); $('#empty').hidden = true; $('#export').disabled = false; };
  video.onerror = () => { if (sourceName) showMessage('Could not load this source. Check the URL, CORS permissions, and whether the stream is publicly accessible.'); };
  $('#start').onchange = e => { start = Math.max(0, Math.min(Number(e.target.value), end)); updateTimes(); };
  $('#end').onchange = e => { end = Math.max(start, Math.min(Number(e.target.value), duration || Number(e.target.value))); updateTimes(); };
  $('#seek').onclick = () => { video.currentTime = start; video.pause(); };
  $('#caption').oninput = e => { $('#captionPreview').textContent = e.target.value; };
  document.querySelectorAll('[data-ratio]').forEach(b => b.onclick = () => { ratio = b.dataset.ratio; document.querySelectorAll('[data-ratio]').forEach(x => x.classList.toggle('chosen', x === b)); $('.preview').classList.toggle('square', ratio === '1:1'); });
  $('#export').onclick = exportClip;
}
function showMessage(t) { $('#message').textContent = t; }
function cleanup() { hls?.destroy(); hls = null; if (objectUrl) URL.revokeObjectURL(objectUrl); objectUrl = null; }
function reset() { cleanup(); duration = start = end = 0; $('#export').disabled = true; $('#empty').hidden = false; $('#message').textContent = ''; $('#source').textContent = 'NO SOURCE SELECTED'; }
function useFile(file) { if (!file) return; reset(); objectUrl = URL.createObjectURL(file); sourceName = file.name; $('#source').textContent = sourceName; $('#video').src = objectUrl; $('#video').load(); }
function loadUrl() {
  const url = $('#url').value.trim(); if (!url) return;
  try { const parsed = new URL(url); if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error(); } catch { showMessage('Enter a valid http(s) media URL.'); return; }
  reset(); sourceName = url; $('#source').textContent = url;
  const video = $('#video'); video.crossOrigin = 'anonymous';
  if (/\.m3u8($|\?)/i.test(url) && Hls.isSupported()) {
    hls = new Hls({ enableWorker: true, lowLatencyMode: true });
    hls.on(Hls.Events.ERROR, (_e, data) => { if (data.fatal) showMessage('HLS could not load. The host may block browser access or require an unsupported player.'); });
    hls.loadSource(url); hls.attachMedia(video);
  } else if (video.canPlayType('application/vnd.apple.mpegurl') && /\.m3u8($|\?)/i.test(url)) video.src = url;
  else video.src = url;
  video.load();
}
function updateTimes() {
  $('#start').value = start.toFixed(1); $('#end').value = end.toFixed(1);
  const n = Math.max(0, end - start); $('#length').textContent = `${String(Math.floor(n/60)).padStart(2,'0')}:${String(Math.floor(n%60)).padStart(2,'0')} selected`;
}
async function exportClip() {
  const video = $('#video'); if (!sourceName || !video.videoWidth || end <= start) return showMessage('Choose a valid clip range first.');
  if (sourceName.startsWith('http') && video.crossOrigin !== 'anonymous') return showMessage('This remote source cannot be exported. Try a CORS-enabled media URL or upload the video.');
  const btn = $('#export'); btn.disabled = true; btn.textContent = 'Exporting…'; showMessage('Rendering clip in your browser…');
  try {
    const canvas = document.createElement('canvas'); canvas.width = 720; canvas.height = ratio === '9:16' ? 1280 : 720;
    const ctx = canvas.getContext('2d'), stream = canvas.captureStream(30);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
    const recorder = new MediaRecorder(stream, { mimeType: mime }), chunks = [];
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    const stopped = new Promise(resolve => recorder.onstop = resolve);
    video.pause(); video.currentTime = start;
    await new Promise(resolve => video.addEventListener('seeked', resolve, { once: true }));
    const draw = () => {
      if (video.readyState < 2) return;
      const w = canvas.width, h = canvas.height, scale = Math.max(w/video.videoWidth, h/video.videoHeight), dw = video.videoWidth*scale, dh = video.videoHeight*scale;
      ctx.fillStyle = '#050708'; ctx.fillRect(0,0,w,h); ctx.drawImage(video,(w-dw)/2,(h-dh)/2,dw,dh);
      const caption = $('#caption').value.trim();
      if (caption) { ctx.font = '800 42px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 7; ctx.strokeStyle = '#000'; ctx.fillStyle = '#fff'; ctx.strokeText(caption.slice(0,70),w/2,h*.78,w*.84); ctx.fillText(caption.slice(0,70),w/2,h*.78,w*.84); }
    };
    recorder.start(); await video.play();
    await new Promise(resolve => { const frame = () => { draw(); if (video.currentTime >= end || video.ended) { recorder.stop(); video.pause(); resolve(); } else requestAnimationFrame(frame); }; frame(); });
    await stopped; const blob = new Blob(chunks,{type:'video/webm'}); if (!blob.size) throw new Error('Export was empty.');
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'primz-clip.webm'; a.click(); showMessage('Clip exported · WebM');
  } catch (e) { showMessage(e.message || 'Export failed.'); }
  finally { btn.disabled = false; btn.textContent = '↓ Export clip'; }
}
async function boot() {
  if (!supabase) return authView();
  const { data } = await supabase.auth.getSession(); user = data.session?.user || null;
  supabase.auth.onAuthStateChange((_event, session) => { user = session?.user || null; if (user && !$('#video')) studio(); if (!user && $('#video')) authView(); });
  user ? studio() : authView();
}
boot();
