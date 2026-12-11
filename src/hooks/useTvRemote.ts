import { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';

declare global {
  interface Window {
    __emsnyIsAndroidTv?: boolean;
    __emsnyHandleBack?: () => boolean;
    __emsnyRemoteKey?: (key: string) => void;
  }
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]),a[href],input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function detectAndroidTv(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.location.search.includes('tv=1')) return true;
    if (window.emsnyAndroid && typeof window.emsnyAndroid.isAndroidTv === 'function') {
      if (window.emsnyAndroid.isAndroidTv()) return true;
    }
  } catch {
    // ignore
  }
  if (window.__emsnyIsAndroidTv) return true;
  const ua = navigator.userAgent || '';
  return /Android.*(TV|AFT|BRAVIA|SHIELD|MIBOX|GoogleTV|CrKey|Leanback|SmartTV|FireTV)/i.test(ua);
}

function isElementVisibleFast(el: HTMLElement): DOMRect | null {
  if (el.hidden) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) return null;
  return rect;
}

/**
 * Determine the topmost active focus container so D-Pad navigation stays trapped
 * cleanly inside open modals, popovers, overlays, or the player drawer.
 */
function getActiveFocusRoot(): HTMLElement {
  const modalSheet = document.querySelector<HTMLElement>('.modal-sheet, .modal-card');
  if (modalSheet && isElementVisibleFast(modalSheet)) return modalSheet;

  const popover = document.querySelector<HTMLElement>('.player-popover');
  if (popover && isElementVisibleFast(popover)) return popover;

  const drawer = document.querySelector<HTMLElement>('.player-drawer');
  if (drawer && isElementVisibleFast(drawer)) return drawer;

  const playerOverlay = document.querySelector<HTMLElement>('.player-overlay');
  if (playerOverlay && isElementVisibleFast(playerOverlay)) return playerOverlay;

  const detailOverlay = document.querySelector<HTMLElement>('.detail-overlay');
  if (detailOverlay && isElementVisibleFast(detailOverlay)) return detailOverlay;

  return document.body;
}

interface Candidate {
  el: HTMLElement;
  rect: DOMRect;
  cx: number;
  cy: number;
}

function collectNearbyCandidates(root: HTMLElement, current: HTMLElement | null): Candidate[] {
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 720;
  const marginX = 480;
  const marginY = 480;

  const nodes = root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
  const out: Candidate[] = [];

  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    if (el === current || el.hidden) continue;
    const rect = isElementVisibleFast(el);
    if (!rect) continue;
    if (
      rect.bottom < -marginY ||
      rect.top > vh + marginY ||
      rect.right < -marginX ||
      rect.left > vw + marginX
    ) {
      continue;
    }
    if (el.closest('.hidden-hud')) continue;
    out.push({
      el,
      rect,
      cx: rect.left + rect.width * 0.5,
      cy: rect.top + rect.height * 0.5,
    });
  }
  return out;
}

function findNextSpatialElement(
  curRect: DOMRect,
  candidates: Candidate[],
  direction: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'
): HTMLElement | null {
  const cx = curRect.left + curRect.width * 0.5;
  const cy = curRect.top + curRect.height * 0.5;

  let best: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const dx = c.cx - cx;
    const dy = c.cy - cy;

    let primary = 0;
    let secondary = 0;

    if (direction === 'ArrowRight') {
      if (dx <= 6) continue;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (direction === 'ArrowLeft') {
      if (dx >= -6) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (direction === 'ArrowDown') {
      if (dy <= 6) continue;
      primary = dy;
      secondary = Math.abs(dx);
    } else {
      if (dy >= -6) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    }

    // Bonus for staying in the exact same horizontal row on Left/Right
    const rowOverlap =
      (direction === 'ArrowLeft' || direction === 'ArrowRight') &&
      c.rect.top < curRect.bottom &&
      c.rect.bottom > curRect.top;

    const penalty = rowOverlap ? 1.4 : 2.9;
    const score = primary + secondary * penalty;
    if (score < bestScore) {
      bestScore = score;
      best = c.el;
    }
  }

  return best;
}

/**
 * Focus element cleanly and center it smoothly inside horizontal carousels and vertical containers
 * so the focused card is always comfortably visible on a 10-foot TV screen.
 */
function focusTvElement(el: HTMLElement): void {
  el.focus({ preventScroll: true });

  // Center inside horizontal scroll rows if inside one
  const hRow = el.closest<HTMLElement>('.h-scroll-row');
  if (hRow) {
    const targetLeft = el.offsetLeft - (hRow.clientWidth - el.offsetWidth) / 2;
    const clampedLeft = Math.max(0, targetLeft);
    if (Math.abs(hRow.scrollLeft - clampedLeft) > 8) {
      hRow.scrollLeft = clampedLeft;
    }
  }

  // Only scroll vertically if the element is actually near or outside the visible safe zone
  const rect = el.getBoundingClientRect();
  const vh = window.innerHeight || 720;
  if (rect.top < 56 || rect.bottom > vh - 56) {
    try {
      el.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });
    } catch {
      el.scrollIntoView(false);
    }
  }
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

  const lastRepeatAtRef = useRef<number>(0);
  const lastMainFocusRef = useRef<HTMLElement | null>(null);
  const lastSidebarFocusRef = useRef<HTMLElement | null>(null);
  const lastBeforeOverlayRef = useRef<HTMLElement | null>(null);
  const hadOverlayRef = useRef<boolean>(false);

  // Enable tv-mode class on Android TV immediately
  useEffect(() => {
    const syncTvClass = () => {
      if (detectAndroidTv()) {
        document.body.classList.add('tv-mode');
      }
    };
    syncTvClass();
    const t = window.setTimeout(syncTvClass, 450);
    return () => window.clearTimeout(t);
  }, []);

  // Save/restore exact focused card across modals, detail overlays, and video playback
  useEffect(() => {
    const hasOverlay = Boolean(activeModal || detailTarget || activePlayback);
    if (hasOverlay && !hadOverlayRef.current) {
      const cur = document.activeElement as HTMLElement | null;
      if (cur && (cur.closest('.main-content') || cur.closest('.sidebar'))) {
        lastBeforeOverlayRef.current = cur;
      }
    }
    hadOverlayRef.current = hasOverlay;

    if (!document.body.classList.contains('tv-mode')) return;
    if (activePlayback) return;

    const timer = window.setTimeout(() => {
      const root = getActiveFocusRoot();
      const active = document.activeElement as HTMLElement | null;
      if (active && root.contains(active) && isElementVisibleFast(active)) {
        return;
      }
      // Restore previously focused card/button when returning from an overlay
      if (root === document.body) {
        const saved = lastBeforeOverlayRef.current;
        if (saved && document.body.contains(saved) && isElementVisibleFast(saved)) {
          focusTvElement(saved);
          return;
        }
      }
      const preferred =
        root.querySelector<HTMLElement>(
          '.modal-sheet button:not([disabled]), .detail-overlay .detail-play-pill, .detail-overlay button:not([disabled]), .main-content [data-tv-initial="true"], .main-content button:not([disabled]), .nav-item.active'
        ) || root.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      if (preferred && isElementVisibleFast(preferred)) {
        focusTvElement(preferred);
      }
    }, 60);

    return () => window.clearTimeout(timer);
  }, [route.view, activeModal, detailTarget, activePlayback]);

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
      // Native Android TV feel: pressing Back inside main content returns focus to the Sidebar first
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl && activeEl.closest('.main-content')) {
        const target =
          (lastSidebarFocusRef.current &&
            document.body.contains(lastSidebarFocusRef.current) &&
            isElementVisibleFast(lastSidebarFocusRef.current)
            ? lastSidebarFocusRef.current
            : null) ||
          document.querySelector<HTMLElement>('.sidebar .nav-item.active') ||
          document.querySelector<HTMLElement>('.sidebar .nav-item');
        if (target) {
          focusTvElement(target);
          return true;
        }
      }
      if (route.view !== 'start') {
        setRoute({ view: 'start' });
        return true;
      }
      return false;
    };

    window.__emsnyRemoteKey = (key: string) => {
      if (key === 'RemoteGuide' && !activePlayback) {
        setRoute({ view: 'epg' });
        return;
      }
      if (key === 'RemoteMenu' && !activePlayback) {
        setActiveModal(activeModal ? null : { type: 'settings' });
        return;
      }
      window.dispatchEvent(new CustomEvent('emsny-remote-key', { detail: { key } }));
    };

    return () => {
      delete window.__emsnyHandleBack;
      delete window.__emsnyRemoteKey;
    };
  }, [activePlayback, activeModal, setActiveModal, detailTarget, closeDetail, route.view, setRoute]);

  // Fast 60fps D-Pad spatial navigation with Sidebar <-> Main focus memory
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key;
      const isArrow =
        key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight';

      if (!isArrow && key !== 'Enter') return;

      if (isArrow && /Android/i.test(navigator.userAgent)) {
        document.body.classList.add('tv-mode');
      }

      // Smooth key-repeat pacing when holding down D-Pad button on TV remote
      if (isArrow && e.repeat) {
        const now = performance.now();
        if (now - lastRepeatAtRef.current < 105) {
          e.preventDefault();
          return;
        }
        lastRepeatAtRef.current = now;
      }

      const activeEl = document.activeElement as HTMLElement | null;
      const isTextInput =
        activeEl &&
        (activeEl.tagName === 'TEXTAREA' ||
          (activeEl.tagName === 'INPUT' &&
            !['button', 'submit', 'checkbox', 'radio', 'range'].includes(
              (activeEl as HTMLInputElement).type
            )));

      if (isTextInput) {
        if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'Enter') return;
        if (activeEl.tagName === 'TEXTAREA') return;
      }

      if (
        activeEl &&
        activeEl.tagName === 'INPUT' &&
        (activeEl as HTMLInputElement).type === 'range' &&
        (key === 'ArrowLeft' || key === 'ArrowRight')
      ) {
        return;
      }

      // When VideoPlayer is open with HUD hidden (no drawer/error), let VideoPlayer handle direct zapping & OK
      const playerOverlay = document.querySelector<HTMLElement>('.player-overlay');
      if (playerOverlay && isElementVisibleFast(playerOverlay)) {
        const drawerOpen = Boolean(document.querySelector<HTMLElement>('.player-drawer'));
        const hudHidden = Boolean(playerOverlay.querySelector<HTMLElement>('.player-hud.hidden-hud'));
        const errorVisible = Boolean(playerOverlay.querySelector<HTMLElement>('[data-player-error="true"]'));
        if (!drawerOpen && hudHidden && !errorVisible) {
          return;
        }
      }

      if (!isArrow) return;

      const root = getActiveFocusRoot();
      const curRect = activeEl && root.contains(activeEl) ? isElementVisibleFast(activeEl) : null;

      e.preventDefault();

      if (!activeEl || !curRect) {
        const initial =
          root.querySelector<HTMLElement>(
            '#player-play-pause-btn, [data-tv-initial="true"], .nav-item.active, .channel-drawer-item.active'
          ) || root.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
        if (initial) focusTvElement(initial);
        return;
      }

      // Track last focused element in sidebar vs main content for effortless back-and-forth jumps
      if (root === document.body) {
        if (activeEl.closest('.sidebar')) {
          lastSidebarFocusRef.current = activeEl;
        } else if (activeEl.closest('.main-content')) {
          lastMainFocusRef.current = activeEl;
        }
      }

      // Sidebar -> Main Content jump on ArrowRight (restores last focused content card!)
      if (root === document.body && key === 'ArrowRight' && activeEl.closest('.sidebar')) {
        const main = document.querySelector<HTMLElement>('.main-content');
        if (main) {
          if (lastMainFocusRef.current && main.contains(lastMainFocusRef.current) && isElementVisibleFast(lastMainFocusRef.current)) {
            focusTvElement(lastMainFocusRef.current);
            return;
          }
          const initialMain = main.querySelector<HTMLElement>('[data-tv-initial="true"]');
          if (initialMain && isElementVisibleFast(initialMain)) {
            focusTvElement(initialMain);
            return;
          }
          const mainCandidates = collectNearbyCandidates(main, null);
          if (mainCandidates.length > 0) {
            const firstMain = findNextSpatialElement(curRect, mainCandidates, 'ArrowRight') || mainCandidates[0].el;
            focusTvElement(firstMain);
            return;
          }
        }
      }

      // Stay cleanly inside vertical column panels on ArrowUp/ArrowDown,
      // and lock ArrowLeft/ArrowRight inside horizontal carousels & quick-access tile rows
      const lockedColumn =
        root === document.body && (key === 'ArrowUp' || key === 'ArrowDown')
          ? activeEl.closest<HTMLElement>('.sidebar')
          : null;
      const lockedRow =
        root === document.body && (key === 'ArrowLeft' || key === 'ArrowRight')
          ? activeEl.closest<HTMLElement>('.h-scroll-row, .tv-quick-grid')
          : null;
      const searchRoot = lockedColumn || lockedRow || root;

      const candidates = collectNearbyCandidates(searchRoot, activeEl);
      let next = candidates.length > 0 ? findNextSpatialElement(curRect, candidates, key) : null;

      // Leftmost edge of Main Content (or horizontal row) -> return to last focused Sidebar item smoothly
      if (!next && root === document.body && key === 'ArrowLeft' && activeEl.closest('.main-content')) {
        const saved = lastSidebarFocusRef.current;
        if (saved && document.body.contains(saved) && isElementVisibleFast(saved)) {
          next = saved;
        } else {
          next =
            document.querySelector<HTMLElement>('.sidebar .nav-item.active') ||
            document.querySelector<HTMLElement>('.sidebar .nav-item');
        }
      }

      if (next) {
        focusTvElement(next);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
}
