(() => {
  const action = document.querySelector('#roomAction');
  const state = document.querySelector('#roomState');
  const latency = document.querySelector('#latency');
  const link = document.querySelector('#inviteLink');
  const id = new URLSearchParams(location.hash.slice(1)).get('room');
  const url = new URL('./ws', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(url);
  let sent, timer;
  const leave = document.querySelector('#leaveRoom');
  leave.onclick = () => location.replace(location.pathname + '?local=1');
  function send(message) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }
  function ping() {
    sent = performance.now();
    socket.send('ping');
  }
  socket.onopen = () => {
    ping();
    timer = setInterval(ping, 5000);
    if (id && /^[a-f0-9]{24}$/.test(id)) socket.send(id);
    else action.disabled = false;
  };
  action.onclick = () => {
    if (link.hidden) {
      action.disabled = true;
      socket.send('create');
    } else {
      link.select();
      navigator.clipboard.writeText(link.value).then(() => action.textContent = 'Ссылка скопирована',
        () => action.textContent = 'Скопируйте ссылку вручную');
    }
  };
  socket.onmessage = event => {
    const data = JSON.parse(event.data);
    if (data.match) {
      window.tableMatch.applyState(data,send);
      return;
    }
    if (data.pong) {
      latency.textContent = Math.round(performance.now() - sent) + ' мс';
      return;
    }
    if (data.error) {
      state.textContent = data.error === 'full' ? 'Комната занята' : 'Комната закрыта';
      action.disabled = false;
      return;
    }
    leave.hidden = false;
    if (data.players === 1) window.tableMatch.end();
    link.value = location.origin + location.pathname + '#room=' + data.id;
    link.hidden = false;
    action.disabled = false;
    action.textContent = 'Копировать ссылку';
    state.textContent = data.players === 2 ? 'Соперник подключён · матч до 11' : 'Ждём второго игрока';
  };
  socket.onclose = () => {
    clearInterval(timer);
    window.tableMatch.end();
    latency.textContent = 'Нет связи';
    state.textContent = 'Обновите страницу для повторного подключения';
    action.disabled = true;
    link.hidden = true;
  };
})();
