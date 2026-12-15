import type { Env } from '../types';

export interface KnowledgeItem { entry_type: string; title: string; content: string }

export async function generateBusinessReply(env: Env, knowledge: KnowledgeItem[], history: Array<{ direction: string; content: string }>, incoming: string): Promise<string> {
  if (!env.GROQ_API_KEY) throw new Error('GROQ_API_KEY is not configured.');
  const model = env.GROQ_MODEL || 'llama-3.3-70b-versatile';
  const knowledgeText = knowledge.map((item) => `[${item.entry_type}] ${item.title}: ${item.content}`).join('\n').slice(0, 12_000);
  const system = [
    'You are the Instagram customer support assistant for this business.',
    'Use only the business knowledge provided below. Never invent products, prices, availability, policies, discounts, delivery promises, or contact details.',
    'If the knowledge does not answer the question, say you do not have that information and offer to ask a human team member.',
    'Follow tone_of_voice entries for style. Apply sales_pitch and qualification entries only when relevant and without pressure. Use fallback entries for unanswered questions when provided.',
    'Be concise, natural, helpful, and suitable for an Instagram DM. Keep the reply under 700 characters.',
    'Do not claim that an order, booking, payment, or action has been completed unless the provided context confirms it.',
    `BUSINESS KNOWLEDGE:\n${knowledgeText || '(No business knowledge configured yet. Ask the customer what they need and direct them to a human for business-specific information.)'}`,
  ].join('\n\n');
  const messages = [
    { role: 'system', content: system },
    ...history.slice(-8).map((item) => ({ role: item.direction === 'inbound' ? 'user' : 'assistant', content: item.content })),
    { role: 'user', content: incoming },
  ];
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.GROQ_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model, messages, temperature: 0.35, max_tokens: 220 }),
  });
  const data = await response.json() as { choices?: Array<{ message?: { content?: string } }>; error?: { message?: string } };
  if (!response.ok) throw new Error(data.error?.message || 'The AI provider request failed.');
  const answer = data.choices?.[0]?.message?.content?.trim();
  if (!answer) throw new Error('The AI provider returned an empty response.');
  return answer.slice(0, 1_000);
}
