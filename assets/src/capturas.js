// Pasar a shot-scraper con --js-file. Usar #ganador en la URL para seguir hasta el resultado.
(async () => {
  await document.fonts.ready;
  document.querySelector('#welcome-enter-btn').click();
  const input = document.querySelector('#participants-input');
  const buscaGanador = location.hash === '#ganador';
  const nombres = buscaGanador ? ['Cometa', 'Faro'] : ['Cometa', 'Duna', 'Faro', 'Luna', 'Marea', 'Pino'];
  input.value = nombres.join('\n');
  input.dispatchEvent(new Event('input', { bubbles: true }));

  if (buscaGanador) {
    document.querySelector('#spin-btn').click();
    await new Promise((resolve, reject) => {
      const modal = document.querySelector('#murder-modal');
      const observer = new MutationObserver(() => {
        if (modal.classList.contains('hidden')) return;
        clearTimeout(timeout);
        observer.disconnect();
        resolve();
      });
      const timeout = setTimeout(() => {
        observer.disconnect();
        reject(new Error('No apareció el aviso de eliminación'));
      }, 18000);
      observer.observe(modal, { attributes: true, attributeFilter: ['class'] });
    });
    document.querySelector('#murder-close-btn').click();
  }
})();
