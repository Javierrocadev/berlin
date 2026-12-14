import { Fragment, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { PAUSE_FADE_MS, RESUME_FADE_MS, sampleAudioFade } from '../domain/audioFade';
import { pianoGeometry } from './pianoGeometry';

type Props = { src: string };
type ActiveFade = { direction: 'in' | 'out'; rafId: number | null; timeoutId: number | null };

/** Floating top-right music control rendered as a single-SVG light-ink piano. */
export function MusicToggle({ src }: Props) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const fadeRef = useRef<ActiveFade | null>(null);
  const [playing, setPlaying] = useState(false);
  const [phaseOffset, setPhaseOffset] = useState(0);
  const id = useId().replace(/:/g, '');

  const cancelFade = () => {
    const active = fadeRef.current;
    if (!active) return;
    if (active.rafId !== null) cancelAnimationFrame(active.rafId);
    if (active.timeoutId !== null) window.clearTimeout(active.timeoutId);
    fadeRef.current = null;
  };

  const startFade = (
    audio: HTMLAudioElement,
    direction: 'in' | 'out',
    targetVolume: number,
    durationMs: number,
    onComplete?: () => void,
  ) => {
    cancelFade();
    const startVolume = audio.volume;
    if (durationMs <= 0 || Math.abs(startVolume - targetVolume) < 1e-4) {
      audio.volume = targetVolume;
      onComplete?.();
      return;
    }

    const startedAt = performance.now();
    const state: ActiveFade = { direction, rafId: null, timeoutId: null };
    fadeRef.current = state;

    const finish = () => {
      if (fadeRef.current !== state) return;
      cancelFade();
      audio.volume = targetVolume;
      onComplete?.();
    };

    const step = () => {
      if (fadeRef.current !== state) return;
      // Measure elapsed time on the same performance.now() clock used for startedAt.
      const elapsed = performance.now() - startedAt;
      const nextVolume = sampleAudioFade(startVolume, targetVolume, elapsed, durationMs);
      audio.volume = nextVolume;
      if (elapsed >= durationMs || nextVolume === targetVolume) {
        finish();
        return;
      }
      state.rafId = requestAnimationFrame(step);
    };

    state.rafId = requestAnimationFrame(step);
    state.timeoutId = window.setTimeout(finish, durationMs + 50);
  };

  useEffect(() => () => {
    cancelFade();
    audioRef.current?.pause();
  }, [src]);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    const isFadingOut = fadeRef.current?.direction === 'out';
    if (audio.paused || isFadingOut) {
      cancelFade();
      if (audio.paused) {
        setPhaseOffset(Math.random() * 60);
        audio.volume = 1;
        void audio.play().catch(() => {
          cancelFade();
          if (audio.paused) setPlaying(false);
        });
      } else {
        setPlaying(true);
        const duration = Math.round(RESUME_FADE_MS * (1 - audio.volume));
        startFade(audio, 'in', 1, duration);
      }
    } else {
      setPlaying(false);
      const duration = Math.round(PAUSE_FADE_MS * audio.volume);
      startFade(audio, 'out', 0, duration, () => {
        audio.pause();
      });
    }
  };

  return (
    <>
      <audio
        ref={audioRef}
        src={src}
        loop
        preload="none"
        onPlay={() => {
          if (fadeRef.current?.direction !== 'out') {
            if (fadeRef.current === null && audioRef.current && audioRef.current.volume === 0) {
              audioRef.current.volume = 1;
            }
            setPlaying(true);
          }
        }}
        onPause={() => {
          cancelFade();
          setPlaying(false);
        }}
        onEnded={() => {
          cancelFade();
          setPlaying(false);
        }}
      />
      <button
        type="button"
        className="music-toggle"
        aria-label={playing ? 'Pause music' : 'Play music'}
        data-playing={playing}
        style={{ '--piano-offset': `${phaseOffset.toFixed(2)}s` } as CSSProperties}
        onClick={toggle}
      >
        <svg className="piano-icon" viewBox="0 0 1000 1000" aria-hidden="true">
          <defs>
            <filter id={`${id}-ink`} x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB">
              <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="14" result="noise" />
              <feDisplacementMap in="SourceGraphic" in2="noise" scale="6" xChannelSelector="R" yChannelSelector="G" />
            </filter>
            <linearGradient id={`${id}-cavity`} x1="28%" y1="0%" x2="72%" y2="100%">
              <stop offset="0%" stopColor="rgba(0,0,0,0.34)" />
              <stop offset="45%" stopColor="rgba(0,0,0,0.12)" />
              <stop offset="85%" stopColor="rgba(0,0,0,0)" />
            </linearGradient>
            <linearGradient id={`${id}-fade-back`} gradientUnits="userSpaceOnUse" x1="505" y1="208" x2="625" y2="251">
              <stop offset="0%" stopColor="white" stopOpacity="0.15" />
              <stop offset="100%" stopColor="white" stopOpacity="1" />
            </linearGradient>
            <mask id={`${id}-back-mask`} maskUnits="userSpaceOnUse" x="450" y="150" width="560" height="270">
              <rect x="450" y="150" width="560" height="270" fill={`url(#${id}-fade-back)`} />
            </mask>
            <linearGradient id={`${id}-fade-front`} gradientUnits="userSpaceOnUse" x1="126.9" y1="695.8" x2="254.1" y2="541.5">
              <stop offset="0%" stopColor="white" stopOpacity="0" />
              <stop offset="45%" stopColor="white" stopOpacity="0.65" />
              <stop offset="100%" stopColor="white" stopOpacity="1" />
            </linearGradient>
            <mask id={`${id}-front-mask`} maskUnits="userSpaceOnUse" x="-260" y="0" width="1350" height="1350">
              <rect x="-260" y="0" width="1350" height="1350" fill={`url(#${id}-fade-front)`} />
            </mask>
            {pianoGeometry.whiteKeys.map((key, index) => (
              <clipPath key={`wclip-${index}`} id={`${id}-wclip-${index}`}>
                <polygon points={key.polygonPoints} />
              </clipPath>
            ))}
            {pianoGeometry.blackKeys.map((key, index) => (
              <clipPath key={`bclip-${index}`} id={`${id}-bclip-${index}`}>
                <polygon points={key.slotClipPoints} />
              </clipPath>
            ))}
          </defs>

          <g transform="translate(381.7 469.2) scale(0.886) rotate(-58) translate(-500 -500)">
            <g mask={`url(#${id}-front-mask)`}>
              {pianoGeometry.whiteKeys.map((key, index) => (
                <g key={`white-${index}`} clipPath={`url(#${id}-wclip-${index})`}>
                  <polygon
                    className={`piano-cavity piano-cavity-${index}`}
                    points={key.polygonPoints}
                    fill={`url(#${id}-cavity)`}
                  />
                  <polygon
                    className={`piano-key piano-white-key piano-white-key-${index}`}
                    points={key.polygonPoints}
                    fill="#ffffff"
                    style={
                      {
                        '--hinge-x': key.hingeX,
                        '--hinge-y': key.hingeY,
                        '--press-rot': key.pressRot,
                        '--press-skew': key.pressSkew,
                        '--press-scale-y': key.pressScaleY,
                      } as CSSProperties
                    }
                  />
                </g>
              ))}
            </g>

            <g filter={`url(#${id}-ink)`}>
              <g mask={`url(#${id}-back-mask)`}>
                <line
                  x1={pianoGeometry.backLine.x1}
                  y1={pianoGeometry.backLine.y1}
                  x2={pianoGeometry.backLine.x2}
                  y2={pianoGeometry.backLine.y2}
                  stroke="var(--piano-halo)"
                  strokeWidth={pianoGeometry.backLine.strokeWidth + 6}
                  strokeLinecap="round"
                />
                <line
                  x1={pianoGeometry.backLine.x1}
                  y1={pianoGeometry.backLine.y1}
                  x2={pianoGeometry.backLine.x2}
                  y2={pianoGeometry.backLine.y2}
                  stroke="#0a0a0a"
                  strokeWidth={pianoGeometry.backLine.strokeWidth}
                  strokeLinecap="round"
                />
              </g>
              <g mask={`url(#${id}-front-mask)`}>
                {pianoGeometry.innerDividers.map((line, index) => (
                  <Fragment key={`divider-${index}`}>
                    <line
                      x1={line.x1}
                      y1={line.y1}
                      x2={line.x2}
                      y2={line.y2}
                      stroke="var(--piano-halo)"
                      strokeWidth={line.strokeWidth + 5}
                      strokeLinecap="round"
                    />
                    <line
                      x1={line.x1}
                      y1={line.y1}
                      x2={line.x2}
                      y2={line.y2}
                      stroke="#0a0a0a"
                      strokeWidth={line.strokeWidth}
                      strokeLinecap="round"
                    />
                  </Fragment>
                ))}
              </g>
            </g>

            {pianoGeometry.blackKeys.map((key, index) => (
              <g key={`black-${index}`} clipPath={`url(#${id}-bclip-${index})`}>
                <polygon points={key.footprintPoints} fill="#000000" opacity="0.65" />
                <g
                  className={`piano-key piano-black-key piano-black-key-${index}`}
                  style={
                    {
                      '--hinge-x': key.hingeX,
                      '--hinge-y': key.hingeY,
                      '--press-rot': key.pressRot,
                      '--press-skew': key.pressSkew,
                      '--press-scale-y': key.pressScaleY,
                    } as CSSProperties
                  }
                >
                  <polygon
                    points={key.faces.base}
                    fill="#000000"
                    stroke="var(--piano-halo)"
                    strokeWidth="10"
                    strokeLinejoin="round"
                    paintOrder="stroke"
                  />
                  <polygon points={key.faces.front} fill="#141414" />
                  <polygon points={key.faces.left} fill="#050505" />
                  <polygon points={key.faces.right} fill="#050505" />
                  <polygon points={key.faces.top} fill="#000000" />
                  <polyline
                    points={key.bevelPolyline}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={key.strokeWidth}
                    strokeLinejoin="round"
                    opacity="0.92"
                  />
                  <line
                    x1={key.bevelEdgeLine.x1}
                    y1={key.bevelEdgeLine.y1}
                    x2={key.bevelEdgeLine.x2}
                    y2={key.bevelEdgeLine.y2}
                    stroke="currentColor"
                    strokeWidth={Number((key.strokeWidth * 0.65).toFixed(2))}
                    opacity="0.88"
                  />
                  <polygon points={key.bevelCorner} fill="currentColor" opacity="0.78" />
                </g>
              </g>
            ))}
          </g>
        </svg>
      </button>
    </>
  );
}
