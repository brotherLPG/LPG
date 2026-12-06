/**
 * ErpGuide.jsx
 *
 * Floating reusable Ask ERP Guide widget.
 * Matches the design with deep green (#005a36) header and launcher,
 * pale sage user question bubble, light gray assistant answer bubble,
 * clean "Your question" input, and "Send" button.
 */

import React, { useRef, useEffect, useState, useCallback } from 'react';
import { Bot, MessageSquare, X, Loader2, RotateCcw, History, Trash2, ArrowLeft, MessageSquarePlus, Copy, Check, Square, Pencil, Search, Sparkles } from 'lucide-react';
import useErpGuide from './useErpGuide.js';

/**
 * Renders instructor response text cleanly.
 * Formats numbered steps, bullet points, and paragraphs.
 */
function FormattedAnswerText({ text }) {
  if (!text) return null;

  const lines = text.split('\n');

  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-slate-800">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={idx} className="h-1" />;
        }

        // Bold text parser (**bold**)
        const parts = trimmed.split(/(\*\*[^*]+\*\*)/g);
        const rendered = parts.map((part, pIdx) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return (
              <strong key={pIdx} className="font-semibold text-slate-900">
                {part.slice(2, -2)}
              </strong>
            );
          }
          return part;
        });

        return (
          <p key={idx} className="leading-snug">
            {rendered}
          </p>
        );
      })}
    </div>
  );
}

/**
 * Renders the assistant answer with a typewriter (character-by-character) effect.
 * Reveals ~4 characters every 15ms (~260 chars/sec) and formats progressively.
 */
function TypewriterAnswer({ text, onUpdate, onComplete }) {
  const [displayed, setDisplayed] = useState('');
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    setDisplayed('');
    if (!text) return undefined;

    let index = 0;
    const interval = setInterval(() => {
      index += 4;
      setDisplayed(text.slice(0, index));
      if (onUpdate) onUpdate();
      if (index >= text.length) {
        clearInterval(interval);
        if (onCompleteRef.current) onCompleteRef.current();
      }
    }, 15);

    return () => clearInterval(interval);
  }, [text, onUpdate]);

  return <FormattedAnswerText text={displayed} />;
}

/**
 * Small copy-to-clipboard button shown on assistant answers.
 */
function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? 'Copied!' : 'Copy answer'}
      aria-label="Copy answer"
      className="absolute right-2 top-2 rounded-md p-1.5 text-slate-400 hover:text-[#005a36] hover:bg-[#005a36]/10 transition-colors"
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-emerald-600" />
      ) : (
        <Copy className="h-3.5 w-3.5" />
      )}
    </button>
  );
}

const SUGGESTED_QUESTIONS = [
  'How do I add a new customer?',
  'How do I record a payment?',
  'How do I create a filling batch?',
  'How do I check cylinder inventory?',
  'How do I add a new employee?',
  'How do I view audit logs?',
];

function ErpGuide() {
  const {
    isOpen,
    setIsOpen,
    messages,
    input,
    setInput,
    isSending,
    highlightedMessageId,
    chatListRef,
    submitQuestion,
    retryMessage,
    sessions,
    activeSessionId,
    isHistoryOpen,
    setIsHistoryOpen,
    switchSession,
    startNewSession,
    deleteSession,
    renameSession,
    clearHistory,
    stopGeneration,
  } = useErpGuide();

  const inputRef = useRef(null);
  const [historySearch, setHistorySearch] = useState('');
  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [typingDoneIds, setTypingDoneIds] = useState(() => new Set());

  const handleTypingComplete = useCallback((messageId) => {
    setTypingDoneIds((prev) => {
      if (prev.has(messageId)) return prev;
      const next = new Set(prev);
      next.add(messageId);
      return next;
    });
  }, []);

  const filteredSessions = sessions.filter((s) => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return true;
    if ((s.title || '').toLowerCase().includes(q)) return true;
    return (s.messages || []).some((m) =>
      (m.question || '').toLowerCase().includes(q)
    );
  });

  const commitRename = (sessionId) => {
    renameSession(sessionId, renameValue);
    setRenamingId(null);
    setRenameValue('');
  };

  // Auto-scroll during typewriter reveal, only when user is near the bottom
  const handleTypingScroll = useCallback(() => {
    const el = chatListRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (nearBottom) {
      el.scrollTop = el.scrollHeight;
    }
  }, [chatListRef]);

  // Focus input when the chat panel opens
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        if (inputRef.current) {
          inputRef.current.focus();
        }
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  const handleSubmit = (e) => {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    submitQuestion(trimmed);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <>
      {/* Ask Question launcher — sits under the calculator, clear of page actions */}
      <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2">
        {!isOpen && (
          <span className="rounded-full bg-[#005a36] px-3 py-1 text-[11px] font-semibold text-white shadow-md ring-1 ring-white/20">
            Ask Question
          </span>
        )}
        <button
          type="button"
          onClick={() => setIsOpen((open) => !open)}
          aria-label={isOpen ? 'Close assistant' : 'Open AI assistant'}
          title={isOpen ? 'Close assistant' : 'Ask AI assistant'}
          className="group relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#007a47] via-[#005a36] to-[#003d24] text-white shadow-[0_8px_24px_rgba(0,90,54,0.45)] ring-1 ring-white/20 transition-all duration-300 hover:scale-110 hover:shadow-[0_12px_32px_rgba(0,90,54,0.55)] active:scale-95 cursor-pointer select-none"
        >
          {isOpen ? (
            <X className="h-6 w-6 transition-transform duration-200" />
          ) : (
            <>
              <Sparkles className="h-6 w-6 text-emerald-200 transition-all duration-300 group-hover:rotate-12 group-hover:scale-110 group-hover:text-amber-200" />
              <span className="absolute -right-0.5 -top-0.5 flex h-3.5 w-3.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60"></span>
                <span className="relative inline-flex h-3.5 w-3.5 rounded-full border-2 border-[#005a36] bg-emerald-400"></span>
              </span>
            </>
          )}
        </button>
      </div>

      {/* Ask Question Chat Panel */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Ask Question Chat Panel"
          className="fixed bottom-44 right-6 z-50 w-[360px] max-w-[calc(100vw-2rem)] h-[560px] max-h-[calc(100vh-13rem)] flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl transition-all"
        >
          {/* Header */}
          <div className="flex items-center justify-between bg-[#005a36] px-4 py-3 select-none">
            <div className="flex items-center gap-2 text-white">
              <Bot className="h-5 w-5 text-emerald-300 animate-pulse" />
              <h3 className="text-base font-bold text-white tracking-wide">
                Ask Question
              </h3>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={startNewSession}
                aria-label="New chat"
                title="New chat"
                className="text-white hover:text-white/80 transition-colors p-1.5 rounded-md"
              >
                <MessageSquarePlus className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setIsHistoryOpen((open) => !open)}
                aria-label="Chat history"
                title="Chat history"
                className={`text-white hover:text-white/80 transition-colors p-1.5 rounded-md ${
                  isHistoryOpen ? 'bg-white/20' : ''
                }`}
              >
                <History className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close"
                className="text-white hover:text-white/80 transition-colors p-1 rounded-md"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* History panel */}
          {isHistoryOpen ? (
            <div className="flex-1 flex flex-col overflow-hidden bg-white">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsHistoryOpen(false)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#005a36] hover:text-[#00482b] transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to chat
                </button>
                {sessions.length > 0 && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={startNewSession}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#005a36] hover:text-[#00482b] transition-colors"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                      New chat
                    </button>
                    <button
                      type="button"
                      onClick={clearHistory}
                      className="inline-flex items-center gap-1 text-xs font-medium text-red-500 hover:text-red-600 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear all
                    </button>
                  </div>
                )}
              </div>
              <div className="px-3 pt-2.5">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search chats..."
                    className="w-full rounded-md border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#005a36] focus:ring-1 focus:ring-[#005a36]"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {filteredSessions.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full text-center p-4 text-slate-400">
                    <History className="h-8 w-8 text-slate-300 mb-2" />
                    <p className="text-sm font-medium text-slate-500">
                      {historySearch ? 'No matching chats' : 'No chats yet'}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      {historySearch
                        ? 'Try a different search term.'
                        : 'Your conversations will appear here.'}
                    </p>
                  </div>
                ) : (
                  filteredSessions.map((session) => (
                    <div
                      key={session.id}
                      className={`group flex items-start gap-2 rounded-lg border px-3 py-2.5 transition-colors ${
                        session.id === activeSessionId
                          ? 'border-[#005a36]/60 bg-[#f0f7f3]'
                          : 'border-slate-200 bg-white hover:border-[#005a36]/50 hover:bg-[#f7faf8]'
                      }`}
                    >
                      {renamingId === session.id ? (
                        <input
                          type="text"
                          value={renameValue}
                          autoFocus
                          onChange={(e) => setRenameValue(e.target.value)}
                          onBlur={() => commitRename(session.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(session.id);
                            if (e.key === 'Escape') {
                              setRenamingId(null);
                              setRenameValue('');
                            }
                          }}
                          className="flex-1 min-w-0 rounded border border-[#005a36] px-1.5 py-0.5 text-sm text-slate-800 focus:outline-none"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => switchSession(session.id)}
                          className="flex-1 min-w-0 text-left"
                        >
                          <p className="text-sm font-medium text-slate-800 truncate">
                            {session.title || 'Chat'}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {new Date(
                              session.updatedAt || session.createdAt
                            ).toLocaleString()}{' '}
                            · {session.messages?.length || 0} messages
                          </p>
                        </button>
                      )}
                      {renamingId !== session.id && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(session.id);
                              setRenameValue(session.title || '');
                            }}
                            aria-label="Rename chat"
                            className="shrink-0 p-1 rounded text-slate-300 hover:text-[#005a36] opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteSession(session.id)}
                            aria-label="Delete chat"
                            className="shrink-0 p-1 rounded text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
          /* Messages list */
          <div
            ref={chatListRef}
            className="flex-1 overflow-y-auto p-4 space-y-4 bg-white"
          >
            {messages.length === 0 && (
              <div className="flex flex-col items-center justify-center h-full text-center p-4 text-slate-400">
                <Bot className="h-10 w-10 text-[#005a36]/60 mb-2 animate-bounce" />
                <p className="text-sm font-semibold text-slate-700">
                  Ask a Question
                </p>
                <p className="text-xs text-slate-400 mt-1 max-w-[260px]">
                  Ask any question to get step-by-step guidance on ERP workflows, forms, and procedures.
                </p>
                <div className="mt-4 flex flex-col gap-1.5 w-full max-w-75">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => submitQuestion(q)}
                      disabled={isSending}
                      className="rounded-full border border-[#005a36]/30 bg-white px-3 py-1.5 text-xs text-[#005a36] hover:bg-[#005a36] hover:text-white transition-colors disabled:opacity-50"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => {
              const isHighlighted = highlightedMessageId === msg.id;

              return (
                <div
                  key={msg.id}
                  data-message-id={msg.id}
                  className={`space-y-3 transition-all ${
                    isHighlighted ? 'ring-2 ring-[#005a36] rounded-xl p-1' : ''
                  }`}
                >
                  {/* User question bubble: Right-aligned, pale sage green */}
                  <div className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-xs bg-[#d5e7dc] px-4 py-2.5 text-sm text-slate-800 shadow-xs">
                      <p className="whitespace-pre-wrap leading-relaxed">
                        {msg.question}
                      </p>
                      {msg.timestamp && (
                        <p className="mt-1 text-right text-[10px] text-slate-400">
                          {new Date(msg.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Bot instructor bubble: Left-aligned, light gray */}
                  {msg.status === 'pending' && (
                    <div className="flex justify-start">
                      <div className="max-w-[85%] rounded-2xl rounded-tl-xs bg-[#f2f4f6] px-4 py-3 shadow-xs">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#005a36]/10">
                            <Bot className="h-4 w-4 text-[#005a36] animate-pulse" />
                          </div>
                          <div className="flex items-center gap-1">
                            <span
                              className="h-2 w-2 rounded-full bg-[#005a36] animate-bounce"
                              style={{ animationDelay: '0ms' }}
                            />
                            <span
                              className="h-2 w-2 rounded-full bg-[#005a36] animate-bounce"
                              style={{ animationDelay: '150ms' }}
                            />
                            <span
                              className="h-2 w-2 rounded-full bg-[#005a36] animate-bounce"
                              style={{ animationDelay: '300ms' }}
                            />
                          </div>
                          <span className="text-xs text-slate-500">
                            Generating explanation
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {msg.status === 'success' && (
                    <div className="flex justify-start">
                      <div className="relative max-w-[90%] rounded-2xl rounded-tl-xs bg-[#f2f4f6] p-4 pr-9 text-sm text-slate-800 shadow-xs">
                        <CopyButton text={msg.answer} />
                        <TypewriterAnswer
                          text={msg.answer}
                          onUpdate={handleTypingScroll}
                          onComplete={() => handleTypingComplete(msg.id)}
                        />
                        {typingDoneIds.has(msg.id) && msg.suggestions?.length > 0 && (
                          <div className="mt-3 border-t border-slate-200/70 pt-2.5">
                            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              You might also ask
                            </p>
                            <div className="flex flex-col gap-1.5">
                              {msg.suggestions.map((s) => (
                                <button
                                  key={s}
                                  type="button"
                                  onClick={() => submitQuestion(s)}
                                  disabled={isSending}
                                  className="group/sug flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-xs text-slate-700 shadow-sm transition-all hover:border-[#005a36]/50 hover:bg-[#005a36]/5 hover:text-[#005a36] disabled:opacity-50"
                                >
                                  <MessageSquare className="h-3 w-3 shrink-0 text-slate-300 transition-colors group-hover/sug:text-[#005a36]" />
                                  <span className="truncate">{s}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {msg.status === 'stopped' && (
                    <div className="flex justify-start">
                      <div className="max-w-[90%] rounded-2xl rounded-tl-xs bg-slate-100 border border-slate-200 p-3.5 text-xs text-slate-600 space-y-2">
                        <p className="font-medium">Generation stopped</p>
                        <p>{msg.errorMessage}</p>
                        {msg.allowRetry && (
                          <button
                            type="button"
                            onClick={() => retryMessage(msg.id)}
                            disabled={isSending}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#005a36] text-white text-xs font-medium hover:bg-[#00482b] transition-colors"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Retry
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {msg.status === 'timeout' && (
                    <div className="flex justify-start">
                      <div className="max-w-[90%] rounded-2xl rounded-tl-xs bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-800 space-y-2">
                        <p>{msg.errorMessage}</p>
                        {msg.allowRetry && (
                          <button
                            type="button"
                            onClick={() => retryMessage(msg.id)}
                            disabled={isSending}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#005a36] text-white text-xs font-medium hover:bg-[#00482b] transition-colors"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Retry
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {msg.status === 'error' && (
                    <div className="flex justify-start">
                      <div className="max-w-[90%] rounded-2xl rounded-tl-xs bg-red-50 border border-red-200 p-3.5 text-xs text-red-700 space-y-2">
                        <p className="font-medium">
                          {msg.errorType === 'rate_limit'
                            ? 'Too many requests — please wait and retry'
                            : msg.errorType === 'unavailable'
                            ? 'Service Temporarily Unavailable (503)'
                            : 'Error'}
                        </p>
                        <p>{msg.errorMessage}</p>
                        {msg.allowRetry && (
                          <button
                            type="button"
                            onClick={() => retryMessage(msg.id)}
                            disabled={isSending}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#005a36] text-white text-xs font-medium hover:bg-[#00482b] transition-colors"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Retry
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          )}

          {/* Footer input area matching screenshot */}
          <form
            onSubmit={handleSubmit}
            className="p-3 bg-white border-t border-slate-100 flex items-center gap-2"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isSending}
              placeholder="Your question"
              aria-label="Your question"
              className="flex-1 bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#005a36] focus:ring-1 focus:ring-[#005a36] disabled:opacity-60 transition-colors"
            />
            {isSending && (
              <button
                type="button"
                onClick={stopGeneration}
                aria-label="Stop generating"
                title="Stop generating"
                className="shrink-0 inline-flex items-center justify-center rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-600 hover:bg-red-100 transition-colors"
              >
                <Square className="h-4 w-4 fill-current" />
              </button>
            )}
            <button
              type="submit"
              disabled={!input.trim() || isSending}
              aria-label="Send"
              className="bg-[#005a36] hover:bg-[#00482b] text-white font-medium px-4 py-2 rounded-lg text-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              {isSending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                'Send'
              )}
            </button>
          </form>
        </div>
      )}
    </>
  );
}

export default ErpGuide;
