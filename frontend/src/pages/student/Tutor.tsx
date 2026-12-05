import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  FileText,
  MessageSquarePlus,
  MessagesSquare,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Select,
  Skeleton,
  Spinner,
  Switch,
  Textarea,
} from "@/components/ui";
import { AiNotice, ErrorState } from "@/components/common";
import { Markdown } from "@/components/Markdown";
import { api, ApiError } from "@/lib/api";
import { useToast } from "@/contexts/ToastContext";
import { cn, relativeTime } from "@/lib/utils";
import type { ChatMessage, ChatResponse, Conversation, Health, Subject } from "@/types";

const SUGGESTIONS = [
  "Explain the most important concepts in this subject in simple terms.",
  "Create a 7-day revision outline from my uploaded material.",
  "What are the likely exam questions for this unit?",
  "Compare the key algorithms and when to use each.",
];

export default function Tutor() {
  const [params] = useSearchParams();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const initialSubject = params.get("subject") || "";
  const [subjectId, setSubjectId] = useState(initialSubject);
  const [strict, setStrict] = useState(true);
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [localMessages, setLocalMessages] = useState<ChatMessage[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => api.get<Health>("/health"),
  });

  const subjects = useQuery({
    queryKey: ["subjects"],
    queryFn: () => api.get<Subject[]>("/subjects"),
  });

  const conversations = useQuery({
    queryKey: ["conversations"],
    queryFn: () => api.get<Conversation[]>("/ai/conversations"),
  });

  const detail = useQuery({
    queryKey: ["conversation", conversationId],
    queryFn: () => api.get<Conversation>(`/ai/conversations/${conversationId}`),
    enabled: Boolean(conversationId),
  });

  useEffect(() => {
    if (detail.data?.messages) {
      setLocalMessages(detail.data.messages);
      setStrict(detail.data.strict_mode);
      setSubjectId(detail.data.subject_id ? String(detail.data.subject_id) : "");
    }
  }, [detail.data]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [localMessages, sending]);

  const selectedSubject = useMemo(
    () => (subjects.data || []).find((subject) => subject.id === Number(subjectId)),
    [subjects.data, subjectId],
  );

  const startNew = () => {
    setConversationId(null);
    setLocalMessages([]);
    setMessage("");
  };

  const send = async (text?: string) => {
    const content = (text ?? message).trim();
    if (!content) return;
    if (!health.data?.ai_configured) {
      toastError("AI not configured", "Add GEMINI_API_KEY to the backend environment to chat with the tutor.");
      return;
    }
    setSending(true);
    const optimistic: ChatMessage = {
      id: Date.now(),
      role: "user",
      content,
      citations: [],
      created_at: new Date().toISOString(),
    };
    setLocalMessages((previous) => [...previous, optimistic]);
    setMessage("");
    try {
      const response = await api.post<ChatResponse>("/ai/chat", {
        message: content,
        conversation_id: conversationId,
        subject_id: conversationId ? null : subjectId ? Number(subjectId) : null,
        strict_mode: strict,
      });
      setConversationId(response.conversation_id);
      setLocalMessages((previous) => [
        ...previous.filter((item) => item.id !== optimistic.id),
        { ...optimistic, id: optimistic.id },
        response.message,
      ]);
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      queryClient.invalidateQueries({ queryKey: ["conversation", response.conversation_id] });
    } catch (error) {
      const detailMessage = error instanceof ApiError ? error.message : "The tutor could not answer.";
      toastError("Message failed", detailMessage);
      setLocalMessages((previous) => previous.filter((item) => item.id !== optimistic.id));
      setMessage(content);
    } finally {
      setSending(false);
    }
  };

  const removeConversation = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/ai/conversations/${deleteTarget}`);
      success("Conversation deleted");
      if (conversationId === deleteTarget) startNew();
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      setDeleteTarget(null);
    } catch (error) {
      toastError("Delete failed", error instanceof ApiError ? error.message : undefined);
    }
  };

  return (
    <div>
      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.18em] text-brand-500">AI tutor</p>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink-950 dark:text-white sm:text-3xl">
            Ask your material anything
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-ink-500 dark:text-ink-300">
            Answers are grounded in your uploaded documents and the selected subject's syllabus, with citations.
          </p>
        </div>
        <Button onClick={startNew} variant="outline">
          <MessageSquarePlus className="h-4 w-4" /> New conversation
        </Button>
      </div>

      {health.data && !health.data.ai_configured && (
        <div className="mb-4">
          <AiNotice configured={health.data.ai_configured} title="The tutor needs Gemini to generate answers" />
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[300px_1fr]">
        <Card className="h-max">
          <div className="border-b border-ink-100 px-4 py-3 dark:border-white/[0.06]">
            <p className="flex items-center gap-1.5 text-xs font-bold text-ink-800 dark:text-white">
              <MessagesSquare className="h-3.5 w-3.5 text-brand-500" /> Conversations
            </p>
          </div>
          <div className="max-h-[calc(100vh-280px)] overflow-y-auto p-2">
            {conversations.isLoading ? (
              <div className="space-y-2 p-2">
                {[1, 2, 3].map((index) => <Skeleton key={index} className="h-14 w-full rounded-xl" />)}
              </div>
            ) : conversations.data?.length ? (
              conversations.data.map((conversation) => (
                <div
                  key={conversation.id}
                  className={cn(
                    "group mb-1 flex items-center gap-2 rounded-xl p-2.5 transition",
                    conversationId === conversation.id
                      ? "bg-brand-50 ring-1 ring-brand-200 dark:bg-brand-500/10 dark:ring-brand-500/20"
                      : "hover:bg-ink-50 dark:hover:bg-white/[0.04]",
                  )}
                >
                  <button onClick={() => setConversationId(conversation.id)} className="min-w-0 flex-1 text-left">
                    <p className="truncate text-xs font-semibold text-ink-800 dark:text-white">{conversation.title}</p>
                    <p className="mt-0.5 text-[10px] text-ink-400">
                      {conversation.message_count} messages • {relativeTime(conversation.updated_at)}
                    </p>
                  </button>
                  <button
                    onClick={() => setDeleteTarget(conversation.id)}
                    className="rounded-lg p-1.5 text-ink-300 opacity-0 transition hover:bg-rose-50 hover:text-rose-500 group-hover:opacity-100 dark:hover:bg-rose-500/10"
                    aria-label="Delete conversation"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            ) : (
              <div className="px-3 py-10 text-center">
                <MessagesSquare className="mx-auto h-7 w-7 text-brand-300" />
                <p className="mt-2 text-xs font-semibold text-ink-600 dark:text-ink-300">No conversations yet</p>
                <p className="mt-1 text-[10px] text-ink-400">Start by asking a question.</p>
              </div>
            )}
          </div>
        </Card>

        <Card className="flex min-h-[calc(100vh-230px)] flex-col overflow-hidden">
          <div className="flex flex-col gap-2 border-b border-ink-100 p-3 dark:border-white/[0.06] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 items-center gap-2">
              <Select
                value={subjectId}
                onChange={(event) => {
                  setSubjectId(event.target.value);
                  if (conversationId) startNew();
                }}
                className="h-9 text-xs sm:w-64"
              >
                <option value="">All accessible material</option>
                {(subjects.data || []).map((subject) => (
                  <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
                ))}
              </Select>
              {selectedSubject && (
                <Badge tone="brand" className="hidden sm:inline-flex">
                  <BookOpen className="h-3 w-3" /> {selectedSubject.code}
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className={cn("h-3.5 w-3.5", strict ? "text-emerald-500" : "text-ink-300")} />
              <Switch checked={strict} onChange={setStrict} label="Strict grounding" />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            {detail.isLoading && conversationId ? (
              <div className="flex justify-center py-16"><Spinner /></div>
            ) : localMessages.length === 0 ? (
              <div className="mx-auto flex max-w-xl flex-col items-center py-10 text-center sm:py-16">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-gradient text-white shadow-glow">
                  <Sparkles className="h-7 w-7" />
                </div>
                <h2 className="mt-4 font-display text-lg font-bold text-ink-900 dark:text-white">
                  What are you studying today?
                </h2>
                <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-ink-400">
                  {selectedSubject
                    ? `Ask anything about ${selectedSubject.name}. Answers will use your accessible material and syllabus.`
                    : "Choose a subject for sharper answers, or ask across all your accessible material."}
                </p>
                <div className="mt-6 grid w-full gap-2 sm:grid-cols-2">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      onClick={() => send(suggestion)}
                      disabled={sending || !health.data?.ai_configured}
                      className="rounded-xl border border-ink-100 bg-white p-3 text-left text-[11px] font-medium leading-relaxed text-ink-600 transition hover:border-brand-200 hover:bg-brand-50/50 disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.03] dark:text-ink-300 dark:hover:border-brand-500/30 dark:hover:bg-brand-500/[0.06]"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {localMessages.map((item) => (
                  <div key={item.id} className={cn("flex gap-3", item.role === "user" ? "justify-end" : "justify-start")}>
                    {item.role === "assistant" && (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-sm">
                        <Sparkles className="h-4 w-4" />
                      </div>
                    )}
                    <div className={cn("max-w-[85%]", item.role === "user" ? "order-1" : "")}>
                      <div
                        className={cn(
                          "rounded-2xl px-4 py-3",
                          item.role === "user"
                            ? "rounded-br-md bg-brand-600 text-white"
                            : "rounded-bl-md border border-ink-100 bg-white dark:border-white/[0.06] dark:bg-ink-900/60",
                        )}
                      >
                        {item.role === "user" ? (
                          <p className="whitespace-pre-wrap text-sm leading-relaxed">{item.content}</p>
                        ) : (
                          <Markdown content={item.content} className="text-[13px]" />
                        )}
                      </div>
                      {item.role === "assistant" && item.citations.length > 0 && (
                        <div className="mt-2 space-y-1.5">
                          <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-ink-400">Sources</p>
                          <div className="flex flex-wrap gap-1.5">
                            {item.citations.map((citation, index) => (
                              <span
                                key={`${citation.document_id}-${index}`}
                                title={citation.snippet}
                                className="inline-flex max-w-full items-center gap-1 rounded-lg border border-ink-200 bg-ink-50 px-2 py-1 text-[10px] font-medium text-ink-500 dark:border-white/10 dark:bg-white/5 dark:text-ink-300"
                              >
                                <FileText className="h-3 w-3 shrink-0 text-brand-500" />
                                <span className="truncate">{citation.filename}</span>
                                {citation.page ? <span className="shrink-0 opacity-60">p.{citation.page}</span> : null}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      <p className={cn("mt-1 text-[9px] text-ink-300", item.role === "user" && "text-right")}>
                        {relativeTime(item.created_at)}
                      </p>
                    </div>
                    {item.role === "user" && (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-ink-200 text-ink-600 dark:bg-white/10 dark:text-ink-200">
                        <UserRound className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                ))}
                {sending && (
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-gradient text-white">
                      <Sparkles className="h-4 w-4 animate-pulse" />
                    </div>
                    <div className="rounded-2xl rounded-bl-md border border-ink-100 bg-white px-4 py-3 dark:border-white/[0.06] dark:bg-ink-900/60">
                      <div className="flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand-400" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand-400 [animation-delay:120ms]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand-400 [animation-delay:240ms]" />
                        <span className="ml-1 text-[10px] text-ink-400">Searching your material…</span>
                      </div>
                    </div>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>
            )}
          </div>

          <div className="border-t border-ink-100 p-3 dark:border-white/[0.06] sm:p-4">
            <div className="flex items-end gap-2">
              <Textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    send();
                  }
                }}
                placeholder={
                  health.data?.ai_configured
                    ? "Ask a question about your material… (Enter to send, Shift+Enter for a new line)"
                    : "Add GEMINI_API_KEY to enable the AI tutor"
                }
                className="min-h-[48px] max-h-32 flex-1 resize-none"
                rows={1}
              />
              <Button
                onClick={() => send()}
                loading={sending}
                disabled={!message.trim() || !health.data?.ai_configured}
                size="icon"
                className="h-11 w-11 shrink-0 rounded-xl"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
            <p className="mt-1.5 text-[9px] text-ink-400">
              AI can make mistakes. In strict mode the tutor refuses to answer when your material does not support a claim.
            </p>
          </div>
        </Card>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={removeConversation}
        title="Delete this conversation?"
        description="The full message history will be permanently removed."
        confirmLabel="Delete conversation"
      />
    </div>
  );
}
