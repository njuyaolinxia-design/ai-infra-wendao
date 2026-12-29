// The opening has one pending preparation step at a time. Let a primary
// press on an exit finish before starting that step. A drag off the button
// may end outside the dialog without ever dispatching a click.
export function createExitHold() {
  let pointer = null;
  let pending, timer;
  function clear() {
    pointer = null;
    pending = null;
    clearTimeout(timer);
    window.removeEventListener('pointerup', end, true);
    window.removeEventListener('pointercancel', end, true);
    window.removeEventListener('blur', release);
    document.removeEventListener('visibilitychange', release);
  }
  function release() {
    const resume = pending;
    clear();
    resume?.();
  }
  function end(e) {
    if (pointer !== e.pointerId) return;
    // The click dispatched after pointerup normally unmounts the dialog.
    timer = setTimeout(release, 0);
  }
  return {
    hold(e) {
      if (!e.isPrimary || e.button !== 0 || !e.target.closest('[data-guide],.intro-dismiss')) return;
      clearTimeout(timer);
      pointer = e.pointerId;
      window.addEventListener('pointerup', end, true);
      window.addEventListener('pointercancel', end, true);
      window.addEventListener('blur', release);
      document.addEventListener('visibilitychange', release);
    },
    defer(resume) {
      if (pointer === null) return false;
      pending = resume;
      return true;
    },
    clear,
  };
}

// On small phones the first lesson's experiment button can occupy exactly
// the spot just vacated by "begin". Only discard the second tap of that pair.
export function guardLessonTap({clientX, clientY, timeStamp}) {
  const next = '#room[data-realm="ferry"][data-step="read"] .rr-next';
  const windowMs = 320;
  let touch = false;
  function down(e) {
    touch = e.pointerType === 'touch' && e.isPrimary;
    if (!touch || !e.target.closest(next)) clear();
  }
  function click(e) {
    clear();
    if (touch && e.detail && e.timeStamp - timeStamp <= windowMs &&
        Math.hypot(e.clientX - clientX, e.clientY - clientY) <= 14 &&
        e.target.closest(next)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }
  function clear() {
    clearTimeout(timer);
    document.removeEventListener('pointerdown', down, true);
    document.removeEventListener('click', click, true);
  }
  const timer = setTimeout(clear, windowMs);
  document.addEventListener('pointerdown', down, true);
  document.addEventListener('click', click, true);
}
