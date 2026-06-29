import {
  BellRing,
  Clock,
  LoaderCircle,
  Mic,
  MicOff,
  MonitorUp,
  MousePointer2,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Users,
  Video,
  VideoOff,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { verifyDuel, verifyProvider } from "./api/client.ts";
import { startAsrSse, type TranscriptStreamController } from "./api/sse.ts";
import { SlideCanvas, type SlideCanvasHandle } from "./components/SlideCanvas.tsx";
import { demoDuelResponse, demoTranscriptChunks } from "./demo/demoScript.ts";
import { NORTHSTAR_SCENARIO_ID, northstarSlide } from "./demo/demoSlides.ts";
import {
  DEMO_CLIP_PAUSE_MS,
  DEMO_FIRST_CLIP_LEAD_MS,
  DEMO_HOLD_AFTER_VERIFY_MS,
  DEMO_RECORDING_CLIP_PAUSE_MS,
  DEMO_RECORDING_PREROLL_MS,
  chunksForClipRange,
  demoAudioClips,
  demoRecordingConfig,
  type DemoAudioClip,
} from "./demo/demoTimeline.ts";
import type { ProviderRun, TranscriptChunk, VerifyDuelResponse, VerifyRequest } from "./schemas/shared.ts";
import "./styles/app.css";

type VerifyState = "idle" | "loading" | "ready" | "error";
type RecordingRole = "hero" | "foil";
type VerificationFocus = "speed" | "cost";
type TranscriptStatus = "idle" | "connecting" | "streaming" | "replay" | "complete" | "error";
type MockCursorState = {
  visible: boolean;
  active: boolean;
  target: VerificationFocus | null;
};

type Participant = {
  id: string;
  name: string;
  role: string;
  initials: string;
  speaker: string;
  muted: boolean;
  cameraOn: boolean;
  isYou?: boolean;
};

type ClaimSource = {
  speaker: string;
  timestamp: string;
  text: string;
};

type AudioWindow = Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext };

const participants: Participant[] = [
  {
    id: "pm",
    name: "Mike Chen",
    role: "Product Manager",
    initials: "MC",
    speaker: "Mike",
    muted: false,
    cameraOn: true,
    isYou: true,
  },
  {
    id: "eng",
    name: "Evan Rao",
    role: "Engineer",
    initials: "ER",
    speaker: "Evan",
    muted: false,
    cameraOn: true,
  },
  {
    id: "participant-a",
    name: "Participant A",
    role: "Claims Ops",
    initials: "A",
    speaker: "Participant A",
    muted: true,
    cameraOn: false,
  },
  {
    id: "participant-b",
    name: "Participant B",
    role: "Legal",
    initials: "B",
    speaker: "Participant B",
    muted: true,
    cameraOn: false,
  },
  {
    id: "participant-c",
    name: "Participant C",
    role: "Sales",
    initials: "C",
    speaker: "Participant C",
    muted: true,
    cameraOn: false,
  },
  {
    id: "participant-d",
    name: "Participant D",
    role: "Support",
    initials: "D",
    speaker: "Participant D",
    muted: true,
    cameraOn: false,
  },
];

const upsertChunk = (chunks: TranscriptChunk[], chunk: TranscriptChunk) => {
  const next = [...chunks];
  const existingIndex = next.findIndex((existing) => existing.id === chunk.id);
  if (existingIndex >= 0) {
    next[existingIndex] = chunk;
  } else {
    next.push(chunk);
  }
  return next.sort((left, right) => left.startMs - right.startMs);
};

const createRequestId = () => {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `verify-${Date.now()}`;
};

const getRecordingRole = (): RecordingRole | null => {
  const value = new URLSearchParams(window.location.search).get("recording");
  return value === "hero" || value === "foil" ? value : null;
};

const isReplayQuery = () => new URLSearchParams(window.location.search).get("replay") === "1";
const isAutoDemoQuery = () => new URLSearchParams(window.location.search).get("auto") === "1";
const isAutoStartDemoQuery = () => new URLSearchParams(window.location.search).get("autostart") === "1";
const isAudioDemoQuery = () => new URLSearchParams(window.location.search).get("audio") === "1";

const getAsrMode = (forceReplay: boolean) => {
  if (forceReplay) {
    return "replay";
  }
  return new URLSearchParams(window.location.search).get("asr") === "live" ? "live" : "replay";
};

const formatElapsed = (ms: number) => {
  const totalTenths = Math.max(0, Math.floor(ms / 100));
  const minutes = Math.floor(totalTenths / 600);
  const seconds = Math.floor((totalTenths % 600) / 10);
  const tenths = totalTenths % 10;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${tenths}`;
};

const formatTranscriptTime = (value: number) => {
  const seconds = Math.floor(value / 1000);
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
};

const formatRunTime = (run: ProviderRun | null) => {
  if (!run) {
    return "--";
  }
  return run.trace.totalMs < 10_000 ? `${(run.trace.totalMs / 1000).toFixed(1)}s` : `${Math.round(run.trace.totalMs / 1000)}s`;
};

const waitMs = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

const chunkForClip = (clip: DemoAudioClip) => demoTranscriptChunks.find((chunk) => chunk.id === clip.chunkId) ?? null;

const includesSpeedClaim = (text: string) => {
  const lower = text.toLowerCase();
  return lower.includes("2.5x") || lower.includes("faster") || lower.includes("speedup");
};

const includesCostClaim = (text: string) => {
  const lower = text.toLowerCase();
  return lower.includes("cost") || lower.includes("1.5x") || lower.includes("expensive");
};

const transcriptForVerification = (chunks: TranscriptChunk[], focus: VerificationFocus) => {
  const sourceChunks = chunks.length > 0 ? chunks : demoTranscriptChunks;

  if (focus === "speed") {
    const speedClaimIndex = sourceChunks.findIndex((chunk) => chunk.speaker === "Evan" && includesSpeedClaim(chunk.text));
    return speedClaimIndex >= 0 ? sourceChunks.slice(0, speedClaimIndex + 1) : demoTranscriptChunks.slice(0, 2);
  }

  return sourceChunks;
};

const claimSourcesFrom = (chunks: TranscriptChunk[], focus: VerificationFocus): ClaimSource[] => {
  const finalChunks = chunks.filter((chunk) => chunk.isFinal && chunk.text.trim().length > 0);
  const speakerClaims = finalChunks.filter((chunk) => {
    if (chunk.speaker !== "Evan") {
      return false;
    }
    return focus === "speed" ? includesSpeedClaim(chunk.text) && !includesCostClaim(chunk.text) : includesCostClaim(chunk.text);
  });
  const selected = (speakerClaims.length > 0 ? speakerClaims : finalChunks).slice(-2);

  return selected.map((chunk) => ({
    speaker: chunk.speaker,
    timestamp: formatTranscriptTime(chunk.startMs),
    text: chunk.text,
  }));
};

const playVerificationChime = () => {
  try {
    const AudioContextConstructor = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
    if (!AudioContextConstructor) {
      return;
    }

    const context = new AudioContextConstructor();
    const start = context.currentTime;
    [880, 1175].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const offset = index * 0.14;
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, start + offset);
      gain.gain.setValueAtTime(0.0001, start + offset);
      gain.gain.exponentialRampToValueAtTime(0.14, start + offset + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.18);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start + offset);
      oscillator.stop(start + offset + 0.2);
    });
    window.setTimeout(() => void context.close(), 700);
  } catch {
    // The visual overlay still carries the cue if a browser blocks audio.
  }
};

function RecordingTimer({ active, elapsedMs }: { active: boolean; elapsedMs: number }) {
  return (
    <span className={`recording-timer ${active ? "timer-running" : ""}`}>
      <Clock size={16} />
      {formatElapsed(elapsedMs)}
    </span>
  );
}

function ParticipantTile({ participant, active }: { participant: Participant; active: boolean }) {
  return (
    <article className={`participant-tile ${active ? "active-speaker" : ""} ${participant.isYou ? "self-tile" : ""}`}>
      <div className="participant-avatar">{participant.initials}</div>
      <div className="participant-copy">
        <strong>{participant.name}</strong>
        <span>{participant.role}</span>
        {participant.isYou ? <em>(You)</em> : null}
      </div>
      <div className="participant-icons">
        {participant.muted ? <MicOff size={14} /> : <Mic size={14} />}
        {participant.cameraOn ? <Video size={14} /> : <VideoOff size={14} />}
      </div>
    </article>
  );
}

function ClaimPulseOverlay({
  run,
  loading,
  elapsedMs,
  hasVerified,
  claimSources,
  providerLabel,
}: {
  run: ProviderRun | null;
  loading: boolean;
  elapsedMs: number;
  hasVerified: boolean;
  claimSources: ClaimSource[];
  providerLabel: string;
}) {
  if (loading) {
    return (
      <section className="claimpulse-overlay checking" aria-live="polite">
        <div className="overlay-kicker">
          <LoaderCircle className="spin" size={17} />
          ClaimPulse is checking
          <span>{formatElapsed(elapsedMs)}</span>
        </div>
        <h2>Transcript and shared screen captured</h2>
        <div className="overlay-steps">
          <span>{providerLabel}</span>
          <span>Evidence agents</span>
          <span>Verdict synthesis</span>
        </div>
      </section>
    );
  }

  const verdict = run?.verdict;
  if (!hasVerified || !verdict) {
    return (
      <div className="armed-pill">
        <ShieldCheck size={15} />
        ClaimPulse armed
      </div>
    );
  }

  const isSupported = verdict.label === "SUPPORTED";

  return (
    <section className={`claimpulse-overlay verdict-${verdict.label.toLowerCase()}`} aria-live="polite">
      <div className="overlay-kicker">
        {isSupported ? <ShieldCheck size={17} /> : <BellRing size={17} />}
        {isSupported ? "ClaimPulse verified" : "ClaimPulse correction"}
        <span>{verdict.label.replace("_", " ")}</span>
      </div>
      <h2>{verdict.oneLine}</h2>
      {claimSources.length > 0 ? (
        <div className="overlay-claim-source">
          <strong>Claim source</strong>
          {claimSources.map((source) => (
            <span key={`${source.speaker}-${source.timestamp}`}>
              {source.speaker} · {source.timestamp}: "{source.text}"
            </span>
          ))}
        </div>
      ) : null}
      <p>{verdict.because[0]}</p>
      <div className="overlay-evidence">
        {verdict.evidence.slice(0, 2).map((item) => (
          <article key={item.id}>
            <strong>{item.title}</strong>
            <span>{item.quote}</span>
          </article>
        ))}
      </div>
    </section>
  );
}

function ProviderMeter({
  hero,
  foil,
  focused,
  recordingRole,
}: {
  hero: ProviderRun | null;
  foil: ProviderRun | null;
  focused: ProviderRun | null;
  recordingRole: RecordingRole | null;
}) {
  const primary = recordingRole ? focused : hero;
  const label = recordingRole ? demoRecordingConfig[recordingRole].laneLabel : "Cerebras Gemma";

  return (
    <section className="claimpulse-meter" aria-label="ClaimPulse provider status">
      <div className="meter-title">
        <Zap size={16} />
        <span>{label}</span>
      </div>
      <div className="meter-row">
        <span>{primary?.providerLabel ?? "Waiting"}</span>
        <strong>{formatRunTime(primary)}</strong>
      </div>
      {!recordingRole && foil ? (
        <div className="meter-row muted">
          <span>{foil.providerLabel}</span>
          <strong>{formatRunTime(foil)}</strong>
        </div>
      ) : null}
    </section>
  );
}

function MockCursor({ state }: { state: MockCursorState }) {
  if (!state.visible) {
    return null;
  }

  return (
    <div className={`mock-cursor target-${state.target ?? "none"} ${state.active ? "clicking" : ""}`}>
      <MousePointer2 size={24} />
    </div>
  );
}

function App() {
  const recordingRole = getRecordingRole();
  const forceReplay = isReplayQuery();
  const autoDemo = isAutoDemoQuery();
  const autoStartDemo = isAutoStartDemoQuery();
  const useAudioDemo = recordingRole !== null || isAudioDemoQuery() || autoDemo;
  const asrMode = getAsrMode(forceReplay);
  const slideRef = useRef<SlideCanvasHandle | null>(null);
  const streamRef = useRef<TranscriptStreamController | null>(null);
  const verifyAbortRef = useRef<AbortController | null>(null);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const currentAudioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioBufferCacheRef = useRef<Map<string, Promise<AudioBuffer>>>(new Map());
  const demoRunTokenRef = useRef(0);
  const autoStartedRef = useRef(false);
  const startDemoRef = useRef<(() => void) | null>(null);
  const [transcriptChunks, setTranscriptChunks] = useState<TranscriptChunk[]>([]);
  const [playedClipIds, setPlayedClipIds] = useState<string[]>([]);
  const [previousVerifyClipIndex, setPreviousVerifyClipIndex] = useState(0);
  const [streamStatus, setStreamStatus] = useState<TranscriptStatus>("idle");
  const [verifyState, setVerifyState] = useState<VerifyState>("ready");
  const [duelResponse, setDuelResponse] = useState<VerifyDuelResponse | null>(demoDuelResponse);
  const [focusedRun, setFocusedRun] = useState<ProviderRun | null>(
    recordingRole ? demoDuelResponse[recordingRole] : null,
  );
  const [demoStartedAt, setDemoStartedAt] = useState<number | null>(null);
  const [demoElapsedMs, setDemoElapsedMs] = useState(0);
  const [verifyStartedAt, setVerifyStartedAt] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [lastVerifiedMs, setLastVerifiedMs] = useState<number | null>(null);
  const [hasVerified, setHasVerified] = useState(false);
  const [verificationFocus, setVerificationFocus] = useState<VerificationFocus>("speed");
  const [activeClaimFocus, setActiveClaimFocus] = useState<VerificationFocus>("speed");
  const [chimePulse, setChimePulse] = useState(false);
  const [mockCursor, setMockCursor] = useState<MockCursorState>({
    visible: false,
    active: false,
    target: null,
  });

  useEffect(
    () => () => {
      streamRef.current?.close();
      verifyAbortRef.current?.abort();
      currentAudioRef.current?.pause();
      try {
        currentAudioSourceRef.current?.stop();
      } catch {
        // Already stopped.
      }
      currentAudioSourceRef.current = null;
      void audioContextRef.current?.close();
      demoRunTokenRef.current += 1;
    },
    [],
  );

  useEffect(() => {
    if (demoStartedAt === null) {
      return;
    }

    const interval = window.setInterval(() => {
      setDemoElapsedMs(performance.now() - demoStartedAt);
    }, 100);

    return () => window.clearInterval(interval);
  }, [demoStartedAt]);

  useEffect(() => {
    if (verifyState !== "loading" || verifyStartedAt === null) {
      return;
    }

    const interval = window.setInterval(() => {
      setElapsedMs(performance.now() - verifyStartedAt);
    }, 100);

    return () => window.clearInterval(interval);
  }, [verifyStartedAt, verifyState]);

  const triggerCorrectionCue = () => {
    playVerificationChime();
    setChimePulse(true);
    window.setTimeout(() => setChimePulse(false), 1800);
  };

  const getDemoAudioContext = async () => {
    const AudioContextConstructor = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
    if (!AudioContextConstructor) {
      throw new Error("Web Audio unavailable");
    }

    if (!audioContextRef.current || audioContextRef.current.state === "closed") {
      audioContextRef.current = new AudioContextConstructor();
    }

    if (audioContextRef.current.state === "suspended") {
      await Promise.race([audioContextRef.current.resume().catch(() => undefined), waitMs(250)]);
    }

    return audioContextRef.current;
  };

  const loadAudioBuffer = (context: AudioContext, src: string) => {
    const cached = audioBufferCacheRef.current.get(src);
    if (cached) {
      return cached;
    }

    const promise = fetch(src)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Audio request failed with ${response.status}`);
        }
        return response.arrayBuffer();
      })
      .then((buffer) => context.decodeAudioData(buffer));
    audioBufferCacheRef.current.set(src, promise);
    return promise;
  };

  const playClipBuffer = async (clip: DemoAudioClip, token: number) => {
    const context = await getDemoAudioContext();
    const buffer = await loadAudioBuffer(context, clip.src);
    if (demoRunTokenRef.current !== token) {
      return;
    }

    await new Promise<void>((resolve) => {
      const source = context.createBufferSource();
      let settled = false;
      const finish = () => {
        if (settled) {
          return;
        }
        settled = true;
        window.clearTimeout(timeout);
        if (currentAudioSourceRef.current === source) {
          currentAudioSourceRef.current = null;
        }
        resolve();
      };
      const timeout = window.setTimeout(finish, clip.durationMs + 5_000);

      source.buffer = buffer;
      source.connect(context.destination);
      source.onended = finish;
      currentAudioSourceRef.current = source;
      source.start();
    });
  };

  const revealClipTranscript = (clip: DemoAudioClip) => {
    const chunk = chunkForClip(clip);
    if (!chunk) {
      return;
    }

    setTranscriptChunks((current) => upsertChunk(current, chunk));
    setPlayedClipIds((current) => (current.includes(clip.id) ? current : [...current, clip.id]));
    setStreamStatus("replay");
  };

  const playDemoClip = async (clip: DemoAudioClip, token: number) => {
    if (demoRunTokenRef.current !== token) {
      return;
    }

    revealClipTranscript(clip);

    try {
      await playClipBuffer(clip, token);
      return;
    } catch {
      // Fall back to a normal audio element if Web Audio is unavailable.
    }

    await new Promise<void>((resolve) => {
      const audio = new Audio(clip.src);
      currentAudioRef.current = audio;
      audio.onended = () => resolve();
      audio.onerror = () => {
        window.setTimeout(resolve, clip.durationMs);
      };
      void audio.play().catch(() => {
        window.setTimeout(resolve, clip.durationMs);
      });
    });
  };

  const showMockClick = async (target: VerificationFocus) => {
    setMockCursor({ visible: true, active: false, target });
    await waitMs(220);
    setMockCursor({ visible: true, active: true, target });
    await waitMs(180);
    setMockCursor({ visible: false, active: false, target: null });
  };

  const waitForVisibleProviderDuration = async (run: ProviderRun | null, startedAt: number) => {
    if (!recordingRole || !run) {
      return;
    }

    const remainingMs = Math.max(0, run.trace.totalMs - (performance.now() - startedAt));
    if (remainingMs > 0) {
      await waitMs(remainingMs);
    }
  };

  const resetDemoState = () => {
    demoRunTokenRef.current += 1;
    streamRef.current?.close();
    currentAudioRef.current?.pause();
    try {
      currentAudioSourceRef.current?.stop();
    } catch {
      // Already stopped.
    }
    currentAudioSourceRef.current = null;
    setTranscriptChunks([]);
    setPlayedClipIds([]);
    setPreviousVerifyClipIndex(0);
    const startedAt = performance.now();
    setDemoStartedAt(startedAt);
    setDemoElapsedMs(0);
    setLastVerifiedMs(null);
    setHasVerified(false);
    setVerificationFocus("speed");
    setActiveClaimFocus("speed");
    setMockCursor({ visible: false, active: false, target: null });
    setStreamStatus("connecting");
  };

  const runAudioDemoSequence = async (token: number, shouldAutoVerify: boolean) => {
    try {
      await getDemoAudioContext();
    } catch {
      // HTMLAudioElement fallback inside playDemoClip will report if playback is blocked.
    }
    const clipPauseMs = recordingRole ? DEMO_RECORDING_CLIP_PAUSE_MS : DEMO_CLIP_PAUSE_MS;
    await waitMs(recordingRole ? DEMO_RECORDING_PREROLL_MS : DEMO_FIRST_CLIP_LEAD_MS);
    let lastVerifyClipIndex = 0;

    for (let index = 0; index < demoAudioClips.length; index += 1) {
      const clip = demoAudioClips[index];
      if (!clip || demoRunTokenRef.current !== token) {
        return;
      }

      await playDemoClip(clip, token);
      if (demoRunTokenRef.current !== token) {
        return;
      }

      if (clip.verifyAfter && shouldAutoVerify) {
        await waitMs(clipPauseMs);
        await showMockClick(clip.verifyAfter);
        await handleVerify(
          clip.verifyAfter,
          demoAudioClips.slice(0, index + 1).map((playedClip) => playedClip.id),
          lastVerifyClipIndex,
        );
        lastVerifyClipIndex = index + 1;
        await waitMs(DEMO_HOLD_AFTER_VERIFY_MS);
      } else if (index < demoAudioClips.length - 1) {
        await waitMs(clipPauseMs);
      }
    }

    if (demoRunTokenRef.current === token) {
      setStreamStatus("complete");
    }
  };

  const handleStartDemo = () => {
    resetDemoState();

    if (useAudioDemo) {
      const token = demoRunTokenRef.current;
      void runAudioDemoSequence(token, autoDemo);
      return;
    }

    streamRef.current = startAsrSse({
      scenarioId: NORTHSTAR_SCENARIO_ID,
      mode: asrMode,
      replayChunks: demoTranscriptChunks,
      replayIntervalMs: 1100,
      onOpen: (mode) => {
        setStreamStatus(mode === "replay" ? "replay" : "streaming");
      },
      onChunk: (chunk) => {
        setTranscriptChunks((current) => upsertChunk(current, chunk));
      },
      onDone: () => {
        setStreamStatus("complete");
      },
      onError: () => {
        setStreamStatus("error");
      },
    });
  };

  const handleVerify = async (
    focusOverride: VerificationFocus = verificationFocus,
    playedClipIdsOverride: string[] = playedClipIds,
    previousVerifyClipIndexOverride = previousVerifyClipIndex,
  ) => {
    verifyAbortRef.current?.abort();
    const controller = new AbortController();
    verifyAbortRef.current = controller;
    const requestId = createRequestId();
    const capturedAtMs = Date.now();
    const currentFocus = focusOverride;
    const audioTranscriptSource = transcriptChunks.length > 0 ? transcriptChunks : demoTranscriptChunks;
    const audioTranscriptWindow = chunksForClipRange(
      audioTranscriptSource,
      playedClipIdsOverride,
      previousVerifyClipIndexOverride,
    );
    const transcriptWindow =
      useAudioDemo && audioTranscriptWindow.length > 0
        ? audioTranscriptWindow
        : transcriptForVerification(transcriptChunks, currentFocus);
    const request: VerifyRequest = {
      requestId,
      scenarioId: NORTHSTAR_SCENARIO_ID,
      verifyClickedAtMs: capturedAtMs,
      transcriptWindow,
      slideImage: {
        slideId: northstarSlide.id,
        mimeType: "image/png",
        dataUrl: slideRef.current?.toDataUrl() ?? "",
        capturedAtMs: performance.now(),
      },
      mode: forceReplay ? "replay" : recordingRole || streamStatus === "streaming" ? "live" : "replay",
    };

    setVerifyState("loading");
    setHasVerified(false);
    setActiveClaimFocus(currentFocus);
    const startedAt = performance.now();
    setVerifyStartedAt(startedAt);
    setElapsedMs(0);
    setLastVerifiedMs(null);

    try {
      if (recordingRole) {
        const run = await verifyProvider(recordingRole, request, controller.signal);
        await waitForVisibleProviderDuration(run, startedAt);
        setFocusedRun(run);
      } else {
        const response = await verifyDuel(request, controller.signal);
        await waitForVisibleProviderDuration(response.hero, startedAt);
        setDuelResponse(response);
      }
      const completedMs = performance.now() - startedAt;
      setElapsedMs(completedMs);
      setLastVerifiedMs(completedMs);
      setVerifyState("ready");
      setHasVerified(true);
      if (useAudioDemo) {
        setPreviousVerifyClipIndex(playedClipIdsOverride.length);
      }
      if (currentFocus === "speed") {
        setVerificationFocus("cost");
      }
      triggerCorrectionCue();
    } catch {
      if (controller.signal.aborted) {
        return;
      }
      const completedMs = performance.now() - startedAt;
      setElapsedMs(completedMs);
      setLastVerifiedMs(completedMs);
      setDuelResponse({ ...demoDuelResponse, requestId });
      if (recordingRole) {
        setFocusedRun(demoDuelResponse[recordingRole]);
      }
      setVerifyState("error");
      setHasVerified(true);
      triggerCorrectionCue();
    } finally {
      if (verifyAbortRef.current === controller) {
        verifyAbortRef.current = null;
      }
    }
  };

  startDemoRef.current = handleStartDemo;

  useEffect(() => {
    if (!autoStartDemo || autoStartedRef.current) {
      return;
    }

    autoStartedRef.current = true;
    const timeout = window.setTimeout(() => startDemoRef.current?.(), 350);
    return () => window.clearTimeout(timeout);
  }, [autoStartDemo]);

  const hasTranscript = transcriptChunks.length > 0;
  const isVerifying = verifyState === "loading";
  const latestSpeaker = transcriptChunks.at(-1)?.speaker ?? "Mike";
  const transcriptSource = transcriptChunks.length > 0 ? transcriptChunks : demoTranscriptChunks;
  const hasSpeedClaim = transcriptSource.some((chunk) => chunk.speaker === "Evan" && includesSpeedClaim(chunk.text));
  const hasCostClaim = transcriptSource.some((chunk) => chunk.speaker === "Evan" && includesCostClaim(chunk.text));
  const canVerifyClaim = verificationFocus === "speed" ? hasSpeedClaim : hasCostClaim;
  const claimSources = claimSourcesFrom(transcriptSource, activeClaimFocus);
  const activeHeroRun = recordingRole ? focusedRun : duelResponse?.hero ?? null;
  const activeFoilRun = recordingRole ? null : duelResponse?.foil ?? null;
  const activeProviderLabel = recordingRole ? demoRecordingConfig[recordingRole].laneLabel : "Cerebras Gemma 4";
  const appClassName = recordingRole ? `app-shell meeting-app recording-shell recording-${recordingRole}` : "app-shell meeting-app";
  const verifyButtonText = isVerifying
    ? "Verifying Claim"
    : activeClaimFocus === "cost" && lastVerifiedMs !== null
      ? `Verified in ${(lastVerifiedMs / 1000).toFixed(1)}s`
      : "Verify Claim";

  return (
    <main className={appClassName}>
      <header className="meeting-topbar">
        <div className="meeting-title-block">
          <span className="meeting-dot" />
          <h1>Weekly Product Standup</h1>
        </div>

        {recordingRole ? <div className="recording-provider-name">{demoRecordingConfig[recordingRole].providerName}</div> : null}

        <div className="meeting-status-cluster">
          <RecordingTimer active={demoStartedAt !== null} elapsedMs={demoElapsedMs} />
        </div>
      </header>

      <section className="meeting-stage">
        <section className="shared-screen-panel" aria-label="Shared screen">
          <div className="share-strip">
            <span>
              <MonitorUp size={16} />
              Mike Chen is sharing
            </span>
            <strong>Arbor Labs standup deck</strong>
          </div>

          <div className="shared-screen-frame">
            <SlideCanvas ref={slideRef} slide={northstarSlide} />
            <ClaimPulseOverlay
              run={activeHeroRun}
              loading={isVerifying}
              elapsedMs={elapsedMs}
              hasVerified={hasVerified}
              claimSources={claimSources}
              providerLabel={activeProviderLabel}
            />
            {chimePulse ? (
              <div className="chime-toast">
                <BellRing size={16} />
                ClaimPulse chime
              </div>
            ) : null}
          </div>
        </section>

        <aside className="participant-rail" aria-label="Meeting participants">
          <div className="participant-rail-header">
            <span>
              <Users size={15} />
              Participants
            </span>
            <strong>{participants.length}</strong>
          </div>
          {participants.map((participant) => (
            <ParticipantTile
              key={participant.id}
              participant={participant}
              active={participant.speaker === latestSpeaker}
            />
          ))}
          <ProviderMeter
            hero={duelResponse?.hero ?? null}
            foil={activeFoilRun}
            focused={focusedRun}
            recordingRole={recordingRole}
          />
        </aside>
      </section>

      <footer className="meeting-toolbar" aria-label="Meeting controls">
        <button className="meeting-tool" type="button" aria-label="Mute microphone">
          <Mic size={18} />
          <span>Mute</span>
        </button>
        <button className="meeting-tool" type="button" aria-label="Toggle camera">
          <Video size={18} />
          <span>Camera</span>
        </button>
        <button className="meeting-tool share-tool" type="button" aria-label="Share screen">
          <MonitorUp size={18} />
          <span>Share Screen</span>
        </button>
        <button
          className="meeting-tool"
          type="button"
          data-testid="start-audio-button"
          aria-label={hasTranscript ? "Restart transcript" : "Start transcript"}
          onClick={handleStartDemo}
        >
          {hasTranscript ? <RotateCcw size={18} /> : <Play size={18} />}
          <span>{hasTranscript ? "Restart Transcript" : "Start Transcript"}</span>
        </button>
        <button
          className="verify-claim-button"
          type="button"
          data-testid="verify-claim-button"
          disabled={!hasTranscript || !canVerifyClaim || isVerifying}
          onClick={() => void handleVerify()}
        >
          {isVerifying ? (
            <LoaderCircle className="spin" size={19} />
          ) : activeClaimFocus === "cost" && hasVerified ? (
            <ShieldAlert size={19} />
          ) : (
            <ShieldCheck size={19} />
          )}
          <span>{verifyButtonText}</span>
        </button>
      </footer>
      <MockCursor state={mockCursor} />
    </main>
  );
}

export default App;
