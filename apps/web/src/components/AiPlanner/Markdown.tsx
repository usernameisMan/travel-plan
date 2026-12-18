"use client";

import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

const PLUGINS = [remarkGfm];

/*
 * AI replies written on the journal's paper (DESIGN.md): ink text, ZCOOL only for the two top heading
 * levels, dashed ink rules instead of grey lines, deep mint links. `node` is dropped so it never
 * reaches the DOM as an attribute.
 */
const COMPONENTS: Components = {
  h1: ({ node, ...props }) => <h3 className="mt-3 mb-1.5 font-display text-[17px] leading-snug tracking-[0.02em] text-ink" {...props} />,
  h2: ({ node, ...props }) => <h4 className="mt-3 mb-1.5 font-display text-[16px] leading-snug tracking-[0.02em] text-ink" {...props} />,
  h3: ({ node, ...props }) => <h5 className="mt-2.5 mb-1 text-sm font-semibold leading-snug text-ink" {...props} />,
  h4: ({ node, ...props }) => <h6 className="mt-2 mb-1 text-sm font-semibold leading-snug text-ink" {...props} />,
  h5: ({ node, ...props }) => <h6 className="mt-2 mb-1 text-sm font-semibold leading-snug text-ink-soft" {...props} />,
  h6: ({ node, ...props }) => <h6 className="mt-2 mb-1 text-sm font-semibold leading-snug text-ink-soft" {...props} />,
  p: ({ node, ...props }) => <p className="my-1.5 leading-relaxed" {...props} />,
  ul: ({ node, ...props }) => <ul className="my-1.5 list-disc pl-5 space-y-0.5 marker:text-peach-deep" {...props} />,
  ol: ({ node, ...props }) => <ol className="my-1.5 list-decimal pl-5 space-y-0.5 marker:text-ink-muted" {...props} />,
  li: ({ node, ...props }) => <li className="pl-0.5 leading-relaxed [&>ol]:my-0.5 [&>p]:my-0.5 [&>ul]:my-0.5" {...props} />,
  strong: ({ node, ...props }) => <strong className="font-semibold text-ink" {...props} />,
  a: ({ node, ...props }) => (
    <a
      className="font-medium text-mint-deep underline decoration-mint-deep/40 underline-offset-2 hover:decoration-mint-deep break-words"
      {...props}
    />
  ),
  blockquote: ({ node, ...props }) => (
    <blockquote
      className="my-2 rounded-control border-[1.5px] border-dashed border-ink/25 bg-paper px-3 py-1.5 text-ink-soft"
      {...props}
    />
  ),
  hr: ({ node, ...props }) => <hr className="my-3 border-t-[1.5px] border-dashed border-ink/20" {...props} />,
  pre: ({ node, ...props }) => (
    <pre
      className="my-2 overflow-x-auto rounded-control border-[1.5px] border-dashed border-ink/25 bg-paper px-3 py-2 font-mono text-xs leading-relaxed text-ink [&>code]:border-0 [&>code]:bg-transparent [&>code]:p-0 [&>code]:text-[1em]"
      {...props}
    />
  ),
  // Fenced blocks arrive with a language-* class; keep it next to ours
  code: ({ node, className, ...props }) => (
    <code
      className={cn("rounded-cover border border-ink/15 bg-paper px-1 py-px font-mono text-[0.85em] text-ink", className)}
      {...props}
    />
  ),
  table: ({ node, ...props }) => (
    <div className="my-2 overflow-x-auto rounded-control border-[1.5px] border-ink/20 bg-paper">
      <table className="w-full border-collapse text-xs tabular-nums" {...props} />
    </div>
  ),
  th: ({ node, ...props }) => (
    <th className="border-b-[1.5px] border-ink/20 bg-butter/20 px-2.5 py-1.5 text-left font-semibold text-ink" {...props} />
  ),
  td: ({ node, ...props }) => (
    <td className="border-t border-dashed border-ink/15 px-2.5 py-1.5 align-top text-ink-soft" {...props} />
  ),
};

const Markdown = ({ content }: { content: string }) => (
  <ReactMarkdown remarkPlugins={PLUGINS} components={COMPONENTS}>
    {content}
  </ReactMarkdown>
);

export default Markdown;
