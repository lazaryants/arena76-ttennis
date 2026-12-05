import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import {newMatch, input, step, changeSeat} from './match.mjs';
import { WebSocketServer } from 'ws';

export function createGameServer(origin = 'https://ttennis.arena76.top', production = false) {
  const base = production ? '/' : '/dev/';
  const files = new Map();
  for (const name of ['index.html','game.js','style.css','lobby.js','shared/touchpad.mjs','shared/swing.mjs','shared/court.mjs','shared/serve.mjs']) {
    const type = name.endsWith('.html') ? 'text/html' : name.endsWith('.css') ? 'text/css' : 'text/javascript';
    files.set(base + name, [type, readFileSync(new URL('../frontend/' + name, import.meta.url))]);
  }
  files.set(base, files.get(base + 'index.html'));
  files.set(base+'health', ['application/json', JSON.stringify({ok:true,mode:production?'stable':'dev'})]);
  const server = createServer((req,res) => {
    const item = files.get(req.url.split('?')[0]);
    if (!item || !['GET','HEAD'].includes(req.method)) return res.writeHead(404).end();
    res.writeHead(200, {'Content-Type':item[0] + '; charset=utf-8','Cache-Control':'no-store'}).end(item[1]);
  });
  const wss = new WebSocketServer({noServer:true, maxPayload:512});
  const rooms = new Map();
  function notify(room) {
    for (const peer of room) {
      if (peer.readyState!==1) continue;
      const info={id:room.id,players:room.size};
      if (room.doubles) Object.assign(info,{doubles:true,seat:peer.seat});
      peer.send(JSON.stringify(info));
    }
  }
  function startRoom(room) {
    const match = room.match = newMatch(room.doubles);
    const peers = [...room];
    let last = performance.now(), carry = 0;
    peers.forEach((peer,seat) => { peer.seat=seat; });
    room.timer = setInterval(() => {
      const now=performance.now();
      carry+=Math.min(.1,(now-last)/1000);
      last=now;
      while (carry>=1/120) {
        step(match,1/120);
        carry-=1/120;
      }
      if (room.doubles && match.phase!=='live') {
        for (const peer of room) {
          if (match.bots[peer.seat]) changeSeat(match,peer.seat,false);
        }
      }
      room.forEach(peer => {
        const seat=peer.seat;
        if (peer.readyState !== 1) return;
        if (peer.bufferedAmount>128*1024) return peer.terminate();
        peer.send(JSON.stringify({seat,match}));
      });
      match.events.length=0;
    }, 1000/40);
  }
  server.on('upgrade', (req,socket,head) => {
    if (req.url !== base+'ws' || req.headers.origin !== origin || wss.clients.size >= 128)
      return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    wss.handleUpgrade(req,socket,head,ws => {
      let id, count = 0, since = Date.now();
      const send = data => ws.send(JSON.stringify(data));

      ws.on('error', () => ws.terminate());
      ws.on('message', (data,binary) => {
        if (Date.now()-since > 1000) { since=Date.now(); count=0; }
        if (binary || ++count > 100) return ws.close(1008);
        const message = data.toString();
        if (message === 'ping') return send({pong:true});
        if (id) {
          const match=rooms.get(id)?.match;
          if (!match) return;
          let msg;
          try { msg=JSON.parse(message); } catch { return; }
          if (msg?.type==='seat' && match.doubles) {
            const seat=msg.seat;
            if (match.phase==='ready' && !match.score.some(Boolean) &&
                Number.isInteger(seat) && seat>=0 && seat<4 && match.bots[seat] &&
                ![...rooms.get(id)].some(peer=>peer.seat===seat)) {
              changeSeat(match,ws.seat,true);
              ws.seat=seat;
              changeSeat(match,seat,false);
              notify(rooms.get(id));
            }
            return;
          }
          input(match,ws.seat,msg);
          return;
        }
        if (message === 'create' || message === 'doubles') {
          id = randomBytes(12).toString('hex');
          const room=new Set([ws]);
          room.id=id;
          room.doubles=message==='doubles';
          rooms.set(id,room);
          if (room.doubles) startRoom(room);
        } else {
          const room = rooms.get(message);
          if (!room || room.size >= (room.doubles?4:2)) return send({error:room ? 'full' : 'missing'});
          id = message;
          if (room.doubles) {
            const free=[0,1,2,3].filter(i=>![...room].some(peer=>peer.seat===i));
            const size=team=>[...room].filter(peer=>peer.seat%2===team).length;
            ws.seat=free.find(i=>size(i%2)<size(1-i%2)) ?? free[0];
            if (room.match.phase!=='live') changeSeat(room.match,ws.seat,false);
          }
          room.add(ws);
          if (!room.doubles) startRoom(room);
        }
        notify(rooms.get(id));
      });
      ws.on('close', () => {
        const room = rooms.get(id);
        if (!room) return;
        room.delete(ws);
        if (room.doubles && room.size) {
          changeSeat(room.match,ws.seat,true);
        } else {
          clearInterval(room.timer);
          room.match=null;
        }
        if (!room.size) rooms.delete(id);
        else notify(room);
      });
    });
  });
  return server;
}
// systemd starts the server via /opt/ttennis/stable, a symlink to the active release.
// Node resolves import.meta.url but leaves the symlink in process.argv[1].
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const production = process.env.TTENNIS_MODE === 'stable';
  createGameServer(undefined,production).listen(production ? 8011 : 8010,'127.0.0.1');
}
