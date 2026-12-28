if (location.pathname === '/' && location.search === '?cloudbox=return') {
  returnCloudBoxLink();
} else {
  bootSocialNet();
}

function bootSocialNet() {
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
}

// SocialNet isolates cross-origin windows (COOP). Only the tab that opened
// this picker knows the random, one-use channel name. Never put the share
// token in a query, a log, localStorage or a request to our backend.
function returnCloudBoxLink() {
  const match = /^#([a-f0-9]{32})\/([A-Za-z0-9_-]{16,128})$/.exec(location.hash);
  history.replaceState(null, '', '/');
  const main = document.querySelector('.app-boot');
  const title = document.createElement('strong');
  const info = document.createElement('span');
  document.title = title.textContent = 'CloudBox · SocialNet';
  main.replaceChildren(title, info);
  if (!match) {
    info.textContent = 'Неверная ссылка. Снова откройте CloudBox из чата.';
    return;
  }
  const [, nonce, token] = match;
  const url = 'https://cloud.mangoecosystem.ru/s/' + token;
  let channel, timer;
  function stop() {
    clearTimeout(timer);
    channel?.close();
    window.removeEventListener('pagehide', stop);
  }
  function manual() {
    stop();
    info.textContent = 'Проверьте черновик. Если ссылки нет, скопируйте её и вставьте в нужный чат.';
    const input = document.createElement('input');
    input.readOnly = true;
    input.setAttribute('aria-label', 'Ссылка CloudBox');
    input.value = url;
    input.addEventListener('focus', () => input.select());
    const copy = document.createElement('button');
    copy.className = 'primary';
    copy.textContent = 'Скопировать ссылку';
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(url);
        info.textContent = 'Ссылка скопирована. Вернитесь в чат.';
      } catch {
        input.focus();
        input.select();
        info.textContent = 'Скопируйте выделенную ссылку вручную.';
      }
    });
    main.append(input, copy);
  }
  info.textContent = 'Добавляем ссылку в черновик…';
  try {
    channel = new BroadcastChannel('mango.cloudbox.' + nonce);
    channel.onmessage = event => {
      if (event.origin !== location.origin || event.data?.type !== 'mango.cloudbox.accept.v1' ||
          event.data.nonce !== nonce) return;
      stop();
      info.textContent = 'Ссылка в черновике. Вернитесь в чат, чтобы отправить сообщение.';
      window.close();
    };
    window.addEventListener('pagehide', stop);
    timer = setTimeout(manual, 3500);
    channel.postMessage({type: 'mango.cloudbox.share.v1', nonce, url});
  } catch { manual(); }
}
