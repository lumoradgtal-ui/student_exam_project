import { useEffect, useRef, useState } from "react";
import {
  Bot,
  Loader2,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { homeworkApi } from "../api/client";
import type { Homework } from "../types";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  referenced?: string[];
}

interface StudentAiTutorProps {
  studentName: string;
  classLevel?: string | null;
  activeHomework?: Homework | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export default function StudentAiTutor({
  studentName,
  classLevel,
  activeHomework,
  isOpen,
  onOpenChange,
}: StudentAiTutorProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content: `Hi ${studentName.split(" ")[0]}! I am your AI Teacher for ${
        classLevel || "your class"
      }. Ask me anything from your uploaded textbook, homework, or teacher corrections—by typing or using the microphone!`,
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isOpen]);

  useEffect(() => {
    return () => {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      recognitionRef.current?.stop();
    };
  }, []);

  const speakText = (text: string) => {
    if (!voiceEnabled || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    // Strip markdown and emojis so voice synthesis reads cleanly
    const clean = text
      .replace(/[*_`#>]/g, " ")
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean) return;
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.rate = 0.95;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  };

  const stopSpeaking = () => {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  };

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessage = { role: "user", content: trimmed };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setSending(true);

    try {
      const res = await homeworkApi.askAiTutor({
        message: trimmed,
        homework_id: activeHomework?.id ?? null,
        history: nextHistory.slice(-6).map((m) => ({ role: m.role, content: m.content })),
      });
      const botMsg: ChatMessage = {
        role: "assistant",
        content: res.reply,
        referenced: res.referenced_chapters,
      };
      setMessages((prev) => [...prev, botMsg]);
      speakText(res.reply);
    } catch (err) {
      const errText =
        err instanceof Error ? err.message : "Sorry, I could not answer right now.";
      setMessages((prev) => [...prev, { role: "assistant", content: errText }]);
    } finally {
      setSending(false);
    }
  };

  const toggleVoiceInput = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
        .webkitSpeechRecognition;

    if (!SpeechRec) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "Voice input is supported in Chrome or Edge. You can also type your question below!",
        },
      ]);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      setListening(false);
      if (transcript.trim()) {
        void sendMessage(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);

    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        className="fixed bottom-6 right-6 z-40 inline-flex items-center gap-2.5 px-5 py-3.5 rounded-[50px] bg-[var(--color-accent-purple)] hover:bg-[var(--color-accent-indigo)] text-[var(--color-bg-white)] text-[14px] font-semibold shadow-[var(--shadow-xl)]"
      >
        <Bot className="w-5 h-5" />
        Ask AI Teacher (Voice &amp; Chat)
      </button>
    );
  }

  return (
    <div className="fixed bottom-5 right-5 z-50 w-[92vw] max-w-md bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-xl)] flex flex-col overflow-hidden max-h-[80vh]">
      {/* Header */}
      <div className="px-4 py-3 bg-[var(--color-accent-purple)] text-[var(--color-bg-white)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Bot className="w-5 h-5 shrink-0" />
          <div className="min-w-0">
            <div className="text-[14px] font-semibold truncate">AI Teacher · {classLevel || "Student"}</div>
            <div className="text-[11px] opacity-90 truncate">
              {activeHomework ? `Helping with: ${activeHomework.title}` : "Textbook & Homework Tutor"}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (voiceEnabled) stopSpeaking();
              setVoiceEnabled((v) => !v);
            }}
            className="p-1.5 rounded-[6px] hover:bg-white/15"
            title={voiceEnabled ? "Mute Voice Replies" : "Enable Voice Replies"}
          >
            {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              onOpenChange(false);
            }}
            className="p-1.5 rounded-[6px] hover:bg-white/15"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Quick Prompts */}
      <div className="px-3 py-2 bg-[var(--color-bg-subtle)] border-b border-[var(--color-surface-border)] flex flex-wrap gap-1.5">
        {[
          "Explain this chapter simply",
          "Help me understand my homework",
          "Help me fix my teacher correction",
        ].map((q) => (
          <button
            key={q}
            type="button"
            disabled={sending}
            onClick={() => void sendMessage(q)}
            className="px-2.5 py-1 rounded-[50px] bg-[var(--color-bg-peach)] hover:bg-[var(--color-bg-cream)] text-[11px] font-medium text-[var(--color-text-primary)]"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[var(--color-bg-white)]">
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[85%] px-3.5 py-2.5 rounded-[12px] text-[13px] leading-[20px] whitespace-pre-wrap ${
                m.role === "user"
                  ? "bg-[var(--color-accent-purple)] text-[var(--color-bg-white)]"
                  : "bg-[var(--color-bg-subtle)] border border-[var(--color-surface-border)] text-[var(--color-text-primary)]"
              }`}
            >
              {m.content}
              {m.referenced && m.referenced.length > 0 && (
                <div className="mt-2 pt-1.5 border-t border-[var(--color-surface-border)] text-[10px] text-[var(--color-text-muted)]">
                  From textbook: {m.referenced[0]}
                </div>
              )}
            </div>
          </div>
        ))}
        {sending && (
          <div className="flex items-center gap-2 text-[12px] text-[var(--color-text-muted)]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            AI Teacher is thinking...
          </div>
        )}
        {speaking && (
          <button
            type="button"
            onClick={stopSpeaking}
            className="text-[11px] text-[var(--color-accent-orange-dark)] underline"
          >
            Stop speaking
          </button>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input + Voice Mic */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
        className="p-3 border-t border-[var(--color-surface-border)] bg-[var(--color-bg-subtle)] flex items-center gap-2"
      >
        <button
          type="button"
          onClick={toggleVoiceInput}
          className={`p-2.5 rounded-[8px] border shrink-0 ${
            listening
              ? "bg-[var(--color-accent-orange)] border-[var(--color-accent-orange)] text-[var(--color-bg-white)] animate-pulse"
              : "bg-[var(--color-bg-white)] border-[var(--color-surface-border)] text-[var(--color-text-primary)] hover:bg-[var(--color-bg-muted)]"
          }`}
          title={listening ? "Stop listening" : "Ask by Voice"}
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={listening ? "Listening..." : "Ask a question or tap Mic..."}
          className="flex-1 px-3 py-2 rounded-[8px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[13px]"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="p-2.5 rounded-[8px] bg-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange-dark)] disabled:opacity-50 text-[var(--color-bg-white)] shrink-0"
          title="Send"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
