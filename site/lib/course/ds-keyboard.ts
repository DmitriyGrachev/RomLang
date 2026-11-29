type ShortcutEvent = Pick<
  KeyboardEvent,
  "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "isComposing" | "keyCode" | "repeat" | "defaultPrevented"
>;

export function isLessonShortcut(event: ShortcutEvent): boolean {
  return !event.defaultPrevented && !event.altKey && !event.ctrlKey && !event.metaKey &&
    !event.shiftKey && !event.isComposing && event.keyCode !== 229 && !event.repeat;
}

export function choiceShortcut(event: ShortcutEvent, optionCount: number): number | null {
  if (!isLessonShortcut(event) || !/^[1-4]$/.test(event.key)) return null;
  const index = Number(event.key) - 1;
  return index < optionCount ? index : null;
}

export function insertAtSelection(
  value: string,
  character: string,
  start: number | null,
  end: number | null,
): { value: string; caret: number } {
  const from = start ?? value.length;
  const to = end ?? from;
  return {
    value: value.slice(0, from) + character + value.slice(to),
    caret: from + character.length,
  };
}
