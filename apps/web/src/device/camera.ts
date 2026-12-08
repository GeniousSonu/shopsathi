/**
 * Shared camera stream coordinator so the barcode scanner and live photo
 * camera never hold two MediaStreams at once and always stop tracks on
 * unmount, route change, or app backgrounding.
 */

let currentStream: MediaStream | null = null;
let currentOwner: string | null = null;
let visibilityBound = false;

export function releaseCameraStream(owner?: string): void {
  if (owner && currentOwner && owner !== currentOwner) return;
  if (currentStream) {
    for (const track of currentStream.getTracks()) {
      try {
        track.stop();
      } catch {
        // ignore track stop errors
      }
    }
    currentStream = null;
    currentOwner = null;
  }
}

export function hasActiveCameraStream(): boolean {
  return Boolean(currentStream?.getVideoTracks().some((t) => t.readyState === 'live'));
}

export async function acquireCameraStream(
  owner: string,
  constraints: MediaStreamConstraints,
): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('CAMERA_UNAVAILABLE');
  }

  // Always stop any existing camera stream before opening a new one
  releaseCameraStream();

  if (!visibilityBound && typeof document !== 'undefined') {
    visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        releaseCameraStream();
      }
    });
  }

  const stream = await navigator.mediaDevices.getUserMedia(constraints);
  currentStream = stream;
  currentOwner = owner;
  return stream;
}

