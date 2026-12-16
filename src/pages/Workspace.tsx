import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, ArrowDownLeft, ArrowRight, ArrowUpRight, Bot, Check, CheckCircle2, ChevronDown, Clapperboard,
  CircleHelp, Clock3, CreditCard, FileText, Filter, Inbox, Instagram, LayoutDashboard, LoaderCircle,
  LogOut, MessageCircle, MessagesSquare, MoreHorizontal, Plus, RefreshCw, Search, Send, Settings,
  ShieldCheck, Sparkles, Trash2, Users, Workflow, X, Zap,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { api } from '../lib/api';
import type { Automation, AutomationLog, Conversation, KnowledgeItem, Lead, Message, Plan } from '../lib/types';
import { Badge, Button, Card, CardHeading, Empty, Field, Input, Notice, Select, Textarea } from '../components/ui';

const navigation = [
  { path: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { path: '/automations', label: 'Automations', icon: Workflow },
  { path: '/chatbot', label: 'AI Chatbot', icon: Bot },
  { path: '/comments', label: 'Comment automation', icon: MessagesSquare },
  { path: '/inbox', label: 'Inbox', icon: Inbox },
  { path: '/leads', label: 'Leads', icon: Users },
  { path: '/analytics', label: 'Analytics', icon: Activity },
  { path: '/knowledge', label: 'Knowledge base', icon: FileText },
  { path: '/clip-studio', label: 'Clip Studio', icon: Clapperboard },
];
const secondaryNavigation = [
  { path: '/instagram', label: 'Instagram connection', icon: Instagram },
  { path: '/settings', label: 'Settings', icon: Settings },
  { path: '/billing', label: 'Billing', icon: CreditCard },
];
const pageTitles: Record<string, { title: string; description: string }> = {
  '/dashboard': { title: 'Overview', description: 'A live view of your Instagram workspace.' },
  '/automations': { title: 'Automations', description: 'Build simple, reliable workflows for incoming conversations.' },
  '/chatbot': { title: 'AI Chatbot', description: 'Configure how Primz answers customers using your business knowledge.' },
  '/comments': { title: 'Comment automation', description: 'Respond to supported comment events with clear rules.' },
  '/inbox': { title: 'Inbox', description: 'Keep customer conversations and human handoffs in one place.' },
  '/leads': { title: 'Leads', description: 'Organize potential customers captured from Instagram.' },
  '/analytics': { title: 'Analytics', description: 'Measure activity from persisted workspace data.' },
  '/knowledge': { title: 'Knowledge base', description: 'Give your assistant accurate information about your business.' },
  '/instagram': { title: 'Instagram connection', description: 'Connect an eligible professional account through Meta.' },
  '/settings': { title: 'Settings', description: 'Manage your workspace and account preferences.' },
  '/billing': { title: 'Billing', description: 'Manage your plan and payment references.' },
};

function money(paise: number, currency = 'INR') {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format((Number(paise) || 0) / 100);
}
function dateLabel(value?: string | null) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
function timeLabel(value?: string | null) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}
function useToast() {
  const [toast, setToast] = useState('');
  useEffect(() => { if (!toast) return; const id = window.setTimeout(() => setToast(''), 3500); return () => window.clearTimeout(id); }, [toast]);
  return { toast, showToast: setToast };
}

function Sidebar({ path, onNavigate, mobileOpen, setMobileOpen, email }: { path: string; onNavigate: (p: string) => void; mobileOpen: boolean; setMobileOpen: (v: boolean) => void; email?: string }) {
  return <>
    {mobileOpen && <button aria-label="Close navigation" className="fixed inset-0 z-30 bg-black/70 lg:hidden" onClick={() => setMobileOpen(false)} />}
    <aside className={`fixed inset-y-0 left-0 z-40 flex w-[250px] flex-col border-r border-line bg-[#0c0c0c] transition-transform lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className="flex h-[72px] items-center justify-between border-b border-line px-6"><Link to="/dashboard" className="flex items-center gap-2.5"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal text-ink"><Sparkles size={16} strokeWidth={2.5} /></span><span className="text-lg font-bold tracking-tight">primz<span className="text-teal">.</span></span></Link><button onClick={() => setMobileOpen(false)} className="text-muted lg:hidden"><X size={18} /></button></div>
      <div className="px-4 pt-5"><p className="px-3 text-[9px] font-bold tracking-[.17em] text-[#656565]">WORKSPACE</p><nav className="mt-3 space-y-1">{navigation.map(({ path: target, label, icon: Icon }) => <button key={target} onClick={() => { onNavigate(target); setMobileOpen(false); }} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-medium transition ${path === target ? 'bg-white/[0.08] text-white' : 'text-[#9A9A9A] hover:bg-white/[0.04] hover:text-white'}`}><Icon size={16} className={path === target ? 'text-teal' : 'text-[#757575]'} />{label}</button>)}</nav></div>
      <div className="mt-8 px-4"><p className="px-3 text-[9px] font-bold tracking-[.17em] text-[#656565]">PREFERENCES</p><nav className="mt-3 space-y-1">{secondaryNavigation.map(({ path: target, label, icon: Icon }) => <button key={target} onClick={() => { onNavigate(target); setMobileOpen(false); }} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-medium transition ${path === target ? 'bg-white/[0.08] text-white' : 'text-[#9A9A9A] hover:bg-white/[0.04] hover:text-white'}`}><Icon size={16} className={path === target ? 'text-teal' : 'text-[#757575]'} />{label}</button>)}</nav></div>
      <div className="mt-auto border-t border-line p-4"><div className="flex items-center gap-3 rounded-xl bg-white/[0.035] p-3"><div className="flex h-8 w-8 items-center justify-center rounded-full bg-teal/10 text-xs font-bold text-teal">{(email || 'P').slice(0,1).toUpperCase()}</div><div className="min-w-0"><p className="truncate text-[11px] font-semibold text-white">{email || 'Your workspace'}</p><p className="mt-0.5 text-[10px] text-muted">Primz account</p></div></div></div>
    </aside>
  </>;
}

function Metric({ label, value, caption, icon: Icon }: { label: string; value: number | string; caption: string; icon: typeof Activity }) {
  return <Card className="p-5"><div className="flex items-start justify-between"><span className="text-xs text-muted">{label}</span><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.04] text-teal"><Icon size={16} /></span></div><p className="mt-5 text-3xl font-semibold tracking-tight text-white">{value}</p><p className="mt-1 text-[10px] text-muted">{caption}</p></Card>;
}

function Overview({ data, connected, onConnect, onNavigate }: { data: WorkspaceData; connected: boolean; onConnect: () => void; onNavigate: (path: string) => void }) {
  const checklist = [
    { label: 'Connect Instagram', complete: connected, path: '/instagram' },
    { label: 'Add business information', complete: data.knowledge.length > 0, path: '/knowledge' },
    { label: 'Create your first automation', complete: data.automations.length > 0, path: '/automations' },
    { label: 'Activate an automation', complete: data.automations.some((a) => a.enabled), path: '/automations' },
  ];
  const done = checklist.filter((item) => item.complete).length;
  return <div className="space-y-6">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"><div><p className="text-xs text-muted">YOUR WORKSPACE, AT A GLANCE</p><h2 className="mt-1 text-2xl font-semibold tracking-tight">Let's make every conversation count.</h2></div><Button onClick={() => onNavigate('/automations')}><Plus size={15} /> New automation</Button></div>
    {!connected && <Notice tone="warning">Instagram isn't connected yet. Connect an eligible professional account to start receiving live messages and comment events. <button onClick={onConnect} className="ml-1 font-semibold text-teal underline underline-offset-2">Connect now</button></Notice>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Conversations" value={data.conversations.length} caption="Saved Instagram conversations" icon={MessagesSquare} /><Metric label="Automated replies" value={data.logs.filter((log) => log.status === 'success' && log.event_type.includes('automation')).length} caption="Successful automation events" icon={Zap} /><Metric label="Leads captured" value={data.leads.length} caption="Saved leads in your workspace" icon={Users} /><Metric label="Active automations" value={data.automations.filter((a) => a.enabled).length} caption="Currently enabled workflows" icon={Workflow} /></div>
    <div className="grid gap-4 xl:grid-cols-[1.2fr_.8fr]">
      <Card><CardHeading title="Recent activity" description="Latest events recorded by Primz." action={<button onClick={() => onNavigate('/analytics')} className="text-[11px] font-semibold text-teal">View analytics</button>} />
        {data.logs.length ? <div className="divide-y divide-line">{data.logs.slice(0,6).map((log) => <div key={log.id} className="flex items-center justify-between gap-4 px-5 py-4"><div className="flex min-w-0 items-center gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.04] text-muted"><Activity size={15} /></span><div className="min-w-0"><p className="truncate text-xs font-medium text-white">{log.detail || log.event_type}</p><p className="mt-1 text-[10px] text-muted">{log.event_type.replaceAll('_',' ')} · {timeLabel(log.created_at)}</p></div></div><Badge tone={log.status==='success'?'green':log.status==='failed'?'red':'neutral'}>{log.status}</Badge></div>)}</div> : <Empty title="No activity yet" description="Automation and webhook events will appear here after you connect Instagram and enable a workflow." />}
      </Card>
      <Card><CardHeading title="Getting started" description={`${done} of 4 steps complete`} action={<span className="text-xs font-semibold text-teal">{Math.round(done/4*100)}%</span>} /><div className="p-5"><div className="mb-5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-teal transition-all" style={{ width: `${done/4*100}%` }} /></div><div className="space-y-4">{checklist.map((item) => <button key={item.label} onClick={() => onNavigate(item.path)} className="flex w-full items-center gap-3 text-left"><span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${item.complete?'border-teal bg-teal text-ink':'border-[#505050] text-transparent'}`}><Check size={12} /></span><span className={`flex-1 text-xs ${item.complete?'text-muted line-through':'text-white'}`}>{item.label}</span><ArrowRight size={13} className="text-[#686868]" /></button>)}</div></div></Card>
      <Card><CardHeading title="Subscription" description="Your current Primz plan." action={<Badge tone={data.subscription?.status==='active'?'green':data.subscription?.status==='pending'?'yellow':'neutral'}>{data.subscription?.status||'inactive'}</Badge>}/><div className="flex items-center justify-between gap-3 p-5"><div><p className="text-sm font-semibold capitalize">{data.subscription?.plan_code?.replaceAll('_',' ')||'Free plan'}</p><p className="mt-1 text-[10px] text-muted">{data.subscription?.expires_at?`Renews or expires ${dateLabel(data.subscription.expires_at)}`:'No active paid subscription'}</p></div><Button variant="secondary" className="px-3 py-2 text-[10px]" onClick={()=>onNavigate('/billing')}>Manage billing</Button></div></Card>
    </div>
  </div>;
}

interface WorkspaceData {
  automations: Automation[]; knowledge: KnowledgeItem[]; conversations: Conversation[]; leads: Lead[]; logs: AutomationLog[];
  subscription: { plan_code: string; status: string; starts_at?: string; expires_at?: string } | null;
  payments: Array<{ id: string; plan_code: string; amount_paise: number; payment_reference: string; status: string; created_at: string }>;
}
const emptyData: WorkspaceData = { automations: [], knowledge: [], conversations: [], leads: [], logs: [], subscription: null, payments: [] };

function AutomationForm({ initial, commentMode, onSave, onClose }: { initial?: Automation | null; commentMode?: boolean; onSave: (value: Partial<Automation>) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState(initial?.name || '');
  const [trigger, setTrigger] = useState(initial?.trigger_type || (commentMode?'comment_keyword':'dm_keyword'));
  const [keyword, setKeyword] = useState(String(initial?.trigger_config?.keyword || ''));
  const [action, setAction] = useState(initial?.action_type || (commentMode?'public_comment_reply':'text_reply'));
  const [reply, setReply] = useState(String(initial?.action_config?.reply || ''));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault(); setFormError('');
    if ((trigger.endsWith('keyword') && !keyword.trim()) || ((action==='text_reply'||action==='public_comment_reply'||action==='qualify') && !reply.trim())) { setFormError('Add the keyword or reply text required by this workflow.'); return; }
    setSaving(true);
    try { await onSave({ name, trigger_type: trigger, trigger_config: trigger.endsWith('keyword')?{keyword:keyword.trim()}: {}, action_type: action, action_config: action==='qualify'?{question:reply.trim()}:{reply:reply.trim()} }); onClose(); }
    catch (err) { setFormError(err instanceof Error?err.message:'Could not save automation.'); }
    finally { setSaving(false); }
  }
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"><div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-[#111] shadow-soft"><div className="flex items-center justify-between border-b border-line px-5 py-4"><div><h3 className="text-sm font-semibold">{initial?'Edit automation':'Create automation'}</h3><p className="mt-1 text-[11px] text-muted">Trigger → action. Keep your first workflow simple.</p></div><button onClick={onClose} className="text-muted hover:text-white"><X size={18} /></button></div><form onSubmit={submit} className="space-y-4 p-5">{formError && <Notice tone="error">{formError}</Notice>}<Field label="Automation name"><Input required value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Product enquiries" /></Field><Field label="When should it run?"><Select value={trigger} onChange={e=>setTrigger(e.target.value)}>{commentMode ? <><option value="comment_keyword">Comment contains a keyword</option><option value="comment_any">Any supported comment</option></> : <><option value="dm_keyword">DM contains a keyword</option><option value="dm_any">Any incoming DM</option></>}</Select></Field>{trigger.endsWith('keyword') && <Field label="Keyword or phrase"><Input required value={keyword} onChange={e=>setKeyword(e.target.value)} placeholder="price, menu, booking..." /></Field>}<Field label="What should Primz do?"><Select value={action} onChange={e=>setAction(e.target.value)}>{commentMode ? <option value="public_comment_reply">Reply publicly to the comment</option> : <><option value="text_reply">Send a saved reply</option><option value="ai_reply">Generate an AI reply</option><option value="qualify">Ask a qualification question</option><option value="human_handoff">Hand over to a person</option></>}</Select></Field>{['text_reply','qualify','public_comment_reply'].includes(action) && <Field label={action==='qualify'?'Qualification question':'Reply message'}><Textarea required rows={4} value={reply} onChange={e=>setReply(e.target.value)} placeholder="Write a clear and helpful response..." /></Field>}{action==='ai_reply' && <Notice>AI replies use your Knowledge Base. Add accurate business details before enabling this automation.</Notice>}{action==='human_handoff' && <Notice>Primz will pause AI for the conversation. Your team can reply from the Inbox.</Notice>}{commentMode && <Notice tone="warning">Public comment replies require the appropriate Meta comment permission and a live webhook subscription.</Notice>}<div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={saving}>Save automation</Button></div></form></div></div>;
}

function AutomationList({ automations, commentMode, onRefresh, userId, showToast }: { automations: Automation[]; commentMode?: boolean; onRefresh: () => Promise<void>; userId: string; showToast: (s: string) => void }) {
  const [editing, setEditing] = useState<Automation|null>(null);
  const [creating, setCreating] = useState(false);
  const filtered = useMemo(()=>automations.filter(a=>commentMode?a.trigger_type.startsWith('comment_'):!a.trigger_type.startsWith('comment_')),[automations,commentMode]);
  async function save(value: Partial<Automation>) {
    if (!supabase) throw new Error('Supabase is not configured.');
    if (editing) {
      const { error } = await supabase.from('automations').update(value).eq('id',editing.id).eq('user_id',userId);
      if (error) throw error;
      await supabase.from('automation_triggers').delete().eq('automation_id',editing.id);
      await supabase.from('automation_actions').delete().eq('automation_id',editing.id);
      await supabase.from('automation_triggers').insert({ user_id:userId, automation_id:editing.id, trigger_type:value.trigger_type, configuration:value.trigger_config });
      await supabase.from('automation_actions').insert({ user_id:userId, automation_id:editing.id, action_type:value.action_type, configuration:value.action_config });
    } else {
      const { data, error } = await supabase.from('automations').insert({ ...value, user_id:userId, enabled:false }).select('id').single();
      if (error) throw error;
      const triggerResult = await supabase.from('automation_triggers').insert({ user_id:userId, automation_id:data.id, trigger_type:value.trigger_type, configuration:value.trigger_config });
      const actionResult = await supabase.from('automation_actions').insert({ user_id:userId, automation_id:data.id, action_type:value.action_type, configuration:value.action_config });
      if (triggerResult.error || actionResult.error) { await supabase.from('automations').delete().eq('id',data.id); throw triggerResult.error || actionResult.error || new Error('Could not save workflow steps.'); }
    }
    await onRefresh(); showToast(editing?'Automation updated.':'Automation created.');
  }
  async function toggle(item: Automation) {
    if (!supabase) return;
    const { error } = await supabase.from('automations').update({ enabled:!item.enabled }).eq('id',item.id).eq('user_id',userId);
    if (error) showToast(error.message); else { await onRefresh(); showToast(item.enabled?'Automation paused.':'Automation activated.'); }
  }
  async function remove(item: Automation) {
    if (!supabase || !window.confirm(`Delete “${item.name}”? This cannot be undone.`)) return;
    const { error } = await supabase.from('automations').delete().eq('id',item.id).eq('user_id',userId);
    if (error) showToast(error.message); else { await onRefresh(); showToast('Automation deleted.'); }
  }
  return <>
    <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><div><h2 className="text-base font-semibold">{commentMode?'Comment workflows':'Your workflows'}</h2><p className="mt-1 text-xs text-muted">{filtered.length} saved · {filtered.filter(a=>a.enabled).length} active</p></div><Button onClick={()=>setCreating(true)}><Plus size={15} /> Create automation</Button></div>
    {filtered.length ? <div className="space-y-3">{filtered.map(item=><Card key={item.id} className="p-4 sm:p-5"><div className="flex flex-col justify-between gap-4 md:flex-row md:items-center"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">{item.name}</h3><Badge tone={item.enabled?'green':'neutral'}>{item.enabled?'Active':'Paused'}</Badge></div><div className="mt-3 flex flex-wrap items-center gap-2 text-[10px] text-muted"><span className="rounded-lg border border-line bg-white/[0.03] px-2 py-1">{item.trigger_type.replaceAll('_',' ')}</span><ArrowRight size={12} /><span className="rounded-lg border border-line bg-white/[0.03] px-2 py-1">{item.action_type.replaceAll('_',' ')}</span></div><p className="mt-3 text-[10px] text-muted">{Number(item.executions_count||0)} executions {item.last_executed_at?`· last run ${dateLabel(item.last_executed_at)}`:''}</p></div><div className="flex items-center gap-2"><Button variant="secondary" className="px-3" onClick={()=>setEditing(item)}>Edit</Button><Button variant="ghost" className="px-3" onClick={()=>toggle(item)}>{item.enabled?'Pause':'Activate'}</Button><button title="Delete automation" onClick={()=>remove(item)} className="rounded-xl p-2.5 text-[#777] hover:bg-red-500/10 hover:text-red-300"><Trash2 size={15} /></button></div></div></Card>)}</div>:<Card><Empty title={commentMode?'No comment workflows yet':'No automations yet'} description={commentMode?'Create a rule to reply publicly to matching comments on supported Instagram media.':'Create your first workflow to decide when Primz responds and what it should do.'} action={<Button onClick={()=>setCreating(true)}><Plus size={15} /> Create automation</Button>} /></Card>}
    {(creating||editing) && <AutomationForm initial={editing} commentMode={commentMode} onSave={save} onClose={()=>{setCreating(false);setEditing(null);}} />}
  </>;
}

function Knowledge({ items, refresh, userId, showToast }: { items: KnowledgeItem[]; refresh: () => Promise<void>; userId: string; showToast: (s: string)=>void }) {
  const [type,setType]=useState('business_profile'); const [title,setTitle]=useState('Business information'); const [content,setContent]=useState(''); const [saving,setSaving]=useState(false);
  const [test,setTest]=useState(''); const [question,setQuestion]=useState(''); const [testing,setTesting]=useState(false); const [testError,setTestError]=useState('');
  const [editing,setEditing]=useState<string|null>(null); const [editType,setEditType]=useState(''); const [editTitle,setEditTitle]=useState(''); const [editContent,setEditContent]=useState(''); const [updating,setUpdating]=useState(false);
  const entryTypes=[['business_profile','Business profile'],['faq','FAQ'],['product','Product'],['service','Service'],['price','Pricing'],['policy','Policy'],['tone_of_voice','Tone of voice'],['sales_pitch','Sales pitch'],['qualification','Qualification questions'],['fallback','Fallback response'],['custom','Other']];
  async function add(e:FormEvent){e.preventDefault();if(!supabase)return;setSaving(true);const {error}=await supabase.from('business_knowledge').insert({user_id:userId,entry_type:type,title:title.trim(),content:content.trim()});setSaving(false);if(error)showToast(error.message);else{setContent('');await refresh();showToast('Knowledge entry saved.');}}
  function startEdit(item:KnowledgeItem){setEditing(item.id);setEditType(item.entry_type);setEditTitle(item.title);setEditContent(item.content);}
  async function saveEdit(e:FormEvent){e.preventDefault();if(!supabase||!editing)return;setUpdating(true);const {error}=await supabase.from('business_knowledge').update({entry_type:editType,title:editTitle.trim(),content:editContent.trim()}).eq('id',editing).eq('user_id',userId);setUpdating(false);if(error)showToast(error.message);else{setEditing(null);await refresh();showToast('Knowledge entry updated.');}}
  async function remove(id:string){if(!supabase||!window.confirm('Delete this knowledge entry?'))return;const {error}=await supabase.from('business_knowledge').delete().eq('id',id).eq('user_id',userId);if(error)showToast(error.message);else{await refresh();showToast('Knowledge entry deleted.');}}
  async function runTest(e:FormEvent){e.preventDefault();setTestError('');setTesting(true);try{const result=await api<{reply:string}>('/api/ai/test',{method:'POST',body:JSON.stringify({message:question})});setTest(result.reply);}catch(err){setTestError(err instanceof Error?err.message:'AI test failed.');}finally{setTesting(false);}}
  return <div className="grid gap-4 xl:grid-cols-[1.1fr_.9fr]"><div className="space-y-4"><Card><CardHeading title="Business knowledge" description="Manage the information and response guidance your assistant can use."/><div className="divide-y divide-line">{items.length?items.map(item=><div key={item.id} className="px-5 py-4">{editing===item.id?<form onSubmit={saveEdit} className="space-y-3"><div className="grid gap-3 sm:grid-cols-2"><Field label="Entry type"><Select value={editType} onChange={e=>setEditType(e.target.value)}>{entryTypes.map(([v,l])=><option key={v} value={v}>{l}</option>)}</Select></Field><Field label="Title"><Input required value={editTitle} onChange={e=>setEditTitle(e.target.value)}/></Field></div><Field label="Information"><Textarea required rows={4} value={editContent} onChange={e=>setEditContent(e.target.value)}/></Field><div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={()=>setEditing(null)}>Cancel</Button><Button type="submit" loading={updating}>Save changes</Button></div></form>:<div className="flex items-start justify-between gap-4"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><Badge>{item.entry_type.replaceAll('_',' ')}</Badge><h3 className="text-xs font-semibold text-white">{item.title}</h3></div><p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-muted">{item.content}</p></div><div className="flex shrink-0 items-center gap-1"><Button variant="ghost" className="px-2 py-1.5 text-[10px]" onClick={()=>startEdit(item)}>Edit</Button><button onClick={()=>remove(item.id)} title="Delete entry" className="rounded-lg p-2 text-[#686868] hover:bg-red-500/10 hover:text-red-300"><Trash2 size={14}/></button></div></div>}</div>):<Empty title="Your knowledge base is empty" description="Add business details, services, pricing, FAQs, policies, tone, and response guidance. The AI will not invent information that is missing."/>}</div></Card>
    <Card><CardHeading title="Add knowledge" description="Add a specific, accurate entry. You can edit it later."/><form className="space-y-4 p-5" onSubmit={add}><div className="grid gap-4 sm:grid-cols-2"><Field label="Entry type"><Select value={type} onChange={e=>setType(e.target.value)}>{entryTypes.map(([v,l])=><option key={v} value={v}>{l}</option>)}</Select></Field><Field label="Title"><Input required value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Opening hours"/></Field></div><Field label="Information"><Textarea required rows={5} value={content} onChange={e=>setContent(e.target.value)} placeholder="Write accurate information. Include limitations and important details."/></Field><div className="flex justify-end"><Button type="submit" loading={saving}>Save knowledge</Button></div></form></Card></div>
    <Card><CardHeading title="Test your AI assistant" description="Preview a response without sending an Instagram message."/><form onSubmit={runTest} className="space-y-3 p-5"><Field label="Customer message"><Textarea required rows={3} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Do you have weekend appointments?"/></Field><Button type="submit" loading={testing}><Sparkles size={15}/> Generate preview</Button>{testError&&<Notice tone="error">{testError}</Notice>}{test&&<div className="rounded-xl border border-teal/15 bg-teal/[0.05] p-4"><p className="mb-2 text-[10px] font-semibold tracking-wide text-teal">AI PREVIEW</p><p className="whitespace-pre-wrap text-xs leading-6 text-[#D6D6D6]">{test}</p></div>}<Notice>AI runs server-side through Groq. Add a GROQ_API_KEY to the Worker before using previews or live AI replies. Preview messages are not delivered to customers.</Notice></form></Card></div>;
}

function InboxPage({ conversations, userId, refresh, showToast }: { conversations: Conversation[]; userId:string; refresh:()=>Promise<void>; showToast:(s:string)=>void }) {
  const [selected,setSelected]=useState<string>('');const [messages,setMessages]=useState<Message[]>([]);const [draft,setDraft]=useState('');const [search,setSearch]=useState('');const [loading,setLoading]=useState(false);
  const active=conversations.find(c=>c.id===selected)||conversations[0]||null;
  useEffect(()=>{if(!selected&&conversations[0])setSelected(conversations[0].id);},[conversations,selected]);
  useEffect(()=>{let alive=true;(async()=>{if(!active||!supabase){setMessages([]);return;}const {data,error}=await supabase.from('messages').select('id,direction,content,sent_by,created_at').eq('conversation_id',active.id).order('created_at',{ascending:true}).limit(100);if(alive){if(error)showToast(error.message);setMessages((data||[]) as Message[]);}})();return()=>{alive=false;}},[active?.id]);
  const filtered=conversations.filter(c=>(c.username||c.display_name||'').toLowerCase().includes(search.toLowerCase())||(c.last_message||'').toLowerCase().includes(search.toLowerCase()));
  const inWindow=active?.last_inbound_at?Date.now()-new Date(active.last_inbound_at).getTime()<24*60*60*1000:false;
  async function send(e:FormEvent){e.preventDefault();if(!active||!draft.trim())return;setLoading(true);try{await api(`/api/conversations/${active.id}/reply`,{method:'POST',body:JSON.stringify({message:draft.trim()})});setDraft('');await refresh();const {data}=await supabase!.from('messages').select('id,direction,content,sent_by,created_at').eq('conversation_id',active.id).order('created_at',{ascending:true}).limit(100);setMessages((data||[]) as Message[]);}catch(err){showToast(err instanceof Error?err.message:'Could not send message.');}finally{setLoading(false);}}
  async function toggleAi(){if(!active)return;try{await api(`/api/conversations/${active.id}/ai`,{method:'PATCH',body:JSON.stringify({enabled:!active.ai_enabled})});await refresh();showToast(active.ai_enabled?'AI paused for this conversation.':'AI enabled for this conversation.');}catch(err){showToast(err instanceof Error?err.message:'Could not update AI state.');}}
  async function updateStatus(status:string){if(!active||!supabase)return;const {error}=await supabase.from('conversations').update({lead_status:status}).eq('id',active.id).eq('user_id',userId);if(error)showToast(error.message);else await refresh();}
  return <Card className="overflow-hidden"><div className="grid min-h-[620px] lg:grid-cols-[300px_1fr]"><div className="border-b border-line lg:border-b-0 lg:border-r"><div className="border-b border-line p-4"><div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Conversations</h2><Badge>{conversations.length}</Badge></div><div className="relative mt-3"><Search size={14} className="absolute left-3 top-3 text-[#676767]"/><Input value={search} onChange={e=>setSearch(e.target.value)} className="pl-9" placeholder="Search inbox..."/></div></div><div className="max-h-[540px] overflow-y-auto">{filtered.length?filtered.map(c=><button key={c.id} onClick={()=>setSelected(c.id)} className={`w-full border-b border-line px-4 py-4 text-left transition ${active?.id===c.id?'bg-white/[0.055]':'hover:bg-white/[0.025]'}`}><div className="flex items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-xs font-semibold text-teal">{(c.username||'@').slice(0,1).toUpperCase()}</span><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><p className="truncate text-xs font-semibold text-white">{c.username?`@${c.username}`:'Instagram user'}</p><span className="text-[9px] text-muted">{timeLabel(c.last_message_at)}</span></div><p className="mt-1 truncate text-[10px] text-muted">{c.last_message||'New conversation'}</p></div></div></button>):<div className="p-5"><p className="text-xs text-muted">No conversations found.</p></div>}</div></div>
    <div className="flex min-h-[620px] flex-col">{active?<><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4"><div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-xs font-semibold text-teal">{(active.username||'@').slice(0,1).toUpperCase()}</span><div><p className="text-xs font-semibold">{active.username?`@${active.username}`:'Instagram user'}</p><p className="mt-1 text-[10px] text-muted">{active.human_takeover?'Human takeover':active.ai_enabled?'AI assistance on':'AI paused'}</p></div></div><div className="flex items-center gap-2"><Select value={active.lead_status} onChange={e=>updateStatus(e.target.value)} className="w-auto py-2 text-[10px]"><option>New</option><option>Interested</option><option>Qualified</option><option>Converted</option><option>Closed</option></Select><Button variant="secondary" className="px-3 py-2 text-[10px]" onClick={toggleAi}>{active.ai_enabled?'Pause AI':'Enable AI'}</Button></div></div>
      <div className="flex-1 space-y-3 overflow-y-auto bg-[#0e0e0e] p-5">{messages.length?messages.map(m=><div key={m.id} className={`flex ${m.direction==='outbound'?'justify-end':'justify-start'}`}><div className={`max-w-[82%] rounded-2xl px-4 py-3 ${m.direction==='outbound'?'rounded-br-md bg-teal text-ink':'rounded-bl-md border border-line bg-panel text-white'}`}><p className="whitespace-pre-wrap text-xs leading-5">{m.content}</p><div className={`mt-1.5 flex items-center justify-end gap-1 text-[9px] ${m.direction==='outbound'?'text-ink/60':'text-muted'}`}>{m.sent_by==='automation'?'Primz automation':m.sent_by==='human'?'Your team':'Instagram'} · {timeLabel(m.created_at)}</div></div></div>):<div className="flex h-full items-center justify-center"><div className="text-center"><MessageCircle size={22} className="mx-auto text-[#585858]"/><p className="mt-3 text-xs text-muted">No messages saved for this conversation yet.</p></div></div>}</div>
      <div className="border-t border-line p-4">{inWindow?<form onSubmit={send} className="flex items-end gap-2"><Textarea value={draft} onChange={e=>setDraft(e.target.value)} rows={2} className="min-h-[44px]" placeholder="Write a reply..."/><Button type="submit" loading={loading} disabled={!draft.trim()} className="h-[44px] px-3"><Send size={15}/></Button></form>:<Notice tone="warning">The standard 24-hour messaging window has closed. Primz blocks manual replies outside that window.</Notice>}<p className="mt-2 text-[9px] text-muted">Manual replies pause AI for this conversation. Messaging availability is governed by Meta’s rules.</p></div>
    </>:<Empty title="Select a conversation" description="Choose a conversation on the left to read messages and manage the handoff."/>}</div>
  </div></Card>;
}

function LeadsPage({leads,refresh,userId,showToast}:{leads:Lead[];refresh:()=>Promise<void>;userId:string;showToast:(s:string)=>void}){
  async function update(id:string,status:string){if(!supabase)return;const {error}=await supabase.from('leads').update({status}).eq('id',id).eq('user_id',userId);if(error)showToast(error.message);else{await refresh();showToast('Lead updated.');}}
  return <Card><CardHeading title="Captured leads" description="Leads are created when an Instagram DM is received." action={<Badge>{leads.length} total</Badge>}/>{leads.length?<div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left"><thead className="border-b border-line text-[10px] text-muted"><tr><th className="px-5 py-3 font-medium">Contact</th><th className="px-5 py-3 font-medium">Source</th><th className="px-5 py-3 font-medium">Captured</th><th className="px-5 py-3 font-medium">Status</th></tr></thead><tbody className="divide-y divide-line">{leads.map(lead=><tr key={lead.id}><td className="px-5 py-4"><p className="text-xs font-semibold">{lead.full_name|| (lead.instagram_username?`@${lead.instagram_username}`:'Instagram user')}</p><p className="mt-1 text-[10px] text-muted">{lead.email||lead.phone||'No contact details shared'}</p><Input defaultValue={lead.notes||''} placeholder="Add a note…" className="mt-2 max-w-[240px] py-2 text-[10px]" onBlur={async e=>{if(!supabase)return;const {error}=await supabase.from('leads').update({notes:e.target.value}).eq('id',lead.id).eq('user_id',userId);if(error)showToast(error.message);}}/></td><td className="px-5 py-4 text-xs text-muted">{lead.source.replaceAll('_',' ')}</td><td className="px-5 py-4 text-xs text-muted">{dateLabel(lead.created_at)}</td><td className="px-5 py-4"><Select value={lead.status} onChange={e=>update(lead.id,e.target.value)} className="w-36 py-2 text-[10px]"><option>New</option><option>Interested</option><option>Qualified</option><option>Converted</option><option>Closed</option></Select></td></tr>)}</tbody></table></div>:<Empty title="No leads captured yet" description="When someone sends your connected Instagram account a DM, Primz creates a lead record you can qualify and update."/>}</Card>;
}

function Analytics({data}:{data:WorkspaceData}){
  const [range,setRange]=useState('30');
  const cutoff=range==='all'?0:Date.now()-Number(range)*24*60*60*1000;
  const within=(value?:string|null)=>{if(range==='all')return true;if(!value)return false;const time=new Date(value).getTime();return Number.isFinite(time)&&time>=cutoff;};
  const conversations=data.conversations.filter(x=>within(x.last_message_at));
  const logs=data.logs.filter(x=>within(x.created_at));
  const leads=data.leads.filter(x=>within(x.created_at));
  const stats=[{label:'Incoming conversations',value:conversations.length},{label:'Successful automation runs',value:logs.filter(x=>x.status==='success').length},{label:'Comment automation events',value:logs.filter(x=>x.event_type.includes('comment')).length},{label:'Leads converted',value:leads.filter(x=>x.status==='Converted').length}];
  const max=Math.max(1,...stats.map(x=>x.value));
  return <div className="space-y-4"><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-base font-semibold">Performance overview</h2><p className="mt-1 text-xs text-muted">Filter the persisted records captured by your workspace.</p></div><Field label="Date range"><Select value={range} onChange={e=>setRange(e.target.value)} className="min-w-40"><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="all">All time</option></Select></Field></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{stats.map((s,i)=><Metric key={s.label} label={s.label} value={s.value} caption={range==='all'?'All-time records':`Last ${range} days`} icon={[MessagesSquare,Zap,Activity,Users][i] as typeof Activity}/>)}</div><Card><CardHeading title="Workspace activity" description="Counts are calculated from stored conversations, leads, and automation logs."/><div className="space-y-5 p-5">{stats.map(s=><div key={s.label}><div className="mb-2 flex items-center justify-between text-xs"><span className="text-muted">{s.label}</span><span className="font-semibold text-white">{s.value}</span></div><div className="h-2 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-teal" style={{width:`${s.value/max*100}%`}}/></div></div>)}</div></Card><Notice>Analytics are based on records captured after your integration is connected. Counts are not estimates of reach, impressions, or untracked conversions.</Notice></div>;
}

function InstagramPage({connected,account,refreshStatus,showToast}:{connected:boolean;account:{username:string;account_type?:string;token_expires_at?:string|null;token_state?:string}|null;refreshStatus:()=>Promise<void>;showToast:(s:string)=>void}){
  const [loading,setLoading]=useState(false);const [disconnecting,setDisconnecting]=useState(false);const location=useLocation();
  useEffect(()=>{const params=new URLSearchParams(location.search);if(params.get('connected')==='1'){showToast('Instagram account connected.');refreshStatus();window.history.replaceState({},'',location.pathname);}if(params.get('error')){showToast(params.get('error')||'Instagram connection failed.');window.history.replaceState({},'',location.pathname);}},[location.search]);
  async function connect(){setLoading(true);try{const result=await api<{url:string}>('/api/instagram/connect',{method:'POST'});window.location.assign(result.url);}catch(err){showToast(err instanceof Error?err.message:'Could not start Instagram connection.');setLoading(false);}}
  async function disconnect(){if(!window.confirm('Disconnect this Instagram account? Existing conversation records will remain.'))return;setDisconnecting(true);try{await api('/api/instagram/disconnect',{method:'POST',body:'{}'});await refreshStatus();showToast('Instagram disconnected.');}catch(err){showToast(err instanceof Error?err.message:'Could not disconnect Instagram.');}finally{setDisconnecting(false);}}
  return <div className="max-w-3xl space-y-4"><Card><CardHeading title="Instagram account" description="Connect through Meta's official Instagram Login authorization."/><div className="p-5"><div className="flex flex-col gap-4 sm:flex-row sm:items-center"><div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-white/[0.04] text-white"><Instagram size={25}/></div><div className="flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">{connected&&account?`@${account.username}`:'No Instagram account connected'}</h3><Badge tone={connected?'green':'neutral'}>{connected?'Connected':'Not connected'}</Badge></div><p className="mt-1 text-xs text-muted">{connected?`${account?.account_type||'Professional account'} · Token stored encrypted on the server${account?.token_state==='expired'?' · Reconnection required':account?.token_state==='refresh_required'?' · Token refresh needed':''}`:'Connect an eligible Business or Creator account to enable Instagram features.'}</p></div>{connected&&account?.token_state!=='expired'&&account?.token_state!=='refresh_required'?<Button variant="secondary" onClick={disconnect} loading={disconnecting}>Disconnect</Button>:<Button onClick={connect} loading={loading}><Instagram size={15}/> {connected?'Reconnect Instagram':'Continue with Instagram'}</Button>}</div></div></Card>
    <Card><CardHeading title="Before you connect" description="The customer flow is simple; the Primz integration needs central setup."/><div className="space-y-3 p-5"><div className="flex gap-3"><CheckCircle2 size={17} className="mt-0.5 shrink-0 text-teal"/><div><p className="text-xs font-semibold">Professional account</p><p className="mt-1 text-[11px] leading-5 text-muted">Instagram Business or Creator accounts are supported by Instagram Login. Personal accounts are not eligible.</p></div></div><div className="flex gap-3"><ShieldCheck size={17} className="mt-0.5 shrink-0 text-teal"/><div><p className="text-xs font-semibold">Meta app setup</p><p className="mt-1 text-[11px] leading-5 text-muted">Primz must configure its own Meta developer app, add the Instagram product, set the redirect URI and webhook, and obtain the access level required for the requested permissions.</p></div></div><div className="flex gap-3"><Zap size={17} className="mt-0.5 shrink-0 text-teal"/><div><p className="text-xs font-semibold">Permission access</p><p className="mt-1 text-[11px] leading-5 text-muted">DM and comment features remain unavailable until Meta grants the corresponding permissions and the webhook subscriptions are enabled.</p></div></div></div></Card>
    <Notice tone="warning">This connection does not bypass Meta App Review, Advanced Access, business verification, or account eligibility checks. Only connect accounts that you own or are authorized to manage.</Notice></div>;
}

function Billing({data,plans,refresh,showToast}:{data:WorkspaceData;plans:Plan[];refresh:()=>Promise<void>;showToast:(s:string)=>void}){
  const [planCode,setPlanCode]=useState('monthly');const [reference,setReference]=useState('');const [sending,setSending]=useState(false);const [adminRows,setAdminRows]=useState<Array<Record<string,unknown>>>([]);const [adminError,setAdminError]=useState('');const [loadingAdmin,setLoadingAdmin]=useState(false);
  async function submit(e:FormEvent){e.preventDefault();setSending(true);try{await api('/api/payments',{method:'POST',body:JSON.stringify({planCode,paymentReference:reference.trim()})});setReference('');await refresh();showToast('Payment reference submitted for review.');}catch(err){showToast(err instanceof Error?err.message:'Could not submit payment reference.');}finally{setSending(false);}}
  async function loadAdmin(){setLoadingAdmin(true);setAdminError('');try{const result=await api<{payments:Array<Record<string,unknown>>}>('/api/admin/payments');setAdminRows(result.payments);}catch(err){setAdminError(err instanceof Error?err.message:'Could not load admin payments.');}finally{setLoadingAdmin(false);}}
  async function decide(id:string,decision:'verified'|'rejected'){try{await api(`/api/admin/payments/${id}/verify`,{method:'POST',body:JSON.stringify({decision})});await loadAdmin();await refresh();showToast(`Payment ${decision}.`);}catch(err){showToast(err instanceof Error?err.message:'Could not update payment.');}}
  const selectedPlan=plans.find(p=>p.code===planCode);
  return <div className="grid gap-4 xl:grid-cols-[1fr_1fr]"><div className="space-y-4"><Card><CardHeading title="Current subscription" description="Your subscription status is updated after admin verification."/><div className="p-5"><div className="flex items-center justify-between"><div><p className="text-2xl font-semibold capitalize">{data.subscription?.plan_code?.replaceAll('_',' ')||'Free'}</p><p className="mt-1 text-xs text-muted">{data.subscription?.expires_at?`Expires ${dateLabel(data.subscription.expires_at)}`:'No active paid subscription'}</p></div><Badge tone={data.subscription?.status==='active'?'green':data.subscription?.status==='pending'?'yellow':'neutral'}>{data.subscription?.status||'inactive'}</Badge></div></div></Card>
    <Card><CardHeading title="Submit a payment reference" description="Manual payments only. Primz does not collect or process card details."/><form onSubmit={submit} className="space-y-4 p-5"><Field label="Plan"><Select value={planCode} onChange={e=>setPlanCode(e.target.value)}>{plans.map(p=><option key={p.code} value={p.code}>{p.name} · {p.amount_paise?money(p.amount_paise,p.currency):'Price not configured'}</option>)}</Select></Field><Field label="Payment reference"><Input required value={reference} onChange={e=>setReference(e.target.value)} placeholder="UPI transaction reference or receipt ID"/></Field>{selectedPlan&&selectedPlan.amount_paise===0&&<Notice tone="warning">No price is configured for this plan yet. Update `billing_plans.amount_paise` in Supabase before collecting payments.</Notice>}<Button type="submit" loading={sending}>Submit for verification</Button></form></Card>
    <Card><CardHeading title="Payment history" description="Your submitted payment references."/>{data.payments.length?<div className="divide-y divide-line">{data.payments.map(p=><div key={p.id} className="flex items-center justify-between gap-3 px-5 py-4"><div><p className="text-xs font-semibold">{p.plan_code.replaceAll('_',' ')} · {money(p.amount_paise)}</p><p className="mt-1 text-[10px] text-muted">{p.payment_reference} · {dateLabel(p.created_at)}</p></div><Badge tone={p.status==='verified'?'green':p.status==='rejected'?'red':'yellow'}>{p.status}</Badge></div>)}</div>:<Empty title="No payments submitted" description="Payment reference submissions will be shown here."/>}</Card></div>
    <div><Card><CardHeading title="Plans" description="Pricing is controlled centrally from the billing_plans table."/><div className="divide-y divide-line">{plans.map(p=><div key={p.code} className="flex items-center justify-between gap-4 px-5 py-4"><div><p className="text-sm font-semibold">{p.name}</p><p className="mt-1 text-[10px] text-muted">{p.duration_days} days</p></div><p className="text-sm font-semibold">{p.amount_paise?money(p.amount_paise,p.currency):'Not configured'}</p></div>)}</div></Card>
      <Card className="mt-4"><CardHeading title="Admin payment review" description="Visible only to email addresses configured in ADMIN_EMAILS." action={<Button variant="secondary" className="px-3 py-2 text-[10px]" onClick={loadAdmin} loading={loadingAdmin}><RefreshCw size={13}/> Load</Button>}/>{adminError&&<div className="p-5"><Notice tone="info">{adminError}</Notice></div>}{adminRows.length?adminRows.map(row=><div key={String(row.id)} className="border-t border-line p-4"><p className="text-xs font-semibold">{String(row.plan_code)} · {money(Number(row.amount_paise||0))}</p><p className="mt-1 break-all text-[10px] text-muted">User {String(row.user_id)} · {String(row.payment_reference)}</p><div className="mt-3 flex gap-2"><Button className="px-3 py-2 text-[10px]" onClick={()=>decide(String(row.id),'verified')}>Verify</Button><Button variant="danger" className="px-3 py-2 text-[10px]" onClick={()=>decide(String(row.id),'rejected')}>Reject</Button></div></div>):<div className="p-5"><p className="text-xs text-muted">Load pending payments if your account is an admin.</p></div>}</Card>
    </div></div>;
}

function SettingsPage({email,userId,showToast}:{email?:string;userId:string;showToast:(s:string)=>void}){
  const [name,setName]=useState('');const [saving,setSaving]=useState(false);
  useEffect(()=>{let alive=true;(async()=>{if(!supabase)return;const {data}=await supabase.from('profiles').select('display_name').eq('user_id',userId).maybeSingle();if(alive)setName(data?.display_name||'');})();return()=>{alive=false;}},[userId]);
  async function save(e:FormEvent){e.preventDefault();if(!supabase)return;setSaving(true);const {error}=await supabase.from('profiles').update({display_name:name.trim()}).eq('user_id',userId);setSaving(false);if(error)showToast(error.message);else showToast('Profile saved.');}
  async function logout(){await supabase?.auth.signOut();window.location.assign('/');}
  return <div className="max-w-2xl space-y-4"><Card><CardHeading title="Profile" description="Basic details for your Primz workspace."/><form onSubmit={save} className="space-y-4 p-5"><Field label="Display name"><Input value={name} onChange={e=>setName(e.target.value)} placeholder="Your name"/></Field><Field label="Email address"><Input value={email||''} disabled/></Field><Button type="submit" loading={saving}>Save changes</Button></form></Card><Card><CardHeading title="Account security" description="Your account uses Supabase Auth."/><div className="flex items-center justify-between gap-4 p-5"><div><p className="text-xs font-semibold">Sign out</p><p className="mt-1 text-[11px] text-muted">Sign out of the current Primz account on this browser.</p></div><Button variant="danger" onClick={logout}><LogOut size={14}/> Sign out</Button></div></Card><Notice>Never share your password, access token, or API secrets. Primz keeps platform credentials on the Worker, not in browser code.</Notice></div>;
}

export default function Workspace() {
  const { user, loading: authLoading } = useAuth();
  const location = useLocation(); const navigate = useNavigate(); const { toast, showToast } = useToast();
  const [data,setData]=useState<WorkspaceData>(emptyData); const [loading,setLoading]=useState(true); const [pageError,setPageError]=useState(''); const [mobileOpen,setMobileOpen]=useState(false);
  const [connected,setConnected]=useState(false); const [account,setAccount]=useState<{username:string;account_type?:string;token_expires_at?:string|null;token_state?:string}|null>(null); const [plans,setPlans]=useState<Plan[]>([]);
  const path=location.pathname==='/'?'/dashboard':(pageTitles[location.pathname]?location.pathname:'/dashboard');
  const page=pageTitles[path];

  async function refreshData(){
    if(!supabase||!user)return;
    setPageError('');
    const [a,k,c,l,logs,sub,pay] = await Promise.all([
      supabase.from('automations').select('*').order('created_at',{ascending:false}),
      supabase.from('business_knowledge').select('*').order('created_at',{ascending:false}),
      supabase.from('conversations').select('*').order('last_message_at',{ascending:false,nullsFirst:false}),
      supabase.from('leads').select('*').order('created_at',{ascending:false}),
      supabase.from('automation_logs').select('*').order('created_at',{ascending:false}).limit(100),
      supabase.from('subscriptions').select('*').maybeSingle(),
      supabase.from('payment_records').select('*').order('created_at',{ascending:false}).limit(50),
    ]);
    const failure=[a,k,c,l,logs,sub,pay].find(x=>x.error);
    if(failure?.error)setPageError(failure.error.message);
    setData({automations:(a.data||[]) as Automation[],knowledge:(k.data||[]) as KnowledgeItem[],conversations:(c.data||[]) as Conversation[],leads:(l.data||[]) as Lead[],logs:(logs.data||[]) as AutomationLog[],subscription:(sub.data||null) as WorkspaceData['subscription'],payments:(pay.data||[]) as WorkspaceData['payments']});
  }
  async function refreshStatus(){try{const r=await api<{connected:boolean;account:typeof account;token_state?:string}>('/api/instagram/status');setConnected(r.connected);setAccount(r.account);}catch(err){setConnected(false);setAccount(null);}}
  useEffect(()=>{if(authLoading)return;if(!user){navigate('/login',{replace:true});return;}setLoading(true);Promise.all([refreshData(),refreshStatus(),api<Plan[]>('/api/plans').then(setPlans).catch(()=>setPlans([]))]).finally(()=>setLoading(false));},[user?.id,authLoading]);

  if(authLoading||loading)return <div className="flex min-h-screen items-center justify-center bg-ink text-muted"><LoaderCircle size={22} className="animate-spin text-teal"/><span className="ml-3 text-xs">Loading your workspace…</span></div>;
  if(!user)return null;
  const connectNow=()=>navigate('/instagram');
  return <div className="min-h-screen bg-ink text-white">
    <Sidebar path={path} onNavigate={navigate} mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} email={user.email}/>
    <div className="min-h-screen lg:pl-[250px]"><header className="sticky top-0 z-20 flex h-[72px] items-center justify-between border-b border-line bg-ink/95 px-5 backdrop-blur-xl sm:px-8"><div className="flex items-center gap-3"><button onClick={()=>setMobileOpen(true)} className="rounded-lg p-2 text-muted hover:bg-white/[0.05] lg:hidden"><MoreHorizontal size={19}/></button><div><h1 className="text-sm font-semibold">{page.title}</h1><p className="mt-0.5 hidden text-[10px] text-muted sm:block">{page.description}</p></div></div><div className="flex items-center gap-3"><span className="hidden items-center gap-2 text-[10px] text-muted sm:inline-flex"><span className={`h-1.5 w-1.5 rounded-full ${connected?'bg-teal':'bg-[#696969]'}`}/>{connected?'Instagram connected':'Instagram not connected'}</span><button onClick={()=>navigate('/settings')} className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-white/[0.04] text-xs font-bold text-teal">{(user.email||'P').slice(0,1).toUpperCase()}</button></div></header>
      <main className="mx-auto max-w-[1500px] p-5 sm:p-8">{pageError&&<div className="mb-5"><Notice tone="warning">{pageError}</Notice></div>}
        {path==='/dashboard'&&<Overview data={data} connected={connected} onConnect={connectNow} onNavigate={navigate}/>}
        {path==='/automations'&&<AutomationList automations={data.automations} onRefresh={refreshData} userId={user.id} showToast={showToast}/>}
        {path==='/comments'&&<AutomationList automations={data.automations} commentMode onRefresh={refreshData} userId={user.id} showToast={showToast}/>}
        {path==='/chatbot'&&<Knowledge items={data.knowledge} refresh={refreshData} userId={user.id} showToast={showToast}/>}
        {path==='/knowledge'&&<Knowledge items={data.knowledge} refresh={refreshData} userId={user.id} showToast={showToast}/>}
        {path==='/inbox'&&<InboxPage conversations={data.conversations} userId={user.id} refresh={refreshData} showToast={showToast}/>}
        {path==='/leads'&&<LeadsPage leads={data.leads} refresh={refreshData} userId={user.id} showToast={showToast}/>}
        {path==='/analytics'&&<Analytics data={data}/>}
        {path==='/instagram'&&<InstagramPage connected={connected} account={account} refreshStatus={refreshStatus} showToast={showToast}/>}
        {path==='/billing'&&<Billing data={data} plans={plans} refresh={refreshData} showToast={showToast}/>}
        {path==='/settings'&&<SettingsPage email={user.email} userId={user.id} showToast={showToast}/>}
      </main>
    </div>
    {toast&&<div className="fixed bottom-5 right-5 z-[70] flex max-w-sm items-center gap-3 rounded-xl border border-line bg-[#191919] px-4 py-3 text-xs text-white shadow-soft"><CheckCircle2 size={16} className="shrink-0 text-teal"/>{toast}<button onClick={()=>showToast('')} className="ml-2 text-muted"><X size={13}/></button></div>}
  </div>;
}
