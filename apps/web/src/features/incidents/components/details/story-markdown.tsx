import type { ReactNode } from "react";

function renderInlineMarkdown(text: string): ReactNode[] {
  // Matches [label](https://...), **bold**, or *italic*
  const tokenRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null = tokenRegex.exec(text);
  let key = 0;

  while (match !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    if (match[1] && match[2]) {
      nodes.push(
        <a
          key={key++}
          href={match[2]}
          target="_blank"
          rel="noopener noreferrer">
          {match[1]}
        </a>
      );
    } else if (match[3]) {
      nodes.push(<strong key={key++}>{match[3]}</strong>);
    } else if (match[4]) {
      nodes.push(<em key={key++}>{match[4]}</em>);
    }
    lastIndex = match.index + match[0].length;
    match = tokenRegex.exec(text);
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

/**
 * Renders editorial Markdown generated for news-backed incidents using the site's
 * `.incident-prose` typography. Supports paragraphs, `##`/`###` subheadings, `>` blockquotes,
 * `-`/`*` lists, bold/italic, and `https?://` inline links without raw HTML injection.
 */
export function StoryMarkdown({ markdown }: { markdown: string }) {
  const blocks = markdown
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);

  return (
    <section className="incident-prose sm:text-lg">
      {blocks.map((block, index) => {
        if (block.startsWith("## ")) {
          return (
            <h2
              key={index}
              className="mt-10 mb-3 font-serif text-2xl leading-snug tracking-tight text-foreground sm:text-3xl">
              {renderInlineMarkdown(block.slice(3).trim())}
            </h2>
          );
        }

        if (block.startsWith("### ")) {
          return (
            <h3
              key={index}
              className="mt-8 mb-2 font-serif text-xl leading-snug tracking-tight text-foreground sm:text-2xl">
              {renderInlineMarkdown(block.slice(4).trim())}
            </h3>
          );
        }

        if (block.startsWith("> ")) {
          const quoteText = block
            .split("\n")
            .map((line) => line.replace(/^>\s?/, ""))
            .join(" ");
          return (
            <blockquote
              key={index}
              className="my-6 border-l-2 border-foreground/30 pl-5 font-serif text-base leading-relaxed text-foreground/85 italic sm:text-lg">
              {renderInlineMarkdown(quoteText)}
            </blockquote>
          );
        }

        const lines = block.split("\n");
        if (lines.every((line) => /^[-*]\s+/.test(line.trim()))) {
          return (
            <ul
              key={index}
              className="my-5 list-disc space-y-2 pl-6">
              {lines.map((line, i) => (
                <li key={i}>{renderInlineMarkdown(line.trim().replace(/^[-*]\s+/, ""))}</li>
              ))}
            </ul>
          );
        }

        return <p key={index}>{renderInlineMarkdown(block.replace(/\n/g, " "))}</p>;
      })}
    </section>
  );
}
