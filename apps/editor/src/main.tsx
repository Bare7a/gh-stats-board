import { Component, type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./app";
import { Button, BUTTON_STYLES } from "./components/fields";
import { SOURCE_URL } from "./github";
import { forgetEverything } from "./storage";

/** Without this, a bug in a saved board would leave an empty page on every visit. */
class CrashGuard extends Component<{ children: ReactNode }, { hasCrashed: boolean }> {
  override state = { hasCrashed: false };

  static getDerivedStateFromError() {
    return { hasCrashed: true };
  }

  override render() {
    if (!this.state.hasCrashed) return this.props.children;
    return (
      <main className="mx-auto max-w-xl space-y-4 px-5 py-16">
        <h1 className="text-lg font-semibold">The editor ran into a bug</h1>
        <p>
          Your board is saved, so reload the page first. If that doesn't help, start with a fresh
          one. Please also{" "}
          <a href={`${SOURCE_URL}/issues`} className={BUTTON_STYLES.quiet}>
            tell us what you did
          </a>
          , with the link from the address bar.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button look="main" onClick={() => location.reload()}>
            Reload the page
          </Button>
          <Button
            onClick={() => {
              forgetEverything();
              location.replace(location.pathname);
            }}
          >
            Start with a fresh board
          </Button>
        </div>
      </main>
    );
  }
}

const root = document.getElementById("root");
if (root === null) throw new Error("index.html has no element with the id root");
createRoot(root).render(
  <StrictMode>
    <CrashGuard>
      <App />
    </CrashGuard>
  </StrictMode>,
);
