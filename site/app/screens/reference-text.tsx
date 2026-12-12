import type { MouseEvent } from 'react';
import type { Navigate } from '../components/CourseApp';
import { RomanianText } from '../ds/RomanianText.tsx';
import { pageHref } from '../shell/routing.ts';

const romanianRun = /(?<![\p{L}\p{N}])([\p{Script=Latin}\p{M}]+(?:[ ,:/’'‐‑-]+[\p{Script=Latin}\p{M}]+)*)(?![\p{L}\p{N}])/u;

export function MixedText({ text }: { text: string }) {
  return text.split(romanianRun).map((part, index) => index % 2
    ? <RomanianText key={index}>{part}</RomanianText>
    : part);
}

export function referenceLink(navigate: Navigate, page: string, id?: string) {
  return {
    href: pageHref(page, id),
    onClick(event: MouseEvent<HTMLAnchorElement>) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
          event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(page, id);
    },
  };
}
