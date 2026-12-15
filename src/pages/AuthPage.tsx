import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Sparkles } from 'lucide-react';
import { supabase, supabaseReady } from '../lib/supabase';
import { Button, Field, Input, Notice } from '../components/ui';

export default function AuthPage({ mode }: { mode: 'login'|'signup'|'reset' }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const navigate = useNavigate();
  const isSignup = mode === 'signup';
  const isReset = mode === 'reset';

  async function submit(event: FormEvent) {
    event.preventDefault(); setError(''); setSuccess('');
    if (!supabase) { setError('Add the Supabase project URL and publishable key to your environment before signing in.'); return; }
    setLoading(true);
    try {
      if (isReset) {
        const { error: updateError } = await supabase.auth.updateUser({ password });
        if (updateError) throw updateError;
        setSuccess('Password updated. You can now sign in with your new password.');
        window.setTimeout(() => navigate('/login'), 1200);
      } else if (isSignup) {
        const { data, error: authError } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name } } });
        if (authError) throw authError;
        if (data.session) navigate('/dashboard');
        else setSuccess('Check your email to confirm your account, then come back to log in.');
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
        if (authError) throw authError;
        navigate('/dashboard');
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Authentication failed.'); }
    finally { setLoading(false); }
  }

  async function forgotPassword() {
    setError(''); setSuccess('');
    if (!supabase || !email) { setError('Enter your email address first.'); return; }
    setLoading(true);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
    setLoading(false);
    if (resetError) setError(resetError.message); else setSuccess('Password reset email requested. Check your inbox.');
  }

  return <div className="grid min-h-screen bg-ink text-white lg:grid-cols-[1fr_.88fr]">
    <div className="relative hidden overflow-hidden border-r border-line bg-[#0d1110] p-12 lg:flex lg:flex-col lg:justify-between"><div className="absolute -left-28 top-1/4 h-96 w-96 rounded-full bg-teal/[0.06] blur-3xl" /><div className="relative"><Link to="/" className="inline-flex items-center gap-2.5"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal text-ink"><Sparkles size={17} /></span><span className="text-lg font-bold">primz<span className="text-teal">.</span></span></Link><div className="mt-28 max-w-lg"><p className="text-xs font-semibold tracking-[.16em] text-teal">THE CONVERSATION WORKSPACE</p><h1 className="mt-5 text-5xl font-semibold leading-[1.08] tracking-[-.05em]">A calmer way to turn attention into action.</h1><p className="mt-6 text-sm leading-7 text-muted">One place to manage automations, customer questions, and the conversations that deserve a human touch.</p><div className="mt-9 space-y-3 text-xs text-[#C6C6C6]">{['Official Instagram authorization','Business-specific AI responses','Human takeover, whenever needed'].map(t=><div key={t} className="flex items-center gap-2"><Check size={15} className="text-teal" />{t}</div>)}</div></div></div><p className="relative text-[11px] text-muted">© {new Date().getFullYear()} Primz AI</p></div>
    <div className="flex items-center justify-center px-6 py-12"><div className="w-full max-w-md"><Link to="/" className="mb-10 inline-flex items-center gap-2 text-xs text-muted hover:text-white lg:hidden"><ArrowLeft size={14} /> Back to Primz</Link><div className="mb-9"><p className="text-xs font-semibold tracking-[.16em] text-teal">{isSignup ? 'CREATE YOUR WORKSPACE' : isReset ? 'RESET YOUR PASSWORD' : 'WELCOME BACK'}</p><h2 className="mt-3 text-3xl font-semibold tracking-tight">{isSignup ? 'Start with Primz.' : isReset ? 'Choose a new password.' : 'Sign in to Primz.'}</h2><p className="mt-2 text-sm text-muted">{isSignup ? 'A few details, then connect your Instagram account.' : isReset ? 'Set a new password for your Primz account.' : 'Pick up where your conversations left off.'}</p></div>
      {!supabaseReady && <Notice tone="warning">Supabase is not configured. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to your `.env` file.</Notice>}
      {error && <div className="mb-4"><Notice tone="error">{error}</Notice></div>}{success && <div className="mb-4"><Notice tone="success">{success}</Notice></div>}
      <form onSubmit={submit} className="space-y-4">{isSignup && <Field label="Your name"><Input required value={name} onChange={e=>setName(e.target.value)} placeholder="Your name" autoComplete="name" /></Field>}{!isReset && <Field label="Email address"><Input required type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@business.com" autoComplete="email" /></Field>}<Field label={isReset?'New password':'Password'}><Input required type="password" minLength={8} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters" autoComplete={isSignup||isReset?'new-password':'current-password'} /></Field><Button type="submit" className="mt-3 w-full py-3" loading={loading}>{isSignup ? 'Create account' : isReset ? 'Update password' : 'Sign in'} <ArrowRight size={15} /></Button></form>
      {!isSignup && !isReset && <button onClick={forgotPassword} disabled={loading} className="mt-4 text-xs text-muted underline decoration-white/20 underline-offset-4 hover:text-white">Forgot password?</button>}
      <p className="mt-8 text-center text-xs text-muted">{isReset ? 'Remembered your password?' : isSignup ? 'Already have an account?' : 'New to Primz?'} <Link to={isSignup||isReset?'/login':'/signup'} className="font-semibold text-teal hover:text-white">{isSignup||isReset?'Log in':'Create an account'}</Link></p>
      <p className="mt-10 text-center text-[10px] leading-5 text-[#696969]">By continuing, you agree to use Instagram features only through permissions granted by Meta and to follow applicable platform policies.</p>
    </div></div>
  </div>;
}
