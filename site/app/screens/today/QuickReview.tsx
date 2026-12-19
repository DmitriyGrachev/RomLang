import { useEffect, useRef, useState } from 'react';
import { loadDictionary, loadPhrases, type ContentIndex } from '../../../lib/course/content-client.ts';
import { loadVocabulary } from '../../../lib/course/view-data/today-content.ts';
import type { TodayData } from '../../../lib/course/view-data/today.ts';
import type { Snapshot } from '../../../lib/course/types.ts';
import { SayButton } from '../../ds/SayButton.tsx';

type Card = { ro: string; ru: string };
export type QuickSource = {
  plan: TodayData['speaking'];
  index: ContentIndex;
  snapshot: Snapshot;
};

async function cardsFor({ plan, index, snapshot }: QuickSource) {
  const ids = [...new Set([...plan.wordIds, ...snapshot.savedWords])].slice(0, 6);
  const cards = new Map<string, Card>();
  for (const id of ids) {
    const custom = snapshot.customCards[id];
    if (custom && !custom.deleted) cards.set(id, custom);
  }
  const levels = new Set(ids.map(id => index.fragmentOwners.words[id]).filter(Boolean));
  await Promise.allSettled([...levels].map(async level => {
    const shard = await (level === 'A0' ? loadPhrases() : loadDictionary(level));
    for (const entry of shard.words) {
      if (ids.includes(entry.id)) cards.set(entry.id, { ro: 'ro' in entry ? entry.ro : entry.word, ru: entry.ru });
    }
  }));
  const vocabulary = cards.size < 6 && plan.vocabularyId ? await loadVocabulary([plan.vocabularyId]) : [];
  const all = [...ids.flatMap(id => cards.get(id) ?? []), ...plan.examples, ...vocabulary];
  const seen = new Set<string>();
  return all.filter(({ ro, ru }) => {
    const key = ro.trim().toLowerCase();
    if (!key || !ru.trim() || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 6);
}

export function QuickReview({ source, close }: { source: QuickSource; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [cards, setCards] = useState<Card[]>();
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    let active = true;
    void cardsFor(source).catch(() => source.plan.examples.slice(0, 6)).then(list => {
      if (active) setCards(list);
    });
    return () => { active = false; };
  }, [source]);
  const card = cards?.[index];
  return <dialog ref={dialog} onClose={close} className="rl-day-modal" aria-labelledby="rl-quick-title">
    <h2 id="rl-quick-title">Повтори вслух</h2>
    <div aria-live="polite">
      {!cards ? <p>Подбираем слова…</p> : card ? <>
        <p>{index + 1} из {cards.length} · Скажи по-румынски</p>
        <p><strong>{card.ru}</strong></p>
        {shown && <p className="rl-day-phrase"><SayButton text={card.ro} label={'Послушать «' + card.ro + '»'} />
          <span lang="ro">{card.ro}</span></p>}
      </> : <p>Слова пока недоступны. Попробуй ещё раз позже.</p>}
    </div>
    {card && <button className="rl-day-primary" onClick={() => {
      if (!shown) setShown(true);
      else if (index + 1 === cards?.length) dialog.current?.close();
      else { setShown(false); setIndex(index + 1); }
    }}>{!shown ? 'Сравнить с образцом' : index + 1 === cards?.length ? 'Готово' : 'Дальше'}</button>}
    <button className="rl-day-link" onClick={() => dialog.current?.close()}>Закрыть</button>
  </dialog>;
}
