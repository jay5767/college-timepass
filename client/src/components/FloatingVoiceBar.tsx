import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ConnectionState } from "livekit-client";
import {
  ChevronDown,
  ChevronUp,
  HeadphoneOff,
  Headphones,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Settings,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";
import { useVoice } from "../context/VoiceContext";

export function FloatingVoiceBar() {
  const {
    activeChannel,
    connState,
    connectionQuality,
    muted,
    deafened,
    liveParticipants,
    localVolumes,
    localMutedIds,
    setParticipantVolume,
    toggleLocalMute,
    toggleMute,
    toggleDeafen,
    leaveChannel,
    setSettingsOpen,
  } = useVoice();

  const location = useLocation();
  const navigate = useNavigate();
  const [participantsOpen, setParticipantsOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);

  // Hide on /voice because the 3-panel Voice Channels hub has full persistent controls
  if (!activeChannel || location.pathname.startsWith("/voice")) {
    return null;
  }

  const isConnected = connState === ConnectionState.Connected;
  const isReconnecting = connState === ConnectionState.Reconnecting;

  if (minimized) {
    return (
      <div className="fixed bottom-3 right-3 z-[55]">
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="flex items-center gap-2 px-3.5 py-2 rounded-full border border-purple-400/50 bg-[var(--surface)]/95 dark:bg-[#120b24]/95 backdrop-blur-md text-xs font-bold text-white shadow-[0_0_24px_rgba(139,92,246,0.35)] hover:border-purple-300 transition"
          title="Expand Voice Controls"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              isConnected ? "bg-emerald-400 animate-pulse" : isReconnecting ? "bg-amber-400 animate-ping" : "bg-purple-400"
            }`}
          />
          <span className="max-w-[110px] truncate">{activeChannel.name}</span>
          {muted && <MicOff className="w-3.5 h-3.5 text-red-400" />}
          {deafened && <HeadphoneOff className="w-3.5 h-3.5 text-amber-400" />}
          <ChevronUp className="w-3.5 h-3.5 text-purple-700 dark:text-purple-300" />
        </button>
      </div>
    );
  }

  return (
    <div className="fixed bottom-3 right-3 left-3 sm:left-auto z-[55] flex flex-col items-end pointer-events-none">
      {/* Individual Player Controls Popover */}
      {participantsOpen && (
        <div className="pointer-events-auto mb-2 w-full sm:w-80 rounded-2xl border border-purple-500/45 bg-[var(--surface)]/95 dark:bg-[#10091f]/95 backdrop-blur-xl p-3.5 shadow-[0_12px_40px_rgba(0,0,0,0.65)] space-y-2.5">
          <div className="flex items-center justify-between border-b border-[var(--border)] dark:border-white/10 pb-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-purple-400" />
              <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--text)] dark:text-white">
                In Voice ({liveParticipants.length})
              </span>
            </div>
            <span className="text-[10px] font-mono text-purple-700 dark:text-purple-300/80">Client-local audio</span>
          </div>

          <div className="max-h-60 overflow-y-auto space-y-2 pr-0.5">
            {liveParticipants.map((p) => {
              const isLocalMuted = Boolean(localMutedIds[p.identity]);
              const vol = localVolumes[p.identity] ?? 100;
              return (
                <div
                  key={p.identity}
                  className={`rounded-xl border p-2.5 space-y-2 ${
                    p.isSpeaking
                      ? "border-emerald-400/60 bg-emerald-500/10"
                      : "border-[var(--border)] dark:border-white/10 bg-[var(--bg)] dark:bg-white/[0.03]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <PixelAvatarBadge avatarKey={p.avatarKey} size={28} />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--text)] dark:text-white truncate flex items-center gap-1">
                          {p.displayName}
                          {p.isLocal && (
                            <span className="text-[9px] font-mono px-1 rounded bg-purple-500/30 text-purple-700 dark:text-purple-200">
                              You
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[var(--muted)] dark:text-[var(--text)] dark:text-white/55">
                          {p.isSpeaking ? "Speaking" : p.isMicEnabled ? "Mic On" : "Muted"}
                          {!p.isLocal && isLocalMuted ? " · Local Mute" : ""}
                        </div>
                      </div>
                    </div>

                    {!p.isLocal && (
                      <button
                        type="button"
                        onClick={() => toggleLocalMute(p.identity)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border inline-flex items-center gap-1 transition ${
                          isLocalMuted
                            ? "border-red-400/50 bg-red-500/20 text-red-200"
                            : "border-[var(--border)] dark:border-white/15 bg-white/5 text-[var(--muted)] dark:text-white/75 hover:text-white"
                        }`}
                        title="Mute this player locally on your device only"
                      >
                        {isLocalMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                        {isLocalMuted ? "Unmute" : "Local Mute"}
                      </button>
                    )}
                  </div>

                  {!p.isLocal && (
                    <div className="flex items-center gap-2">
                      <Volume2 className="w-3 h-3 text-purple-700 dark:text-purple-300 shrink-0" />
                      <input
                        type="range"
                        min={0}
                        max={200}
                        value={vol}
                        onChange={(e) => setParticipantVolume(p.identity, Number(e.target.value))}
                        className="flex-1 accent-purple-500 h-1.5"
                        aria-label={`Volume for ${p.displayName}`}
                      />
                      <span className="text-[10px] font-mono text-[var(--text)] dark:text-white/70 w-9 text-right">{vol}%</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Compact Floating Docked Voice Bar */}
      <div className="pointer-events-auto flex items-center justify-between sm:justify-start gap-2 rounded-2xl border border-purple-500/45 bg-[var(--surface)]/95 dark:bg-[#110a20]/95 backdrop-blur-xl px-3 py-2 shadow-[0_10px_35px_rgba(10,4,24,0.8)] max-w-full">
        {/* Channel Status & Reopen Voice */}
        <button
          type="button"
          onClick={() => navigate("/voice")}
          className="flex items-center gap-2 min-w-0 pr-1 text-left group"
          title="Open Voice Channels"
        >
          <div className="w-7 h-7 rounded-xl bg-purple-500/20 border border-purple-400/35 flex items-center justify-center shrink-0">
            <Radio
              className={`w-3.5 h-3.5 ${
                isConnected ? "text-emerald-400" : isReconnecting ? "text-amber-400 animate-spin" : "text-purple-700 dark:text-purple-300"
              }`}
            />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-[var(--text)] dark:text-white truncate max-w-[115px] sm:max-w-[150px] group-hover:text-purple-700 dark:text-purple-300 transition">
              {activeChannel.name}
            </div>
            <div className="text-[10px] font-mono text-[var(--muted)] dark:text-[var(--text)] dark:text-white/60 flex items-center gap-1">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isConnected ? "bg-emerald-400" : isReconnecting ? "bg-amber-400" : "bg-purple-400"
                }`}
              />
              {isReconnecting ? "Reconnecting" : isConnected ? connectionQuality : "Connecting"}
            </div>
          </div>
        </button>

        {/* Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void toggleMute()}
            className={`p-2 rounded-xl border transition ${
              muted
                ? "border-red-400/50 bg-red-500/20 text-red-200"
                : "border-[var(--border)] dark:border-white/10 bg-white/5 text-white hover:bg-white/10"
            }`}
            title={muted ? "Unmute Microphone" : "Mute Microphone"}
            aria-label={muted ? "Unmute Microphone" : "Mute Microphone"}
          >
            {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-emerald-400" />}
          </button>

          <button
            type="button"
            onClick={() => void toggleDeafen()}
            className={`p-2 rounded-xl border transition ${
              deafened
                ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                : "border-[var(--border)] dark:border-white/10 bg-white/5 text-white hover:bg-white/10"
            }`}
            title={deafened ? "Undeafen" : "Deafen"}
            aria-label={deafened ? "Undeafen" : "Deafen"}
          >
            {deafened ? <HeadphoneOff className="w-4 h-4" /> : <Headphones className="w-4 h-4 text-purple-700 dark:text-purple-300" />}
          </button>

          <button
            type="button"
            onClick={() => setParticipantsOpen((v) => !v)}
            className={`px-2 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1 transition ${
              participantsOpen
                ? "border-purple-400 bg-purple-500/25 text-white"
                : "border-[var(--border)] dark:border-white/10 bg-white/5 text-[var(--text)] dark:text-white/85 hover:bg-white/10"
            }`}
            title="Participants & Volume"
            aria-label="Participants & Volume"
          >
            <Users className="w-3.5 h-3.5" />
            <span className="font-mono text-[11px]">{liveParticipants.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="hidden sm:inline-flex p-2 rounded-xl border border-[var(--border)] dark:border-white/10 bg-white/5 text-[var(--text)] dark:text-white/80 hover:text-white hover:bg-white/10 transition"
            title="Voice Settings"
            aria-label="Voice Settings"
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void leaveChannel()}
            className="p-2 rounded-xl border border-red-500/45 bg-red-600/75 hover:bg-red-600 text-white transition"
            title="Leave Voice Channel"
            aria-label="Leave Voice Channel"
          >
            <PhoneOff className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setMinimized(true)}
            className="p-1.5 rounded-xl text-[var(--muted)] dark:text-white/55 hover:text-white transition"
            title="Minimize Voice Bar"
            aria-label="Minimize Voice Bar"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
