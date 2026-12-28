import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { ErrorBoundary } from "@/components/errors/ErrorBoundary";
import { reloadForNewVersion } from "@/lib/chunkReload";
import { preloadSignedInStart } from "@/components/layout/shellPreload";
import "./index.css";

// A code chunk from an older build (the page loaded before a deploy): reload once for the current one.
window.addEventListener("vite:preloadError", (event) => {
  if (reloadForNewVersion()) event.preventDefault();
});

// Signed in on an app page: the shell's code and the page's start loading together.
preloadSignedInStart();

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
