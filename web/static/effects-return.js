(() => {
  const status = document.querySelector('[role=status]');
  const link = document.querySelector('a');
  const text = document.querySelector('textarea');
  const raw = location.hash.slice(1);
  history.replaceState(null, '', location.pathname);
  let result, channel;
  try {
    if (!raw || raw.length > 6000) throw Error();
    result = JSON.parse(decodeURIComponent(raw));
    if (result.type !== 'mango-effects' || typeof result.challenge !== 'string' ||
        !/^[a-f0-9]{64}$/.test(result.challenge) ||
        !(result.ok === true || (result.values && typeof result.values === 'object' && !Array.isArray(result.values)))) throw Error();
    channel = new BroadcastChannel('mango-effects:' + result.challenge);
  } catch {
    status.textContent = 'Для синхронизации откройте Mango ID из настроек SocialNet.';
    link.hidden = false;
    return;
  }
  // Keep the original tab intact, including unsaved settings, filters and scroll position.
  const fallback = setTimeout(() => {
    channel.close();
    link.hidden = false;
    if (result.values) {
      status.textContent = 'Исходная вкладка не ответила. Скопируйте настройки и вставьте их в разделе «Анимации».';
      text.value = JSON.stringify(result.values);
      text.hidden = false;
      text.onclick = () => text.select();
    } else {
      status.textContent = 'Сохранено в Mango ID. Исходная вкладка не ответила.';
    }
  }, 4000);
  channel.onmessage = ({origin, data}) => {
    if (origin !== location.origin || data?.type !== 'mango-effects-received' || data.challenge !== result.challenge) return;
    clearTimeout(fallback);
    channel.close();
    status.textContent = 'Готово. Настройки переданы в исходную вкладку SocialNet. Это окно можно закрыть.';
    link.hidden = false;
    window.close();
  };
  channel.postMessage(result);
})();
