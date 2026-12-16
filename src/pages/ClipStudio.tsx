import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft, Clapperboard, Download, FileVideo, Film, Plus, Scissors,
  Settings2, Sparkles, Trash2, Upload, X,
} from 'lucide-react';

type Clip = { id: number; start: number; end: number; caption: string };
type CaptureVideo = HTMLVideoElement & {
  captureStream?: () => MediaStream;
  mozCaptureStream?: () => MediaStream;
};

const OUTPUT_WIDTH = 720;
const OUTPUT_HEIGHT = 1280;

function formatTime(value: number) {
  if (!Number.isFinite(value)) return '0:00';
  const seconds = Math.max(0, Math.floor(value));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function drawCaption(ctx: CanvasRenderingContext2D, caption: string) {
  const text = caption.trim();
  if (!text) return;
  const maxWidth = OUTPUT_WIDTH - 88;
  const fontSize = 34;
  ctx.save();
  ctx.font = '600 ' + fontSize + 'px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? line + ' ' + word : word;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) lines.push(line);
  const visibleLines = lines.slice(-3);
  const lineHeight = 44;
  const blockHeight = visibleLines.length * lineHeight + 34;
  const centerY = OUTPUT_HEIGHT - 150 - blockHeight / 2;
  const boxWidth = Math.min(maxWidth + 36, Math.max(...visibleLines.map((item) => ctx.measureText(item).width)) + 36);
  const left = (OUTPUT_WIDTH - boxWidth) / 2;
  const top = centerY - blockHeight / 2;
  ctx.fillStyle = 'rgba(8, 8, 8, 0.72)';
  ctx.beginPath();
  ctx.roundRect(left, top, boxWidth, blockHeight, 14);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  visibleLines.forEach((item, index) => ctx.fillText(item, OUTPUT_WIDTH / 2, top + 17 + lineHeight * index + lineHeight / 2));
  ctx.restore();
}

function drawVideoFrame(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, caption: string) {
  const sourceWidth = video.videoWidth;
  const sourceHeight = video.videoHeight;
  if (!sourceWidth || !sourceHeight) return;
  const targetRatio = OUTPUT_WIDTH / OUTPUT_HEIGHT;
  const sourceRatio = sourceWidth / sourceHeight;
  let sx = 0;
  let sy = 0;
  let sw = sourceWidth;
  let sh = sourceHeight;
  if (sourceRatio > targetRatio) {
    sw = sourceHeight * targetRatio;
    sx = (sourceWidth - sw) / 2;
  } else {
    sh = sourceWidth / targetRatio;
    sy = (sourceHeight - sh) / 2;
  }
  ctx.fillStyle = '#080808';
  ctx.fillRect(0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
  drawCaption(ctx, caption);
}

export default function ClipStudio() {
  const videoRef = useRef<CaptureVideo | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const fileUrlRef = useRef('');
  const outputUrlRef = useRef('');
  const animationRef = useRef(0);
  const cancelledRef = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState('');
  const [duration, setDuration] = useState(0);
  const [clips, setClips] = useState<Clip[]>([]);
  const [selectedId, setSelectedId] = useState(1);
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [outputUrl, setOutputUrl] = useState('');
  const [outputName, setOutputName] = useState('');

  const selectedClip = useMemo(() => clips.find((clip) => clip.id === selectedId) || clips[0], [clips, selectedId]);

  useEffect(() => () => {
    if (fileUrlRef.current) URL.revokeObjectURL(fileUrlRef.current);
    if (outputUrlRef.current) URL.revokeObjectURL(outputUrlRef.current);
    cancelAnimationFrame(animationRef.current);
  }, []);

  function updateClip(patch: Partial<Clip>) {
    setClips((current) => current.map((clip) => clip.id === selectedId ? { ...clip, ...patch } : clip));
    if (outputUrlRef.current) {
      URL.revokeObjectURL(outputUrlRef.current);
      outputUrlRef.current = '';
      setOutputUrl('');
    }
  }

  function loadFile(nextFile?: File) {
    if (!nextFile) return;
    if (!nextFile.type.startsWith('video/')) {
      setError('Choose a video file to continue.');
      return;
    }
    if (fileUrlRef.current) URL.revokeObjectURL(fileUrlRef.current);
    if (outputUrlRef.current) URL.revokeObjectURL(outputUrlRef.current);
    const nextUrl = URL.createObjectURL(nextFile);
    fileUrlRef.current = nextUrl;
    outputUrlRef.current = '';
    setOutputUrl('');
    setFile(nextFile);
    setFileUrl(nextUrl);
    setDuration(0);
    setClips([]);
    setSelectedId(1);
    setError('');
    setProgress(0);
  }

  function onMetadata() {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;
    const total = video.duration;
    setDuration(total);
    setClips([{ id: 1, start: 0, end: Math.min(30, total), caption: '' }]);
    setSelectedId(1);
  }

  function addClip() {
    if (!duration) return;
    const id = clips.reduce((max, clip) => Math.max(max, clip.id), 0) + 1;
    const start = selectedClip ? Math.min(selectedClip.end, Math.max(0, duration - 5)) : 0;
    setClips((current) => [...current, { id, start, end: Math.min(duration, start + 30), caption: '' }]);
    setSelectedId(id);
    setError('');
  }

  function removeClip(id: number) {
    const remaining = clips.filter((clip) => clip.id !== id);
    setClips(remaining);
    if (selectedId === id && remaining.length) setSelectedId(remaining[0].id);
  }

  function seekToStart(video: HTMLVideoElement, time: number) {
    return new Promise<void>((resolve) => {
      if (Math.abs(video.currentTime - time) < 0.05) {
        resolve();
        return;
      }
      const done = () => {
        video.removeEventListener('seeked', done);
        resolve();
      };
      video.addEventListener('seeked', done, { once: true });
      video.currentTime = time;
    });
  }

  async function exportClip() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !selectedClip || !file) return;
    setError('');
    setOutputUrl('');
    if (!('MediaRecorder' in window) || !canvas.captureStream) {
      setError('This browser cannot export video with the local recorder. Try the latest Chrome or Edge on desktop.');
      return;
    }
    const capture = video.captureStream || video.mozCaptureStream;
    if (!capture) {
      setError('This browser does not expose the video audio stream. Try the latest Chrome or Edge.');
      return;
    }
    if (selectedClip.end <= selectedClip.start || selectedClip.end - selectedClip.start < 1) {
      setError('Set an end time at least one second after the start time.');
      return;
    }
    const context = canvas.getContext('2d');
    if (!context) {
      setError('The browser could not create an export canvas.');
      return;
    }

    setIsExporting(true);
    setProgress(0);
    cancelledRef.current = false;
    let canvasStream: MediaStream | null = null;
    let sourceStream: MediaStream | null = null;
    let combinedStream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;
    let sourceTracks: MediaStreamTrack[] = [];
    let raf = 0;

    try {
      video.pause();
      await seekToStart(video, selectedClip.start);
      drawVideoFrame(context, video, selectedClip.caption);
      canvasStream = canvas.captureStream(30);
      sourceStream = capture.call(video);
      sourceTracks = sourceStream.getTracks();
      const audioTracks = sourceStream.getAudioTracks();
      combinedStream = new MediaStream([...canvasStream.getVideoTracks(), ...audioTracks]);
      if (!audioTracks.length) {
        setError('No audio track was found in this video. The clip can still be exported with video only.');
      }

      const preferredType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
          ? 'video/webm;codecs=vp8,opus'
          : '';
      recorder = preferredType
        ? new MediaRecorder(combinedStream, { mimeType: preferredType, videoBitsPerSecond: 4500000 })
        : new MediaRecorder(combinedStream);
      recorderRef.current = recorder;
      const chunks: BlobPart[] = [];
      const clipDuration = selectedClip.end - selectedClip.start;

      const result = await new Promise<Blob>((resolve, reject) => {
        recorder!.ondataavailable = (event) => {
          if (event.data.size) chunks.push(event.data);
        };
        recorder!.onerror = () => reject(new Error('The browser recorder stopped unexpectedly.'));
        recorder!.onstop = () => resolve(new Blob(chunks, { type: recorder!.mimeType || 'video/webm' }));

        const tick = () => {
          if (!video.paused && video.readyState >= 2) drawVideoFrame(context, video, selectedClip.caption);
          const elapsed = Math.max(0, video.currentTime - selectedClip.start);
          setProgress(Math.min(99, Math.round((elapsed / clipDuration) * 100)));
          if (video.currentTime >= selectedClip.end || cancelledRef.current) {
            video.pause();
            if (recorder!.state !== 'inactive') recorder!.stop();
            return;
          }
          raf = requestAnimationFrame(tick);
        };

        recorder!.start(500);
        video.play().then(() => {
          tick();
        }).catch(reject);
      });

      if (!cancelledRef.current) {
        const url = URL.createObjectURL(result);
        outputUrlRef.current = url;
        setOutputUrl(url);
        const safeName = (file.name.replace(/\.[^.]+$/, '') || 'clip').replace(/[^a-z0-9-_]+/gi, '-');
        setOutputName(safeName + '-clip-' + selectedClip.id + '.webm');
        setProgress(100);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Export failed. Try a shorter clip or a smaller source video.');
    } finally {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(animationRef.current);
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      canvasStream?.getTracks().forEach((track) => track.stop());
      sourceTracks.forEach((track) => track.stop());
      combinedStream?.getTracks().forEach((track) => track.stop());
      recorderRef.current = null;
      video.pause();
      setIsExporting(false);
      if (!cancelledRef.current) setProgress((value) => value === 100 ? value : 0);
    }
  }

  function cancelExport() {
    cancelledRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
  }

  function downloadOutput() {
    if (!outputUrl) return;
    const anchor = document.createElement('a');
    anchor.href = outputUrl;
    anchor.download = outputName || 'primz-clip.webm';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  const validClip = Boolean(selectedClip && selectedClip.start >= 0 && selectedClip.end <= duration && selectedClip.end > selectedClip.start);

  return (
    <div className="min-h-screen bg-ink text-white">
      <header className="flex h-16 items-center justify-between border-b border-line px-5 sm:px-8">
        <div className="flex items-center gap-3">
          <Link to="/dashboard" aria-label="Back to workspace" className="rounded-lg p-2 text-muted transition-colors hover:bg-white/[0.06] hover:text-white"><ArrowLeft size={17} /></Link>
          <div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal text-ink"><Clapperboard size={16} /></span><span className="text-sm font-semibold">Clip Studio</span></div>
        </div>
        <span className="text-xs text-muted">Local editing · Browser export</span>
      </header>

      <main className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8">
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div><p className="text-xs text-muted">VIDEO WORKSPACE</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Shape a video into a short</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Choose a moment, frame it for vertical video, add a caption and export on this device</p></div>
          {file && <button onClick={() => fileInputRef.current?.click()} className="inline-flex items-center justify-center gap-2 rounded-lg border border-line px-4 py-2.5 text-sm text-white transition-colors hover:bg-white/[0.06]"><Upload size={15} /> Replace video</button>}
        </div>

        <input ref={fileInputRef} type="file" accept="video/*" className="hidden" onChange={(event) => loadFile(event.target.files?.[0])} />

        {!file ? (
          <button onClick={() => fileInputRef.current?.click()} className="flex min-h-[440px] w-full flex-col items-center justify-center rounded-2xl border border-dashed border-[#444] bg-[#111] px-6 text-center transition-colors hover:border-teal/60 hover:bg-[#141414]">
            <span className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-white/[0.04] text-teal"><FileVideo size={24} /></span>
            <span className="text-lg font-medium">Choose a video to start</span>
            <span className="mt-2 max-w-md text-sm leading-6 text-muted">MP4, MOV or WebM. Your original file stays on this device and is not uploaded to Primz.</span>
            <span className="mt-6 inline-flex items-center gap-2 rounded-lg bg-teal px-4 py-2.5 text-sm font-semibold text-ink"><Upload size={15} /> Select video</span>
          </button>
        ) : (
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
            <section className="min-w-0 space-y-4">
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
                <div className="rounded-2xl border border-line bg-[#111] p-4 sm:p-5">
                  <div className="mb-3 flex items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-2 text-xs text-muted"><Film size={14} /><span className="truncate">{file.name}</span></div><span className="shrink-0 text-xs tabular-nums text-muted">{formatTime(duration)}</span></div>
                  <div className="flex min-h-[300px] items-center justify-center rounded-xl bg-black p-3">
                    <div className="relative aspect-[9/16] h-[min(68vh,620px)] max-w-full overflow-hidden rounded-lg bg-[#080808]">
                      <video ref={videoRef} src={fileUrl} controls playsInline preload="metadata" onLoadedMetadata={onMetadata} className="h-full w-full object-cover" />
                      {selectedClip?.caption && <div className="pointer-events-none absolute inset-x-3 bottom-[13%] rounded-lg bg-black/75 px-3 py-2 text-center text-sm font-semibold leading-5 text-white">{selectedClip.caption}</div>}
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted"><span>Vertical 9:16 · Center crop</span><span>720 × 1280 export</span></div>
                </div>

                <div className="space-y-4">
                  <div className="rounded-2xl border border-line bg-[#111] p-4">
                    <div className="mb-4 flex items-center gap-2 text-sm font-medium"><Scissors size={15} className="text-teal" /> Clip range</div>
                    {selectedClip && <div className="space-y-4">
                      <label className="block"><span className="mb-2 block text-xs text-muted">Start time</span><input type="number" min="0" max={duration} step="0.1" value={selectedClip.start} onChange={(event) => updateClip({ start: Math.max(0, Math.min(duration, Number(event.target.value))) })} className="w-full rounded-lg border border-line bg-[#0b0b0b] px-3 py-2.5 text-sm text-white outline-none focus:border-teal" /></label>
                      <label className="block"><span className="mb-2 block text-xs text-muted">End time</span><input type="number" min="0" max={duration} step="0.1" value={selectedClip.end} onChange={(event) => updateClip({ end: Math.max(0, Math.min(duration, Number(event.target.value))) })} className="w-full rounded-lg border border-line bg-[#0b0b0b] px-3 py-2.5 text-sm text-white outline-none focus:border-teal" /></label>
                      <div className="flex items-center justify-between border-t border-line pt-3 text-xs"><span className="text-muted">Clip length</span><span className="tabular-nums text-white">{formatTime(Math.max(0, selectedClip.end - selectedClip.start))}</span></div>
                    </div>}
                  </div>

                  <div className="rounded-2xl border border-line bg-[#111] p-4">
                    <div className="mb-3 flex items-center gap-2 text-sm font-medium"><Settings2 size={15} className="text-teal" /> Caption</div>
                    <textarea value={selectedClip?.caption || ''} onChange={(event) => updateClip({ caption: event.target.value })} maxLength={180} rows={4} placeholder="Write a short caption for this clip" className="w-full resize-y rounded-lg border border-line bg-[#0b0b0b] px-3 py-2.5 text-sm leading-5 text-white outline-none placeholder:text-[#666] focus:border-teal" />
                    <p className="mt-2 text-[11px] text-muted">Burned into the exported video · Up to 180 characters</p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-line bg-[#111] p-4 sm:p-5">
                <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="text-sm font-medium">Clips</h2><p className="mt-1 text-xs text-muted">Create separate ranges and export them one at a time</p></div><button onClick={addClip} className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-white/[0.06]"><Plus size={14} /> Add clip</button></div>
                <div className="space-y-2">
                  {clips.map((clip) => <div key={clip.id} className={'flex items-center gap-3 rounded-lg border px-3 py-3 ' + (clip.id === selectedId ? 'border-teal/50 bg-teal/[0.05]' : 'border-line bg-[#0d0d0d]')}>
                    <button onClick={() => setSelectedId(clip.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white/[0.05] text-xs text-muted">{String(clip.id).padStart(2, '0')}</span><span className="min-w-0"><span className="block text-xs font-medium text-white">Clip {clip.id}</span><span className="mt-1 block text-[11px] tabular-nums text-muted">{formatTime(clip.start)} – {formatTime(clip.end)}</span></span></button>
                    <button onClick={() => removeClip(clip.id)} disabled={clips.length === 1 || isExporting} aria-label={'Remove clip ' + clip.id} className="rounded-md p-2 text-muted transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-30"><Trash2 size={14} /></button>
                  </div>)}
                </div>
              </div>
            </section>

            <aside className="space-y-4">
              <div className="rounded-2xl border border-line bg-[#111] p-5">
                <div className="flex items-center gap-2 text-sm font-medium"><Download size={15} className="text-teal" /> Export clip</div>
                <p className="mt-2 text-xs leading-5 text-muted">The browser records the selected range, vertical crop and caption. Nothing is sent to a rendering server.</p>
                {error && <div role="alert" className="mt-4 rounded-lg border border-red-400/20 bg-red-400/[0.06] px-3 py-2.5 text-xs leading-5 text-red-200">{error}</div>}
                {isExporting ? <div className="mt-5"><div className="flex items-center justify-between text-xs"><span className="text-muted">Rendering locally</span><span className="tabular-nums text-white">{progress}%</span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.07]"><div className="h-full bg-teal transition-[width] duration-150" style={{ width: progress + '%' }} /></div><button onClick={cancelExport} className="mt-4 inline-flex items-center gap-2 text-xs text-muted hover:text-white"><X size={13} /> Cancel export</button></div> : <button onClick={exportClip} disabled={!validClip} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal px-4 py-3 text-sm font-semibold text-ink transition-colors hover:bg-[#28d4bf] disabled:cursor-not-allowed disabled:opacity-40"><Download size={15} /> Export selected clip</button>}
                {outputUrl && !isExporting && <div className="mt-4 rounded-lg border border-teal/20 bg-teal/[0.05] p-3"><p className="text-xs font-medium text-white">Clip is ready</p><p className="mt-1 break-all text-[11px] text-muted">{outputName}</p><button onClick={downloadOutput} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-white px-3 py-2.5 text-xs font-semibold text-ink transition-colors hover:bg-[#e7e7e7]"><Download size={14} /> Download WebM</button></div>}
              </div>

              <div className="rounded-2xl border border-line bg-[#111] p-5">
                <div className="flex items-center gap-2 text-sm font-medium"><Sparkles size={15} className="text-teal" /> AI moment selection</div>
                <p className="mt-2 text-xs leading-5 text-muted">Automatic highlight detection and transcript-based captions are not connected in this beta yet. This build is for testing local trimming, vertical framing and export.</p>
                <span className="mt-3 inline-flex rounded-md border border-line px-2 py-1 text-[10px] text-muted">Not enabled in this build</span>
              </div>

              <div className="rounded-2xl border border-line bg-[#111] p-5">
                <h3 className="text-xs font-medium text-white">Device notes</h3>
                <ul className="mt-3 space-y-2 text-[11px] leading-5 text-muted"><li>• Keep this tab open until export finishes</li><li>• Export one clip at a time</li><li>• 720p vertical output keeps memory use lower</li><li>• WebM output works in current Chrome and Edge</li></ul>
              </div>
            </aside>
          </div>
        )}

        <canvas ref={canvasRef} width={OUTPUT_WIDTH} height={OUTPUT_HEIGHT} className="hidden" />
        <div className="mt-8 border-t border-line pt-4 text-[10px] text-muted">Clip Studio beta · Video processing runs in your browser. <a href="https://github.com/heydamir/unslop" target="_blank" rel="noreferrer" className="underline decoration-white/30 underline-offset-2">Interface design guidance by Unslop</a>.</div>
      </main>
    </div>
  );
}
