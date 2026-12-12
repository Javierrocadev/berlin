import { Component, lazy, Suspense, useCallback, useState, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import type { NavigationRequest, NavigationStatus } from './domain/bench';

const Viewer = lazy(() => import('./experience/Viewer'));

function FailureMessage() {
  return <div className="notice" role="alert">
    <p>The 3D room could not be loaded. The artwork description remains available below.</p>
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
  const onError = useCallback(() => { setStatus('error'); setEntrance('done'); }, []);
  const contemplating = navigation.mode === 'contemplation';
  const returnFocus = useRef<HTMLElement | null>(null);
  const contemplateButton = useRef<HTMLButtonElement>(null);
  const wasContemplating = useRef(false);
  const enterContemplation = useCallback(() => {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setRequest(previous => ({ id: previous.id + 1, action: 'contemplate', animate: false }));
  }, []);
  useLayoutEffect(() => {
    if (contemplating) contemplateButton.current?.focus({ preventScroll: true });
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
    if (contemplating && event.key === 'Escape') { event.preventDefault(); send('return'); }
  }} className="mx-auto max-w-[1800px] px-5 py-8 md:px-12">
    <header className="mb-6 flex flex-wrap items-end justify-between gap-5">
      <div><p className="eyebrow">Alte Nationalgalerie · Berlin</p><h1 lang="de">Die Welle</h1></div>
      <p className="caption">Gustave Courbet<br />A study in space and stillness</p>
    </header>
    <section aria-label="Museum reference viewer" aria-busy={status === 'loading'} data-state={status} data-navigation={navigation.mode}>
      <div className="viewer">
        {status === 'loading' && entrance !== 'done' && <div className="entrance-overlay" data-revealing={entrance !== 'loading'} role="status" aria-label="Loading the room">
          <img src={`${import.meta.env.BASE_URL}artworks/die-welle-rectified-ref.png`} alt="" />
          {entrance === 'loading' && <progress aria-label="Loading the room" />}
        </div>}
        {status === 'loading' && (entrance === 'revealing' || entrance === 'travel') && <button className="entrance-skip" onClick={finishEntrance}>Skip entrance</button>}
        {status === 'error' ? <FailureMessage /> : <ViewerBoundary onError={onError}>
          <Suspense fallback={null}>
            <Viewer request={request} ready={status === 'ready'} onNavigation={setNavigation} onReady={onReady} onError={onError} onContemplate={enterContemplation} entrance={entrance} onEntranceComplete={finishEntrance} />
          </Suspense>
        </ViewerBoundary>}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Museum navigation">
          <span className="caption" role="status">{contemplating ? 'Contemplation' : transitioning ? (navigation.mode === 'sittingDown' ? 'Sitting down…' : 'Standing up…') : seated ? 'Seated · 1.18 m' : 'Standing · 1.55 m'}</span>
          <button onClick={event => send(seated ? 'stand' : 'sit', event.detail > 0)} aria-describedby="navigation-help"
            disabled={status !== 'ready' || contemplating || transitioning || (!seated && !navigation.canSit)}>{seated ? 'Stand up' : 'Sit on bench'}</button>
          <button ref={contemplateButton} disabled={status !== 'ready' || transitioning} aria-pressed={contemplating}
            onClick={() => contemplating ? send('return') : enterContemplation()}>{contemplating ? 'Return to exploration' : 'Contemplate the painting'}</button>
          <button onClick={() => { returnFocus.current = null; send('reset'); }} disabled={status !== 'ready'}>Reset view</button>
        </div>
        <p className="caption" id="navigation-help">{contemplating ? 'Esc or Return to exploration restores your previous view. Detail is limited to the existing 1440 x 1120 reference; zoom is unavailable.' : transitioning ? 'Changing position · Reset view cancels' : seated
          ? 'A/D or ←/→ along the bench · Drag or IJKL to look · 180° sweep · Esc to release'
          : 'Focus the room · WASD / arrows to walk · Drag or IJKL to look · Approach the front of the bench to sit · Esc to release'}</p>
      </div>
    </section>
    <section className="artwork-copy mt-12 border-t pt-7" aria-labelledby="artwork-heading">
      <p className="eyebrow">The painting</p><h2 id="artwork-heading">The Wave</h2>
      <p>Gustave Courbet · 1869/1870 · Alte Nationalgalerie, Berlin. Inventory A I 967.</p>
      <p className="caption">The reconstructed plaque reads 1870; the museum catalogue dates this work to 1869/1870, which we use here.</p>
      <p>A breaking wave beneath a heavy sky. This experimental reconstruction places the work inside its architectural setting, with terracotta walls, a patterned stone floor and a vaulted ceiling.</p>
      <p className="caption"><a href="https://search.smb.museum/en/object/obj-965168">Museum catalogue and official reproduction</a>. The catalogue credits Staatliche Museen zu Berlin, Alte Nationalgalerie / Jörg P. Anders (Public Domain Mark 1.0). The room currently uses a rectified user-supplied reference, not that reproduction.</p>
      <p className="caption">Independent educational reconstruction, not an official museum website. Architectural dimensions include estimates. Reproduction rights and close-up image quality remain under review before publication.</p>
    </section>
  </main>;
}

createRoot(document.getElementById('root')!).render(<App />);
