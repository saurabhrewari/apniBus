import { useEffect, useRef, useState } from 'react';

function DownloadAppIcon({ className = 'h-3.5 w-3.5' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 21h14" />
    </svg>
  );
}

// Keep captured beforeinstallprompt event across client-side route transitions
let sharedDeferredPrompt = null;

function isAlreadyStandalone() {
  if (typeof window === 'undefined') {
    return false;
  }
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

export default function InstallAppButton() {
  const supportsWebInstall =
    typeof Navigator !== 'undefined' && typeof Navigator.prototype?.install === 'function';

  const [isInstalled, setIsInstalled] = useState(isAlreadyStandalone);
  const [canInstall, setCanInstall] = useState(
    () => !isAlreadyStandalone() && (supportsWebInstall || Boolean(sharedDeferredPrompt))
  );
  const [isBusy, setIsBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const busyRef = useRef(false);

  useEffect(() => {
    if (isAlreadyStandalone()) {
      setIsInstalled(true);
      setCanInstall(false);
      return undefined;
    }

    function handleBeforeInstallPrompt(event) {
      event.preventDefault();
      sharedDeferredPrompt = event;
      if (!supportsWebInstall) {
        setCanInstall(true);
      }
    }

    function handleAppInstalled() {
      sharedDeferredPrompt = null;
      setIsInstalled(true);
      setCanInstall(false);
      setStatusMessage('ApniBus app installed.');
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [supportsWebInstall]);

  async function handleInstallClick() {
    if (busyRef.current) {
      return;
    }

    busyRef.current = true;
    setIsBusy(true);

    try {
      if (supportsWebInstall) {
        // Call directly in click handler to preserve transient user activation
        await navigator.install();
        setStatusMessage('ApniBus installed or opened.');
        setCanInstall(false);
      } else if (sharedDeferredPrompt) {
        // Save and clear single-use prompt event before awaiting userChoice
        const promptEvent = sharedDeferredPrompt;
        sharedDeferredPrompt = null;
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;

        setStatusMessage(
          outcome === 'accepted' ? 'ApniBus app installed.' : 'Installation canceled.'
        );
        if (!sharedDeferredPrompt) {
          setCanInstall(false);
        }
      }
    } catch (error) {
      if (error?.name === 'AbortError') {
        setStatusMessage('Installation was canceled.');
      } else {
        setStatusMessage('Installation could not start.');
        console.error(error);
      }
    } finally {
      busyRef.current = false;
      setIsBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        hidden={isInstalled || !canInstall}
        aria-disabled={isBusy ? 'true' : undefined}
        onClick={handleInstallClick}
        className="btn-secondary px-3 py-1.5 text-xs text-[#f5f2eb]"
      >
        <DownloadAppIcon className="h-3.5 w-3.5 text-tide" />
        <span>Install App</span>
      </button>
      {statusMessage ? (
        <span className="sr-only" role="status">
          {statusMessage}
        </span>
      ) : null}
    </>
  );
}
