import { creditPlaqueContent } from '../domain/creditPlaque';
import './creditOverlay.css';

export function CreditOverlay() {
  return (
    <div className="credit-overlay" lang="es">
      <article className="credit-card" aria-label="Nota del autor">
        <p className="credit-eyebrow">{creditPlaqueContent.eyebrow}</p>
        <p className="credit-message">{creditPlaqueContent.message}</p>
        <div className="credit-footer">
          <div className="credit-music">
            <svg className="credit-music-icon" viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true" focusable="false">
              <path d="M6.5 12.25V4.25L13 3v7.75" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="4.75" cy="12.25" r="1.75" stroke="currentColor" strokeWidth="1.4" />
              <circle cx="11.25" cy="10.75" r="1.75" stroke="currentColor" strokeWidth="1.4" />
            </svg>
            <span className="credit-music-track">{creditPlaqueContent.musicTitle}</span>
          </div>
          <a className="credit-link" lang="es" href={creditPlaqueContent.linkedinUrl} target="_blank" rel="noopener noreferrer">
            <span>{creditPlaqueContent.linkedinLabel}</span>
            <svg className="credit-link-icon" viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true" focusable="false">
              <path d="M4.5 11.5L11.5 4.5M6 4.5H11.5V10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        </div>
      </article>
    </div>
  );
}
