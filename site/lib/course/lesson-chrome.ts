import type {SegmentState} from '../../app/ds/ProgressSegments.tsx';

/** «3 из 12» for the step strip, or undefined when no step is current (loading, summary). */
export function lessonStepCounter(steps: readonly SegmentState[]): string | undefined {
  const current = steps.indexOf('current');
  return current < 0 ? undefined : `${current + 1} из ${steps.length}`;
}

/**
 * The speakable Romanian part of an exercise prompt, or undefined when there is none
 * or the prompt contains a blank (reading a gap aloud would be noise, not help).
 */
export function speakablePrompt(prompt: string): string | undefined {
  if (/_{2,}|…|\.{3}/u.test(prompt)) return undefined;
  const chunks = prompt.split(/([\p{Script=Latin}\p{M}][^\p{Script=Cyrillic}\n]*)/gu).filter((_, index) => index % 2);
  const text = chunks.join(' ').replace(/[\s:;—–»”"-]+$/u, '').replace(/^[\s«"“]+/u, '').trim();
  return /\p{Letter}{2,}/u.test(text) ? text : undefined;
}
