export type Automation = {
  id: string; name: string; description?: string | null; trigger_type: string; trigger_config: Record<string, unknown>;
  action_type: string; action_config: Record<string, unknown>; enabled: boolean; executions_count: number;
  last_executed_at?: string | null; created_at: string;
};
export type KnowledgeItem = { id: string; entry_type: string; title: string; content: string; created_at: string };
export type Conversation = {
  id: string; external_id: string; username?: string | null; display_name?: string | null; last_message?: string | null;
  last_message_at?: string | null; last_inbound_at?: string | null; unread_count: number; lead_status: string;
  ai_enabled: boolean; human_takeover: boolean; notes?: string | null;
};
export type Message = { id: string; direction: 'inbound'|'outbound'|'system'; content: string; sent_by: string; created_at: string };
export type Lead = { id: string; instagram_username?: string | null; full_name?: string | null; email?: string | null; phone?: string | null; status: string; notes?: string | null; source: string; created_at: string };
export type AutomationLog = { id: string; event_type: string; status: string; detail?: string | null; created_at: string };
export type Plan = { code: string; name: string; duration_days: number; amount_paise: number; currency: string; sort_order: number };
