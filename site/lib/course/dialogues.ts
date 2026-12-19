import type { Snapshot } from './types.ts';

export type Dialogue = {
  id: string;
  chapterId: string;
  title: string;
  scene: string;
  you: string;
  partner: { name: string; role: string };
  checks: { ru: string; ok: boolean }[];
  lines: { who: string; ro: string; ru: string; cue?: string }[];
};

export type TalkStep = 1 | 2 | 3 | 4;

export async function loadDialogues(): Promise<Dialogue[]> {
  const {loadDialogueCatalog} = await import('./content-client.ts');
  return loadDialogueCatalog();
}

export function dialogueStep(snapshot: Snapshot, dialogueId: string): number {
  return snapshot.dialogues?.[dialogueId]?.step ?? 0;
}

export function dialogueCompleted(snapshot: Snapshot, chapterId: string): boolean {
  return Object.values(snapshot.dialogues ?? {}).some(item =>
    item.chapterId === chapterId && ((item.step === 4 && item.ok === true)
      || (typeof item.completedAt === "string" && Number.isFinite(Date.parse(item.completedAt)))));
}

export function resumeStep(snapshot: Snapshot, id: string): TalkStep {
  const last = snapshot.dialogues?.[id];
  if (!last) return 1;
  if (!last.ok) return last.step;
  return last.step === 4 ? 1 : (last.step + 1) as TalkStep;
}

export function chooseDialogue(snapshot: Snapshot, list: Dialogue[], id?: string): Dialogue | undefined {
  const options = id ? list.filter(d => d.id === id || d.chapterId === id) : list;
  const pending = options.filter(d => {
    const saved = snapshot.dialogues?.[d.id];
    return !saved?.ok || saved.step < 4;
  });
  const recent = pending.filter(d => dialogueStep(snapshot, d.id))
    .sort((a, b) => Date.parse(snapshot.dialogues![b.id].at) - Date.parse(snapshot.dialogues![a.id].at));
  return recent[0] ?? pending.find(d => !dialogueCompleted(snapshot, d.chapterId))
    ?? pending[0] ?? options[0];
}

// First repeat every line, then answer only for your own character.
export function dialogueTurns(d: Dialogue, step: TalkStep) {
  const turns: number[] = [];
  d.lines.forEach((line, i) => {
    if (step === 2 || line.who === d.you) turns.push(i);
  });
  return turns;
}

export function missingLine(d: Dialogue) {
  const at = d.lines.findIndex((line, i) =>
    i > 0 && i < d.lines.length - 1 && line.who === d.you);
  if (at < 0) return;
  const answer = d.lines[at].ro;
  const others = [...new Set(d.lines.filter(l => l.who === d.you && l.ro !== answer).map(l => l.ro))];
  if (!others.length) return;
  const choices = others.slice(0, 2);
  choices.splice(d.id.charCodeAt(d.id.length - 1) % (choices.length + 1), 0, answer);
  return { at, answer, choices };
}

export function talkPrompt(d: Dialogue, topicLevel = 'A1') {
  const level = d.chapterId.startsWith('T.') ? topicLevel : d.chapterId.split('.')[1];
  return `Давай потренируем разговор на румынском. Мой уровень: ${level}.
Ты — ${d.partner.role} (${d.partner.name}). Я — ${d.you}.
Ситуация (с моей точки зрения): ${d.scene}

Правила:
1. Говори только по-румынски, медленно, одной короткой фразой за раз. Начинай ты и жди моего ответа.
2. Старайся использовать эти фразы: ${d.lines.map(l => l.ro).join(' ')}
3. Если я скажу «Nu înțeleg» или «Mai rar, vă rog», повтори проще и медленнее.
4. Во время разговора меня не поправляй.
5. После 6–8 реплик скажи «Gata!» и назови по-русски до трёх моих ошибок, верный вариант для каждой и одну фразу, которую мне стоит повторить вслух.`;
}
