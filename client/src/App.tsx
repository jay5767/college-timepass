import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import { ThemeProvider, useTheme } from "./context/ThemeContext";
import { SoundProvider } from "./context/SoundContext";
import { ToastProvider } from "./components/Toast";
import { SocketProvider } from "./context/SocketContext";
import { VoiceProvider } from "./context/VoiceContext";
import { AuthProvider } from "./auth/AuthContext";
import { LoginModal } from "./auth/LoginModal";
import { Header } from "./components/Header";
import { LeftSidebar } from "./components/LeftSidebar";
import { Footer } from "./components/Footer";
import { FloatingVoiceBar } from "./components/FloatingVoiceBar";
import { VoiceSettingsModal } from "./components/VoiceSettingsModal";
import { HelixLoader } from "./components/HelixLoader";
import { ReactionStageOverlay } from "./components/ReactionStageOverlay";
import { RoomInviteBanner } from "./components/RoomInviteBanner";
import { HomePage } from "./pages/HomePage";
import { registerAllClientGames } from "./registry";
import { apiUrl } from "./utils/api";
import { RouteSeoSync } from "./utils/useSeoMeta";

const CreateRoomPage = lazy(() => import("./pages/CreateRoomPage").then((m) => ({ default: m.CreateRoomPage })));
const JoinRoomPage = lazy(() => import("./pages/JoinRoomPage").then((m) => ({ default: m.JoinRoomPage })));
const AboutPage = lazy(() => import("./pages/AboutPage").then((m) => ({ default: m.AboutPage })));
const FriendsPage = lazy(() => import("./pages/FriendsPage").then((m) => ({ default: m.FriendsPage })));
const GroupDetailPage = lazy(() => import("./pages/GroupDetailPage").then((m) => ({ default: m.GroupDetailPage })));
const ServersPage = lazy(() => import("./pages/ServersPage").then((m) => ({ default: m.ServersPage })));
const MessagesPage = lazy(() => import("./pages/MessagesPage").then((m) => ({ default: m.MessagesPage })));
const NotificationsPage = lazy(() => import("./pages/NotificationsPage").then((m) => ({ default: m.NotificationsPage })));
const VoiceChannelsPage = lazy(() => import("./pages/VoiceChannelsPage").then((m) => ({ default: m.VoiceChannelsPage })));
const LeaderboardPage = lazy(() => import("./pages/LeaderboardPage").then((m) => ({ default: m.LeaderboardPage })));
const AchievementsPage = lazy(() => import("./pages/AchievementsPage").then((m) => ({ default: m.AchievementsPage })));
const SettingsPage = lazy(() => import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage })));
const PublicProfilePage = lazy(() => import("./pages/PublicProfilePage").then((m) => ({ default: m.PublicProfilePage })));
const GameDetailPage = lazy(() => import("./pages/GameDetailPage").then((m) => ({ default: m.GameDetailPage })));

const ProfilePage = lazy(() => import("./auth/ProfilePage").then((m) => ({ default: m.ProfilePage })));
const PrivacyPage = lazy(() => import("./auth/PrivacyPage").then((m) => ({ default: m.PrivacyPage })));
const TermsPage = lazy(() => import("./auth/TermsPage").then((m) => ({ default: m.TermsPage })));
const AdminPage = lazy(() => import("./admin/AdminPage").then((m) => ({ default: m.AdminPage })));

function AdminGate() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    fetch(apiUrl("/api/admin/check"), { credentials: "include" })
      .then((r) => setAllowed(r.ok))
      .catch(() => setAllowed(false));
  }, []);
  if (allowed === null) return null;
  if (!allowed) {
    return (
      <div className="ctp-container py-16 text-center">
        <h1 className="text-2xl font-bold">404 — Not Found</h1>
      </div>
    );
  }
  return <AdminPage />;
}

registerAllClientGames();

function AppShell() {
  const location = useLocation();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const hideSidebar =
    location.pathname.startsWith("/r/") || location.pathname.startsWith("/join");

  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)]">
      <Header onOpenSidebar={hideSidebar ? undefined : () => setMobileSidebarOpen(true)} />
      <div className="flex-1 flex min-w-0">
        {!hideSidebar && (
          <LeftSidebar
            mobileOpen={mobileSidebarOpen}
            onCloseMobile={() => setMobileSidebarOpen(false)}
          />
        )}
        <main className="flex-1 min-w-0">
          <Suspense
            fallback={
              <div className="ctp-container py-16 flex justify-center">
                <div className="ctp-card px-6 py-5 flex flex-col items-center gap-3 text-sm text-[var(--muted)]">
                  <HelixLoader />
                  <span>Loading…</span>
                </div>
              </div>
            }
          >
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/create" element={<CreateRoomPage />} />
              <Route path="/join" element={<JoinRoomPage />} />
              <Route path="/r/:code" element={<JoinRoomPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/friends" element={<FriendsPage />} />
              <Route path="/messages" element={<MessagesPage />} />
              <Route path="/messages/:conversationId" element={<MessagesPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/servers" element={<ServersPage />} />
              <Route path="/voice" element={<VoiceChannelsPage />} />
              <Route path="/leaderboard" element={<LeaderboardPage />} />
              <Route path="/achievements" element={<AchievementsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/groups" element={<Navigate to="/friends?tab=groups" replace />} />
              <Route path="/groups/:groupId" element={<GroupDetailPage />} />
              <Route path="/games/:gameId" element={<GameDetailPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/profile/:userId" element={<PublicProfilePage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/:adminSlug" element={<AdminGate />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </main>
      </div>
      <Footer />
      <FloatingVoiceBar />
      <VoiceSettingsModal />
      <ReactionStageOverlay />
      <RoomInviteBanner />
      <LoginModal />
    </div>
  );
}

function MotionGate({ children }: { children: ReactNode }) {
  const { reducedMotion, performanceMode } = useTheme();
  return (
    <MotionConfig reducedMotion={reducedMotion || performanceMode ? "always" : "user"}>
      {children}
    </MotionConfig>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <MotionGate>
        <SoundProvider>
          <ToastProvider>
            <AuthProvider>
              <SocketProvider>
                <VoiceProvider>
                  <BrowserRouter>
                    <RouteSeoSync />
                    <AppShell />
                  </BrowserRouter>
                </VoiceProvider>
              </SocketProvider>
            </AuthProvider>
          </ToastProvider>
        </SoundProvider>
      </MotionGate>
    </ThemeProvider>
  );
}

export default App;
