/** «3 из 12» for the step strip, or undefined when no step is shown (loading, summary). */
export function lessonStepCounter(total: number, index: number | undefined): string | undefined {
  return index === undefined || index < 0 || index >= total ? undefined : `${index + 1} из ${total}`;
}

/** Kinds whose prompt shows deliberately wrong Romanian or only metalanguage: never read aloud. */
const silentKinds: ReadonlySet<string> = new Set(['edit', 'explain']);

/**
 * The speakable Romanian part of an exercise prompt, or undefined when there is none, when the
 * prompt contains a blank, mixes several Romanian fragments with Russian glosses (a voice would
 * read broken pieces), or belongs to an exercise kind that shows incorrect Romanian.
 */
export function speakablePrompt(prompt: string, kind?: string): string | undefined {
  if (kind && silentKinds.has(kind)) return undefined;
  if (/_{2,}|…|\.{3}/u.test(prompt)) return undefined;
  const chunks = prompt.split(/([\p{Script=Latin}\p{M}][^\p{Script=Cyrillic}\n]*)/gu).filter((_, index) => index % 2);
  if (chunks.length !== 1) return undefined;
  const text = chunks[0].replace(/[\s:;—–»”"-]+$/u, '').replace(/^[\s«"“]+/u, '').trim();
  if (/[«»—–]/u.test(text)) return undefined;
  return /\p{Letter}{2,}/u.test(text) ? text : undefined;
}
