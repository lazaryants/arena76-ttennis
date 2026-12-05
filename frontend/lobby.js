(() => {
  const action = document.querySelector('#roomAction');
  const pair = document.querySelector('#createPair');
  const teams = document.querySelector('#teams');
  const help = document.querySelector('#seatHelp');
  const slots = document.querySelectorAll('[data-seat]');
  const number = [1,3,2,4];
  let lastRoster='';
  for (const button of slots) button.onclick=()=>send({type:'seat',seat:Number(button.dataset.seat)});
  function roster({match:m,seat}) {
    const canMove=m.phase==='ready' && !m.score.some(Boolean);
    const key=[seat,...m.bots,...m.ready,canMove,m.phase].join(',');
    if (key===lastRoster) return;
    lastRoster=key;
    teams.hidden=false;
    for (const button of slots) {
      const i=Number(button.dataset.seat);
      const mine=i===seat;
      button.dataset.mine=String(mine);
      button.disabled=!canMove || !m.bots[i] || mine;
      const name=mine ? (m.bots[i]?'Вы · далее':'Вы') : m.bots[i]?'Робот':'Игрок';
      button.textContent='№'+number[i]+' · '+name+(!m.bots[i] && m.ready[i] && m.phase!=='live'?' ✓':'');
    }
    help.textContent=m.bots[seat]?'Вы вступите в игру со следующего розыгрыша.':
      canMove?'Нажмите на место робота, чтобы пересесть. Затем каждый игрок нажимает кнопку под столом.':
      'Роботы готовы автоматически. Если игрок выйдет, робот продолжит за него.';
  }
  const state = document.querySelector('#roomState');
  const latency = document.querySelector('#latency');
  const link = document.querySelector('#inviteLink');
  const id = new URLSearchParams(location.hash.slice(1)).get('room');
  const url = new URL('./ws', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(url);
  let sent, timer;
  const leave = document.querySelector('#leaveRoom');
  leave.onclick = () => location.replace(location.pathname + '?local=' + Date.now());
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
    else pair.disabled=action.disabled=false;
  };
  pair.onclick = () => {
    pair.disabled=action.disabled=true;
    socket.send('doubles');
  };
  action.onclick = () => {
    if (link.hidden) {
      pair.disabled=action.disabled=true;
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
      if (data.match.doubles) roster(data);
      window.tableMatch.applyState(data,send);
      return;
    }
    if (data.pong) {
      latency.textContent = Math.round(performance.now() - sent) + ' мс';
      return;
    }
    if (data.error) {
      state.textContent = data.error === 'full' ? 'Комната занята' : 'Комната закрыта';
      pair.disabled=action.disabled=false;
      return;
    }
    pair.hidden=true;
    leave.hidden = false;
    if (!data.doubles && data.players === 1) window.tableMatch.end();
    link.value = location.origin + location.pathname + '#room=' + data.id;
    link.hidden = false;
    action.disabled = false;
    action.textContent = 'Копировать ссылку';
    state.textContent = data.doubles ? '2×2 · Вы №'+number[data.seat]+' · Людей: '+data.players+' · Роботов: '+(4-data.players) : data.players === 2 ? 'Соперник подключён · матч до 11' : 'Ждём второго игрока';
  };
  socket.onclose = () => {
    clearInterval(timer);
    window.tableMatch.end();
    teams.hidden=true;
    pair.disabled=true;
    latency.textContent = 'Нет связи';
    state.textContent = 'Обновите страницу для повторного подключения';
    action.disabled = true;
    link.hidden = true;
  };
})();
