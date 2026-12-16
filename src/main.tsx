import { Component, lazy, Suspense, useCallback, useState, useEffect, useRef, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/newsreader/opsz.css';
import '@fontsource-variable/ibm-plex-sans';
import './styles.css';
import type { NavigationRequest, NavigationStatus } from './domain/bench';
import { LookSphere } from './components/LookSphere';
import { MusicToggle } from './components/MusicToggle';
import { CreditOverlay } from './components/CreditOverlay';
import { downloadPercent } from './experience/downloadProgress';

const Viewer = lazy(() => import('./experience/Viewer'));
const musicSrc = `${import.meta.env.BASE_URL}music/${encodeURIComponent('Clair_de_lune_(Claude_Debussy)_Suite_bergamasque.ogg')}`;
const museumCatalogueUrl = 'https://search.smb.museum/en/object/obj-965168';
const noop = () => {};

function FailureMessage() {
  return <div className="notice" role="alert">
    <h2>The Wave</h2>
    <p>The 3D room could not be loaded.</p>
    <button onClick={() => location.reload()}>Reload and retry</button>
  </div>;
}

class ViewerBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() {
    if (this.state.failed) return <FailureMessage />;
    return this.props.children;
  }
}

function App() {
  const [navigation, setNavigation] = useState<NavigationStatus>({ mode: 'standing', canSit: false, contemplationTarget: null, plaqueFocused: false, creditFocused: false });
  const [request, setRequest] = useState<NavigationRequest>({ id: 0, action: 'reset', animate: false });
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [modelProgress, setModelProgress] = useState<number | null>(null);
  const onDownloadProgress = useCallback((event: ProgressEvent<EventTarget>) => setModelProgress(downloadPercent(event)), []);
  const [showWalkingHint, setShowWalkingHint] = useState(true);
  const [showEntranceTitle, setShowEntranceTitle] = useState(true);
  const onFirstMove = useCallback(() => setShowEntranceTitle(false), []);
  const onBenchStand = useCallback(() => setRequest(previous => ({ id: previous.id + 1, action: 'stand', animate: true })), []);
  const onBenchClick = useCallback(() => setRequest(previous => ({ id: previous.id + 1, action: 'sit', animate: true })), []);
  const [entrance, setEntrance] = useState<'loading' | 'revealing' | 'travel' | 'done'>('loading');
  const onReady = useCallback(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => setEntrance(current => current === 'loading' ? 'revealing' : current)));
  }, []);
  const finishEntrance = useCallback(() => { setEntrance('done'); setStatus('ready'); }, []);
  useEffect(() => {
    if (entrance !== 'revealing') return;
    const timeout = window.setTimeout(() => setEntrance('travel'), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1200);
    return () => clearTimeout(timeout);
  }, [entrance]);
  useEffect(() => {
    if (status !== 'ready') return;
    const timeout = window.setTimeout(() => setShowWalkingHint(false), 8000);
    return () => clearTimeout(timeout);
  }, [status]);
  const onError = useCallback(() => { setStatus('error'); setEntrance('done'); }, []);
  const look = useRef<(dx: number, dy: number) => void>(() => {});
  const focusRoom = useRef<() => void>(() => {});
  const contemplating = navigation.mode === 'contemplation';
  const enterContemplation = useCallback(() => {
    setRequest(previous => ({ id: previous.id + 1, action: 'contemplate', animate: false }));
  }, []);
  const leaveContemplation = useCallback(() => {
    setRequest(previous => ({ id: previous.id + 1, action: 'return', animate: false }));
    focusRoom.current();
  }, []);
  const seated = navigation.mode === 'seated';
  const transitioning = navigation.mode === 'sittingDown' || navigation.mode === 'standingUp';
  const stateAction = status !== 'ready'
    ? null
    : navigation.contemplationTarget === 'artwork'
      ? { kind: 'return' as const, label: 'Dejar de ver el cuadro', onClick: leaveContemplation }
      : navigation.contemplationTarget === 'plaque'
        ? { kind: 'return' as const, label: 'Dejar de ver la placa', onClick: leaveContemplation }
        : navigation.contemplationTarget === 'credit'
          ? { kind: 'return' as const, label: 'Dejar de ver la nota', onClick: leaveContemplation }
          : seated
            ? { kind: 'stand' as const, label: 'Levantarse', onClick: onBenchStand }
            : null;
  return <main data-contemplation={contemplating} onKeyDown={event => {
    if (event.defaultPrevented && event.target instanceof HTMLCanvasElement && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) setShowWalkingHint(false);
    if (!event.defaultPrevented && event.key === 'Escape') {
      if (navigation.contemplationTarget) { event.preventDefault(); leaveContemplation(); }
      else if (seated) { event.preventDefault(); onBenchStand(); }
    }
  }} className="museum-shell">
    <header className="museum-text">
      <div><p className="eyebrow">Alte Nationalgalerie · Berlin</p><h1 lang="de">Die Welle</h1></div>
      <p className="caption">Gustave Courbet<br />A study in space and stillness</p>
    </header>
    <section aria-label="Museum reference viewer" aria-busy={status === 'loading'} data-state={status} data-navigation={navigation.mode}>
      {status === 'ready' && <MusicToggle src={musicSrc} />}
      <div className="viewer">
        {status === 'loading' && entrance !== 'done' && <div className="entrance-overlay" data-revealing={entrance !== 'loading'} role="status" aria-label="Loading the room">
          <img src={`${import.meta.env.BASE_URL}artworks/die-welle-smb.webp`} alt="" />
          {entrance === 'loading' && <div className="entrance-progress">
            {modelProgress !== null && modelProgress < 100 && <span aria-hidden="true">Loading model · {modelProgress}%</span>}
            {modelProgress === 100 && <span aria-hidden="true">Preparando la sala</span>}
            <progress aria-label="Loading the room" aria-valuetext={modelProgress !== null && modelProgress < 100 ? `3D model download: ${modelProgress}%` : undefined} max={100} value={modelProgress !== null && modelProgress < 100 ? modelProgress : undefined} />
          </div>}
        </div>}
        {status === 'loading' && (entrance === 'revealing' || entrance === 'travel') && <button className="entrance-skip" onClick={finishEntrance}>Skip entrance</button>}
        {status === 'error' ? <FailureMessage /> : <ViewerBoundary onError={onError}>
          <Suspense fallback={null}>
            <Viewer request={request} ready={status === 'ready'} onNavigation={setNavigation} onReady={onReady} onDownloadProgress={onDownloadProgress} onError={onError} onContemplate={enterContemplation} onPlaqueClick={noop} onBenchClick={onBenchClick} onBenchStand={onBenchStand} navigation={navigation} entrance={entrance} onEntranceComplete={finishEntrance} onFirstMove={onFirstMove} look={look} focusRoom={focusRoom} />
          </Suspense>
        </ViewerBoundary>}
        {status === 'ready' && navigation.plaqueFocused && (
          <div className="plaque-overlay">
            <a
              className="plaque-link"
              lang="es"
              href={museumCatalogueUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>Ver en el catálogo del museo</span>
              <svg
                className="plaque-link-icon"
                viewBox="0 0 16 16"
                width="16"
                height="16"
                fill="none"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  d="M4.5 11.5L11.5 4.5M6 4.5H11.5V10"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </a>
          </div>
        )}
        {status === 'ready' && navigation.creditFocused && <CreditOverlay />}
      </div>
      {status !== 'error' && (entrance === 'travel' || entrance === 'done') && showEntranceTitle && <div className="entrance-title"><h2>The Wave</h2><p>Alte Nationalgalerie · Berlin</p></div>}
      {status === 'ready' && !contemplating && !transitioning && <LookSphere onLook={(dx, dy) => look.current(dx, dy)} onPointerStart={() => focusRoom.current()} disabled={false} />}
      {status === 'ready' && !contemplating && !transitioning && showWalkingHint && <div className="walking-hint" aria-hidden="true"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span>Drag to walk</span></div>}
      {stateAction && (
        <button
          type="button"
          className="state-action"
          data-action={stateAction.kind}
          lang="es"
          onClick={stateAction.onClick}
        >
          <svg
            className="state-action-icon"
            viewBox="0 0 16 16"
            width="16"
            height="16"
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            {stateAction.kind === 'stand'
              ? <path d="M8 12.5V3.5M4.25 7.25L8 3.5L11.75 7.25" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              : <path d="M12.5 8H3.5M7.25 4.25L3.5 8L7.25 11.75" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
          </svg>
          <span>{stateAction.label}</span>
          <kbd className="state-action-key" aria-hidden="true">Esc</kbd>
        </button>
      )}
      <p className="museum-text" id="look-sphere-help">Drag the sphere or use arrow keys to look around.</p>
      <p className="museum-text" id="navigation-help">{contemplating ? 'Esc restores your previous view.' : transitioning ? 'Changing position' : seated
        ? 'A/D or ←/→ along the bench · Drag or IJKL to look · 180° sweep · Esc to release'
        : 'Focus the room · WASD / arrows to walk · Drag or IJKL to look · Approach the front of the bench to sit · Esc to release'}</p>
    </section>
  </main>;
}

createRoot(document.getElementById('root')!).render(<App />);
