import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/600.css";
import "@fontsource/space-grotesk/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/600.css";
import "./index.css";
import App from "./App";
import { AppProvider } from "./store";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { DesktopIsland } from "./music/DesktopIsland";

// Log stray promise rejections instead of letting them wedge the UI.
window.addEventListener("unhandledrejection", (e) => console.warn("[Focus] unhandled rejection:", e.reason));

// Disable the default webview context menu (keeps the native-app feel) except in inputs.
document.addEventListener("contextmenu", (e) => {
  const t = e.target as HTMLElement;
  if (!t.closest("input, textarea, .selectable")) e.preventDefault();
});

const isIsland = new URLSearchParams(location.search).has("island");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  isIsland ? (
    <ErrorBoundary>
      <DesktopIsland />
    </ErrorBoundary>
  ) : (
    <React.StrictMode>
      <ErrorBoundary>
        <AppProvider>
          <App />
        </AppProvider>
      </ErrorBoundary>
    </React.StrictMode>
  ),
);
