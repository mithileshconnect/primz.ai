import { ArrowRight, Check, Clapperboard, Crop, Download, Film, Scissors, Sparkles, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui';

const features = [
  { icon: Scissors, title: 'Pick the moments', copy: 'Set precise in and out points and create multiple short clips from one source video.' },
  { icon: Crop, title: 'Frame for vertical', copy: 'Preview your video in a vertical 9:16 layout designed for short-form platforms.' },
  { icon: Sparkles, title: 'Add your captions', copy: 'Place a clear caption over your clip and see how it looks before exporting.' },
  { icon: Download, title: 'Export on your device', copy: 'Render locally in your browser. Your original video stays on your device.' },
];

export default function Landing() {
  return <div className="min-h-screen overflow-hidden bg-ink text-white">
    <header className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5 lg:px-10">
      <Link to="/" className="flex items-center gap-2.5"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal text-ink"><Clapperboard size={18}/></span><span className="text-lg font-bold tracking-tight">primz<span className="text-teal">.</span></span></Link>
      <nav className="flex items-center gap-3"><Link to="/login" className="rounded-xl px-4 py-2 text-sm font-medium text-muted hover:text-white">Log in</Link><Link to="/signup"><Button>Start clipping <ArrowRight size={15}/></Button></Link></nav>
    </header>
    <main>
      <section className="mx-auto grid max-w-7xl items-center gap-14 px-6 pb-24 pt-14 lg:grid-cols-[1.05fr_.95fr] lg:px-10 lg:pb-32 lg:pt-24">
        <div>
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-teal/20 bg-teal/[0.07] px-3 py-1.5 text-[11px] font-semibold tracking-[.13em] text-teal"><span className="h-1.5 w-1.5 rounded-full bg-teal"/> BROWSER-BASED VIDEO CLIPPING</div>
          <h1 className="max-w-2xl text-5xl font-semibold leading-[1.04] tracking-[-.06em] sm:text-6xl xl:text-[4.6rem]">Turn long videos into <span className="text-teal">short-form clips.</span></h1>
          <p className="mt-7 max-w-xl text-base leading-7 text-muted sm:text-lg">Pick the moments worth sharing, frame them vertically, add captions and export — right in your browser.</p>
          <div className="mt-9 flex flex-wrap items-center gap-3"><Link to="/signup"><Button className="px-5 py-3">Open Clip Studio <ArrowRight size={16}/></Button></Link><span className="text-xs text-muted">No editor download required</span></div>
          <div className="mt-9 flex flex-wrap gap-x-6 gap-y-3 text-xs text-muted"><span className="inline-flex items-center gap-2"><Check size={14} className="text-teal"/> Local video processing</span><span className="inline-flex items-center gap-2"><Check size={14} className="text-teal"/> Vertical 9:16 output</span><span className="inline-flex items-center gap-2"><Check size={14} className="text-teal"/> Caption overlays</span></div>
        </div>
        <div className="relative mx-auto w-full max-w-[520px]">
          <div className="absolute -inset-10 rounded-full bg-teal/[0.07] blur-3xl"/>
          <div className="relative rounded-3xl border border-line bg-[#101010] p-4 shadow-soft sm:p-5">
            <div className="mb-4 flex items-center justify-between"><div className="flex items-center gap-2 text-xs font-semibold"><Film size={15} className="text-teal"/> Clip Studio</div><span className="rounded-full border border-line px-2.5 py-1 text-[9px] text-muted">9:16 PREVIEW</span></div>
            <div className="grid grid-cols-[1fr_150px] gap-3 sm:grid-cols-[1fr_180px]">
              <div className="flex min-h-[310px] items-center justify-center rounded-2xl bg-[#080808] p-4">
                <div className="relative flex aspect-[9/16] h-[280px] items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-gradient-to-br from-[#203b39] via-[#162322] to-[#090d0d]">
                  <div className="absolute inset-0 opacity-30" style={{backgroundImage:'radial-gradient(circle at 50% 25%, #83cfc1 0, transparent 40%), linear-gradient(145deg, transparent 40%, #000 100%)'}}/>
                  <div className="relative mt-[-28px] flex h-32 w-20 items-center justify-center rounded-[45%] border border-white/10 bg-[#1c2827] shadow-2xl"><span className="mt-[-75px] h-16 w-20 rounded-t-full bg-[#101514]"/></div>
                  <div className="absolute inset-x-3 bottom-6 rounded-lg bg-black/75 px-2 py-2 text-center text-[10px] font-bold leading-4">MAKE EVERY SECOND COUNT.</div>
                  <span className="absolute bottom-2 right-2 rounded bg-black/50 px-1.5 py-1 text-[8px] text-white/60">00:18</span>
                </div>
              </div>
              <div className="space-y-3">
                <div className="rounded-xl border border-line bg-[#151515] p-3"><p className="text-[9px] text-muted">SOURCE VIDEO</p><div className="mt-3 flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal/10 text-teal"><Upload size={13}/></span><span className="min-w-0 truncate text-[10px]">your-video.mp4</span></div></div>
                <div className="rounded-xl border border-line bg-[#151515] p-3"><p className="text-[9px] text-muted">CLIP RANGE</p><p className="mt-2 text-sm font-semibold tabular-nums">00:18 — 00:42</p><div className="mt-3 h-1.5 rounded-full bg-white/10"><div className="h-full w-2/5 rounded-full bg-teal"/></div></div>
                <div className="rounded-xl border border-line bg-[#151515] p-3"><p className="text-[9px] text-muted">CAPTION</p><p className="mt-2 text-[10px] leading-4 text-white/80">Make every second count.</p></div>
                <div className="rounded-xl bg-teal px-3 py-3 text-center text-[10px] font-bold text-ink"><Download size={13} className="mr-1 inline"/> Export clip</div>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[9px] text-muted"><span>EDIT LOCALLY IN YOUR BROWSER</span><span>MP4 / MOV / WEBM INPUT</span></div>
          </div>
        </div>
      </section>
      <section className="border-y border-line bg-[#0e0e0e] px-6 py-20 lg:px-10"><div className="mx-auto max-w-7xl"><div className="max-w-xl"><p className="text-xs font-semibold tracking-[.16em] text-teal">YOUR CLIPPING WORKFLOW</p><h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">Everything you need to shape a short.</h2><p className="mt-4 text-sm leading-6 text-muted">A focused editor for turning a section of a longer video into a vertical clip.</p></div><div className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{features.map(({icon:Icon,title,copy})=><div key={title} className="rounded-2xl border border-line bg-panel p-5"><div className="flex h-10 w-10 items-center justify-center rounded-xl border border-teal/15 bg-teal/[0.07] text-teal"><Icon size={18}/></div><h3 className="mt-6 text-sm font-semibold">{title}</h3><p className="mt-2 text-xs leading-5 text-muted">{copy}</p></div>)}</div></div></section>
      <section className="mx-auto max-w-7xl px-6 py-20 lg:px-10"><div className="flex flex-col justify-between gap-8 rounded-3xl border border-teal/15 bg-[#101918] p-8 sm:flex-row sm:items-center sm:p-12"><div><p className="text-xs font-semibold tracking-[.16em] text-teal">READY WHEN YOU ARE</p><h2 className="mt-3 max-w-xl text-3xl font-semibold tracking-tight">Your next short starts here.</h2><p className="mt-3 max-w-lg text-sm leading-6 text-muted">Upload a video and start creating clips in Clip Studio.</p></div><Link to="/signup"><Button className="px-5 py-3">Create your account <ArrowRight size={16}/></Button></Link></div></section>
    </main>
    <footer className="border-t border-line px-6 py-7 lg:px-10"><div className="mx-auto flex max-w-7xl justify-between text-xs text-muted"><span>© {new Date().getFullYear()} Primz. Clip Studio.</span><span>Made for short-form video.</span></div></footer>
  </div>;
}
