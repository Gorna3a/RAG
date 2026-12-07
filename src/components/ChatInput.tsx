import { useEffect, useRef, useState } from 'react';
import { Send, Square } from 'lucide-react';

interface Props {
  isLoading: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}

export default function ChatInput({ isLoading, onSend, onStop }: Props) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);

  const submit = () => {
    const t = text.trim();
    if (!t || isLoading) return;
    onSend(t);
    setText('');
  };

  return (
    <div className="border-t border-line bg-surface p-3 sm:p-4">
      <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border border-line bg-paper p-2 focus-within:border-accent">
        <textarea
          ref={ref}
          value={text}
          rows={1}
          placeholder="Ask a question"
          aria-label="Message"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          className="max-h-[200px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[15px] outline-none"
        />
        {isLoading ? (
          <button
            onClick={onStop}
            aria-label="Stop generating"
            className="rounded-lg bg-ink p-2.5 text-white hover:opacity-90"
          >
            <Square size={16} />
          </button>
        ) : (
          <button
            onClick={submit}
            disabled={!text.trim()}
            aria-label="Send message"
            className="rounded-lg bg-accent p-2.5 text-white hover:opacity-90 disabled:opacity-40"
          >
            <Send size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
