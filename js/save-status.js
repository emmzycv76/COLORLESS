/* COLORLESS — unobtrusive save status helper */
(function () {
  const el = document.getElementById('saveStatus');
  if (!el) return;

  let timer;
  window.colorlessSaveStatus = {
    saving() {
      clearTimeout(timer);
      el.textContent = 'Saving…';
      el.className = 'save-status saving';
    },
    saved() {
      clearTimeout(timer);
      el.textContent = '✓ Saved';
      el.className = 'save-status saved';
      el.style.opacity = '1';
      timer = setTimeout(() => { el.style.opacity = '.55'; }, 1600);
    },
    failed() {
      clearTimeout(timer);
      el.textContent = 'Save failed';
      el.className = 'save-status failed';
      el.style.opacity = '1';
    }
  };

  el.style.opacity = '.55';
})();