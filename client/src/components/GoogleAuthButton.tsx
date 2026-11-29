import React, { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            ux_mode?: "popup" | "redirect";
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: "outline" | "filled_blue" | "filled_black";
              size?: "large" | "medium" | "small";
              text?: "signin_with" | "signup_with" | "continue_with" | "signin";
              shape?: "rectangular" | "pill" | "circle" | "square";
              logo_alignment?: "left" | "center";
              width?: number;
            }
          ) => void;
        };
      };
    };
  }
}

interface GoogleAuthButtonProps {
  mode: "signin" | "signup" | "link";
  disabled?: boolean;
  loading?: boolean;
  onCredential: (idToken: string) => void;
  onError: (msg: string) => void;
}

export function GoogleAuthButton({
  mode,
  disabled = false,
  loading = false,
  onCredential,
  onError,
}: GoogleAuthButtonProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [gsiReady, setGsiReady] = useState(false);

  const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || "").trim();
  const labelText =
    mode === "signup"
      ? "Sign up with Google"
      : mode === "link"
      ? "Link Google Account"
      : "Sign in with Google";

  const onCredentialRef = useRef(onCredential);
  onCredentialRef.current = onCredential;

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    if (!clientId) return;

    let cancelled = false;
    let pollTimer: number | null = null;

    const initGsi = () => {
      const gsi = window.google?.accounts?.id;
      const el = containerRef.current;
      if (!gsi || !el || cancelled) return false;

      try {
        el.innerHTML = "";
        gsi.initialize({
          client_id: clientId,
          ux_mode: "popup",
          callback: (response) => {
            if (response?.credential) {
              onCredentialRef.current(response.credential);
            } else {
              onErrorRef.current("Google authentication did not return a valid credential.");
            }
          },
        });

        gsi.renderButton(el, {
          theme: "filled_black",
          size: "large",
          text: mode === "signup" ? "signup_with" : mode === "link" ? "continue_with" : "signin_with",
          shape: "rectangular",
          logo_alignment: "left",
          width: Math.min(360, el.parentElement?.clientWidth || 340),
        });
        setGsiReady(true);
        return true;
      } catch {
        return false;
      }
    };

    if (!initGsi()) {
      pollTimer = window.setInterval(() => {
        if (initGsi() && pollTimer) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
      }, 250);
    }

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [clientId, mode]);

  const isBusy = disabled || loading;

  return (
    <div className={`google-auth-wrap ${isBusy ? "is-disabled" : ""}`}>
      {clientId ? (
        <>
          <div
            ref={containerRef}
            className="google-gsi-mount"
            style={{ opacity: gsiReady ? 1 : 0, pointerEvents: isBusy ? "none" : "auto" }}
          />
          {!gsiReady && (
            <button type="button" className="btn-google-fallback" disabled>
              <GoogleGLogo />
              <span>{labelText}</span>
            </button>
          )}
        </>
      ) : (
        <button
          type="button"
          className="btn-google-fallback"
          disabled={isBusy}
          onClick={() =>
            onError(
              "Google sign-in is not configured yet. Set VITE_GOOGLE_CLIENT_ID in client/.env."
            )
          }
        >
          <GoogleGLogo />
          <span>{labelText}</span>
        </button>
      )}

      {loading && (
        <div className="google-auth-loading-overlay">
          <div className="mini-spinner" />
          <span>Connecting with Google...</span>
        </div>
      )}
    </div>
  );
}

function GoogleGLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}
