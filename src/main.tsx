import { Component, lazy, Suspense, useCallback, useState, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import type { NavigationRequest, NavigationStatus } from './domain/bench';
import { LookSphere } from './components/LookSphere';
import { MusicToggle } from './components/MusicToggle';

const Viewer = lazy(() => import('./experience/Viewer'));
const musicSrc = `${import.meta.env.BASE_URL}music/${encodeURIComponent('Clair_de_lune_(Claude_Debussy)_Suite_bergamasque.ogg')}`;
const museumCatalogueUrl = 'https://search.smb.museum/en/object/obj-965168';

function FailureMessage() {
  return <div className="notice" role="alert">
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
  const [navigation, setNavigation] = useState<NavigationStatus>({ mode: 'standing', canSit: false });
  const [request, setRequest] = useState<NavigationRequest>({ id: 0, action: 'reset', animate: false });
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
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
  const informationDialog = useRef<HTMLDialogElement>(null);
  const openInformation = useCallback(() => { if (!informationDialog.current?.open) informationDialog.current?.showModal(); }, []);
  const look = useRef<(dx: number, dy: number) => void>(() => {});
  const focusRoom = useRef<() => void>(() => {});
  const contemplating = navigation.mode === 'contemplation';
  const returnFocus = useRef<HTMLElement | null>(null);
  const contemplateButton = useRef<HTMLButtonElement>(null);
  const wasContemplating = useRef(false);
  const enterContemplation = useCallback(() => {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setRequest(previous => ({ id: previous.id + 1, action: 'contemplate', animate: false }));
  }, []);
  useLayoutEffect(() => {
    if (contemplating && returnFocus.current?.tagName !== 'CANVAS') contemplateButton.current?.focus({ preventScroll: true });
    else if (wasContemplating.current) {
      returnFocus.current?.focus({ preventScroll: true });
      returnFocus.current = null;
    }
    wasContemplating.current = contemplating;
  }, [contemplating]);
  const seated = navigation.mode === 'seated';
  const transitioning = navigation.mode === 'sittingDown' || navigation.mode === 'standingUp';
  const send = (action: NavigationRequest['action'], animate = false) => setRequest(previous => ({ id: previous.id + 1, action, animate }));
  return <main data-contemplation={contemplating} onKeyDown={event => {
    if (event.defaultPrevented && event.target instanceof HTMLCanvasElement && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) setShowWalkingHint(false);
    if (contemplating && event.key === 'Escape') { event.preventDefault(); send('return'); }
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
          {entrance === 'loading' && <progress aria-label="Loading the room" />}
        </div>}
        {status === 'loading' && (entrance === 'revealing' || entrance === 'travel') && <button className="entrance-skip" onClick={finishEntrance}>Skip entrance</button>}
        {status === 'error' ? <FailureMessage /> : <ViewerBoundary onError={onError}>
          <Suspense fallback={null}>
            <Viewer request={request} ready={status === 'ready'} onNavigation={setNavigation} onReady={onReady} onError={onError} onContemplate={enterContemplation} onPlaqueClick={openInformation} onBenchClick={onBenchClick} onBenchStand={onBenchStand} navigation={navigation} entrance={entrance} onEntranceComplete={finishEntrance} onFirstMove={onFirstMove} look={look} focusRoom={focusRoom} />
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
      </div>
      {status !== 'error' && (entrance === 'travel' || entrance === 'done') && showEntranceTitle && <div className="entrance-title"><h2>The Wave</h2><p>Alte Nationalgalerie ? Berlin</p></div>}
      {status === 'ready' && !contemplating && !transitioning && <LookSphere onLook={(dx, dy) => look.current(dx, dy)} onPointerStart={() => focusRoom.current()} disabled={false} />}
      {status === 'ready' && !contemplating && !transitioning && showWalkingHint && <div className="walking-hint" aria-hidden="true"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></div>}
      <p className="museum-text" id="look-sphere-help">Drag the sphere or use arrow keys to look around.</p>
      <div className="museum-controls">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Museum navigation">
          <span className="caption" role="status">{contemplating ? 'Contemplation' : transitioning ? (navigation.mode === 'sittingDown' ? 'Sitting down…' : 'Standing up…') : seated ? 'Seated · 1.18 m' : 'Standing · 1.55 m'}</span>
          <button onClick={event => send(seated ? 'stand' : 'sit', event.detail > 0)} aria-describedby="navigation-help"
            disabled={status !== 'ready' || contemplating || transitioning || (!seated && !navigation.canSit)}>{seated ? 'Stand up' : 'Sit on bench'}</button>
          <button ref={contemplateButton} disabled={status !== 'ready' || transitioning} aria-pressed={contemplating}
            onClick={() => contemplating ? send('return') : enterContemplation()}>{contemplating ? 'Return to exploration' : 'Contemplate the painting'}</button>
          <button onClick={openInformation} disabled={status !== 'ready' || contemplating || transitioning}>Open artwork information</button>
          <button onClick={() => { returnFocus.current = null; send('reset'); }} disabled={status !== 'ready'}>Reset view</button>
        </div>
        <p className="caption" id="navigation-help">{contemplating ? 'Esc or Return to exploration restores your previous view. Detail is limited to the 1654 x 1284 museum reproduction; zoom is unavailable.' : transitioning ? 'Changing position · Reset view cancels' : seated
          ? 'A/D or ←/→ along the bench · Drag or IJKL to look · 180° sweep · Esc to release'
          : 'Focus the room · WASD / arrows to walk · Drag or IJKL to look · Approach the front of the bench to sit · Esc to release'}</p>
      </div>
    </section>
    <dialog ref={informationDialog} className="artwork-information" aria-label="Artwork information">
      <form method="dialog"><button autoFocus aria-label="Close">?</button></form>
      <div className="plaque-number">183</div>
      <div className="plaque-copy">
        <h1>Gustave Courbet</h1>
        <p className="plaque-dates">1819 Ornans ? 1877 La Tour-de-Peilz</p>
        <p className="plaque-title"><span lang="de">Die Welle</span> <small>1870</small><br /><span>The Wave</span></p>
        <p className="plaque-credit" lang="de">Schenkung von Guido Henckel von Donnersmarck 1906</p>
      </div>
    </dialog>
    <section className="artwork-copy museum-text" aria-labelledby="artwork-heading">
      <p className="eyebrow">The painting</p><h2 id="artwork-heading">The Wave</h2>
      <p>Gustave Courbet · 1869/1870 · Alte Nationalgalerie, Berlin. Inventory A I 967.</p>
      <p className="caption">The reconstructed plaque reads 1870; the museum catalogue dates this work to 1869/1870, which we use here.</p>
      <p>A breaking wave beneath a heavy sky. This experimental reconstruction places the work inside its architectural setting, with terracotta walls, a patterned stone floor and a vaulted ceiling.</p>
      <p className="caption"><a href={museumCatalogueUrl}>Museum catalogue and official reproduction</a>. Reproduction: Staatliche Museen zu Berlin, Alte Nationalgalerie / Jörg P. Anders (Public Domain Mark 1.0).</p>
      <p className="caption">Independent educational reconstruction, not an official museum website. Architectural dimensions include estimates.</p>
    </section>
  </main>;
}

createRoot(document.getElementById('root')!).render(<App />);
