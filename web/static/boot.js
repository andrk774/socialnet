try { if (localStorage.getItem("sn-classic")==="1") document.documentElement.dataset.layout="classic"; } catch {}
// This small module stays independent of the application so a failed bundle
// download leaves a useful retry screen instead of an endless loading message.
const boot = document.querySelector('.app-boot');
const status = boot?.querySelector('[data-boot-status]');
const loader = boot?.querySelector('.sn-load');
try {
  const owner=localStorage.getItem('sn-offline-owner');
  const style=owner && localStorage.getItem('sn-page-loader-'+owner);
  if (loader && ['ring','dots','wave','bar','off'].includes(style)) loader.dataset.style=style;
} catch {}
const retry = boot?.querySelector('a');
if (retry) {
  retry.href = location.href;
  retry.addEventListener('click', event => { event.preventDefault(); location.reload(); });
}
const slow = setTimeout(() => {
  if (boot?.isConnected && status) status.textContent = 'Загрузка занимает больше времени. Проверьте соединение или обновите страницу.';
}, 15000);
import('./app/bundle.js').then(() => clearTimeout(slow), () => {
  clearTimeout(slow);
  loader?.remove();
  if (boot?.isConnected && status) status.textContent = 'Не удалось загрузить приложение. Проверьте соединение и обновите страницу.';
});
