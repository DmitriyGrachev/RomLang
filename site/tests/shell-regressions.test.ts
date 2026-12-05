import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { shouldExitLesson } from '../app/shell/routing.ts';
import { chatGPTSignInPath } from '../lib/auth-paths.ts';
import { countSavedDictionaryWords } from '../lib/course/cards.ts';
import { reviewableExercises } from '../lib/course/clinic.ts';
import { emptySnapshot } from '../lib/course/record-engine.ts';
import { dueReviewSummary, reviewSources } from '../lib/course/round.ts';
import type { Snapshot } from '../lib/course/types.ts';

const shellCss = readFileSync(new URL('../app/shell.css', import.meta.url), 'utf8');

test('the dock and the mobile bottom bar reserve their space and safe area in the content and the viewport', () => {
  assert.match(shellCss, /--rl-shell-dock-bottom:\s*calc\(\d+px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(shellCss, /--rl-shell-mobile-bottom:\s*calc\(64px \+ env\(safe-area-inset-bottom\)\)/);
  // Wide screens: the floating dock; under 720px: the full-width bar.
  assert.match(shellCss, /:root:has\(\.rl-app-shell\[data-lesson="false"\]\)\s*\{[^}]*scroll-padding-bottom:\s*var\(--rl-shell-dock-bottom\)/);
  assert.match(shellCss, /@media \(width < 720px\)\s*\{\s*:root:has\(\.rl-app-shell\[data-lesson="false"\]\)\s*\{[^}]*scroll-padding-bottom:\s*var\(--rl-shell-mobile-bottom\)/);
  assert.match(shellCss, /\.rl-app-shell\[data-lesson="false"\]\s*\{[^}]*--rl-shell-bottom:\s*var\(--rl-shell-dock-bottom\)/);
  assert.match(shellCss, /@media \(width < 720px\)\s*\{\s*\.rl-app-shell\[data-lesson="false"\]\s*\{[^}]*--rl-shell-bottom:\s*var\(--rl-shell-mobile-bottom\)/);
  assert.match(shellCss, /\.rl-shell-content\s*\{[^}]*padding-bottom:\s*var\(--rl-shell-bottom\)/);
  assert.match(shellCss, /\.rl-app-shell \.rl-shell-nav\s*\{[^}]*inset:\s*auto 0 0;/);
});

test('the legacy exercise bar stays flush with the bottom and pads itself by the dock height', () => {
  assert.match(shellCss, /@media \(width > 760px\)\s*\{\s*\.rl-app-shell\[data-lesson="false"\] \.practice-action-bar\s*\{[^}]*bottom:\s*0;[^}]*padding-bottom:\s*var\(--rl-shell-bottom\)/);
  const tokens = readFileSync(new URL('../app/ds/tokens.css', import.meta.url), 'utf8');
  assert.match(tokens, /prefers-reduced-transparency: reduce\) \{[^@]*\.rl-app-shell \.rl-shell-nav\.rl-ds/);
});

test('the shell renders the sky once, behind the content, and keeps old screens on a solid surface', () => {
  const shell = readFileSync(new URL('../app/shell/AppShell.tsx', import.meta.url), 'utf8');
  assert.equal(shell.match(/<SkyBackdrop \/>/g)?.length, 1);
  assert.match(shell, /rl-legacy-surface/);
  assert.match(shellCss, /\.rl-legacy-surface\s*\{[^}]*background:\s*#FFFFFF/);
  const tokens = readFileSync(new URL('../app/ds/tokens.css', import.meta.url), 'utf8');
  assert.match(tokens, /\.rl-ds-sky\s*\{[^}]*pointer-events:\s*none/);
  assert.match(shell, /aria-label="Основные разделы"/);
  assert.match(shell, /aria-current=\{active === destination \? 'page' : undefined\}/);
});

test('the redesigned screens use the design-system background on the body', () => {
  const rule = shellCss.match(/body:has\(([^)]*)\)\s*\{[^}]*background:\s*var\(--rl-ds-bg\)/);
  assert.ok(rule, 'body background rule');
  const screens = rule[1].split(',').map(item => item.trim());
  for (const screen of ['today', 'path', 'review', 'dictionary', 'progress', 'reference']) {
    assert.ok(screens.includes(`.rl-${screen}`), screen);
  }
});

test('Escape exits only outside editable controls and dialogs, without IME or a handled event', () => {
  const escape = { key: 'Escape', defaultPrevented: false, isComposing: false, repeat: false };
  assert.equal(shouldExitLesson(escape, undefined, false), true);
  for (const key of ['defaultPrevented', 'isComposing', 'repeat'] as const) {
    assert.equal(shouldExitLesson({ ...escape, [key]: true }, undefined, false), false, key);
  }
  assert.equal(shouldExitLesson({ ...escape, key: 'Enter' }, undefined, false), false);
  assert.equal(shouldExitLesson(escape, undefined, true), false);
  for (const tag of ['input', 'textarea', 'select', 'button']) {
    const target = { isContentEditable: false, matches: (selector: string) => selector.split(', ').includes(tag) };
    assert.equal(shouldExitLesson(escape, target, false), tag === 'button', tag);
  }
  assert.equal(shouldExitLesson(escape, { isContentEditable: true, matches: () => false }, false), false);
});

test('sign-in preserves the chapter URL and sync parameter', () => {
  const chapter = '/?page=learn&id=G.A0.01%7Estudy&sync=v1';
  const signIn = new URL(chatGPTSignInPath(chapter), 'https://app.local');
  assert.equal(signIn.pathname, '/signin-with-chatgpt');
  assert.equal(signIn.searchParams.get('return_to'), chapter);
});

test('the dictionary count excludes a starred custom card before and after deletion', () => {
  const snapshot = emptySnapshot();
  const dictionary = new Map([['course-word', {}]]);
  const custom = { id: 'custom.one', ro: 'tren', ru: 'поезд', example: '', deleted: false };
  snapshot.customCards[custom.id] = custom;
  snapshot.savedWords = [custom.id];
  assert.equal(countSavedDictionaryWords(snapshot.savedWords, dictionary), 0);
  snapshot.customCards[custom.id] = { ...custom, deleted: true };
  assert.equal(countSavedDictionaryWords(snapshot.savedWords, dictionary), 0);
  snapshot.savedWords.push('course-word');
  assert.equal(countSavedDictionaryWords(snapshot.savedWords, dictionary), 1);
});

test('the badge matches Review and wakes at the next eligible deadline', () => {
  const items = ['past', 'future', 'bank', 'invalid'].map(id => ({ id, tag: 'grammar' }));
  const catalog = new Map(items.map(item => [item.id, item]));
  const bankIds = new Set(['bank']);
  const snapshot = emptySnapshot();
  const start = Date.parse('2026-11-30T09:00:00Z');
  const future = start + 1_000;
  const assertSummary = (now: number, count: number, nextDue: number) => {
    const eligible = reviewableExercises(snapshot, items, bankIds);
    const summary = dueReviewSummary(snapshot.reviews, snapshot.attempts, catalog, bankIds, now);
    assert.equal(summary.count, reviewSources(snapshot, eligible, new Date(now)).due.length);
    assert.deepEqual(summary, { count, nextDue });
  };
  assertSummary(start, 0, Infinity);
  for (const [id, due] of Object.entries({
    past: new Date(start - 1).toISOString(),
    future: new Date(future).toISOString(),
    bank: new Date(start + 500).toISOString(),
    unknown: new Date(start + 100).toISOString(),
    invalid: 'invalid date',
  })) snapshot.reviews[id] = { due, streak: 0 };
  assertSummary(start, 1, future);
  assertSummary(future, 2, Infinity);
  snapshot.attempts.bank = [{ correct: false, tag: 'grammar' } as Snapshot['attempts'][string][number]];
  assertSummary(start, 1, start + 500);
  assertSummary(future, 3, Infinity);
});

test('return_to never resolves off-origin after URL normalisation', async () => {
  const {prepareLocalRequest} = await import('../local/worker.mjs');
  for (const attack of ['/.//evil.example/x', '/a/..//evil.example', '/%2e//evil.example', '//evil.example', '/\evil.example']) {
    const link = new URL(chatGPTSignInPath(attack), 'https://app.local');
    assert.equal(new URL(link.searchParams.get('return_to')!, 'https://app.local').origin, 'https://app.local', attack);
    const response = prepareLocalRequest(new Request(`http://localhost:5173/signin-with-chatgpt?return_to=${encodeURIComponent(attack)}`)) as Response;
    assert.equal(new URL(response.headers.get('Location')!, 'http://localhost:5173').origin, 'http://localhost:5173', attack);
  }
});
