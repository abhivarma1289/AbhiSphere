import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import { CacheProvider } from "@emotion/react";
import createEmotionCache from "./emotionCache";
import "./config/firebase"; // start Firebase BEFORE anything calls getAuth() (was hidden in a debug import)
import "./global.css"; // optional plain CSS file for small tweaks
import { AppThemeProvider } from "./theme/ThemeProvider";
import { initMotion } from "./lib/motion";

initMotion(); // <html data-motion="full|reduced"> — one switch for every animation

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
