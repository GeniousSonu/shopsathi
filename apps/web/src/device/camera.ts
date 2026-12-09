/**
 * Shared CameraManager state machine so the barcode scanner and live photo
 * camera never hold two MediaStreams at once and always stop tracks on
 * unmount, route change, back navigation, lock, or app backgrounding.
 */

export type CameraState = 'idle' | 'requesting' | 'active' | 'stopping' | 'error';

let currentState: CameraState = 'idle';
let currentStream: MediaStream | null = null;
let currentOwner: string | null = null;
let lifecycleBound = false;
const trackedMediaTracks = new Set<MediaStreamTrack>();

function bindGlobalLifecycle(): void {
  if (lifecycleBound || typeof window === 'undefined') return;
  lifecycleBound = true;
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        releaseCameraStream();
      }
    });
  }
  window.addEventListener('pagehide', () => releaseCameraStream());
  window.addEventListener('popstate', () => releaseCameraStream());

  // Expose leak check helper for dev & automated E2E leak tests
  (window as unknown as { __tillivoCameraStats?: () => { liveTracks: number; state: CameraState } }).__tillivoCameraStats =
    () => {
      let liveTracks = 0;
      for (const t of trackedMediaTracks) {
        if (t.readyState === 'live') liveTracks++;
        else trackedMediaTracks.delete(t);
      }
      return { liveTracks, state: currentState };
    };
}

export function getCameraState(): CameraState {
  return currentState;
}

export function getActiveCameraOwner(): string | null {
  return currentOwner;
}

export function getActiveCameraStream(): MediaStream | null {
  return currentStream;
}

export function releaseCameraStream(owner?: string): void {
  if (owner && currentOwner && owner !== currentOwner) return;
  if (currentStream) {
    currentState = 'stopping';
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
  currentState = 'idle';
}

export function hasActiveCameraStream(): boolean {
  return Boolean(currentStream?.getVideoTracks().some((t) => t.readyState === 'live'));
}

export function getLiveTrackedTrackCount(): number {
  let count = 0;
  for (const t of trackedMediaTracks) {
    if (t.readyState === 'live') count++;
    else trackedMediaTracks.delete(t);
  }
  return count;
}

export async function acquireCameraStream(
  owner: string,
  constraints: MediaStreamConstraints,
): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    currentState = 'error';
    throw new Error('CAMERA_UNAVAILABLE');
  }

  bindGlobalLifecycle();

  // Always stop any existing camera stream before opening a new one
  releaseCameraStream();
  currentState = 'requesting';

  try {
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    for (const t of stream.getTracks()) {
      trackedMediaTracks.add(t);
    }
    currentStream = stream;
    currentOwner = owner;
    currentState = 'active';
    return stream;
  } catch (err) {
    currentState = 'error';
    throw err;
  }
}
