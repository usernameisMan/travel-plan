"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const PLUGINS = [remarkGfm];

const Markdown = ({ content }: { content: string }) => (
  <ReactMarkdown remarkPlugins={PLUGINS}>{content}</ReactMarkdown>
);

export default Markdown;
