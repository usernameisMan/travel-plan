"use client";

import { lazy, memo, Suspense } from "react";

const PlainText = ({ content }: { content: string }) => (
  <p className="whitespace-pre-wrap break-words">{content}</p>
);

// The parser loads when the chat panel first opens. If the chunk cannot be fetched the reply
// stays readable as plain text, so a failed download never takes down an unsaved itinerary.
const Markdown = lazy(() => import("./Markdown").catch(() => ({ default: PlainText })));

/** Memoized: finished replies are not parsed again while typing or while a new reply streams in. */
export const LazyMarkdown = memo(function LazyMarkdown({ content }: { content: string }) {
  return (
    <Suspense fallback={<PlainText content={content} />}>
      <Markdown content={content} />
    </Suspense>
  );
});
