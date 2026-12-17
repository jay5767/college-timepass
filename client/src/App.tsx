import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import { SITE_CONFIG } from "@ctp/shared";
import { ThemeProvider } from "./context/ThemeContext";
import { SoundProvider } from "./context/SoundContext";
import { ToastProvider } from "./components/Toast";
import { SocketProvider } from "./context/SocketContext";
import { Header } from "./components/Header";
import { Footer } from "./components/Footer";
import { ReactionStageOverlay } from "./components/ReactionStageOverlay";
import { HomePage } from "./pages/HomePage";
import { CreateRoomPage } from "./pages/CreateRoomPage";
import { JoinRoomPage } from "./pages/JoinRoomPage";
import { AboutPage } from "./pages/AboutPage";
import { registerAllClientGames } from "./registry";

registerAllClientGames();

export function App() {
  useEffect(() => {
    document.title = SITE_CONFIG.name;
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
      <SoundProvider>
        <ToastProvider>
          <SocketProvider>
            <BrowserRouter>
              <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)]">
                <Header />
                <main className="flex-1">
                  <Routes>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/create" element={<CreateRoomPage />} />
                    <Route path="/join" element={<JoinRoomPage />} />
                    <Route path="/r/:code" element={<JoinRoomPage />} />
                    <Route path="/about" element={<AboutPage />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </main>
                <Footer />
                <ReactionStageOverlay />
              </div>
            </BrowserRouter>
          </SocketProvider>
        </ToastProvider>
      </SoundProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}

export default App;
