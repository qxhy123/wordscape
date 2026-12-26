import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/fonts.css";
import "./styles/app.css";
import "./styles/lookup.css";
import "./styles/me-extras.css";
import "./styles/nce.css";
import App from "./App";
import { flush } from "./store/store";
import { PageBoundary, reloadWhenOutdated } from "./ui/PageBoundary";

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flush);
  reloadWhenOutdated();
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PageBoundary>
      <App />
    </PageBoundary>
  </StrictMode>,
);
