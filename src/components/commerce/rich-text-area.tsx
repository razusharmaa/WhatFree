"use client";

// Formatting toolbar over a plain textarea. Deliberately NOT a contenteditable
// rich-text editor: what gets stored has to be WhatsApp markup, because the same
// string is sent into chats where WhatsApp renders *bold* / _italic_ / ~strike~
// itself. The toolbar just wraps the selection in those markers, and the Preview
// tab shows exactly how the public page will render it.
import * as React from "react";
import { Textarea } from "@/components/ui/textarea";
import { Bold, Italic, Strikethrough, List, ListOrdered, Code, Eye, Pencil } from "lucide-react";
import { waToHtml } from "@/lib/whatsapp-format";

type Marker = "*" | "_" | "~" | "```";

export function RichTextArea({
  value,
  onChange,
  rows = 6,
  maxLength,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  maxLength?: number;
  placeholder?: string;
}) {
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = React.useState(false);

  /** Re-apply a selection after React has re-rendered with the new value. */
  const restore = (start: number, end: number) => {
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(start, end);
    });
  };

  /** Wrap (or unwrap) the current selection in a WhatsApp marker. */
  const wrap = (marker: Marker) => {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const selected = value.slice(s, e);
    const len = marker.length;

    // Already wrapped? Toggle it off.
    const before = value.slice(Math.max(0, s - len), s);
    const after = value.slice(e, e + len);
    if (selected && before === marker && after === marker) {
      const next = value.slice(0, s - len) + selected + value.slice(e + len);
      onChange(next);
      restore(s - len, e - len);
      return;
    }
    if (selected.startsWith(marker) && selected.endsWith(marker) && selected.length > len * 2) {
      const inner = selected.slice(len, -len);
      onChange(value.slice(0, s) + inner + value.slice(e));
      restore(s, s + inner.length);
      return;
    }

    const body =
      selected ||
      (marker === "```"
        ? "code"
        : marker === "*"
          ? "bold text"
          : marker === "_"
            ? "italic text"
            : "strikethrough");
    onChange(`${value.slice(0, s)}${marker}${body}${marker}${value.slice(e)}`);
    restore(s + len, s + len + body.length);
  };

  /** Toggle a line prefix (bullets / numbers) across every selected line. */
  const prefixLines = (kind: "ul" | "ol") => {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const lineStart = value.lastIndexOf("\n", s - 1) + 1;
    const lineEndIdx = value.indexOf("\n", e);
    const lineEnd = lineEndIdx === -1 ? value.length : lineEndIdx;
    const block = value.slice(lineStart, lineEnd);
    const lines = block.split("\n");

    const marked =
      kind === "ul"
        ? lines.every((l) => /^\s*-\s+/.test(l) || !l.trim())
        : lines.every((l) => /^\s*\d+[.)]\s+/.test(l) || !l.trim());

    const next = lines
      .map((l, i) => {
        if (!l.trim()) return l;
        const bare = l.replace(/^\s*(?:[-•]\s+|\d+[.)]\s+)/, "");
        if (marked) return bare;
        return kind === "ul" ? `- ${bare}` : `${i + 1}. ${bare}`;
      })
      .join("\n");

    onChange(value.slice(0, lineStart) + next + value.slice(lineEnd));
    restore(lineStart, lineStart + next.length);
  };

  const onKeyDown = (ev: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(ev.ctrlKey || ev.metaKey)) return;
    const k = ev.key.toLowerCase();
    if (k === "b") {
      ev.preventDefault();
      wrap("*");
    } else if (k === "i") {
      ev.preventDefault();
      wrap("_");
    }
  };

  const html = React.useMemo(() => waToHtml(value), [value]);

  return (
    <div className="overflow-hidden rounded-xl border dark:border-[#222d34]">
      <div className="flex flex-wrap items-center gap-0.5 border-b bg-black/2 px-1.5 py-1 dark:border-[#222d34] dark:bg-white/3">
        <ToolBtn onClick={() => wrap("*")} title="Bold (Ctrl+B)" disabled={preview}>
          <Bold className="h-3.5 w-3.5" />
        </ToolBtn>
        <ToolBtn onClick={() => wrap("_")} title="Italic (Ctrl+I)" disabled={preview}>
          <Italic className="h-3.5 w-3.5" />
        </ToolBtn>
        <ToolBtn onClick={() => wrap("~")} title="Strikethrough" disabled={preview}>
          <Strikethrough className="h-3.5 w-3.5" />
        </ToolBtn>
        <ToolBtn onClick={() => wrap("```")} title="Monospace" disabled={preview}>
          <Code className="h-3.5 w-3.5" />
        </ToolBtn>
        <span className="mx-1 h-4 w-px bg-black/10 dark:bg-white/10" />
        <ToolBtn onClick={() => prefixLines("ul")} title="Bullet list" disabled={preview}>
          <List className="h-3.5 w-3.5" />
        </ToolBtn>
        <ToolBtn onClick={() => prefixLines("ol")} title="Numbered list" disabled={preview}>
          <ListOrdered className="h-3.5 w-3.5" />
        </ToolBtn>
        <button
          type="button"
          onClick={() => setPreview((p) => !p)}
          className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-muted-foreground transition hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
        >
          {preview ? (
            <>
              <Pencil className="h-3 w-3" /> Edit
            </>
          ) : (
            <>
              <Eye className="h-3 w-3" /> Preview
            </>
          )}
        </button>
      </div>

      {preview ? (
        <div className="min-h-32 px-3 py-2.5">
          {html ? (
            <div
              className="wa-rich text-sm leading-relaxed"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          ) : (
            <p className="text-sm text-muted-foreground">Nothing to preview yet.</p>
          )}
        </div>
      ) : (
        <Textarea
          ref={ref}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          rows={rows}
          maxLength={maxLength}
          placeholder={placeholder}
          className="resize-y rounded-none border-0 text-sm focus-visible:ring-0 dark:bg-transparent"
        />
      )}
    </div>
  );
}

function ToolBtn({
  onClick,
  title,
  disabled,
  children,
}: {
  onClick: () => void;
  title: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      disabled={disabled}
      className="rounded-md p-1.5 text-muted-foreground transition hover:bg-black/5 hover:text-foreground disabled:opacity-40 dark:hover:bg-white/10"
    >
      {children}
    </button>
  );
}
