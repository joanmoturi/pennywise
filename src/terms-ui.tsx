import { useState, type ReactNode } from "react";
import {
  TERMS,
  TERMS_SUMMARY,
  TERMS_VERSION,
  acceptTerms,
  termsAccepted,
} from "./terms";
import { Button } from "./ui";

export function TermsText() {
  return (
    <div className="terms-text">
      {TERMS.map((section) => (
        <section key={section.title}>
          <h3>{section.title}</h3>
          {section.body.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </section>
      ))}
      <p className="muted small">Version {TERMS_VERSION}</p>
    </div>
  );
}

/** Shows the terms until this device has agreed to the current version. */
export function TermsGate({ children }: { children: ReactNode }) {
  const [accepted, setAccepted] = useState(termsAccepted);
  const [agree, setAgree] = useState(false);
  if (accepted) return <>{children}</>;
  return (
    <main className="terms-gate">
      <div className="card">
        <h1>Before you start</h1>
        <ul>
          {TERMS_SUMMARY.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <details>
          <summary>Read the full terms</summary>
          <TermsText />
        </details>
        <label className="inline-check">
          <input
            type="checkbox"
            checked={agree}
            onChange={(e) => setAgree(e.target.checked)}
          />
          I agree to the Pennywise terms
        </label>
        <Button
          disabled={!agree}
          onClick={() => {
            acceptTerms();
            setAccepted(true);
          }}
        >
          Continue
        </Button>
      </div>
    </main>
  );
}
