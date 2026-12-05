import {recordTravel,readSwing,swingShot} from './shared/swing.mjs';
import {bindPad} from './touchpad.mjs';
import {rotatePartner,resetRotation,faceTilt,serveTilt,recoverTilt} from './shared/court.mjs';
import {tossTime,tossHeight,servePlan,reach,brushSide,manualAim} from './shared/serve.mjs';
(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const canvas = byId('table');
  const arena = byId('arena');
  const fullscreen = byId('fullscreen');
  const ctx = canvas.getContext('2d');
  const start = byId('start');
  const pause = byId('pause');
  const status = byId('status');
  const shotLabels = [byId('player-shot'), byId('bot-shot')];
  const queuedSpin = byId('queued-spin');
  const nextSpin = [...document.querySelectorAll('[data-next]')];
  const padHint = byId('pad-hint');
  const travel=[];
  const swingMode=byId('swing-mode');
  try { if (localStorage.getItem('arena76.dev.swing')==='off') swingMode.value='off'; } catch {}
  swingMode.addEventListener('change',()=>{
    travel.length=0;
    try { localStorage.setItem('arena76.dev.swing',swingMode.value); } catch {}
  });
  function currentSwing() {
    return travel.length && phase==='live' && swingMode.value==='on' ? readSwing(travel,performance.now(),serving()) : null;
  }
  const view = byId('paddle-view');
  const viewKey = 'arena76.dev.paddleView';
  try {
    const saved=localStorage.getItem(viewKey);
    if (saved==='classic' || saved==='level' || saved==='manual') view.value=saved;
  } catch {}
  byId('shift-help').hidden=view.value!=='manual';
  let bars = view.value !== 'classic';
  byId('bar-help').hidden = !bars;
  view.addEventListener('change', () => {
    releaseAim();
    byId('shift-help').hidden=view.value!=='manual';
    bars = view.value !== 'classic';
    byId('bar-help').hidden = !bars;
    try { localStorage.setItem(viewKey, view.value); } catch {}
    updateContacts();
    requestFrame();
  });
  const difficulty = byId('difficulty');
  const format = byId('format');
  const turn = byId('doubles-turn');
  const spinButtons = [...document.querySelectorAll('[data-spin]')];

  const HALF_WIDTH = 1.525 / 2;
  const HALF_LENGTH = 2.74 / 2;
  const NET = .1525;
  const BALL_RADIUS = .02;
  const STEP = 1 / 240;
  const PADDLE_X = reach;
  const PADDLE_Y = .135;
  const PADDLE_HEIGHT = .16;
  const BLADE_TILT = Math.PI / 4;
  const CAMERA_ELEVATION = 65 * Math.PI / 180;
  const SERVE_LINE = HALF_LENGTH + .06;
  const SERVE_SIDE_LIMIT = HALF_WIDTH - .06;
  const BOT_TOSS_TIME = .46;
  const SERVE_TOSS_START = .13;

  const BOUNCE_MARK_TIME = 2 / 3;
  const STROKE_POSE_TIME = .28;
  const POWER_PACE = .61;
  const POWER_GRAVITY_SCALE = 1.32;
  const POWER_EDGE_SPREAD = .36;
  const PLAYER_REACH = HALF_LENGTH + .88;
  // The far side has a shorter playable area in the perspective view.
  const FAR_BOT_REACH = 1.76;
  const LOWER_MOUSE_MARGIN = 48;
  const VIEW_CENTER_Y = 268;
  const GESTURE_WINDOW = .145;
  const FACE_SWITCH_X = .115;
  const RUBBER_STORAGE_KEY = 'pickle76.ttennis.rubbers';
  const rubberTypes = {
    smooth: { grip: 1, response: 1, pace: 1 },
    short: { grip: .53, response: .33, pace: .94 }
  };
  const modeHelp = {
    auto: 'Дождитесь отскока. Для топспина подведите ракетку к мячу движением к сетке, для подрезки — движением к себе. Влево и вправо дают боковое вращение. Диагональное движение сочетает два вращения. Если остановить ракетку заранее, игра не учтёт жест.',
    flat: 'Подставьте ракетку после отскока. Удар краем направляет мяч в сторону.',
    side: 'В момент удара проведите ракеткой влево или вправо. Мяч полетит по дуге, а после отскока сильнее уйдёт в сторону.',
    top: 'Топспин придаёт мячу верхнее вращение. Мяч быстрее опускается на стол и после отскока уходит глубже.',
    back: 'Подрезка придаёт мячу нижнее вращение. После отскока мяч заметно замедляется.'
  };
  const botSettings = {
    easy: { speed: 2, delay: .16, aimError: .17, miss: .13, side: .12 },
    normal: { speed: 3, delay: .10, aimError: .115, miss: .08, side: .28 },
    hard: { speed: 4.2, delay: .055, aimError: .07, miss: .04, side: .43 }
  };
  const ballColors = Object.fromEntries(['flat', 'back', 'left', 'right', 'top'].map(shot =>
    [shot, getComputedStyle(document.documentElement).getPropertyValue('--spin-' + shot).trim()]));
  const names = { flat: 'Прямой удар', side: 'Боковое вращение', top: 'Топспин', back: 'Подрезка' };
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const randomOffset = span => (Math.random() * 2 - 1) * span;
  const sideOf = y => y >= 0 ? 0 : 1;
  const teamOf = id => id % 2;
  const partnerOf = id => (id + 2) % 4;
  const signOf = id => teamOf(id) === 0 ? 1 : -1;
  // Internal IDs alternate between teams. Visible numbers group the teammates.
  const seatNumbers = [1, 3, 2, 4];
  let numbers = seatNumbers;
  const makePaddle = (y, x = 0) => {
    const face = x * Math.sign(y) < 0 ? -1 : 1;
    return { x, y, vx: 0, vy: 0, faceTarget: face, faceTurn: face, stroke: null };
  };
  const paddles = [makePaddle(1.35), makePaddle(-1.35), makePaddle(1.35), makePaddle(-1.35)];
  const player = paddles[0];
  const keys = new Set();
  const rubberControls = [...document.querySelectorAll('[data-rubber]')];
  let rubberChoices = {};
  try {
    rubberChoices = JSON.parse(localStorage.getItem(RUBBER_STORAGE_KEY)) ?? {};
  } catch {
    // The game can use the current selections with storage disabled.
  }
  for (const control of rubberControls) {
    control.value = rubberChoices[control.dataset.rubber] === 'short' ? 'short' : 'smooth';
    control.addEventListener('change', () => {
      rubberChoices = Object.fromEntries(rubberControls.map(select => [select.dataset.rubber, select.value]));
      try {
        localStorage.setItem(RUBBER_STORAGE_KEY, JSON.stringify(rubberChoices));
      } catch {
        // Keep the choices for this page session.
      }
      requestFrame();
    });
  }

  function rubberName(id, red) {
    const face = red ? 'red' : 'black';
    return rubberChoices[seatNumbers[id] + ':' + face] === 'short' ? 'short' : 'smooth';
  }

  function workingFaceIsRed(paddle) {
    return paddle.faceTurn >= 0;
  }

  function paddleAngle(paddle, id) {
    const pose = teamOf(id) === 0 ? -.10 + paddle.faceTurn * 1.07
      : Math.PI + paddle.faceTurn * 1.55;
    return pose + clamp(paddle.vx * .032, -.16, .16);
  }

  function turnFaces(dt) {
    let turning = false;
    for (let id = 0; id < (doubles ? paddles.length : 2); id++) {
      const paddle = paddles[id];
      const handX = paddle.x * signOf(id);
      if (Math.abs(handX) >= FACE_SWITCH_X) paddle.faceTarget = Math.sign(handX);
      const remaining = paddle.faceTarget - paddle.faceTurn;
      const maxTurn = dt * 13;
      if (Math.abs(remaining) <= maxTurn) {
        paddle.faceTurn = paddle.faceTarget;
      } else {
        paddle.faceTurn += Math.sign(remaining) * maxTurn;
        turning = true;
      }
    }
    return turning;
  }

  const soundButton = byId('sound');
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  const soundPreference = 'pickle76.ttennis.sound';
  const impactTones = {
    table: [{ hz: 1540, end: 1440, length: .034, volume: .43 }, { hz: 3270, end: 2770, length: .014, volume: .23 }, { hz: 710, end: 665, length: .022, volume: .18 }],
    racket: [{ hz: 980, end: 675, length: .037, volume: .42 }, { hz: 2390, end: 1490, length: .017, volume: .25 }]
  };
  let soundEnabled = true;
  let audio;
  let audioOutput;
  try {
    soundEnabled = localStorage.getItem(soundPreference) !== 'off';
  } catch {
    // Sound can still be controlled for this page session.
  }

  function updateSoundButton() {
    soundButton.setAttribute('aria-pressed', String(soundEnabled && Boolean(AudioContext)));
    soundButton.disabled = !AudioContext;
  }

  function unlockSound() {
    if (!soundEnabled || !AudioContext) return;
    try {
      if (!audio) {
        audio = new AudioContext();
        audioOutput = audio.createGain();
        audioOutput.gain.value = .23;
        audioOutput.connect(audio.destination);
      }
      if (audio.state !== 'running') return audio.resume().catch(() => {});
    } catch {
      // Playback may be unavailable in the current browser context.
    }
  }

  function impactSound(kind, speed) {
    if (!soundEnabled || audio?.state !== 'running') return;
    const time = audio.currentTime;
    const strength = clamp(.40 + (Math.abs(speed) || 0) * .17, .40, 1);
    for (const tone of impactTones[kind]) {
      const oscillator = audio.createOscillator();
      const envelope = audio.createGain();
      oscillator.frequency.setValueAtTime(tone.hz, time);
      oscillator.frequency.exponentialRampToValueAtTime(tone.end, time + tone.length * .8);
      envelope.gain.setValueAtTime(.0001, time);
      envelope.gain.linearRampToValueAtTime(tone.volume * strength, time + .0014);
      envelope.gain.exponentialRampToValueAtTime(.0001, time + tone.length);
      oscillator.connect(envelope);
      envelope.connect(audioOutput);
      oscillator.start(time);
      oscillator.stop(time + tone.length + .004);
    }
  }

  updateSoundButton();
  soundButton.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    updateSoundButton();
    if (audioOutput) audioOutput.gain.setValueAtTime(soundEnabled ? .23 : 0, audio.currentTime);
    if (soundEnabled) unlockSound();
    try {
      localStorage.setItem(soundPreference, soundEnabled ? 'on' : 'off');
    } catch {
      // The switch still works without storage.
    }
  });

  let score = [0, 0];
  let server = 0;
  let firstReceiver = 1;
  let doubles = false;
  let switchedEnds = false;
  let mode = 'auto';
  let phase = 'ready';
  let ball;
  let marks = [];
  let trail = [];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let frameRequest = null;
  let frameTime = null;
  let accumulator = 0;
  let botDelay = 0;
  let botOffset = 0;
  let botMiss = false;
  let armedShot = null;
  let powerArmed = false;
  let mouseX=null, aimOrigin=null, offsetX=0;
  function releaseAim() {
    if (aimOrigin!==null) {
      aimOrigin=null;
      player.manual=null;
      lastPointer=null;
      sendPaddle();
      requestFrame();
    }
  }
  function clearMouse() {
    travel.length=0;
    releaseAim();
    mouseX=null;
    offsetX=0;
    lastPointer=null;
  }
  let clock = 0;
  let touch = null;
  let lastPointer = null;
  let lastMotion = -Infinity;
  let gesture = { vx: 0, vy: 0 };

  function say(message) {
    status.textContent = message;
  }

  function nextHitter(hitter) {
    if (!doubles) return 1 - hitter;
    if (hitter === server) return firstReceiver;
    if (hitter === firstReceiver) return partnerOf(server);
    if (hitter === partnerOf(server)) return partnerOf(firstReceiver);
    return server;
  }

  function showTurn() {
    if (!doubles) return;
    if (phase === 'finished') {
      turn.textContent = 'Партия завершена';
    } else if (!ball || ball.toss) {
      turn.textContent = 'Подаёт №' + numbers[server] + ' · Принимает №' + numbers[firstReceiver];
    } else {
      const next = nextHitter(ball.hitter);
      turn.textContent = next === 0 ? 'Ваш удар · №'+numbers[0] : 'Ход ракетки №' + numbers[next];
    }
  }

  function describeSpin({ side, vertical }) {
    const lateral = Math.abs(side) >= .12;
    const depth = Math.abs(vertical) >= .12;
    const lateralColor = side < 0 ? 'left' : 'right';
    const depthColor = vertical < 0 ? 'back' : 'top';
    const lateralName = side < 0 ? 'Боковое ←' : 'Боковое →';
    const depthName = names[depthColor];
    if (lateral && depth) {
      return Math.abs(side) > Math.abs(vertical)
        ? { color: lateralColor, text: lateralName + ' + ' + depthName.toLowerCase() }
        : { color: depthColor, text: depthName + (side < 0 ? ' + влево' : ' + вправо') };
    }
    if (lateral) return { color: lateralColor, text: lateralName };
    if (depth) return { color: depthColor, text: depthName };
    return { color: 'flat', text: names.flat };
  }

  const contacts = [null, null];
  function updateContacts() {
    contacts.forEach((edge, team) => {
      const label = shotLabels[team].querySelector('span');
      if (!bars || !Number.isFinite(edge)) {
        delete label.dataset.contact;
        return;
      }
      const distance = Math.round(Math.abs(edge) * 100);
      label.dataset.contact = distance ? (edge < 0 ? '← ' : '→ ') + distance + '%' : '0%';
    });
  }

  function showShot(who, description, edge = null, boosted=false) {
    contacts[teamOf(who)] = edge;
    updateContacts();
    const team = teamOf(who);
    const label = shotLabels[team];
    label.dataset.spin = description?.color ?? '';
    label.querySelector('strong').textContent = (boosted ? '⚡ ' : '') + (description?.text ?? '—');
    byId(team === 0 ? 'player-shot-name' : 'bot-shot-name').textContent =
      doubles && description ? 'Удар №' + numbers[who]
        : team === 0 ? (doubles ? 'Удар вашей пары' : 'Ваш удар')
          : (doubles ? 'Удар соперников' : 'Удар компьютера');
  }

  function showQueuedShot() {
    for (const button of nextSpin) button.setAttribute('aria-pressed',String(armedShot===button.dataset.next));
    queuedSpin.hidden = !powerArmed && !armedShot;
    queuedSpin.textContent = powerArmed
      ? 'Сильный удар' + (armedShot ? ' · ' + names[armedShot] : '')
      : armedShot ? 'Следующий удар: ' + names[armedShot] : '';
  }

  function armShot(shot) {
    armedShot = shot;
    showQueuedShot();
  }

  function clearQueuedShot() {
    travel.length=0;
    powerArmed = false;
    armShot(null);
  }

  function updateScore() {
    byId('player-score').textContent = score[0];
    byId('bot-score').textContent = score[1];
    byId('player-serve').hidden = teamOf(server) !== 0 || phase === 'finished';
    byId('bot-serve').hidden = teamOf(server) !== 1 || phase === 'finished';
  }

  function updateButtons() {
    start.disabled = phase === 'live' || phase === 'paused';
    start.textContent = phase === 'finished' ? 'Новая партия' : server === 0 ? 'Подать мяч'
      : !doubles || firstReceiver === 0 ? 'Принять подачу'
        : server === 2 ? 'Подача партнёра' : 'Начать розыгрыш';
    pause.disabled = phase !== 'live' && phase !== 'paused';
    pause.textContent = phase === 'paused' ? 'Продолжить' : 'Пауза';
    format.disabled = phase === 'live' || phase === 'paused';
    showTurn();
  }

  function positionPaddles() {
    paddles.forEach((paddle, id) => {
      const sign = signOf(id);
      const role = id === server || id === firstReceiver;
      Object.assign(paddle, makePaddle(sign * (role ? 1.35 : 1.62), doubles ? sign * (role ? .47 : -.56) : 0));
      if (!doubles) paddle.y = sign * 1.35;
    });
  }

  function reset() {
    clearMouse();
    clearQueuedShot();
    score = [0, 0];
    server = 0;
    firstReceiver = 1;
    switchedEnds = false;
    phase = 'ready';
    ball = null;
    marks = [];
    trail = [];
    showShot(0, null);
    showShot(1, null);
    positionPaddles();
    lastPointer = null;
    lastMotion = -Infinity;
    updateScore();
    updateButtons();
    say(matchMedia('(any-pointer:coarse)').matches ? 'Ваша подача. Коснитесь тачпада или нажмите «Подать мяч».' : 'Ваша подача. Щёлкните за торцом стола или нажмите «Подать мяч».');
    requestFrame();
  }

  function endPoint(winner, reason) {
    clearQueuedShot();
    ball = null;
    trail = [];
    if (winner === null) {
      phase = 'ready';
      if (doubles) positionPaddles();
      say(reason + ' Повторите подачу.');
    } else {
      score[winner]++;
      const gamesOver = score[winner] >= 11 && score[winner] - score[1 - winner] >= 2;
      if (gamesOver) {
        phase = 'finished';
        say(reason + (winner === 0 ? ' Вы выиграли партию!' : ' Соперники выиграли партию.'));
      } else {
        const points = score[0] + score[1];
        let changeEnds = false;
        if (doubles) {
          if (points >= 21 || points % 2 === 0) {
            const previousServer = server;
            server = firstReceiver;
            firstReceiver = partnerOf(previousServer);
          }
          if (!switchedEnds && score[winner] === 5) {
            switchedEnds = true;
            changeEnds = true;
            firstReceiver = partnerOf(firstReceiver);
          }
          positionPaddles();
        } else {
          server = (points >= 20 ? points - 20 : Math.floor(points / 2)) % 2;
          firstReceiver = 1 - server;
        }
        phase = 'ready';
        const point = winner === 0 ? ' Очко вам.' : ' Очко соперникам.';
        const service = doubles ? ' Подаёт №' + numbers[server] + '.'
          : server === 0 ? ' Ваша подача.' : ' Подача компьютера.';
        say(reason + point + (changeEnds ? ' Смена сторон и принимающего.' : '') + service);
      }
    }
    updateScore();
    updateButtons();
  }

  function planBot() {
    const settings = botSettings[difficulty.value];
    botDelay = settings.delay;
    botOffset = randomOffset(settings.aimError);
    botMiss = Math.random() < settings.miss;
  }

  // Solve the initial speeds for a landing point with constant acceleration in flight.
  function aim(b, x, y, duration, spin, { compensation = 1, gravity = 6.7 + spin.vertical * 1.8 } = {}) {
    b.z = Math.max(BALL_RADIUS, b.z);
    b.ax = spin.side * 1.8;
    b.gravity = gravity;
    b.vx = (x - b.x) / duration - b.ax * duration / 2 * compensation;
    b.vy = (y - b.y) / duration;
    b.vz = (BALL_RADIUS - b.z) / duration + b.gravity * duration / 2;
    b.spin = spin;
  }

  function serving() { return ball?.toss && ball.hitter===0; }
  function serveChoice() {
    const choice = armedShot ?? mode;
    return choice==='top' ? 1 : choice==='back' ? -1 : 0;
  }
  const brush = [];
  function serveSide() {
    if (armedShot==='flat' || (!armedShot && mode==='flat')) return 0;
    while (brush.length && clock-brush[0].time>.22) brush.shift();
    return brush.length ? brushSide(player.x-brush[0].x) : 0;
  }
  function serveSpin() {
    return serveChoice()*rubberTypes[rubberName(0,workingFaceIsRed(player))].grip;
  }
  function alignServe() {
    player.x=clamp(player.x,ball.x-reach,ball.x+reach);
    player.y=ball.y;
  }
  const serveHint='Прицельтесь краем. Для бокового вращения сдвиньте полоску перед ударом.';
  let network = null;
  function sendPaddle() {
    if (!network || network.waiting) return;
    network.send({type:'move',swing:currentSwing(),manual:player.manual,x:player.x,y:player.y,...(serving() ? {side:serveSide(),vertical:serveChoice()} : playerSpin()),power:powerArmed,
      short:rubberName(0,workingFaceIsRed(player))==='short'});
  }
  const equipment=[...document.querySelectorAll('.equipment-options fieldset')];
  function onlineEquipment(online) {
    equipment[0].querySelector('legend').textContent='№'+numbers[0]+' · Вы';
    for (const field of equipment.slice(1)) field.hidden=online;
  }
  window.tableMatch = {
    end() {
      if (!network) return;
      clearInterval(network.timer);
      network = null;
      numbers=seatNumbers;
      onlineEquipment(false);
      doubles=false;
      format.value='singles';
      turn.hidden=byId('doubles-help').hidden=true;
      byId('player-team').textContent='Вы';
      difficulty.disabled = byId('reset').disabled = false;
      byId('bot-team').textContent = 'Компьютер';
      reset();
      say('Соперник отключился. Доступна игра с компьютером.');
    },
    applyState({seat,match:m},send) {
      const team=seat%2, dir=team===0?1:-1;
      if (!network || network.seat!==seat || network.waiting!==m.bots[seat]) {
        if (network) clearInterval(network.timer);
        doubles=m.doubles;
        numbers=doubles ? seatNumbers.map((_,i)=>seatNumbers[i^seat]) : seatNumbers;
        format.value=doubles?'doubles':'singles';
        turn.hidden=!doubles;
        byId('doubles-help').hidden=true;
        byId('player-team').textContent=doubles?'Вы №'+numbers[0]+' · '+(team?'Б':'А'):'Вы';
        byId('bot-team').textContent=doubles?'Пара '+(team?'А':'Б'):'Соперник';
        reset();
        onlineEquipment(true);
        if (doubles) {
          const role=seat===m.server || seat===m.receiver;
          Object.assign(player,makePaddle(role?1.35:1.65,role ? .43:-.50));
        }
        network={seat,send,waiting:m.bots[seat],timer:setInterval(sendPaddle,25)};
        format.disabled=difficulty.disabled=byId('reset').disabled=pause.disabled=true;
        sendPaddle();
      }
      const relative = obj => ({...obj,x:obj.x*dir,y:obj.y*dir});
      for (let i=0;i<m.paddles.length;i++) {
        if (i===seat && !network.waiting) continue;
        const remote=m.paddles[i], local=paddles[i^seat];
        local.manual=remote.manual;
        local.x=dir*remote.x;
        local.y=dir*remote.y;
      }
      server=m.server^seat;
      firstReceiver=m.receiver^seat;
      score=[m.score[team],m.score[1-team]];
      if (doubles && phase==='live' && m.phase==='ready') {
        positionPaddles();
        lastPointer=null;
        lastMotion=-Infinity;
      }
      if (phase!==m.phase) {
        travel.length=0;
        if (m.phase!=='live' || phase!=='ready') clearQueuedShot();
        trail=[];
        if (m.phase==='live') {
          marks=[];
          showShot(0,null);
          showShot(1,null);
        }
      }
      phase=m.phase;
      ball=m.ball && relative(m.ball);
      if (ball) {
        ball.hitter^=seat;
        if (serving()) {
          if (!network.tossing) { player.x=ball.x; brush.length=0; }
          alignServe();
        }
        network.tossing=!!serving();
        ball.spin={...ball.spin,side:dir*ball.spin.side};
        ball.shot=describeSpin(ball.spin).color;
      }
      for (const e of m.events) {
        if (e.kind==='table') {
          marks.push({...relative(e),born:clock});
          if (e.valid) impactSound('table',3);
        } else {
          const who=e.i^seat;
          if (who===0) clearQueuedShot();
          const edge = Number.isFinite(e.edge) ? dir * e.edge : null;
          paddles[who].stroke={time:clock,edge,tilt:e.tilt,pitch:e.vertical,contact:relative(e),red:workingFaceIsRed(paddles[who])};
          showShot(who,describeSpin({side:e.side*dir,vertical:e.vertical}),edge,e.boosted);
          trail=[];
          impactSound('racket',ball?.powerful?6:3);
        }
      }
      updateScore();
      if (!doubles) byId('bot-shot-name').textContent='Удар соперника';
      if (doubles) {
        const next=ball ? nextHitter(ball.hitter) : firstReceiver;
        const participants=m.ready.flatMap((r,i)=>r?[]:['№'+seatNumbers[i]]);
        const active=phase==='finished'?'Партия завершена':
          !ball || ball.toss ? 'Подаёт №'+numbers[server]+' · Принимает №'+numbers[firstReceiver]:
          next===0?'Ваш удар':next===2?'Удар напарника №'+numbers[2]:'Удар соперника №'+numbers[next];
        const label='Вы №'+numbers[0]+' · '+active;
        if (turn.textContent!==label) turn.textContent=label;
        start.disabled=phase==='live'||m.ready[seat]||network.waiting;
        const button=network.waiting?'Ожидание':phase==='live'?'В игре':m.ready[seat]?'Вы готовы':
          phase==='finished'?'Реванш':server===0?'Подать мяч':firstReceiver===0?'Принять подачу':'Готов';
        if (start.textContent!==button) start.textContent=button;
        const text=network.waiting?'Вы вступите в игру со следующего розыгрыша.':
          phase==='live'?(serving()?serveHint:active):
          (phase==='finished'?(score[0]>score[1]?'Ваша пара выиграла!':'Соперники выиграли.') : m.reason)+
          ' Ждём готовности: '+participants.join(', ');
        if (status.textContent!==text) say(text);
        requestFrame();
        return;
      }
      start.disabled=phase==='live'||m.ready[seat];
      start.textContent=phase==='live'?'В игре':m.ready[seat]?'Ждём соперника':phase==='finished'?'Реванш':server===0?'Подать мяч':'Принять подачу';
      const message=phase==='finished'?(score[0]>score[1]?'Вы выиграли!':'Победил соперник.'):
        phase==='live'?(ball.toss?(serving()?serveHint:'Соперник подбрасывает мяч.'):ball.hitter===0?'Мяч у соперника.':ball.bounced?'Отбивайте!':'Дождитесь отскока.'):
        (m.reason+' '+(server===0?'Ваша подача.':'Подаёт соперник.')).trim();
      const prompt=phase==='live'?'':m.ready[seat]?' Ждём соперника.':m.ready[1-seat]?' Соперник готов.':'';
      if (status.textContent!==message+prompt) say(message+prompt);
      requestFrame();
    }
  };

  function serve(fromMouse = false) {
    if (network) {
      if (phase!=='live' && !start.disabled) {
        unlockSound();
        sendPaddle();
        network.send({type:'ready'});
        canvas.focus({preventScroll:true});
      }
      return;
    }
    if (phase === 'finished') {
      reset();
      return;
    }
    if (phase !== 'ready') return;
    const sign = signOf(server);
    brush.length=0;
    if (doubles) resetRotation(paddles[2]);
    travel.length=0;
    const mouseServe = fromMouse && server === 0;
    const servingPaddle = paddles[server];
    if (mouseServe) {
      const x = clamp(player.x, -SERVE_SIDE_LIMIT, SERVE_SIDE_LIMIT);
      movePlayer(x, Math.max(player.y, SERVE_LINE), 0);
    } else if (doubles && server !== 0) {
      servingPaddle.x = sign * .48;
      servingPaddle.y = sign * SERVE_LINE;
    }
    const x = mouseServe ? servingPaddle.x : clamp(servingPaddle.x, -.58, .58);
    const y = mouseServe ? player.y : sign * SERVE_LINE;
    if (!mouseServe) {
      servingPaddle.x = x;
      servingPaddle.y = y;
    }
    const target = doubles ? -sign * (.43 + randomOffset(.18))
      : server === 0 ? x * -.6 : randomOffset(difficulty.value === 'hard' ? .48 : .31);
    const firstX = doubles ? sign * .36 : (x + target) / 2;
    ball = { x, y, z: SERVE_TOSS_START, hitter: server, bounced: false,
      serveStage: 1, serveTarget: target, netTouched: false, crossed: false,
      toss: { elapsed: 0, firstX }, spin: { side: 0, vertical: 0 } };
    phase = 'live';
    if (fromMouse || doubles) lastPointer = null;
    if (fromMouse) lastMotion = -Infinity;
    unlockSound();
    marks = [];
    trail = [];
    showShot(0, null);
    showShot(1, null);
    planBot();
    say(serving() ? serveHint : 'Подброс мяча.');
    updateButtons();
    canvas.focus({ preventScroll: true });
    requestFrame();
  }

  function updateServeToss(b, dt) {
    const toss = b.toss;
    const duration=b.hitter===0 ? tossTime : BOT_TOSS_TIME;
    toss.elapsed=Math.min(duration,toss.elapsed+dt+1e-12);
    b.z=tossHeight(toss.elapsed,duration);
    if (toss.elapsed<duration) return;
    b.toss=null;
    if (b.hitter===0) {
      const vertical=serveSpin();
      const plan=servePlan(b.x,player.x,vertical,doubles,player.manual);
      b.serveTarget=plan.target;
      b.depth=plan.depth;
      b.duration=plan.duration;
      toss.firstX=plan.firstX;
      const swing=swingShot(serveSide(),0,false,currentSwing(),true);
      const side=swing.side*rubberTypes[rubberName(0,workingFaceIsRed(player))].grip;
      b.spin={side,vertical};
      b.shot=describeSpin(b.spin).color;
      player.stroke={time:clock,pitch:vertical,edge:plan.edge,x:player.x,y:b.y};
      showShot(0,describeSpin(b.spin),plan.edge,swing.boosted);
      clearQueuedShot();
      lastMotion=-Infinity;
      lastPointer=null;
    } else {
      paddles[b.hitter].stroke={pitch:0,time:clock,x:b.x,y:b.y};
    }
    const dir=signOf(b.hitter);
    paddles[b.hitter].stroke.tilt=paddles[b.hitter].manual!=null ? paddles[b.hitter].manual*Math.PI/15 : serveTilt(dir*b.x,b.y,dir*b.serveTarget,b.depth ?? 1);
    showTurn();
    aim(b,toss.firstX,signOf(b.hitter)*.66,.32,b.spin,{gravity:6.7});
    impactSound('racket', 2.5);
    say(doubles ? 'Подача по диагонали. Дождитесь отскока на стороне принимающего.'
      : server === 0 ? 'Ваша подача.' : 'Подача компьютера. Дождитесь отскока на своей половине.');
  }

  function gestureSpin() {
    const { vx, vy } = clock - lastMotion <= GESTURE_WINDOW ? gesture : { vx: 0, vy: 0 };
    const scale = Math.max(3.2, Math.abs(vx), Math.abs(vy));
    return {
      side: Math.abs(vx) >= .65 ? vx / scale : 0,
      vertical: Math.abs(vy) >= .48 ? -vy / scale : 0
    };
  }

  function playerSpin() {
    if (armedShot==='flat') return {side:0,vertical:0};
    const motion = gestureSpin();
    const verticalChoice = armedShot ?? mode;
    return {
      side: armedShot || mode === 'auto' || mode === 'side' ? motion.side : 0,
      vertical: verticalChoice === 'top' ? 1 : verticalChoice === 'back' ? -1
        : mode === 'auto' ? motion.vertical : 0
    };
  }

  function robotSpin(settings) {
    const choice = Math.random();
    if (choice < settings.side) {
      const side = (Math.random() < .5 ? -1 : 1) * (.55 + Math.random() * .30);
      const vertical = Math.random() < .28 ? randomOffset(.65) : 0;
      return { side, vertical };
    }
    return { side: 0, vertical: choice < settings.side + .19 ? 1 : choice < settings.side + .35 ? -1 : 0 };
  }

  function strike(who, paddle, hitX = paddle.x) {
    const contact = clamp((ball.x - hitX) / PADDLE_X, -1, 1);
    const powerful = who === 0 && powerArmed;
    const workingRed = workingFaceIsRed(paddle);
    const rubber = rubberTypes[rubberName(who, workingRed)];
    const raw = who === 0 ? playerSpin() : robotSpin(botSettings[difficulty.value]);
    const spin = swingShot(raw.side,raw.vertical,powerful,who===0 ? currentSwing() : null);
    const side = spin.side * rubber.grip;
    const vertical = spin.vertical * rubber.grip;
    const incoming = ball.spin ?? { side: 0, vertical: 0 };
    const receiver = paddles[nextHitter(who)];
    const targetX = who === 0 ? (player.manual ?? contact) * .76 : clamp(-receiver.x * .50 + randomOffset(.39), -.69, .69);
    const edgeSpread = powerful ? POWER_EDGE_SPREAD * contact ** 3 : 0;
    const x = targetX + edgeSpread + incoming.side * .18 * rubber.response;
    const sign = signOf(who);
    const baseDepth = who === 0 ? .98 - Math.abs(contact) * .17 : .86 + randomOffset(.24);
    const depth = clamp(baseDepth + (powerful ? .15 : 0)
      + vertical * .20 - incoming.vertical * .14 * rubber.response, .42, 1.31);
    const normalTime = (clamp(.64 + Math.abs(ball.y) * .12, .68, .94) - vertical * .09) / rubber.pace;
    const time = powerful ? normalTime * POWER_PACE : normalTime / spin.pace;
    const netFraction = Math.abs(ball.y) / (Math.abs(ball.y) + depth);
    const netHeight = ball.z * (1 - netFraction) + BALL_RADIUS * netFraction;
    const gravity = (6.7 + vertical * 1.8) * (powerful ? POWER_GRAVITY_SCALE : 1);
    const arc = gravity * netFraction * (1 - netFraction);
    const clearance = NET + BALL_RADIUS + (powerful ? .008 : .025) - netHeight;
    const safeTime = (vertical !== 0 || powerful || spin.pace>1) && arc > 1e-6 && clearance > 0
      ? Math.sqrt(2 * clearance / arc) : time;
    const approach = {vx:ball.vx,vy:ball.vy};
    const incomingSpeed = Math.hypot(ball.vx ?? 0, ball.vy ?? 0, ball.vz ?? 0);
    aim(ball, x, -sign * depth, Math.max(time, safeTime), { side, vertical },
      { compensation: who === 0 ? .66 : .88, gravity });
    impactSound('racket', powerful ? Math.hypot(ball.vx, ball.vy, ball.vz) : incomingSpeed);
    paddle.stroke = {
      pitch: spin.vertical, time: clock, red: workingRed, edge: contact,
      tilt:paddle.manual==null ? faceTilt(sign,approach,ball) : paddle.manual*Math.PI/15,
      contact: { x: hitX, y: ball.y, z: ball.z }
    };
    ball.powerful = powerful;
    const description = describeSpin(ball.spin);
    ball.shot = description.color;
    ball.hitter = who;
    ball.bounced = false;
    ball.serveStage = 0;
    ball.netTouched = false;
    ball.crossed = false;
    showShot(who, description, contact, spin.boosted);
    showTurn();
    trail = [];
    if (who === 0) clearQueuedShot();
    if (nextHitter(who) !== 0) planBot();
  }

  function bounce(b) {
    const onTable = Math.abs(b.x) <= HALF_WIDTH && Math.abs(b.y) <= HALF_LENGTH;
    if (onTable) impactSound('table', b.vz);
    const thisSide = sideOf(b.y);
    const hitterTeam = teamOf(b.hitter);
    const receiverTeam = 1 - hitterTeam;
    const legalServeHalf = !doubles || b.x * (thisSide === 0 ? 1 : -1) >= 0;
    marks.push({ x: b.x, y: b.y, born: clock, valid: onTable && (!b.serveStage || legalServeHalf) });
    if (b.serveStage === 1) {
      if (!onTable || thisSide !== hitterTeam || !legalServeHalf) return endPoint(receiverTeam, 'Ошибка на подаче.');
      b.serveStage = 2;
      aim(b, b.serveTarget, -signOf(b.hitter) * (b.depth ?? 1.01), b.duration ?? .89, b.spin, {gravity:6.7});
      return;
    }
    if (b.bounced) return endPoint(hitterTeam, onTable ? 'Два отскока.' : 'Мяч не вернули.');
    if (!onTable || thisSide !== receiverTeam || (b.serveStage === 2 && !legalServeHalf)) {
      const reason = b.serveStage ? 'Ошибка на подаче.' : onTable ? 'Мяч отскочил на своей половине.' : 'Аут.';
      return endPoint(receiverTeam, reason);
    }
    if (b.serveStage === 2 && b.netTouched) return endPoint(null, 'Подача задела сетку.');
    b.bounced = true;
    b.serveStage = 0;
    b.vz = Math.abs(b.vz) * (.72 - b.spin.vertical * .09);
    b.vx += b.spin.side * .66;
    b.vy *= 1 + b.spin.vertical * .34;
    showTurn();
    if (nextHitter(b.hitter) === 0) say('Отскок на вашей половине. Можно отбивать.');
    else if (doubles) say('Мяч в игре. Следите за номером ракетки над столом.');
  }

  function moveRobots(dt, receiver) {
    const settings = botSettings[difficulty.value];
    let receiveX = 0;
    let receiveY = 0;
    botDelay -= dt;
    const canTrack = receiver !== 0 && ball.serveStage !== 1 && botDelay <= 0;
    if (canTrack) {
      const t = ball.bounced ? 0 : clamp((ball.vz +
        Math.sqrt(Math.max(0, ball.vz ** 2 + 2 * ball.gravity * (ball.z - BALL_RADIUS)))) /
        ball.gravity, 0, .8);
      const ahead = t + .075;
      receiveX = ball.x + ball.vx * ahead + ball.ax * ahead ** 2 / 2 + botOffset;
      receiveY = ball.y + ball.vy * ahead + signOf(receiver) * .06;
      if (botMiss) receiveX += receiveX > 0 ? -.38 : .38;
    }
    for (let id = 1; id < (doubles ? paddles.length : 2); id++) {
      const robot = paddles[id];
      const sign = signOf(id);
      if (id === 2) {
        if (receiver !== id || (!ball.serveStage && !canTrack)) {
          rotatePartner(robot,player,1,ball.hitter === 0 || receiver === id,dt);
          continue;
        }
        resetRotation(robot);
      }
      const samePair = doubles && teamOf(id) === teamOf(receiver);
      const idleLane = samePair && id !== receiver ? (paddles[receiver].x >= 0 ? -.82 : .82)
        : sign * (id >= 2 ? -.52 : .52);
      const targetX = canTrack && id === receiver ? receiveX : doubles ? idleLane : 0;
      const targetY = canTrack && id === receiver ? sign * clamp(receiveY * sign, .18, sign > 0 ? PLAYER_REACH : FAR_BOT_REACH)
        : sign * (doubles && id !== receiver ? 1.62 : 1.35);
      const dx = targetX - robot.x;
      const dy = targetY - robot.y;
      const scale = Math.min(1, settings.speed * dt / Math.max(Math.hypot(dx, dy), .001));
      robot.x = clamp(robot.x + dx * scale, -1.08, 1.08);
      robot.y += dy * scale;
    }
  }

  function update(dt) {
    const arrowX = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
    const arrowY = Number(keys.has('ArrowDown')) - Number(keys.has('ArrowUp'));
    if (arrowX || arrowY) {
      movePlayer(player.x + arrowX * dt * 1.9, player.y + arrowY * dt * 2.3, arrowX * 1.9, arrowY * 2.3);
    }
    if (network || !ball) return;
    const b = ball;
    if (b.toss) {
      if (doubles && (server === 0 || firstReceiver === 0)) {
        rotatePartner(paddles[2],player,1,false,dt);
      }
      updateServeToss(b, dt);
      return;
    }
    const receiver = nextHitter(b.hitter);
    moveRobots(dt, receiver);
    const previousY = b.y;
    const previousX = b.x;
    const previousZ = b.z;
    b.x += b.vx * dt + b.ax * dt ** 2 / 2;
    b.y += b.vy * dt;
    b.z += b.vz * dt - b.gravity * dt ** 2 / 2;
    b.vx += b.ax * dt;
    b.vz -= b.gravity * dt;

    if (!b.crossed && sideOf(previousY) !== sideOf(b.y)) {
      b.crossed = true;
      const ratio = previousY / (previousY - b.y);
      const netX = previousX + (b.x - previousX) * ratio;
      const netZ = previousZ + (b.z - previousZ) * ratio;
      if (Math.abs(netX) <= HALF_WIDTH + NET && netZ - BALL_RADIUS <= NET) {
        if (netZ < NET - .014) return endPoint(1 - teamOf(b.hitter), 'Мяч попал в сетку.');
        b.netTouched = true;
        b.vy *= .80;
        b.vz *= .60;
        b.z = Math.max(b.z, NET + BALL_RADIUS * .45);
        say('Мяч задел ленту.');
      }
    }
    if (b.z <= BALL_RADIUS && b.vz < 0) {
      b.z = BALL_RADIUS;
      bounce(b);
      if (!ball) return;
    }
    if (b.bounced) {
      const paddle = paddles[receiver];
      const dx = (b.x - paddle.x) / PADDLE_X;
      const dy = (b.y - paddle.y) / PADDLE_Y;
      if (dx ** 2 + dy ** 2 <= 1 && b.z <= .44 && sideOf(b.y) === teamOf(receiver)) strike(receiver, paddle);
    }
    if (Math.abs(b.x) > 1.54 || b.y < -2.09 || b.y > PLAYER_REACH + .19) {
      endPoint(b.bounced ? teamOf(b.hitter) : 1 - teamOf(b.hitter), b.bounced ? 'Мяч не вернули.' : 'Аут.');
    }
  }

  function movePlayer(x, y, vx, vy = 0, sweep = false) {
    if (serving()) {
      const before=player.x;
      player.x=x;
      alignServe();
      if (before!==player.x) brush.push({time:clock,x:before});
      player.vx=player.vy=0;
      return;
    }
    const oldX = player.x;
    const oldY = player.y;
    player.x = clamp(x, -1.17, 1.17);
    player.y = clamp(y, .18, PLAYER_REACH);
    player.vx = vx;
    player.vy = vy;
    if (Math.abs(vx) >= .65 || Math.abs(vy) >= .40) {
      lastMotion = clock;
      gesture = { vx, vy };
    }

    if (network || !sweep || phase !== 'live' || !ball?.bounced || nextHitter(ball.hitter) !== 0 || ball.y < 0 || ball.z > .44) return;
    const dx = (player.x - oldX) / PADDLE_X;
    const dy = (player.y - oldY) / PADDLE_Y;
    const bx = (ball.x - oldX) / PADDLE_X;
    const by = (ball.y - oldY) / PADDLE_Y;
    const span = dx ** 2 + dy ** 2;
    if (!span) return;
    const contact = clamp((bx * dx + by * dy) / span, 0, 1);
    if ((bx - dx * contact) ** 2 + (by - dy * contact) ** 2 <= 1) {
      strike(0, player, oldX + (player.x - oldX) * contact);
    }
  }

  // Perspective keeps the table proportions in game coordinates and leaves room beyond its edges.
  function scaleAt(y) {
    return 222 + y * 24;
  }

  function project(x, y, z = 0) {
    return [320 + x * scaleAt(y), VIEW_CENTER_Y + 132 * y + 9 * y ** 2 - z * 143];
  }

  function unproject(x, screenY) {
    const y = (-132 + Math.sqrt(Math.max(0, 132 ** 2 + 36 * (screenY - VIEW_CENTER_Y)))) / 18;
    return { x: (x - 320) / scaleAt(y), y };
  }

  function shape(brush, points, fill, stroke, width = 1) {
    brush.beginPath();
    points.forEach(([x, y], i) => i === 0 ? brush.moveTo(x, y) : brush.lineTo(x, y));
    brush.closePath();
    if (fill) {
      brush.fillStyle = fill;
      brush.fill();
    }
    if (stroke) {
      brush.strokeStyle = stroke;
      brush.lineWidth = width;
      brush.stroke();
    }
  }

  function line(brush, a, b, color, width = 1) {
    brush.beginPath();
    brush.moveTo(...a);
    brush.lineTo(...b);
    brush.strokeStyle = color;
    brush.lineWidth = width;
    brush.stroke();
  }

  function ellipse(x, y, rx, ry, fill, stroke, width = 1) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }

  function drawTable(brush, serviceHalves) {
    const w = HALF_WIDTH;
    const l = HALF_LENGTH;
    const corners = [project(-w, -l), project(w, -l), project(w, l), project(-w, l)];
    const shade = brush.createLinearGradient(0, 100, 0, 566);
    shade.addColorStop(0, '#29475b');
    shade.addColorStop(1, '#173041');
    const tabletop = brush.createLinearGradient(0, 156, 0, 528);
    tabletop.addColorStop(0, '#296a80');
    tabletop.addColorStop(1, '#1b5367');
    brush.fillStyle = shade;
    brush.fillRect(0, 0, canvas.width, canvas.height);
    [corners[2], corners[3]].forEach(([x, y], i) => {
      line(brush, [x + (i ? 12 : -12), y + 5], [x + (i ? 12 : -12), y + 44], '#7795a0', 5);
    });
    shape(brush, [corners[2], corners[3], [corners[3][0], corners[3][1] + 8],
      [corners[2][0], corners[2][1] + 8]], '#0d2735');
    shape(brush, corners, tabletop, '#dbe9e9', 2);
    if (serviceHalves) {
      for (const sign of [-1, 1]) {
        shape(brush, [project(0, 0), project(sign * w, 0), project(sign * w, sign * l), project(0, sign * l)],
          '#bfe68755');
      }
    }
    line(brush, project(0, -l), project(0, l), '#bddadf99', 1);
  }

  function drawNet(brush) {
    const w = HALF_WIDTH + NET;
    shape(brush, [project(-w, 0, NET), project(w, 0, NET), project(w, 0), project(-w, 0)], '#0a2029bb');
    for (let x = -w; x < w; x += .044) line(brush, project(x, 0, NET), project(x, 0), '#bcdbe74d');
    for (let z = .025; z < NET; z += .03) line(brush, project(-w, 0, z), project(w, 0, z), '#bcdbe74d');
    line(brush, project(-w, 0, NET), project(w, 0, NET), '#ebf7fa', 3);
    [-w, w].forEach(x => line(brush, project(x, 0, NET + .013), project(x, 0), '#adccd7', 4));
  }

  const courtLayers = new Map();
  const netTop = Math.floor(project(0, 0, NET + .013)[1]) - 3;
  const netBottom = VIEW_CENTER_Y + 3;

  function courtLayer(kind) {
    if (courtLayers.has(kind)) return courtLayers.get(kind);
    const image = document.createElement('canvas');
    image.width = canvas.width;
    image.height = kind === 'net' ? netBottom - netTop : canvas.height;
    const brush = image.getContext('2d');
    if (kind === 'net') {
      brush.translate(0, -netTop);
      drawNet(brush);
    } else {
      drawTable(brush, kind === 'service');
    }
    courtLayers.set(kind, image);
    return image;
  }

  const paddleImages = new Map();

  function bladeOutline() {
    const path = new Path2D();
    path.moveTo(0, -31);
    path.bezierCurveTo(20, -32, 34, -17, 33, 2);
    path.bezierCurveTo(32, 15, 23, 24, 11, 27);
    path.quadraticCurveTo(6, 28, 5, 33);
    path.lineTo(-5, 33);
    path.quadraticCurveTo(-6, 28, -11, 27);
    path.bezierCurveTo(-24, 24, -32, 14, -33, 1);
    path.bezierCurveTo(-34, -17, -20, -32, 0, -31);
    path.closePath();
    return path;
  }

  function paddleImage(red, rubber) {
    const key = (red ? 'red:' : 'black:') + rubber;
    if (paddleImages.has(key)) return paddleImages.get(key);
    const image = document.createElement('canvas');
    image.width = 200;
    image.height = 210;
    const brush = image.getContext('2d');
    brush.translate(100, 72);
    brush.scale(2, 2);

    const blade = bladeOutline();
    brush.save();
    brush.translate(2.7, 3.4);
    brush.fillStyle = '#18131a';
    brush.fill(blade);
    brush.lineWidth = 2.8;
    brush.strokeStyle = '#d7aa77';
    brush.stroke(blade);
    brush.restore();

    const edge = brush.createLinearGradient(-30, -30, 30, 32);
    edge.addColorStop(0, '#f3d9ae');
    edge.addColorStop(.62, '#c49b71');
    edge.addColorStop(1, '#854c31');
    brush.fillStyle = edge;
    brush.fill(blade);

    const coating = brush.createRadialGradient(-15, -20, 2, 2, 0, 42);
    coating.addColorStop(0, red ? '#ed645e' : '#666572');
    coating.addColorStop(.57, red ? '#b9252f' : '#303039');
    coating.addColorStop(1, red ? '#761c26' : '#1f1f29');
    brush.save();
    brush.scale(.952, .951);
    brush.fillStyle = coating;
    brush.fill(blade);
    brush.clip(blade);
    for (let row = -31; row < 31; row++) {
      for (let col = -32; col < 34; col++) {
        const grain = Math.sin(row * 71.53 + col * 48.21);
        brush.fillStyle = grain > 0 ? '#ffffff12' : '#00000013';
        brush.fillRect(col + grain * .45, row, .54, .54);
      }
    }
    if (rubber === 'short') {
      for (let row = -29; row <= 29; row += 4) {
        for (let col = -31; col <= 31; col += 4) {
          const x = col + (row % 8 === 3 ? 2 : 0);
          brush.beginPath();
          brush.arc(x, row, 1.3, 0, Math.PI * 2);
          brush.fillStyle = '#100a126c';
          brush.fill();
          brush.beginPath();
          brush.arc(x - .42, row - .42, .65, 0, Math.PI * 2);
          brush.fillStyle = '#ffffff52';
          brush.fill();
        }
      }
    }
    brush.restore();

    const handle = new Path2D();
    handle.moveTo(-5.3, 24);
    handle.quadraticCurveTo(-5.1, 41, -9.1, 58);
    handle.quadraticCurveTo(-7.8, 63, 0, 63);
    handle.quadraticCurveTo(8.7, 63, 9.5, 58);
    handle.quadraticCurveTo(5.5, 43, 5.2, 24);
    handle.quadraticCurveTo(0, 21, -5.3, 24);
    handle.closePath();

    brush.save();
    brush.translate(1.7, 1.5);
    brush.fillStyle = '#3e281f';
    brush.fill(handle);
    brush.restore();

    const wood = brush.createLinearGradient(-9, 0, 10, 0);
    wood.addColorStop(0, '#75432f');
    wood.addColorStop(.28, '#d6a77a');
    wood.addColorStop(.55, '#c69060');
    wood.addColorStop(.81, '#80503a');
    wood.addColorStop(1, '#51331f');
    brush.fillStyle = wood;
    brush.fill(handle);
    brush.save();
    brush.clip(handle);
    for (let i = -8; i <= 8; i++) {
      brush.beginPath();
      brush.moveTo(i * .65, 24);
      brush.quadraticCurveTo(i * .65, 44, i * 1.1 + .6, 64);
      brush.lineWidth = i === -4 || i === 4 ? .8 : .3;
      brush.strokeStyle = i % 2 ? '#f5d19b54' : '#4a291c70';
      brush.stroke();
    }
    brush.restore();
    brush.fillStyle = '#592b28';
    brush.fillRect(-2.2, 46, 4.4, 8);
    brush.strokeStyle = '#e2bb8a';
    brush.lineWidth = .55;
    brush.strokeRect(-2.2, 46, 4.4, 8);

    paddleImages.set(key, image);
    return image;
  }

  function drawGrip(visibleRed, handleX, handleY) {
    // Draw the wrist in screen space so the edge-on blade never flattens the hand.
    const reach = Math.hypot(handleX, handleY);
    const side = handleX < 0 ? -1 : 1;
    ctx.save();
    ctx.translate(handleX * 44, handleY * 44);
    ctx.scale(side, 1);
    const skin = ctx.createLinearGradient(-11, -11, 13, 20);
    skin.addColorStop(0, '#ffcfaa');
    skin.addColorStop(.52, '#db9568');
    skin.addColorStop(1, '#a15d3e');
    ctx.beginPath();
    ctx.moveTo(-11, 9);
    ctx.bezierCurveTo(-16, 2, -14, -8, -9, -10);
    ctx.quadraticCurveTo(-6, -15, -1, -12);
    ctx.quadraticCurveTo(4, -14, 7, -10);
    ctx.quadraticCurveTo(14, -11, 15, -3);
    ctx.bezierCurveTo(17, 4, 12, 8, 24, 25);
    ctx.lineTo(7, 34);
    ctx.quadraticCurveTo(1, 20, -11, 9);
    ctx.closePath();
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.strokeStyle = '#784331';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#284554';
    ctx.beginPath();
    ctx.moveTo(4, 30);
    ctx.lineTo(22, 21);
    ctx.lineTo(27, 29);
    ctx.lineTo(9, 38);
    ctx.closePath();
    ctx.fill();

    // The thumb rests on red, the index finger extends along black.
    const tipX = -Math.abs(handleX) * (visibleRed ? 23 : 34);
    const tipY = -handleY * (visibleRed ? 23 : 34) + (visibleRed ? 3 : -4) * reach;
    ctx.beginPath();
    ctx.moveTo(-4, visibleRed ? 6 : -7);
    ctx.quadraticCurveTo(-13, visibleRed ? 2 : -8, tipX, tipY);
    ctx.lineCap = 'round';
    ctx.lineWidth = visibleRed ? 11 : 8;
    ctx.strokeStyle = '#8a5139';
    ctx.stroke();
    ctx.lineWidth -= 1.8;
    ctx.strokeStyle = '#edb086';
    ctx.stroke();
    ellipse(tipX + 1, tipY, visibleRed ? 3.1 : 2.4, visibleRed ? 2.5 : 1.65, '#f8cfb5');
    ctx.restore();
  }

  function strokePose(paddle) {
    return paddle.stroke ? clamp(1 - (clock - paddle.stroke.time) / STROKE_POSE_TIME, 0, 1) : 0;
  }

  function visiblePitch(id) {
    if (ball?.toss && id === ball.hitter) return 0;
    const paddle = paddles[id];
    const trackingGesture = ball && ball.serveStage !== 1 && nextHitter(ball.hitter) === 0;
    const readyPitch = id === 0 && (trackingGesture || armedShot || mode !== 'auto')
      ? playerSpin().vertical : 0;
    const pose = strokePose(paddle);
    if (!pose || !paddle.stroke.contact) return readyPitch;
    return readyPitch + (paddle.stroke.pitch - readyPitch) * Math.min(1, pose * 2);
  }

  function bladePlane(id, pitch) {
    // y increases toward the player, z upward. The normal points to the ball.
    const sign = signOf(id);
    const angle = -pitch * BLADE_TILT;
    const ny = -sign * Math.cos(angle);
    const nz = Math.sin(angle);
    const viewDot = ny * Math.cos(CAMERA_ELEVATION) + nz * Math.sin(CAMERA_ELEVATION);
    // A common viewing angle keeps the visible rubber stable across the court.
    return { ny, nz, workingVisible: viewDot > 0, projection: -sign * viewDot };
  }

  // The collision area stays fixed. Pivot on the contact mark and preserve
  // the visible horizontal reach so a player can still aim with either edge.
  function barPose(id) {
    const p=paddles[id], dir=signOf(id);
    if (view.value==='level') return null;
    if (p.manual!=null) {
      const edge=ball?.toss && ball.hitter===id ? clamp((ball.x-p.x)/reach,-1,1) : 0;
      return {edge,angle:p.manual*Math.PI/15};
    }
    if (!ball) return null;
    if (ball.toss && ball.hitter===id) {
      const plan=servePlan(dir*ball.x,dir*p.x,serving()?serveSpin():0,doubles);
      const target=!network && id!==0 ? dir*ball.serveTarget : plan.target;
      return {edge:dir*plan.edge,angle:serveTilt(dir*ball.x,ball.y,target,plan.depth)};
    }
    if (p.stroke && clock-p.stroke.time<.34) {
      return {edge:p.stroke.edge ?? 0,angle:(p.stroke.tilt || 0)*recoverTilt(clock-p.stroke.time)};
    }
    if (ball.toss || ball.serveStage===1 || dir*ball.y<0 || nextHitter(ball.hitter)!==id) return null;
    const gap=dir*(p.y-ball.y);
    if (gap<-.14 || gap>.66) return null;
    const vx=ball.vx*(network && network.seat%2 ? -1 : 1);
    const t=clamp(gap/Math.max(.1,Math.abs(ball.vy)),0,.16);
    const x=ball.x+vx*t;
    const offset=(x-p.x)/PADDLE_X;
    const edge=clamp(offset,-1,1);
    const weight=clamp((.66-gap)/.53,0,1)*clamp((1.6-Math.abs(offset))/.6,0,1);
    const outgoing={vx:edge*.76-x,vy:Math.abs(p.y)+.98-Math.abs(edge)*.17};
    return {edge,angle:weight*faceTilt(dir,{vx,vy:ball.vy},outgoing)};
  }

  function drawBar(id, active) {
    const p = paddles[id];
    const [x,y] = project(p.x,p.y,PADDLE_HEIGHT);
    const half = PADDLE_X * scaleAt(p.y);
    const h = teamOf(id) === 0 ? 14 : 11;
    const color = playerColor(id);
    ctx.save();
    ctx.translate(x,y);
    const pose=barPose(id);
    if (pose?.angle) {
      const pivot=half*pose.edge;
      ctx.translate(pivot,0);
      ctx.rotate(pose.angle);
      ctx.scale(1/Math.cos(pose.angle),1);
      ctx.translate(-pivot,0);
    }
    ctx.beginPath();
    ctx.roundRect(-half,-h/2,half*2,h,4);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#081826';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (active && doubles) {
      ctx.beginPath();
      ctx.roundRect(-half-2,-h/2-2,half*2+4,h+4,5);
      ctx.strokeStyle = '#fff';
      ctx.stroke();
    }
    ctx.fillStyle = '#0d2737';
    for (const offset of [-half/2,half/2]) ctx.fillRect(offset-1,-h/2+1,2,h-2);
    ctx.fillRect(-3,-h/2-2,6,h+4);
    ctx.fillStyle = '#fff';
    ctx.fillRect(-1.5,-h/2-1,3,h+2);
    if (Number.isFinite(p.stroke?.edge) && clock-p.stroke.time<.55) {
      ellipse(half*p.stroke.edge,0,5,5,'#ffdc48','#081826',2);
    }
    ctx.restore();
  }

  function drawPaddle(id, active) {
    if (bars) return drawBar(id,active);
    const paddle = paddles[id];
    const width = .22 + .78 * Math.abs(paddle.faceTurn);
    const toss = ball?.hitter === id ? ball.toss : null;
    const pose = strokePose(paddle);
    const pitch = visiblePitch(id);
    const backswing = toss ? .10 * Math.sin(Math.PI * toss.elapsed / (id===0 || network ? tossTime : BOT_TOSS_TIME)) : 0;
    const contact = paddle.stroke?.contact;
    const swingDepth = signOf(id) * (backswing - (contact ? 0 : .08 * pose));
    const strikeX = contact?.x ?? paddle.stroke?.x ?? paddle.x;
    const contactPlane = contact ? bladePlane(id, paddle.stroke.pitch) : null;
    const strikeY = contact ? contact.y - contactPlane.ny * BALL_RADIUS : paddle.stroke?.y ?? paddle.y;
    const paddleX = toss ? paddle.x : paddle.x + (strikeX - paddle.x) * pose;
    const paddleY = toss ? ball.y : paddle.y + (strikeY - paddle.y) * pose;
    const contactHeight = contact ? contact.z - contactPlane.nz * BALL_RADIUS : PADDLE_HEIGHT + .045;
    const paddleHeight = PADDLE_HEIGHT + (contactHeight - PADDLE_HEIGHT) * pose;
    const poseY = paddleY + swingDepth;
    const [x, y] = project(paddleX, poseY, paddleHeight);
    const size = scaleAt(poseY);
    const [shadowX, shadowY] = project(paddleX, poseY);
    ellipse(shadowX, shadowY, size * .14, 8, '#0617236b');

    ctx.save();
    ctx.translate(x, y);
    const plane = bladePlane(id, pitch);
    const workingRed = pose > .5 && paddle.stroke.red !== undefined ? paddle.stroke.red : workingFaceIsRed(paddle);
    const visibleRed = plane.workingVisible ? workingRed : !workingRed;
    const grip = paddleAngle(paddle, id) - signOf(id) * backswing;
    const projection = Math.sign(plane.projection || 1) * Math.max(.075, Math.abs(plane.projection));
    ctx.scale(size / 225, size / 225);
    ctx.save();
    ctx.scale(1, projection);
    ctx.rotate(grip);
    ctx.drawImage(paddleImage(visibleRed, rubberName(id, visibleRed)), -50 * width, -36, 100 * width, 105);
    ctx.restore();
    if (id === 0) drawGrip(visibleRed, -Math.sin(grip), projection * Math.cos(grip));
    ctx.restore();
  }

  function drawBall() {
    if (!ball) return;
    const color = ballColors[ball.shot] ?? ballColors.flat;
    const [sx, sy] = project(ball.x, ball.y);
    const [x, rawY] = project(ball.x, ball.y, ball.z);
    // Keep the far toss inside the short area behind the far baseline.
    const y = ball.toss && ball.y<0 ? sy-ball.z*Math.min(143,(sy-12)/1.12) : rawY;
    if (serving()) {
      const plan=servePlan(ball.x,player.x,serveSpin(),doubles,player.manual);
      const [tx,ty]=project(plan.target,-plan.depth);
      const [,py]=project(ball.x,ball.y,PADDLE_HEIGHT);
      ctx.save();
      ctx.setLineDash([4,4]);
      ctx.strokeStyle='#e1ffae';
      ctx.lineWidth=2;
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.lineTo(x,py);
      ctx.stroke();
      ellipse(tx,ty,15,9,'#ccff8433','#e1ffae',2);
      ctx.setLineDash([]);
      ellipse(tx,ty,3,3,'#fff');
      ellipse(x,py,5,5,'#ffdc48','#081826',2);
      const side=serveSide();
      if (Math.abs(side)>=.12) {
        ctx.fillStyle=ballColors[side<0?'left':'right'];
        ctx.font='bold 17px system-ui';
        ctx.textAlign='center';
        ctx.fillText(side<0?'← Боковое':'Боковое →',x,doubles ? Math.min(628,py+55) : py+32);
      }
      ctx.restore();
    }
    const radius = Math.max(5, scaleAt(ball.y) * .028);
    const height = clamp(ball.z - BALL_RADIUS, 0, .55);
    const shadowRadius = radius * (1 + height);
    ctx.globalAlpha = 1 - height * .8;
    ellipse(sx, sy, shadowRadius * 1.2, shadowRadius * .55, '#08192994');
    for (const [i, point] of trail.entries()) {
      ctx.globalAlpha = (ball.powerful ? .20 : .12) + i * .058;
      const trailRadius = (ball.powerful ? 2.1 : 1.5) + i * .38;
      ellipse(...point, trailRadius, trailRadius, color);
    }
    ctx.globalAlpha = 1;
    ellipse(x, y, radius, radius, color, '#24333b', 1.6);
    ellipse(x - radius * .26, y - radius * .27, radius * .23, radius * .23, '#ffffff');
  }

  function drawSide(near, ids, active) {
    const ballOnSide = ball && (ball.y >= 0) === near;
    if (bars || !ballOnSide || ball.serveStage === 1) {
      if (ids[0] === active) ids.reverse();
      for (const id of ids) drawPaddle(id, id === active);
      if (ballOnSide) drawBall();
      return;
    }

    const layers = ids.map(id => {
      const paddle = paddles[id];
      const contact = paddle.stroke?.contact;
      const depth = contact ? paddle.y + (contact.y - paddle.y) * strokePose(paddle) : paddle.y;
      return { id, depth };
    });
    let ballDepth = ball.y;
    for (const { id, depth } of layers) {
      const paddle = paddles[id];
      const contact = paddle.stroke?.contact;
      const justHit = ball.hitter === id && contact && strokePose(paddle) > .45
        && Math.abs(ball.y - contact.y) < .14;
      const aboutToHit = ball.bounced && nextHitter(ball.hitter) === id
        && Math.abs(ball.x - paddle.x) <= PADDLE_X && Math.abs(ball.y - paddle.y) < PADDLE_Y * 1.35;
      const pitch = visiblePitch(id);
      if (justHit || aboutToHit) {
        const { workingVisible } = bladePlane(id, pitch);
        ballDepth = depth + (workingVisible ? .001 : -.001);
        break;
      }
    }
    layers.push({ id: -1, depth: ballDepth });
    layers.sort((a, b) => a.depth - b.depth);
    for (const { id } of layers) {
      if (id === -1) drawBall();
      else drawPaddle(id, id === active);
    }
  }

  function playerColor(id) {
    return id === 0 ? '#c9f67d' : id === 2 ? '#71e4ff' : '#ff9eb4';
  }

  function playerName(id) {
    return (id === 0 ? 'Вы' : id === 2 ? 'Напарник' : 'Соперник') + ' №' + numbers[id];
  }

  function drawRoles(active) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const pill = (x,y,w,h,fill,stroke) => {
      ctx.beginPath();
      ctx.roundRect(x-w/2,y-h/2,w,h,9);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    };
    const dot = ball && project(ball.x,ball.y,ball.z);
    // Put labels behind each pair, clear of the ball and both contact edges.
    for (const team of [0,1]) {
      const dir = signOf(team);
      const labels = [team, team+2].map(id => {
        const p = paddles[id];
        const [px,py] = project(p.x,p.y,PADDLE_HEIGHT);
        const pose=bars && barPose(id);
        const slope=pose ? Math.tan(pose.angle)*PADDLE_X*scaleAt(p.y) : 0;
        const labelDir=py<39 ? 1 : dir;
        const clearance=Math.abs(slope)-labelDir*slope*(pose?.edge ?? 0);
        const title = team ? '№'+numbers[id] : playerName(id);
        ctx.font = 'bold 15px system-ui';
        const w = Math.ceil(ctx.measureText(title).width)+18;
        return {id,title,w,x:clamp(px,w/2+3,637-w/2),y:clamp(py+labelDir*(26+clearance),15,619)};
      });
      const [a,b] = labels;
      if (Math.abs(a.x-b.x) < (a.w+b.w)/2+6 && Math.abs(a.y-b.y)<47) {
        const left = a.x <= b.x ? a : b, right = left === a ? b : a;
        const mid = clamp((a.x+b.x)/2,left.w+6,634-right.w);
        left.x = mid-left.w/2-3;
        right.x = mid+right.w/2+3;
        a.y = b.y = team ? Math.min(a.y,b.y) : Math.max(a.y,b.y);
      }
      for (const {id,title,w,x,y} of labels) {
        const color = playerColor(id), lit = active === id;
        if (dot && Math.abs(dot[0]-x)<w/2+10 && Math.abs(dot[1]-y)<22) ctx.globalAlpha=.2;
        pill(x,y,w,23,lit ? color : '#102231',lit ? '#fff' : color);
        ctx.fillStyle = lit ? '#081826' : color;
        ctx.fillText(title,x,y);
        ctx.globalAlpha=1;
      }
    }
    if (active !== -1 && !network?.waiting) {
      const next = nextHitter(active);
      const service = !ball || ball.toss;
      const partner = paddles[2];
      if ((active === 2 || next === 2) && Math.abs(player.x-partner.x)<.46 &&
          Math.abs(player.y-partner.y)<.52) {
        ctx.font = 'bold 16px system-ui';
        ctx.fillStyle = playerColor(2);
        ctx.fillText(partner.x >= 0 ? '← Дайте напарнику место · отойдите влево'
          : 'Дайте напарнику место · отойдите вправо →',320,693);
      }
      const action = service ? 'Подаёт' : active === 0 ? 'Ваш удар' : 'Бьёт';
      const current = !service && active === 0 ? action : action+' · '+playerName(active);
      const later = (service ? 'Приём' : 'Затем')+' · '+playerName(next);
      pill(166,659,302,42,playerColor(active),playerColor(active));
      pill(474,659,302,42,'#102231',playerColor(next));
      ctx.font='bold 20px system-ui';
      ctx.fillStyle='#081826';
      ctx.fillText(current,166,659,284);
      ctx.fillStyle=playerColor(next);
      ctx.fillText(later,474,659,284);
    }
    ctx.restore();
  }

  function render() {
    const hint = phase==='paused' ? 'Пауза' : phase==='finished' ? 'Тап — новая партия'
      : phase!=='live' ? (start.disabled ? start.textContent : 'Тап — подача или приём')
      : serving() ? 'Ведите вбок для прицеливания'
      : powerArmed ? 'Тап — отменить усиление' : 'Тап — сильный удар';
    if (padHint.textContent!==hint) padHint.textContent=hint;
    const serviceHalves = doubles && phase !== 'finished' && (!ball || ball.toss);
    ctx.drawImage(courtLayer(serviceHalves ? 'service' : 'table'), 0, 0);
    for (const mark of marks) {
      const alpha = clamp((1 - (clock - mark.born) / BOUNCE_MARK_TIME) * 3, 0, 1);
      const [x, y] = project(mark.x, mark.y);
      ctx.globalAlpha = alpha;
      ellipse(x, y, 11, 6, '#0c1a21', mark.valid ? '#fff080' : '#ff987d', 2.5);
    }
    ctx.globalAlpha = 1;
    const active = phase === 'finished' ? -1
      : !ball || ball.toss ? server : nextHitter(ball.hitter);
    if (serviceHalves && !ball) {
      ctx.save();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 16px system-ui';
      ctx.textAlign = 'center';
      for (const n of [1,2]) {
        const dir = signOf(server)*(n === 1 ? 1 : -1);
        ctx.fillText(n+'-й отскок',...project(dir*.38,dir*.64));
      }
      ctx.restore();
    }
    drawSide(false, doubles ? [3, 1] : [1], active);
    ctx.drawImage(courtLayer('net'), 0, netTop);
    drawSide(true, doubles ? [2, 0] : [0], active);
    if (doubles) drawRoles(active);
  }

  function requestFrame() {
    if (frameRequest === null) frameRequest = requestAnimationFrame(frame);
  }

  function frame(time) {
    frameRequest = null;
    const elapsed = frameTime === null ? 0 : Math.min((time - frameTime) / 1000, .045);
    frameTime = time;
    if (phase !== 'paused') {
      clock += elapsed;
      if (clock - lastMotion > GESTURE_WINDOW) {
        player.vx = 0;
        player.vy = 0;
      }
      if (marks.length) marks = marks.filter(mark => clock - mark.born < BOUNCE_MARK_TIME);
      accumulator += elapsed;
      while (accumulator >= STEP) {
        update(STEP);
        accumulator -= STEP;
      }
      if (ball && (ball.powerful || ball.spin.vertical || Math.abs(ball.spin.side) > .12) && !reducedMotion.matches) {
        trail.push(project(ball.x, ball.y, ball.z));
        if (trail.length > 7) trail.shift();
      }
    }
    const turning = turnFaces(elapsed);
    render();
    const settling = marks.length || keys.size || clock - lastMotion <= GESTURE_WINDOW
      || paddles.some(paddle => paddle.stroke && clock - paddle.stroke.time < (bars ? .55 : STROKE_POSE_TIME));
    if (turning || phase === 'live' || (phase !== 'paused' && settling)) {
      requestFrame();
    } else {
      frameTime = null;
      accumulator = 0;
    }
  }

  function pointerPosition(event, rect, limited = false) {
    const screenX = (event.clientX - rect.left) * canvas.width / rect.width;
    const screenY = (event.clientY - rect.top) * canvas.height / rect.height;
    const [, backEdge] = project(0, PLAYER_REACH, PADDLE_HEIGHT);
    const y = limited ? Math.min(screenY, backEdge) : screenY;
    return unproject(screenX, y + PADDLE_HEIGHT * 143);
  }

  function trackPointer(event, position, offsetX = 0, offsetY = 0) {
    const x = clamp(position.x + offsetX, -1.17, 1.17);
    const y = clamp(position.y + offsetY, .18, PLAYER_REACH);
    if (event.pointerType==='mouse' && phase==='live' && swingMode.value==='on' && lastPointer) {
      const endX=serving() ? clamp(x,ball.x-reach,ball.x+reach) : x;
      recordTravel(travel,event.timeStamp,endX-player.x,serving()?0:y-player.y,event.timeStamp-lastPointer.time);
    } else travel.length=0;
    const elapsed = lastPointer ? clamp((event.timeStamp - lastPointer.time) / 1000, .009, .04) : 0;
    const vx = elapsed ? clamp((x - player.x) / elapsed, -5, 5) : 0;
    const vy = elapsed ? clamp((y - player.y) / elapsed, -5, 5) : 0;
    movePlayer(x, y, vx, vy, elapsed > 0);
    lastPointer = { time: event.timeStamp };
    requestFrame();
  }

  // Shift borrows horizontal motion for aim. Ease out the cursor offset
  // over subsequent travel instead of jumping or generating a spin on release.
  window.addEventListener('keydown', e => {
    if (e.key==='Shift' && !e.repeat && view.value==='manual' && mouseX!==null &&
        !touch && phase!=='paused' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      travel.length=0;
      aimOrigin=mouseX;
      player.manual=0;
      lastMotion=-Infinity;
      brush.length=0;
      requestFrame();
      sendPaddle();
    }
  });
  window.addEventListener('keyup', e => {
    if (e.key==='Shift' && !e.shiftKey) releaseAim();
  });

  // Follow the mouse across the lower edge during a rally, without capturing the page.
  window.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || touch) return;
    if (phase === 'paused') return;
    const rect = canvas.getBoundingClientRect();
    const withinWidth = event.clientX >= rect.left && event.clientX < rect.right;
    const inside = event.target === canvas && event.clientY >= rect.top && event.clientY < rect.bottom;
    const below = phase === 'live' && lastPointer && event.clientY >= rect.bottom &&
      event.clientY < rect.bottom + LOWER_MOUSE_MARGIN;
    if (withinWidth && (inside || below)) {
      const pos=pointerPosition(event,rect,true);
      const dx=mouseX===null ? 0 : event.clientX-mouseX;
      mouseX=event.clientX;
      if (aimOrigin!==null && !event.shiftKey) releaseAim();
      if (aimOrigin!==null) {
        player.manual=manualAim((mouseX-aimOrigin)/(rect.width*.085));
        offsetX=player.x-pos.x;
        pos.x=player.x;
      } else if (offsetX) {
        offsetX*=Math.exp(-Math.abs(dx)/(rect.width*.14));
        pos.x+=offsetX;
      }
      trackPointer(event,pos);
    } else {
      clearMouse();
    }
  }, { capture: true, passive: true });

  function mouseAction(event) {
    if (event.button !== 0 || phase === 'paused' || serving()) return;
    if (phase === 'live') {
      powerArmed = !powerArmed;
      showQueuedShot();
      return;
    }
    if (phase === 'ready') {
      const position = pointerPosition(event, canvas.getBoundingClientRect(), true);
      movePlayer(aimOrigin===null ? position.x+offsetX : player.x, position.y, 0);
      requestFrame();
      if (server === 0) {
        if (player.y < HALF_LENGTH) {
          say('Для подачи щёлкните за ближним торцом стола.');
          return;
        }
      }
    }
    serve(true);
  }

  let padStart;
  bindPad(byId('touchpad'), (dx,dy,event,down) => {
    if (phase==='paused' || touch) return;
    if (padStart!==down) {
      padStart=down;
      lastPointer={time:down};
    }
    // Network play already samples this position at 40 Hz.
    trackPointer(event,{x:player.x+dx,y:player.y+dy});
  }, () => {
    if (phase==='paused' || serving() || touch) return;
    if (phase!=='live') {
      if (!start.disabled) serve();
      return;
    }
    powerArmed=!powerArmed;
    showQueuedShot();
    sendPaddle();
  });
  for (const button of nextSpin) {
    button.addEventListener('click', () => {
      if (phase==='paused' || phase==='finished') return;
      armShot(armedShot===button.dataset.next ? null : button.dataset.next);
      sendPaddle();
      requestFrame();
    });
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse') {
      if (!touch) mouseAction(event);
      return;
    }
    if (touch) return;
    const point = pointerPosition(event, canvas.getBoundingClientRect());
    touch = { id: event.pointerId, x: player.x - point.x, y: player.y - point.y };
    lastPointer = null;
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener('pointermove', event => {
    if (phase === 'paused' || touch?.id !== event.pointerId) return;
    trackPointer(event, pointerPosition(event, canvas.getBoundingClientRect()), touch.x, touch.y);
  });

  function releaseTouch(event) {
    if (touch?.id !== event.pointerId) return;
    touch = null;
    lastPointer = null;
  }

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, releaseTouch);
  }
  window.addEventListener('blur', clearMouse);
  document.documentElement.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse') clearMouse();
  });

  window.addEventListener('wheel', event => {
    const wheel=event.deltaY || (event.shiftKey ? event.deltaX : 0);
    if (phase !== 'live' || !wheel || event.ctrlKey) return;
    if (!serving() && (event.target !== canvas || mode !== 'auto')) return;
    event.preventDefault();
    armShot(wheel < 0 ? 'top' : 'back');
    if (serving()) sendPaddle();
  }, { passive: false });

  canvas.addEventListener('keydown', event => {
    if (event.key.startsWith('Arrow')) {
      event.preventDefault();
      keys.add(event.key);
      requestFrame();
    }
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) serve();
    }
  });
  canvas.addEventListener('keyup', event => keys.delete(event.key));
  canvas.addEventListener('blur', () => keys.clear());

  function togglePause() {
    if (network) return;
    if (phase === 'live') {
      clearMouse();
      travel.length=0;
      phase = 'paused';
      say('Пауза.');
    } else if (phase === 'paused') {
      phase = 'live';
      say('Розыгрыш продолжается.');
      canvas.focus({ preventScroll: true });
    }
    updateButtons();
    requestFrame();
  }

  let expandedFallback = false;

  function updateFullscreen(active) {
    document.documentElement.classList.toggle('tt-expanded', active);
    arena.classList.toggle('is-immersive', active);
    fullscreen.setAttribute('aria-pressed', String(active));
    fullscreen.textContent = active ? (matchMedia('(any-pointer:coarse)').matches ? 'Свернуть' : 'Выйти из полного экрана') : 'На весь экран';
    for (const element of document.querySelectorAll('body > header, .intro, #rules, body > footer')) {
      element.inert = active;
    }
    lastPointer = null;
    keys.clear();
    fullscreen.focus({ preventScroll: true });
  }

  fullscreen.addEventListener('click', async () => {
    if (expandedFallback) {
      expandedFallback = false;
      updateFullscreen(false);
      return;
    }
    if (document.fullscreenElement === arena) {
      await document.exitFullscreen();
      return;
    }
    if (document.fullscreenEnabled && arena.requestFullscreen) {
      try {
        await arena.requestFullscreen();
        return;
      } catch {
        // Use the same layout inside the current viewport if fullscreen is unavailable.
      }
    }
    expandedFallback = true;
    updateFullscreen(true);
  });

  document.addEventListener('fullscreenchange', () => {
    if (!expandedFallback) updateFullscreen(document.fullscreenElement === arena);
  });

  document.addEventListener('keydown', event => {
    if (expandedFallback && event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault();
      expandedFallback = false;
      updateFullscreen(false);
    }
  });

  spinButtons.forEach(button => button.addEventListener('click', () => {
    mode = button.dataset.spin;
    player.stroke = null;
    armShot(null);
    byId('wheel-help').hidden = mode !== 'auto';
    spinButtons.forEach(option => option.setAttribute('aria-pressed', String(option === button)));
    byId('spin-help').textContent = modeHelp[mode];
    requestFrame();
  }));
  format.addEventListener('change', () => {
    doubles = format.value === 'doubles';
    turn.hidden = !doubles;
    byId('doubles-help').hidden = !doubles;
    byId('player-team').textContent = doubles ? 'Ваша пара' : 'Вы';
    byId('bot-team').textContent = doubles ? 'Соперники' : 'Компьютер';
    reset();
  });
  start.addEventListener('click', () => serve());
  pause.addEventListener('click', togglePause);
  byId('reset').addEventListener('click', reset);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && phase === 'live') togglePause();
  });
  if (matchMedia('(any-pointer:coarse)').matches) say('Ваша подача. Коснитесь тачпада или нажмите «Подать мяч».');
  requestFrame();
})();
