import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Bot,
  Camera,
  CheckCircle2,
  Flag,
  Loader2,
  Mic,
  MicOff,
  Send,
  Trash2,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { getMediaFileUrl, homeworkApi } from "../api/client";
import type { Homework } from "../types";

interface ChatMessage {
  id?: number;
  role: "user" | "assistant";
  content: string;
  imagePath?: string | null;
  referenced?: string[];
  modelUsed?: string | null;
  reportedWrong?: boolean;
  escalated?: boolean;
  teacherResolution?: string | null;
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

const MODES = [
  { id: "hint", label: "Hint Only" },
  { id: "step_by_step", label: "Step-by-Step" },
  { id: "simpler", label: "Simpler" },
  { id: "example", label: "Example" },
] as const;

const LANGUAGES = ["English", "Hindi", "Hinglish"] as const;

export default function StudentAiTutor({
  studentName,
  classLevel,
  activeHomework,
  isOpen,
  onOpenChange,
}: StudentAiTutorProps) {
  const welcomeMessage: ChatMessage = {
    role: "assistant",
    content: `Hi ${studentName.split(" ")[0]}! I am your AI Mentor for ${
      classLevel || "your class"
    }. Ask me by text, voice, or photo—or switch between Hint, Step-by-Step, and English/Hindi/Hinglish!`,
  };

  const [messages, setMessages] = useState<ChatMessage[]>([welcomeMessage]);
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<string>("step_by_step");
  const [language, setLanguage] = useState<string>("English");
  const [doubtImage, setDoubtImage] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const isSendingRef = useRef(false);
  const voiceTranscriptRef = useRef("");

  useEffect(() => {
    if (!isOpen || historyLoaded) return;
    let active = true;
    homeworkApi
      .getAiTutorHistory()
      .then((rows) => {
        if (!active) return;
        if (rows.length > 0) {
          setMessages(
            rows.map((r) => ({
              id: r.id,
              role: r.role,
              content: r.content,
              imagePath: r.image_path,
              referenced: r.referenced_chapters || [],
              modelUsed: r.model_used,
              reportedWrong: r.is_reported_wrong === 1,
              escalated: r.escalated_to_teacher === 1,
              teacherResolution: r.teacher_resolution,
            }))
          );
        }
        setHistoryLoaded(true);
      })
      .catch(() => {
        if (active) setHistoryLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [isOpen, historyLoaded]);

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
    const clean = text
      .replace(/[*_`#>]/g, " ")
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean) return;
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = language === "Hindi" ? "hi-IN" : "en-IN";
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
    const trimmed = textToSend.trim() || (doubtImage ? "Please help me solve this photo." : "");
    if (!trimmed || isSendingRef.current) return;

    isSendingRef.current = true;
    const attachedFile = doubtImage;
    const userMsg: ChatMessage = { role: "user", content: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setDoubtImage(null);
    setSending(true);

    try {
      const res = await homeworkApi.askAiTutor({
        message: trimmed,
        homework_id: activeHomework?.id ?? null,
        mode,
        language,
        image: attachedFile,
      });
      const botMsg: ChatMessage = {
        id: res.message_id,
        role: "assistant",
        content: res.reply,
        modelUsed: res.model_used,
        referenced: res.referenced_chapters,
      };
      setMessages((prev) => [...prev, botMsg]);
      speakText(res.reply);
    } catch (err) {
      const errText =
        err instanceof Error ? err.message : "Sorry, I could not answer right now.";
      setMessages((prev) => [...prev, { role: "assistant", content: errText }]);
    } finally {
      isSendingRef.current = false;
      setSending(false);
    }
  };

  const handleMessageFeedback = async (
    msgId: number,
    action: "report_wrong" | "escalate_to_teacher"
  ) => {
    try {
      const updated = await homeworkApi.sendAiTutorFeedback(msgId, action);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                reportedWrong: updated.is_reported_wrong === 1,
                escalated: updated.escalated_to_teacher === 1,
              }
            : m
        )
      );
    } catch {
      // ignore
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
          content: "Voice input is supported in Chrome or Edge. You can also type or upload a photo below!",
        },
      ]);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = language === "Hindi" ? "hi-IN" : "en-IN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    voiceTranscriptRef.current = "";
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      if (transcript.trim()) {
        voiceTranscriptRef.current = transcript.trim();
        setInput(transcript.trim());
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => {
      setListening(false);
      const finalVoice = voiceTranscriptRef.current.trim();
      voiceTranscriptRef.current = "";
      if (finalVoice) {
        void sendMessage(finalVoice);
      }
    };

    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleClearChat = async () => {
    stopSpeaking();
    try {
      await homeworkApi.clearAiTutorHistory();
    } catch {
      // ignore
    }
    setMessages([welcomeMessage]);
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        className="fixed bottom-6 right-6 z-40 inline-flex items-center gap-2.5 px-5 py-3.5 rounded-[50px] bg-[var(--color-accent-purple)] hover:bg-[var(--color-accent-indigo)] text-[var(--color-bg-white)] text-[14px] font-semibold shadow-[var(--shadow-xl)]"
      >
        <Bot className="w-5 h-5" />
        Ask AI Mentor (Voice, Photo &amp; Chat)
      </button>
    );
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 w-[94vw] max-w-md bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-xl)] flex flex-col overflow-hidden max-h-[85vh]">
      {/* Header */}
      <div className="px-4 py-3 bg-[var(--color-accent-purple)] text-[var(--color-bg-white)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Bot className="w-5 h-5 shrink-0" />
          <div className="min-w-0">
            <div className="text-[14px] font-semibold truncate">
              AI Mentor · {classLevel || "Student"}
            </div>
            <div className="text-[11px] opacity-90 truncate">
              {activeHomework ? `Homework: ${activeHomework.title}` : "Text, Voice & Photo Doubts"}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="px-2 py-1 rounded-[6px] bg-white/15 text-[var(--color-bg-white)] text-[11px] font-medium border border-white/25"
            title="Language"
          >
            {LANGUAGES.map((l) => (
              <option key={l} value={l} className="text-slate-900">
                {l}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void handleClearChat()}
            className="p-1.5 rounded-[6px] hover:bg-white/15"
            title="Clear Chat"
          >
            <Trash2 className="w-4 h-4" />
          </button>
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

      {/* Mode Selector Chips */}
      <div className="px-3 py-2 bg-[var(--color-bg-subtle)] border-b border-[var(--color-surface-border)] flex flex-wrap gap-1.5">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            className={`px-2.5 py-1 rounded-[50px] text-[11px] font-medium ${
              mode === m.id
                ? "bg-[var(--color-accent-purple)] text-[var(--color-bg-white)]"
                : "bg-[var(--color-bg-white)] border border-[var(--color-surface-border)] text-[var(--color-text-secondary)]"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[var(--color-bg-white)]">
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
          >
            <div
              className={`max-w-[88%] px-3.5 py-2.5 rounded-[12px] text-[13px] leading-[20px] whitespace-pre-wrap ${
                m.role === "user"
                  ? "bg-[var(--color-accent-purple)] text-[var(--color-bg-white)]"
                  : "bg-[var(--color-bg-subtle)] border border-[var(--color-surface-border)] text-[var(--color-text-primary)]"
              }`}
            >
              {m.imagePath && (
                <a
                  href={getMediaFileUrl(m.imagePath)}
                  target="_blank"
                  rel="noreferrer"
                  className="block mb-1.5 text-[11px] underline opacity-90"
                >
                  View uploaded doubt photo
                </a>
              )}
              {m.content}

              {m.teacherResolution && (
                <div className="mt-2 p-2.5 rounded-[8px] bg-[var(--color-bg-mint)] text-[12px] text-[var(--color-text-primary)]">
                  <div className="font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Teacher&apos;s Answer:
                  </div>
                  <div>{m.teacherResolution}</div>
                </div>
              )}

              {m.role === "assistant" && (m.referenced?.length || m.modelUsed) && (
                <div className="mt-2 pt-1.5 border-t border-[var(--color-surface-border)] text-[10px] text-[var(--color-text-muted)] flex flex-wrap justify-between gap-1">
                  <span>{m.referenced?.[0] ? `Source: ${m.referenced[0]}` : ""}</span>
                  {m.modelUsed && <span>{m.modelUsed}</span>}
                </div>
              )}
            </div>

            {m.role === "assistant" && m.id && (
              <div className="flex items-center gap-2 mt-1 px-1 text-[11px]">
                <button
                  type="button"
                  disabled={m.reportedWrong}
                  onClick={() => void handleMessageFeedback(m.id!, "report_wrong")}
                  className={`inline-flex items-center gap-1 ${
                    m.reportedWrong
                      ? "text-[var(--color-accent-orange-dark)] font-medium"
                      : "text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
                  }`}
                >
                  <Flag className="w-3 h-3" />
                  {m.reportedWrong ? "Reported" : "Report Wrong"}
                </button>
                <span className="text-[var(--color-surface-border)]">&middot;</span>
                <button
                  type="button"
                  disabled={m.escalated}
                  onClick={() => void handleMessageFeedback(m.id!, "escalate_to_teacher")}
                  className={`inline-flex items-center gap-1 ${
                    m.escalated
                      ? "text-[var(--color-accent-teal)] font-medium"
                      : "text-[var(--color-accent-purple)] hover:underline"
                  }`}
                >
                  <UserCheck className="w-3 h-3" />
                  {m.escalated ? "Sent to Teacher" : "Ask Human Teacher"}
                </button>
              </div>
            )}
          </div>
        ))}
        {sending && (
          <div className="flex items-center gap-2 text-[12px] text-[var(--color-text-muted)]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            AI Mentor is thinking...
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

      {/* Doubt Image Preview */}
      {doubtImage && (
        <div className="px-3 py-1.5 bg-[var(--color-bg-peach)] border-t border-[var(--color-surface-border)] flex items-center justify-between text-[11px]">
          <span className="truncate flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5 text-[var(--color-accent-orange)]" />
            Photo attached: {doubtImage.name}
          </span>
          <button type="button" onClick={() => setDoubtImage(null)} className="font-bold px-1">
            &times;
          </button>
        </div>
      )}

      {/* Input + Photo + Voice Mic */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
        className="p-3 border-t border-[var(--color-surface-border)] bg-[var(--color-bg-subtle)] flex items-center gap-1.5"
      >
        <label
          className="p-2.5 rounded-[8px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] hover:bg-[var(--color-bg-muted)] cursor-pointer shrink-0"
          title="Upload Photo / Handwriting Doubt"
        >
          <Camera className="w-4 h-4 text-[var(--color-accent-purple)]" />
          <input
            type="file"
            accept=".png,.jpg,.jpeg,.webp"
            className="hidden"
            onChange={(e) => setDoubtImage(e.target.files?.[0] || null)}
          />
        </label>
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
          placeholder={listening ? "Listening..." : "Ask a doubt, snap photo, or tap Mic..."}
          className="flex-1 min-w-0 px-3 py-2 rounded-[8px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[13px]"
        />
        <button
          type="submit"
          disabled={sending || (!input.trim() && !doubtImage)}
          className="p-2.5 rounded-[8px] bg-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange-dark)] disabled:opacity-50 text-[var(--color-bg-white)] shrink-0"
          title="Send"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
