import { createRoot } from "react-dom/client";
import App, { ErrorBoundary } from "./App";
import { TermsGate } from "./terms-ui";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <TermsGate>
      <App />
    </TermsGate>
  </ErrorBoundary>,
);
