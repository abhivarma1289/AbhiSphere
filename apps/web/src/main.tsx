import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import { CacheProvider } from "@emotion/react";
import createEmotionCache from "./emotionCache";
import "./config/firebase"; // start Firebase BEFORE anything calls getAuth() (was hidden in a debug import)
import "./global.css"; // optional plain CSS file for small tweaks
import { AppThemeProvider } from "./theme/ThemeProvider";
import { initMotion } from "./lib/motion";
import { registerServiceWorker } from "./features/notifications/push";
import { watchForNewVersion } from "./lib/staleVersion";

initMotion(); // <html data-motion="full|reduced"> — one switch for every animation
registerServiceWorker(); // 🔔 reminder notifications (Wave 5)
watchForNewVersion(); // 🔄 opened before a deploy? reload once instead of "couldn't load module"

const cache = createEmotionCache();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <CacheProvider value={cache}>
      <AppThemeProvider>
        <App />
      </AppThemeProvider>
    </CacheProvider>
  </React.StrictMode>
);
