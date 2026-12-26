import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ConnectionQuality,
  ConnectionState,
  Room,
  RoomEvent,
  Track,
  type Participant,
  type RemoteParticipant,
  type RemoteTrack,
} from "livekit-client";
import { useAuth } from "../auth/AuthContext";
import { useToast } from "../components/Toast";
import { useSocket } from "./SocketContext";

export interface ActiveVoiceChannelInfo {
  id: string;
  name: string;
  description?: string;
  serverId?: string;
  serverName?: string;
  iconKey?: string;
  maxParticipants: number;
  ownerId?: string;
  inviteCode?: string;
}

export interface LiveParticipantView {
  identity: string;
  displayName: string;
  playerId: string;
  avatarKey: string;
  isLocal: boolean;
  isMicEnabled: boolean;
  isSpeaking: boolean;
  connectionQuality: string;
}

export interface VoiceShortcutsConfig {
  toggleMute: string; // e.g. "Alt+M"
  toggleDeafen: string; // e.g. "Alt+D"
  pushToTalk: string; // e.g. "Alt+V"
  pttEnabled: boolean;
}

const DEFAULT_SHORTCUTS: VoiceShortcutsConfig = {
  toggleMute: "Alt+M",
  toggleDeafen: "Alt+D",
  pushToTalk: "Alt+V",
  pttEnabled: false,
};

const SHORTCUTS_KEY = "ragnarok-voice-shortcuts";
const VOLUMES_KEY = "ragnarok-voice-local-volumes";
const LOCAL_MUTES_KEY = "ragnarok-voice-local-mutes";

function parseParticipantMeta(raw?: string): { playerId: string; avatarKey: string } {
  if (!raw) return { playerId: "", avatarKey: "pixel-1" };
  try {
    const parsed = JSON.parse(raw) as { playerId?: unknown; avatarKey?: unknown };
    return {
      playerId: typeof parsed.playerId === "string" ? parsed.playerId : "",
      avatarKey: typeof parsed.avatarKey === "string" ? parsed.avatarKey : "pixel-1",
    };
  } catch {
    return { playerId: "", avatarKey: "pixel-1" };
  }
}

function qualityLabel(q: ConnectionQuality): string {
  if (q === ConnectionQuality.Excellent) return "excellent";
  if (q === ConnectionQuality.Good) return "good";
  if (q === ConnectionQuality.Poor) return "poor";
  if (q === ConnectionQuality.Lost) return "lost";
  return "good";
}

function buildParticipantView(p: Participant, isLocal: boolean): LiveParticipantView {
  const meta = parseParticipantMeta(p.metadata);
  return {
    identity: p.identity,
    displayName: p.name || "Player",
    playerId: meta.playerId,
    avatarKey: meta.avatarKey,
    isLocal,
    isMicEnabled: p.isMicrophoneEnabled,
    isSpeaking: p.isSpeaking,
    connectionQuality: qualityLabel(p.connectionQuality),
  };
}

function formatKeyCombo(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (!["Control", "Alt", "Shift", "Meta"].includes(e.key)) {
    let key = e.key === " " ? "Space" : e.key.length === 1 ? e.key.toUpperCase() : e.key;
    if (e.code?.startsWith("Key") && e.code.length === 4) {
      key = e.code.slice(3).toUpperCase();
    } else if (e.code?.startsWith("Digit") && e.code.length === 6) {
      key = e.code.slice(5);
    }
    parts.push(key);
  }
  return parts.join("+");
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest("[contenteditable='true']"));
}

interface VoiceContextValue {
  activeChannel: ActiveVoiceChannelInfo | null;
  connState: ConnectionState;
  connectionQuality: string;
  muted: boolean;
  deafened: boolean;
  joiningId: string | null;
  error: string | null;
  clearError: () => void;
  liveParticipants: LiveParticipantView[];
  localVolumes: Record<string, number>;
  localMutedIds: Record<string, boolean>;
  setParticipantVolume: (identity: string, volumePct: number) => void;
  toggleLocalMute: (identity: string) => void;
  joinChannel: (channel: ActiveVoiceChannelInfo, inviteCode?: string) => Promise<boolean>;
  leaveChannel: () => Promise<void>;
  toggleMute: () => Promise<void>;
  setMicrophoneEnabled: (enabled: boolean) => Promise<void>;
  toggleDeafen: () => Promise<void>;
  // Devices & testing
  inputDevices: MediaDeviceInfo[];
  outputDevices: MediaDeviceInfo[];
  selectedInputId: string;
  selectedOutputId: string;
  refreshDevices: () => Promise<void>;
  switchInputDevice: (deviceId: string) => Promise<void>;
  switchOutputDevice: (deviceId: string) => Promise<void>;
  micTestActive: boolean;
  micTestLevel: number;
  startMicTest: () => Promise<void>;
  stopMicTest: () => void;
  playSpeakerTest: () => void;
  // Shortcuts
  shortcuts: VoiceShortcutsConfig;
  updateShortcuts: (patch: Partial<VoiceShortcutsConfig>) => void;
  // Settings modal & participant panel triggers
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
}

const VoiceContext = createContext<VoiceContextValue | null>(null);

function playVoiceCue(type: "mute" | "unmute") {
  try {
    const audio = new Audio(type === "mute" ? "/sounds/voice-mute.mp3" : "/sounds/voice-unmute.mp3");
    audio.volume = 0.45;
    void audio.play().catch(() => {});
  } catch {
    // ignore
  }
}

export function VoiceProvider({ children }: { children: ReactNode }) {
  const { user, apiFetch, openLoginModal } = useAuth();
  const { showToast } = useToast();
  const { emitVoiceJoin, emitVoiceLeave } = useSocket();

  const roomRef = useRef<Room | null>(null);
  const audioHostRef = useRef<HTMLDivElement | null>(null);
  const audioByIdentityRef = useRef<Map<string, Set<HTMLAudioElement>>>(new Map());

  const [activeChannel, setActiveChannel] = useState<ActiveVoiceChannelInfo | null>(null);
  const activeChannelRef = useRef<ActiveVoiceChannelInfo | null>(null);
  activeChannelRef.current = activeChannel;

  const [connState, setConnState] = useState<ConnectionState>(ConnectionState.Disconnected);
  const [connectionQuality, setConnectionQuality] = useState<string>("good");
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const mutedRef = useRef(false);
  const deafenedRef = useRef(false);
  mutedRef.current = muted;
  deafenedRef.current = deafened;

  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [liveParticipants, setLiveParticipants] = useState<LiveParticipantView[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [localVolumes, setLocalVolumes] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(VOLUMES_KEY);
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });
  const localVolumesRef = useRef(localVolumes);
  localVolumesRef.current = localVolumes;

  const [localMutedIds, setLocalMutedIds] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_MUTES_KEY);
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const localMutedRef = useRef(localMutedIds);
  localMutedRef.current = localMutedIds;

  const [shortcuts, setShortcuts] = useState<VoiceShortcutsConfig>(() => {
    try {
      const raw = localStorage.getItem(SHORTCUTS_KEY);
      return raw ? { ...DEFAULT_SHORTCUTS, ...(JSON.parse(raw) as Partial<VoiceShortcutsConfig>) } : DEFAULT_SHORTCUTS;
    } catch {
      return DEFAULT_SHORTCUTS;
    }
  });
  const shortcutsRef = useRef(shortcuts);
  shortcutsRef.current = shortcuts;

  // Devices & testing
  const [inputDevices, setInputDevices] = useState<MediaDeviceInfo[]>([]);
  const [outputDevices, setOutputDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedInputId, setSelectedInputId] = useState<string>("");
  const [selectedOutputId, setSelectedOutputId] = useState<string>("");
  const [micTestActive, setMicTestActive] = useState(false);
  const [micTestLevel, setMicTestLevel] = useState(0);
  const micTestCleanupRef = useRef<(() => void) | null>(null);

  const applyAudioSettingsForParticipant = useCallback((identity: string) => {
    const els = audioByIdentityRef.current.get(identity);
    if (!els) return;
    const isDeaf = deafenedRef.current;
    const isLocallyMuted = Boolean(localMutedRef.current[identity]);
    const volPct = localVolumesRef.current[identity] ?? 100;
    const vol = Math.min(1, Math.max(0, volPct / 100));

    for (const el of els) {
      el.muted = isDeaf || isLocallyMuted;
      el.volume = vol;
    }
  }, []);

  const applyAllAudioSettings = useCallback(() => {
    for (const identity of audioByIdentityRef.current.keys()) {
      applyAudioSettingsForParticipant(identity);
    }
  }, [applyAudioSettingsForParticipant]);

  const setParticipantVolume = useCallback(
    (identity: string, volumePct: number) => {
      const clamped = Math.min(200, Math.max(0, Math.round(volumePct)));
      setLocalVolumes((prev) => {
        const next = { ...prev, [identity]: clamped };
        try {
          localStorage.setItem(VOLUMES_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      localVolumesRef.current = { ...localVolumesRef.current, [identity]: clamped };
      applyAudioSettingsForParticipant(identity);
    },
    [applyAudioSettingsForParticipant]
  );

  const toggleLocalMute = useCallback(
    (identity: string) => {
      setLocalMutedIds((prev) => {
        const nextVal = !prev[identity];
        const next = { ...prev, [identity]: nextVal };
        try {
          localStorage.setItem(LOCAL_MUTES_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        localMutedRef.current = next;
        applyAudioSettingsForParticipant(identity);
        return next;
      });
    },
    [applyAudioSettingsForParticipant]
  );

  const syncParticipantsFromRoom = useCallback((room: Room | null) => {
    if (!room) {
      setLiveParticipants([]);
      return;
    }
    const list: LiveParticipantView[] = [buildParticipantView(room.localParticipant, true)];
    for (const remote of room.remoteParticipants.values()) {
      list.push(buildParticipantView(remote, false));
    }
    setLiveParticipants(list);
  }, []);

  const leaveChannel = useCallback(async () => {
    const currentRoom = roomRef.current;
    const currentChannel = activeChannelRef.current;
    roomRef.current = null;

    if (currentRoom) {
      try {
        currentRoom.removeAllListeners();
        await currentRoom.disconnect();
      } catch {
        // ignore
      }
    }
    audioByIdentityRef.current.clear();
    if (audioHostRef.current) {
      audioHostRef.current.innerHTML = "";
    }
    setConnState(ConnectionState.Disconnected);
    setConnectionQuality("good");
    setLiveParticipants([]);
    setMuted(false);
    setDeafened(false);
    mutedRef.current = false;
    deafenedRef.current = false;
    setActiveChannel(null);

    if (currentChannel) {
      emitVoiceLeave(currentChannel.id);
      try {
        await apiFetch(`/api/voice/channels/${encodeURIComponent(currentChannel.id)}/leave`, {
          method: "POST",
        });
      } catch {
        // ignore
      }
    }
  }, [apiFetch, emitVoiceLeave]);

  const joinChannel = useCallback(
    async (channel: ActiveVoiceChannelInfo, inviteCode?: string): Promise<boolean> => {
      if (!user) {
        openLoginModal();
        showToast("Sign in to join a Voice Channel.", "info");
        return false;
      }
      if (activeChannelRef.current?.id === channel.id && roomRef.current?.state === ConnectionState.Connected) {
        return true;
      }

      setError(null);
      setJoiningId(channel.id);

      try {
        if (roomRef.current) {
          await leaveChannel();
        }

        const res = await apiFetch(`/api/voice/channels/${encodeURIComponent(channel.id)}/token`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(inviteCode ? { inviteCode } : {}),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          const errMsg = data.error ?? "Unable to join voice channel.";
          setError(errMsg);
          showToast(errMsg, "error");
          return false;
        }

        const room = new Room({
          adaptiveStream: false,
          dynacast: false,
          audioCaptureDefaults: {
            deviceId: selectedInputId || undefined,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        roomRef.current = room;
        const resolvedChannel: ActiveVoiceChannelInfo = {
          ...channel,
          ...(data.channel ?? {}),
        };
        setActiveChannel(resolvedChannel);
        setConnState(ConnectionState.Connecting);

        const refresh = () => syncParticipantsFromRoom(room);

        room.on(RoomEvent.ConnectionStateChanged, (state) => {
          setConnState(state);
          refresh();
        });
        room.on(RoomEvent.ConnectionQualityChanged, (quality, participant) => {
          if (participant.isLocal) {
            setConnectionQuality(qualityLabel(quality));
          }
          refresh();
        });
        room.on(RoomEvent.ParticipantConnected, (p: RemoteParticipant) => {
          refresh();
          showToast(`${p.name || "Player"} joined voice`, "info");
        });
        room.on(RoomEvent.ParticipantDisconnected, (p: RemoteParticipant) => {
          audioByIdentityRef.current.delete(p.identity);
          refresh();
          showToast(`${p.name || "Player"} left voice`, "info");
        });
        room.on(RoomEvent.ActiveSpeakersChanged, refresh);
        room.on(RoomEvent.TrackMuted, refresh);
        room.on(RoomEvent.TrackUnmuted, refresh);
        room.on(RoomEvent.LocalTrackPublished, refresh);
        room.on(RoomEvent.LocalTrackUnpublished, refresh);

        room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub, participant: RemoteParticipant) => {
          if (track.kind !== Track.Kind.Audio || !audioHostRef.current) return;
          const el = track.attach() as HTMLAudioElement;
          el.autoplay = true;
          el.setAttribute("playsinline", "true");
          if (selectedOutputId && "setSinkId" in el) {
            void (el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> })
              .setSinkId?.(selectedOutputId)
              .catch(() => {});
          }
          let set = audioByIdentityRef.current.get(participant.identity);
          if (!set) {
            set = new Set();
            audioByIdentityRef.current.set(participant.identity, set);
          }
          set.add(el);
          audioHostRef.current.appendChild(el);
          applyAudioSettingsForParticipant(participant.identity);
          void el.play().catch(() => {});
        });

        room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack, _pub, participant: RemoteParticipant) => {
          if (track.kind !== Track.Kind.Audio) return;
          const detached = track.detach();
          const set = audioByIdentityRef.current.get(participant.identity);
          for (const el of detached) {
            set?.delete(el as HTMLAudioElement);
            el.remove();
          }
        });

        room.on(RoomEvent.Disconnected, () => {
          setConnState(ConnectionState.Disconnected);
          emitVoiceLeave(resolvedChannel.id);
          void apiFetch(`/api/voice/channels/${encodeURIComponent(resolvedChannel.id)}/leave`, {
            method: "POST",
          }).catch(() => {});
        });

        await room.connect(data.url as string, data.token as string);
        await room.startAudio().catch(() => {});

        const startMuted = shortcutsRef.current.pttEnabled;
        if (!startMuted) {
          try {
            await room.localParticipant.setMicrophoneEnabled(true, {
              deviceId: selectedInputId || undefined,
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            });
          } catch (micErr) {
            if (selectedInputId) {
              setSelectedInputId("");
              await room.localParticipant.setMicrophoneEnabled(true, {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              });
            } else {
              throw micErr;
            }
          }
        } else {
          await room.localParticipant.setMicrophoneEnabled(false);
        }

        const micPublished = room.localParticipant.audioTrackPublications.size > 0;
        if (!startMuted && !micPublished) {
          const msg = "Connected to voice, but microphone could not publish. Check browser/Windows mic permissions.";
          setError(msg);
          showToast(msg, "error");
        }
        setMuted(startMuted || !micPublished);
        setDeafened(false);
        mutedRef.current = startMuted || !micPublished;
        deafenedRef.current = false;
        setConnState(room.state);
        refresh();
        emitVoiceJoin(resolvedChannel.id);
        showToast(`Connected to ${resolvedChannel.name}`, "success");
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to connect to voice server.";
        setError(msg);
        showToast(msg, "error");
        await leaveChannel();
        return false;
      } finally {
        setJoiningId(null);
      }
    },
    [
      user,
      openLoginModal,
      showToast,
      leaveChannel,
      apiFetch,
      selectedInputId,
      selectedOutputId,
      syncParticipantsFromRoom,
      applyAudioSettingsForParticipant,
      emitVoiceJoin,
      emitVoiceLeave,
    ]
  );

  const setMicrophoneEnabled = useCallback(
    async (enabled: boolean) => {
      const room = roomRef.current;
      if (!room || room.state !== ConnectionState.Connected) return;
      if (enabled && deafenedRef.current) return;
      const nextMuted = !enabled;
      if (mutedRef.current === nextMuted) return;
      try {
        await room.localParticipant.setMicrophoneEnabled(enabled);
        setMuted(nextMuted);
        mutedRef.current = nextMuted;
        playVoiceCue(nextMuted ? "mute" : "unmute");
        syncParticipantsFromRoom(room);
      } catch {
        // ignore transient mic lock
      }
    },
    [syncParticipantsFromRoom]
  );

  const toggleMute = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const nextMuted = !mutedRef.current;
    try {
      await room.localParticipant.setMicrophoneEnabled(!nextMuted);
      setMuted(nextMuted);
      mutedRef.current = nextMuted;
      playVoiceCue(nextMuted ? "mute" : "unmute");
      syncParticipantsFromRoom(room);
    } catch {
      showToast("Failed to toggle microphone.", "error");
    }
  }, [showToast, syncParticipantsFromRoom]);

  const toggleDeafen = useCallback(async () => {
    const nextDeafened = !deafenedRef.current;
    deafenedRef.current = nextDeafened;
    setDeafened(nextDeafened);
    applyAllAudioSettings();

    if (nextDeafened && !mutedRef.current && roomRef.current) {
      try {
        await roomRef.current.localParticipant.setMicrophoneEnabled(false);
        setMuted(true);
        mutedRef.current = true;
        syncParticipantsFromRoom(roomRef.current);
      } catch {
        // ignore
      }
    }
  }, [applyAllAudioSettings, syncParticipantsFromRoom]);

  const refreshDevices = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const ins = devices.filter((d) => d.kind === "audioinput");
      const outs = devices.filter((d) => d.kind === "audiooutput");
      setInputDevices(ins);
      setOutputDevices(outs);
      if (!selectedInputId && ins[0]) setSelectedInputId(ins[0].deviceId);
      if (!selectedOutputId && outs[0]) setSelectedOutputId(outs[0].deviceId);
    } catch {
      // ignore
    }
  }, [selectedInputId, selectedOutputId]);

  const switchInputDevice = useCallback(
    async (deviceId: string) => {
      setSelectedInputId(deviceId);
      if (roomRef.current) {
        try {
          await roomRef.current.switchActiveDevice("audioinput", deviceId);
          showToast("Microphone switched.", "info");
        } catch {
          showToast("Could not switch microphone device.", "error");
        }
      }
    },
    [showToast]
  );

  const switchOutputDevice = useCallback(
    async (deviceId: string) => {
      setSelectedOutputId(deviceId);
      if (roomRef.current) {
        try {
          await roomRef.current.switchActiveDevice("audiooutput", deviceId);
          showToast("Speaker output switched.", "info");
        } catch {
          // fallback: setSinkId on attached elements
          for (const els of audioByIdentityRef.current.values()) {
            for (const el of els) {
              if ("setSinkId" in el) {
                void (el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> })
                  .setSinkId?.(deviceId)
                  .catch(() => {});
              }
            }
          }
        }
      }
    },
    [showToast]
  );

  const stopMicTest = useCallback(() => {
    micTestCleanupRef.current?.();
    micTestCleanupRef.current = null;
    setMicTestActive(false);
    setMicTestLevel(0);
  }, []);

  const startMicTest = useCallback(async () => {
    stopMicTest();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: selectedInputId ? { deviceId: { exact: selectedInputId } } : true,
        video: false,
      });
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      let raf = 0;
      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) sum += data[i];
        const avg = sum / data.length;
        setMicTestLevel(Math.min(100, Math.round((avg / 90) * 100)));
        raf = requestAnimationFrame(tick);
      };
      tick();
      setMicTestActive(true);

      micTestCleanupRef.current = () => {
        cancelAnimationFrame(raf);
        for (const t of stream.getTracks()) t.stop();
        void ctx.close().catch(() => {});
      };
    } catch {
      showToast("Microphone permission needed to test input.", "error");
    }
  }, [selectedInputId, showToast, stopMicTest]);

  const playSpeakerTest = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(783.99, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
      window.setTimeout(() => void ctx.close().catch(() => {}), 500);
    } catch {
      // ignore
    }
  }, []);

  const updateShortcuts = useCallback((patch: Partial<VoiceShortcutsConfig>) => {
    setShortcuts((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  // Global keyboard shortcuts (never interfere with text inputs or normal gameplay keys)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!roomRef.current || connState !== ConnectionState.Connected) return;
      if (isEditableElement(e.target)) return;
      const combo = formatKeyCombo(e);
      if (!combo) return;

      const sc = shortcutsRef.current;
      if (combo === sc.toggleMute && !e.repeat) {
        e.preventDefault();
        void toggleMute();
        return;
      }
      if (combo === sc.toggleDeafen && !e.repeat) {
        e.preventDefault();
        void toggleDeafen();
        return;
      }
      if (sc.pttEnabled && combo === sc.pushToTalk && !e.repeat) {
        e.preventDefault();
        if (mutedRef.current) {
          void roomRef.current.localParticipant.setMicrophoneEnabled(true).then(() => {
            setMuted(false);
            mutedRef.current = false;
            syncParticipantsFromRoom(roomRef.current);
          });
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (!roomRef.current || connState !== ConnectionState.Connected) return;
      if (isEditableElement(e.target)) return;
      const sc = shortcutsRef.current;
      if (!sc.pttEnabled) return;
      const combo = formatKeyCombo(e);
      const pttMainKey = sc.pushToTalk.split("+").pop();
      if (combo === sc.pushToTalk || (pttMainKey && e.key.toUpperCase() === pttMainKey)) {
        if (!mutedRef.current) {
          void roomRef.current.localParticipant.setMicrophoneEnabled(false).then(() => {
            setMuted(true);
            mutedRef.current = true;
            syncParticipantsFromRoom(roomRef.current);
          });
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [connState, syncParticipantsFromRoom, toggleDeafen, toggleMute]);

  useEffect(() => {
    return () => {
      stopMicTest();
      const r = roomRef.current;
      if (r) {
        r.removeAllListeners();
        void r.disconnect();
      }
    };
  }, [stopMicTest]);

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo<VoiceContextValue>(
    () => ({
      activeChannel,
      connState,
      connectionQuality,
      muted,
      deafened,
      joiningId,
      error,
      clearError,
      liveParticipants,
      localVolumes,
      localMutedIds,
      setParticipantVolume,
      toggleLocalMute,
      joinChannel,
      leaveChannel,
      toggleMute,
      setMicrophoneEnabled,
      toggleDeafen,
      inputDevices,
      outputDevices,
      selectedInputId,
      selectedOutputId,
      refreshDevices,
      switchInputDevice,
      switchOutputDevice,
      micTestActive,
      micTestLevel,
      startMicTest,
      stopMicTest,
      playSpeakerTest,
      shortcuts,
      updateShortcuts,
      settingsOpen,
      setSettingsOpen,
    }),
    [
      activeChannel,
      connState,
      connectionQuality,
      muted,
      deafened,
      joiningId,
      error,
      clearError,
      liveParticipants,
      localVolumes,
      localMutedIds,
      setParticipantVolume,
      toggleLocalMute,
      joinChannel,
      leaveChannel,
      toggleMute,
      setMicrophoneEnabled,
      toggleDeafen,
      inputDevices,
      outputDevices,
      selectedInputId,
      selectedOutputId,
      refreshDevices,
      switchInputDevice,
      switchOutputDevice,
      micTestActive,
      micTestLevel,
      startMicTest,
      stopMicTest,
      playSpeakerTest,
      shortcuts,
      updateShortcuts,
      settingsOpen,
    ]
  );

  return (
    <VoiceContext.Provider value={value}>
      {/* Persistent audio host across all route & game transitions (never display:none so playback stays active) */}
      <div
        ref={audioHostRef}
        aria-hidden="true"
        style={{ position: "fixed", width: 0, height: 0, overflow: "hidden", opacity: 0, pointerEvents: "none" }}
      />
      {children}
    </VoiceContext.Provider>
  );
}

export function useVoice() {
  const ctx = useContext(VoiceContext);
  if (!ctx) throw new Error("useVoice must be used inside VoiceProvider");
  return ctx;
}
