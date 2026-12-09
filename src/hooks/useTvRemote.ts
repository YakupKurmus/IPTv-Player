import { useEffect } from 'react';
import { useApp } from '../context/AppContext';

declare global {
  interface Window {
    __emsnyIsAndroidTv?: boolean;
    __emsnyHandleBack?: () => boolean;
    __emsnyRemoteKey?: (key: string) => void;
  }
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function detectAndroidTvUserAgent(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.__emsnyIsAndroidTv) return true;
  const ua = navigator.userAgent || '';
  return /Android.*(TV|AFT|BRAVIA|SHIELD|MIBOX|GoogleTV|CrKey|Leanback|SmartTV|FireTV)/i.test(ua);
}

function isVisible(el: HTMLElement): boolean {
  if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') {
    return false;
  }
  const style = getComputedStyle(el);
  if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 4 && rect.height > 4;
}

/**
 * Determine the topmost active focus container so D-Pad navigation stays trapped
 * cleanly inside open modals, overlays, or the player drawer.
 */
function getActiveFocusRoot(): HTMLElement {
  const modalSheet = document.querySelector<HTMLElement>('.modal-sheet, .modal-card');
  if (modalSheet && isVisible(modalSheet)) return modalSheet;

  const popover = document.querySelector<HTMLElement>('.player-popover');
  if (popover && isVisible(popover)) return popover;

  const drawer = document.querySelector<HTMLElement>('.player-drawer');
  if (drawer && isVisible(drawer)) return drawer;

  const playerOverlay = document.querySelector<HTMLElement>('.player-overlay');
  if (playerOverlay && isVisible(playerOverlay)) return playerOverlay;

  const detailOverlay = document.querySelector<HTMLElement>('.detail-overlay');
  if (detailOverlay && isVisible(detailOverlay)) return detailOverlay;

  return document.body;
}

function getFocusableElements(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => isVisible(el) && !el.closest('.hidden-hud')
  );
}

function findNextSpatialElement(
  current: HTMLElement,
  candidates: HTMLElement[],
  direction: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'
): HTMLElement | null {
  const cur = current.getBoundingClientRect();
  const cx = cur.left + cur.width / 2;
  const cy = cur.top + cur.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const el of candidates) {
    if (el === current) continue;
    const r = el.getBoundingClientRect();
    const tx = r.left + r.width / 2;
    const ty = r.top + r.height / 2;
    const dx = tx - cx;
    const dy = ty - cy;

    let primary = 0;
    let secondary = 0;

    if (direction === 'ArrowRight') {
      if (dx <= 4) continue;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (direction === 'ArrowLeft') {
      if (dx >= -4) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (direction === 'ArrowDown') {
      if (dy <= 4) continue;
      primary = dy;
      secondary = Math.abs(dx);
    } else if (direction === 'ArrowUp') {
      if (dy >= -4) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    }

    // Standard 10-foot TV spatial heuristic: strongly prefer items aligned on the movement axis
    const score = primary + secondary * 2.6;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

export function useTvRemote(): void {
  const {
    activePlayback,
    activeModal,
    setActiveModal,
    detailTarget,
    closeDetail,
    route,
    setRoute,
  } = useApp();

  // Enable tv-mode class on Android TV automatically
  useEffect(() => {
    const syncTvClass = () => {
      if (detectAndroidTvUserAgent()) {
        document.body.classList.add('tv-mode');
      }
    };
    syncTvClass();
    const t = window.setTimeout(syncTvClass, 600);
    return () => window.clearTimeout(t);
  }, []);

  // Bridge Android native Back button & hardware TV remote keys to React
  useEffect(() => {
    window.__emsnyHandleBack = () => {
      if (activePlayback) {
        window.dispatchEvent(new CustomEvent('emsny-tv-back'));
        return true;
      }
      if (activeModal) {
        setActiveModal(null);
        return true;
      }
      if (detailTarget) {
        closeDetail();
        return true;
      }
      if (route.view !== 'start') {
        setRoute({ view: 'start' });
        return true;
      }
      return false;
    };

    window.__emsnyRemoteKey = (key: string) => {
      window.dispatchEvent(new CustomEvent('emsny-remote-key', { detail: { key } }));
    };

    return () => {
      delete window.__emsnyHandleBack;
      delete window.__emsnyRemoteKey;
    };
  }, [activePlayback, activeModal, setActiveModal, detailTarget, closeDetail, route.view, setRoute]);

  // Global D-Pad 2D spatial navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key;
      const isArrow =
        key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight';

      if (!isArrow && key !== 'Enter') return;

      // Turn on TV focus styling automatically as soon as someone uses D-Pad navigation on Android
      if (isArrow && /Android/i.test(navigator.userAgent)) {
        document.body.classList.add('tv-mode');
      }

      const activeEl = document.activeElement as HTMLElement | null;
      const isTextInput =
        activeEl &&
        (activeEl.tagName === 'TEXTAREA' ||
          (activeEl.tagName === 'INPUT' &&
            !['button', 'submit', 'checkbox', 'radio', 'range'].includes(
              (activeEl as HTMLInputElement).type
            )));

      // Let text inputs handle Left/Right cursor movement & Enter submit,
      // but allow ArrowUp/ArrowDown to escape single-line inputs back to TV navigation!
      if (isTextInput) {
        if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'Enter') return;
        if (activeEl.tagName === 'TEXTAREA') return;
      }

      // Let range sliders handle Left/Right smoothly
      if (
        activeEl &&
        activeEl.tagName === 'INPUT' &&
        (activeEl as HTMLInputElement).type === 'range' &&
        (key === 'ArrowLeft' || key === 'ArrowRight')
      ) {
        return;
      }

      // When the full-screen VideoPlayer is open with HUD hidden (no drawer/popover),
      // let VideoPlayer handle ArrowUp/Down (channel zap), Left/Right (kanalliste/seek), Enter (show HUD)
      const playerOverlay = document.querySelector<HTMLElement>('.player-overlay');
      if (playerOverlay && isVisible(playerOverlay)) {
        const drawerOpen = Boolean(
          document.querySelector<HTMLElement>('.player-drawer')
        );
        const hudHidden = Boolean(
          playerOverlay.querySelector<HTMLElement>('.player-hud.hidden-hud')
        );
        const errorVisible = Boolean(
          playerOverlay.querySelector<HTMLElement>('[data-player-error="true"]')
        );
        if (!drawerOpen && hudHidden && !errorVisible) {
          return;
        }
      }

      if (!isArrow) return;

      const root = getActiveFocusRoot();
      const candidates = getFocusableElements(root);
      if (candidates.length === 0) return;

      e.preventDefault();

      if (!activeEl || !root.contains(activeEl) || !isVisible(activeEl)) {
        const initial =
          root.querySelector<HTMLElement>('.nav-item.active, .channel-drawer-item.active') ||
          candidates[0];
        initial.focus({ preventScroll: false });
        initial.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        return;
      }

      const next = findNextSpatialElement(activeEl, candidates, key);
      if (next) {
        next.focus({ preventScroll: false });
        next.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
}
