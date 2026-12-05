import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

export function Markdown({ content, className }: { content: string; className?: string }) {
  return (
    <div className={cn("prose-edumind break-words", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer noopener" />,
          input: ({ node: _node, ...props }) => (
            <input {...props} disabled className="mr-1.5 align-middle accent-brand-600" />
          ),
        }}
      >
        {content || "_No content yet._"}
      </ReactMarkdown>
    </div>
  );
}
