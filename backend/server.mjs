import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import {newMatch, input, step} from './match.mjs';
import { WebSocketServer } from 'ws';

export function createGameServer(origin = 'https://ttennis.arena76.top', production = false) {
  const base = production ? '/' : '/dev/';
  const files = new Map();
  for (const name of ['index.html','game.js','style.css','lobby.js','shared/court.mjs','shared/serve.mjs']) {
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
  function startRoom(room) {
    const match = room.match = newMatch();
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
      peers.forEach((peer,seat) => {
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
      const notify = room => room.forEach(peer => peer.send(JSON.stringify({id,players:room.size})));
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
          input(match,ws.seat,msg);
          return;
        }
        if (message === 'create') {
          id = randomBytes(12).toString('hex');
          rooms.set(id,new Set([ws]));
        } else {
          const room = rooms.get(message);
          if (!room || room.size >= 2) return send({error:room ? 'full' : 'missing'});
          id = message;
          room.add(ws);
          startRoom(room);
        }
        notify(rooms.get(id));
      });
      ws.on('close', () => {
        const room = rooms.get(id);
        if (!room) return;
        clearInterval(room.timer);
        room.match=null;
        room.delete(ws);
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
