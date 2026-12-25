import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Mic,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Star,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { transcribeAudioApi } from '../api';
import {
  blobToWav16kBase64,
  formatDuration,
  stripMarkdownForSpeech,
} from '../lib/audioWav';
import type {
  ChatMessage,
  OrderPreview,
  PublicUser,
  RecommendedDishCard,
  SupportQuickActionId,
  ToolTrace,
} from '../types';
import { getDishImage } from '../lib/foodImages';
import { SafeFoodImage } from './SafeFoodImage';

const STARTER_PROMPTS = [
  'Spicy veg under ₹300, no peanuts',
  'Light Jain lunch',
  'Something nice',
  'Biryani delivered fast',
];

function renderInlineBold(line: string, keyPrefix: string) {
  const parts = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-${idx}`} className="font-bold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={`${keyPrefix}-${idx}`} className="italic text-slate-600">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={`${keyPrefix}-${idx}`}
          className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] font-semibold text-slate-700"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={`${keyPrefix}-${idx}`}>{part}</span>;
  });
}

function RichMessageText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) return <div key={idx} className="h-1" />;
        const headingMatch = line.match(/^#{1,4}\s+(.*)$/);
        if (headingMatch) {
          return (
            <p key={idx} className="text-xs font-extrabold text-slate-900 pt-1">
              {renderInlineBold(headingMatch[1], `h-${idx}`)}
            </p>
          );
        }
        const bulletMatch = line.match(/^\s*[-*•]\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-0.5">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#FC8019]" />
              <p className="flex-1">{renderInlineBold(bulletMatch[1], `b-${idx}`)}</p>
            </div>
          );
        }
        return <p key={idx}>{renderInlineBold(line, `p-${idx}`)}</p>;
      })}
    </div>
  );
}

function MiniFssaiDot({ type }: { type: 'veg' | 'egg' | 'nonveg' }) {
  const border =
    type === 'veg'
      ? 'border-[#16A34A]'
      : type === 'egg'
        ? 'border-amber-500'
        : 'border-[#DC2626]';
  const fill =
    type === 'veg'
      ? 'bg-[#16A34A]'
      : type === 'egg'
        ? 'bg-amber-500'
        : 'bg-[#DC2626]';
  return (
    <span
      className={`inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-[2px] border ${border}`}
      aria-label={type}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${fill}`} />
    </span>
  );
}

function ActivityPill({ trace }: { trace: ToolTrace }) {
  const [expanded, setExpanded] = useState(false);
  const blocked = trace.status === 'blocked';
  const running = trace.status === 'running';

  return (
    <div className="rounded-xl border border-slate-200/80 bg-white text-[11px] overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left hover:bg-slate-50 cursor-pointer"
      >
        <span className="flex items-center gap-1.5 min-w-0">
          {running ? (
            <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[#FC8019]" />
          ) : blocked ? (
            <AlertTriangle className="h-3 w-3 shrink-0 text-[#DC2626]" />
          ) : (
            <Check className="h-3 w-3 shrink-0 text-[#16A34A]" />
          )}
          <span
            className={`truncate font-semibold ${
              blocked ? 'text-[#DC2626]' : 'text-slate-700'
            }`}
          >
            {trace.summary || trace.name}
          </span>
        </span>
        <span className="flex items-center gap-1 shrink-0 text-slate-400 tabular-nums">
          {typeof trace.latency_ms === 'number' && !running && (
            <span>{trace.latency_ms}ms</span>
          )}
          {expanded ? (
            <ChevronUp className="h-3 w-3" />
          ) : (
            <ChevronDown className="h-3 w-3" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="border-t border-slate-100 bg-slate-50 px-2.5 py-2 space-y-1.5 font-mono text-[10px] text-slate-600">
          <div>
            <span className="font-bold text-slate-800">{trace.name}</span>
          </div>
          <pre className="max-h-24 overflow-auto whitespace-pre-wrap break-all rounded bg-white p-1.5 border border-slate-200/60">
            {JSON.stringify(trace.args, null, 2)}
          </pre>
          {trace.output !== undefined && (
            <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-all rounded bg-white p-1.5 border border-slate-200/60">
              {typeof trace.output === 'string'
                ? trace.output
                : JSON.stringify(trace.output, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

function InlineDishCard({
  dish,
  busy,
  onAdd,
}: {
  dish: RecommendedDishCard;
  busy: boolean;
  onAdd: (dish: RecommendedDishCard) => void;
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-2 shadow-xs">
      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-slate-100">
        <SafeFoodImage
          src={getDishImage(dish.name, dish.cuisine, dish.id)}
          alt={dish.name}
          className="h-full w-full object-cover"
        />
      </div>
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center gap-1.5">
          <MiniFssaiDot type={dish.veg_type} />
          <p className="truncate text-xs font-bold text-slate-900">{dish.name}</p>
        </div>
        <p className="truncate text-[11px] text-slate-500">{dish.restaurant_name}</p>
        <div className="flex items-center gap-2 text-[11px] tabular-nums">
          <span className="font-extrabold text-slate-900">₹{dish.price}</span>
          <span className="inline-flex items-center gap-0.5 font-bold text-[#16A34A]">
            <Star className="h-2.5 w-2.5 fill-[#16A34A]" />
            {dish.rating.toFixed(1)}
          </span>
          <span className="text-slate-400">~{dish.eta_minutes}m</span>
        </div>
      </div>
      <button
        type="button"
        disabled={busy || !dish.is_open}
        onClick={() => onAdd(dish)}
        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-extrabold text-[#16A34A] transition hover:bg-[#16A34A] hover:text-white disabled:opacity-45 cursor-pointer"
      >
        {busy ? (
          <Loader2 className="h-3 w-3 animate-spin" />
        ) : (
          <>
            <Plus className="h-3 w-3" strokeWidth={2.5} />
            ADD
          </>
        )}
      </button>
    </div>
  );
}

const MAX_RECORDING_SECONDS = 20;
const MIC_BLOCKED_MESSAGE =
  'Microphone blocked — allow mic access in browser settings (or test on the published link) and try again.';

function pickSupportedRecorderMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

function pickPreferredVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  return (
    voices.find((v) => v.lang.toLowerCase() === 'en-in') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en-in')) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en-')) ||
    voices[0] ||
    null
  );
}

interface Props {
  open: boolean;
  user: PublicUser | null;
  token: string | null;
  messages: ChatMessage[];
  sending: boolean;
  cartBusyId: string | null;
  pendingPreview: OrderPreview | null;
  onClose: () => void;
  onSend: (text: string) => void;
  onReset: () => void;
  onQuickAdd: (dish: RecommendedDishCard) => void;
  onQuickAction?: (actionId: SupportQuickActionId) => void;
  onOpenAuth: () => void;
}

export function GenieDrawer({
  open,
  user,
  token,
  messages,
  sending,
  cartBusyId,
  pendingPreview,
  onClose,
  onSend,
  onReset,
  onQuickAdd,
  onQuickAction,
  onOpenAuth,
}: Props) {
  const [handsFree, setHandsFree] = useState(false);
  const handsFreeRef = useRef(false);
  useEffect(() => {
    handsFreeRef.current = handsFree;
  }, [handsFree]);
  const [input, setInput] = useState('');
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [voiceToast, setVoiceToast] = useState<string | null>(null);
  const [speakEnabled, setSpeakEnabled] = useState(false);
  const [highValueStep, setHighValueStep] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelledRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const lastSpokenIdRef = useRef<string | null>(null);

  const showVoiceToast = (message: string) => {
    setVoiceToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setVoiceToast(null);
      toastTimerRef.current = null;
    }, 5500);
  };

  const stopSpeech = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech cancel errors
      }
    }
  };

  const releaseMediaResources = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
  };

  const cancelRecording = () => {
    cancelledRef.current = true;
    const rec = recorderRef.current;
    recorderRef.current = null;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    }
    releaseMediaResources();
    chunksRef.current = [];
    setRecording(false);
    setElapsedSeconds(0);
  };

  const stopAndTranscribe = () => {
    cancelledRef.current = false;
    const rec = recorderRef.current;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        releaseMediaResources();
        setRecording(false);
      }
    } else {
      releaseMediaResources();
      setRecording(false);
    }
  };

  // Cleanup active recording/speech when drawer closes or unmounts.
  useEffect(() => {
    if (!open) {
      cancelRecording();
      stopSpeech();
    }
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, [open]);

  useEffect(() => {
    return () => {
      cancelRecording();
      stopSpeech();
    };
  }, []);

  useEffect(() => {
    setHighValueStep(false);
  }, [pendingPreview?.confirmation_id]);

  useEffect(() => {
    if (!open) return;
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Read newly completed short assistant replies aloud when speaker toggle is ON.
  useEffect(() => {
    if (!speakEnabled || !open) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const latestAssistant = [...messages]
      .reverse()
      .find((m) => m.role === 'assistant' && !m.streaming && m.text.trim().length > 0);
    if (!latestAssistant || latestAssistant.id === lastSpokenIdRef.current) return;

    lastSpokenIdRef.current = latestAssistant.id;
    const spoken = stripMarkdownForSpeech(latestAssistant.text).slice(0, 420);
    if (!spoken) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(spoken);
      const voice = pickPreferredVoice();
      if (voice) utterance.voice = voice;
      utterance.lang = voice?.lang || 'en-IN';
      utterance.rate = 1.02;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore speech synthesis errors on restricted environments
    }
  }, [messages, speakEnabled, open]);

  const toggleSpeaker = () => {
    setSpeakEnabled((prev) => {
      const next = !prev;
      if (!next) {
        stopSpeech();
      } else {
        // Mark existing messages as already seen so toggling ON only speaks new replies.
        const latest = [...messages].reverse().find((m) => m.role === 'assistant');
        lastSpokenIdRef.current = latest?.id ?? null;
      }
      return next;
    });
  };

  const startRecording = async () => {
    if (recording || transcribing || sending) return;
    if (!token) {
      showVoiceToast('Please sign in to use voice input with Genie.');
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      showVoiceToast(
        'Voice recording is not supported in this browser. Please type your craving instead.'
      );
      return;
    }

    setVoiceToast(null);
    cancelledRef.current = false;
    chunksRef.current = [];

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (
        name === 'NotAllowedError' ||
        name === 'PermissionDeniedError' ||
        name === 'SecurityError'
      ) {
        showVoiceToast(MIC_BLOCKED_MESSAGE);
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        showVoiceToast('No microphone found — connect a mic or type your craving below.');
      } else {
        showVoiceToast(MIC_BLOCKED_MESSAGE);
      }
      return;
    }

    streamRef.current = stream;
    const mimeType = pickSupportedRecorderMime();
    let recorder: MediaRecorder;
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onstop = () => {
      const wasCancelled = cancelledRef.current;
      const recordedChunks = [...chunksRef.current];
      const recMime = recorder.mimeType || mimeType || 'audio/webm';
      recorderRef.current = null;
      chunksRef.current = [];
      releaseMediaResources();
      setRecording(false);
      setElapsedSeconds(0);

      if (wasCancelled) return;

      const blob = new Blob(recordedChunks, { type: recMime });
      if (blob.size < 256) {
        showVoiceToast('Recording was too short. Tap the mic, speak, then tap Stop.');
        return;
      }

      setTranscribing(true);
      void (async () => {
        try {
          const { base64, byteLength } = await blobToWav16kBase64(blob);
          if (byteLength > 5 * 1024 * 1024) {
            showVoiceToast('Recording exceeds 5 MB. Please record a shorter clip.');
            return;
          }
          const result = await transcribeAudioApi(base64, token);
          const transcript = result.text?.trim() ?? '';
          if (!transcript) {
            showVoiceToast("Couldn't catch any speech. Please try again closer to the mic.");
            return;
          }
          const isConfirmPhrase =
            /\b(yes|confirm|place\s+(the\s+|my\s+)?order|proceed|go\s+ahead|haan|ji)\b/i.test(
              transcript
            );
          if (handsFreeRef.current && !isConfirmPhrase) {
            // Hands-free sends safe search/support queries immediately,
            // while NEVER auto-confirming or auto-placing any order.
            setInput('');
            onSend(transcript);
          } else {
            // Default review-first flow: place text into input box and focus it.
            setInput((prev) => {
              const existing = prev.trim();
              return existing ? `${existing} ${transcript}` : transcript;
            });
            window.setTimeout(() => {
              inputRef.current?.focus();
              const len = inputRef.current?.value.length ?? 0;
              inputRef.current?.setSelectionRange(len, len);
            }, 0);
            if (handsFreeRef.current && isConfirmPhrase) {
              showVoiceToast('Tap Send to confirm any order action.');
            }
          }
        } catch (err) {
          const msg =
            err instanceof Error && err.message
              ? err.message
              : 'Could not transcribe audio. Please try again or type your request.';
          showVoiceToast(msg);
        } finally {
          setTranscribing(false);
        }
      })();
    };

    recorderRef.current = recorder;
    startedAtRef.current = Date.now();
    setElapsedSeconds(0);
    setRecording(true);
    recorder.start(250);

    timerRef.current = window.setInterval(() => {
      const elapsed = (Date.now() - startedAtRef.current) / 1000;
      setElapsedSeconds(Math.min(MAX_RECORDING_SECONDS, elapsed));
      if (elapsed >= MAX_RECORDING_SECONDS) {
        stopAndTranscribe();
      }
    }, 200);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending || recording || transcribing) return;
    setInput('');
    onSend(trimmed);
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Ask Genie"
    >
      <div
        className="absolute inset-0 bg-slate-950/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="relative z-10 flex h-full w-full max-w-[440px] flex-col bg-[#F8FAFC] shadow-2xl animate-drawer-in">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/80 bg-white px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#FC8019] to-amber-500 text-white shadow-sm">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">Ask Genie</h2>
              <p className="text-[11px] text-slate-500">
                {user
                  ? `Safe ordering for ${user.diet} · ${user.city}`
                  : 'Your personal food concierge'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {user && (
              <button
                type="button"
                onClick={() => setHandsFree((v) => !v)}
                aria-pressed={handsFree}
                title={
                  handsFree
                    ? 'Hands-free voice ON (still waits for Yes before ordering)'
                    : 'Turn ON hands-free voice send'
                }
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition cursor-pointer ${
                  handsFree
                    ? 'bg-[#FC8019] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {handsFree ? 'Auto-Send' : 'Review'}
              </button>
            )}
            {user && (
              <button
                type="button"
                onClick={toggleSpeaker}
                aria-pressed={speakEnabled}
                title={speakEnabled ? 'Mute Genie voice replies' : 'Read Genie replies aloud'}
                aria-label={speakEnabled ? 'Mute Genie replies' : 'Read Genie replies aloud'}
                className={`rounded-full p-2 transition cursor-pointer ${
                  speakEnabled
                    ? 'bg-orange-50 text-[#FC8019] hover:bg-orange-100'
                    : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                }`}
              >
                {speakEnabled ? (
                  <Volume2 className="h-4 w-4" />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
              </button>
            )}
            {user && messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  stopSpeech();
                  lastSpokenIdRef.current = null;
                  onReset();
                }}
                title="Start new conversation"
                aria-label="Start new conversation"
                className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Ask Genie"
              className="rounded-full p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* Content */}
        {!user ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center space-y-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-[#FC8019] to-amber-500 text-white shadow-lg shadow-orange-500/25">
              <Sparkles className="h-8 w-8" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-extrabold text-slate-900">Meet Genie</h3>
              <p className="text-xs text-slate-500 leading-relaxed max-w-xs">
                Tell me your craving in English or Hinglish. I&apos;ll check allergens, budget, and
                ratings before adding anything to your cart.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
              className="rounded-full bg-[#FC8019] px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#E86D0A] cursor-pointer"
            >
              Sign In to Chat with Genie
            </button>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
              {messages.length === 0 ? (
                <div className="space-y-5 pt-4">
                  <div className="rounded-2xl bg-white border border-slate-200/80 p-4 space-y-2 shadow-xs">
                    <p className="text-sm font-bold text-slate-900">
                      Hi {user.name.split(' ')[0]}! What are you craving?
                    </p>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Every suggestion follows your{' '}
                      <strong className="text-slate-700 capitalize">{user.diet}</strong> profile
                      {user.allergens.length > 0
                        ? ` and blocks ${user.allergens.join(', ')}`
                        : ''}
                      . Try one of these:
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {STARTER_PROMPTS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => onSend(chip)}
                        className="rounded-full border border-orange-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-xs transition hover:border-[#FC8019] hover:bg-orange-50 hover:text-[#FC8019] cursor-pointer text-left"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col gap-2 ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    {/* Collapsible activity pills above assistant reply */}
                    {msg.role === 'assistant' && msg.traces && msg.traces.length > 0 && (
                      <div className="w-full space-y-1.5">
                        {msg.traces.map((trace) => (
                          <ActivityPill key={trace.id} trace={trace} />
                        ))}
                      </div>
                    )}

                    {/* Message bubble */}
                    <div
                      className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap ${
                        msg.role === 'user'
                          ? 'bg-slate-900 text-white rounded-br-md font-medium'
                          : msg.role === 'error'
                            ? 'bg-red-50 border border-red-200 text-[#DC2626] font-medium'
                            : 'bg-white border border-slate-200/80 text-slate-800 rounded-bl-md shadow-xs'
                      }`}
                    >
                      {msg.text ? (
                        msg.role === 'assistant' ? (
                          <RichMessageText text={msg.text} />
                        ) : (
                          msg.text
                        )
                      ) : msg.streaming ? (
                        <span className="inline-flex items-center gap-1.5 text-slate-400">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FC8019]" />
                          Checking safe kitchens…
                        </span>
                      ) : null}
                    </div>

                    {/* 1-click WEBSITE_SUPPORT quick-fix action buttons */}
                    {msg.role === 'assistant' &&
                      msg.quickActions &&
                      msg.quickActions.length > 0 &&
                      onQuickAction && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {msg.quickActions.map((act) => (
                            <button
                              key={act.id}
                              type="button"
                              onClick={() => onQuickAction(act.id)}
                              className="rounded-full border border-[#FC8019]/50 bg-orange-50 px-3 py-1 text-[11px] font-bold text-[#FC8019] transition hover:bg-[#FC8019] hover:text-white cursor-pointer"
                            >
                              {act.label}
                            </button>
                          ))}
                        </div>
                      )}

                    {/* Inline mini dish cards */}
                    {msg.role === 'assistant' && msg.dishes && msg.dishes.length > 0 && (
                      <div className="w-full space-y-2 pt-0.5">
                        {msg.dishes.map((dish) => (
                          <InlineDishCard
                            key={dish.id}
                            dish={dish}
                            busy={cartBusyId === dish.id}
                            onAdd={onQuickAdd}
                          />
                        ))}
                      </div>
                    )}

                    {/* Inline Order Preview Actions */}
                    {msg.role === 'assistant' && msg.preview && (
                      <div className="w-full rounded-2xl border-2 border-[#FC8019]/40 bg-orange-50/70 p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between text-xs font-extrabold text-slate-900">
                          <span>Ready to place order</span>
                          <span className="tabular-nums text-[#FC8019]">
                            ₹{msg.preview.total.toLocaleString('en-IN')}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600">
                          Delivering to: {msg.preview.delivery_address} · ~{msg.preview.eta_minutes}{' '}
                          mins
                        </p>

                        {msg.preview.requires_high_value_confirm && !highValueStep ? (
                          <button
                            type="button"
                            disabled={sending}
                            onClick={() => setHighValueStep(true)}
                            className="w-full rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-white hover:bg-amber-600 cursor-pointer"
                          >
                            Over ₹2,000 — Click to Double-Confirm
                          </button>
                        ) : (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={sending}
                              onClick={() =>
                                onSend(
                                  msg.preview?.requires_high_value_confirm
                                    ? `Yes, I confirm placing this high-value order over Rs 2000 with confirmation_id ${msg.preview.confirmation_id}`
                                    : `Yes, confirm and place the order with confirmation_id ${msg.preview?.confirmation_id}`
                                )
                              }
                              className="flex-1 rounded-xl bg-[#16A34A] px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                            >
                              {msg.preview.requires_high_value_confirm
                                ? 'Yes, Confirm Over ₹2,000'
                                : 'Confirm Order (Yes)'}
                            </button>
                            <button
                              type="button"
                              disabled={sending}
                              onClick={() => onSend('Let me change an item first')}
                              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              Change
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
              <div ref={endRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={handleSubmit}
              className="border-t border-slate-200 bg-white p-3.5 space-y-2"
            >
              {voiceToast && (
                <div
                  role="alert"
                  className="flex items-start justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900"
                >
                  <span>{voiceToast}</span>
                  <button
                    type="button"
                    onClick={() => setVoiceToast(null)}
                    aria-label="Dismiss voice notice"
                    className="shrink-0 rounded p-0.5 text-amber-700 hover:bg-amber-100 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {recording ? (
                <div className="flex items-center gap-2 rounded-full border border-red-200 bg-red-50/70 pl-3.5 pr-1.5 py-1.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#DC2626] animate-pulse"
                    aria-hidden="true"
                  />
                  <span className="flex-1 text-xs font-semibold text-slate-800 tabular-nums">
                    Recording · {formatDuration(elapsedSeconds)}{' '}
                    <span className="text-slate-400 font-normal">
                      / {formatDuration(MAX_RECORDING_SECONDS)}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={cancelRecording}
                    title="Cancel recording"
                    aria-label="Cancel recording"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-white hover:text-slate-900 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={stopAndTranscribe}
                    title="Stop and transcribe"
                    aria-label="Stop recording and transcribe"
                    className="flex h-8 items-center gap-1.5 rounded-full bg-[#DC2626] px-3 text-[11px] font-bold text-white transition hover:bg-red-700 cursor-pointer"
                  >
                    <Square className="h-3 w-3 fill-white" />
                    Stop
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 pl-4 pr-1.5 py-1.5 focus-within:border-[#FC8019] focus-within:bg-white focus-within:ring-2 focus-within:ring-orange-500/15">
                  <input
                    ref={inputRef}
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    disabled={sending || transcribing}
                    placeholder={
                      transcribing ? 'Transcribing your voice…' : 'Ask Genie for a meal…'
                    }
                    className="w-full min-w-0 bg-transparent text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none disabled:opacity-60"
                  />
                  <button
                    type="button"
                    disabled={sending || transcribing}
                    onClick={() => void startRecording()}
                    title={transcribing ? 'Transcribing audio…' : 'Tap to speak your craving'}
                    aria-label={transcribing ? 'Transcribing audio' : 'Start voice recording'}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-200 hover:text-slate-900 disabled:opacity-50 cursor-pointer"
                  >
                    {transcribing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FC8019]" />
                    ) : (
                      <Mic className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="submit"
                    disabled={!input.trim() || sending || transcribing}
                    aria-label="Send message"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FC8019] text-white transition hover:bg-[#E86D0A] disabled:opacity-40 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </form>
          </>
        )}
      </aside>
    </div>
  );
}
