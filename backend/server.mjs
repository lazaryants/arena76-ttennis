import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';

export function createGameServer(origin = 'https://ttennis.arena76.top') {
  const files = new Map();
  for (const name of ['index.html','game.js','style.css','lobby.js','shared/court.mjs']) {
    const type = name.endsWith('.html') ? 'text/html' : name.endsWith('.css') ? 'text/css' : 'text/javascript';
    files.set('/dev/' + name, [type, readFileSync(new URL('../frontend/' + name, import.meta.url))]);
  }
  files.set('/dev/', files.get('/dev/index.html'));
  files.set('/dev/health', ['application/json', '{"ok":true,"mode":"dev"}']);
  const server = createServer((req,res) => {
    const item = files.get(req.url.split('?')[0]);
    if (!item || !['GET','HEAD'].includes(req.method)) return res.writeHead(404).end();
    res.writeHead(200, {'Content-Type':item[0] + '; charset=utf-8','Cache-Control':'no-store'}).end(item[1]);
  });
  const wss = new WebSocketServer({noServer:true, maxPayload:512});
  const rooms = new Map();
  server.on('upgrade', (req,socket,head) => {
    if (req.url !== '/dev/ws' || req.headers.origin !== origin || wss.clients.size >= 128)
      return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    wss.handleUpgrade(req,socket,head,ws => {
      let id, count = 0, since = Date.now();
      const send = data => ws.send(JSON.stringify(data));
      const notify = room => room.forEach(peer => peer.send(JSON.stringify({id,players:room.size})));
      ws.on('error', () => ws.terminate());
      ws.on('message', (data,binary) => {
        if (Date.now()-since > 1000) { since=Date.now(); count=0; }
        if (binary || ++count > 12) return ws.close(1008);
        const message = data.toString();
        if (message === 'ping') return send({pong:true});
        if (id) return;
        if (message === 'create') {
          id = randomBytes(12).toString('hex');
          rooms.set(id,new Set([ws]));
        } else {
          const room = rooms.get(message);
          if (!room || room.size >= 2) return send({error:room ? 'full' : 'missing'});
          id = message;
          room.add(ws);
        }
        notify(rooms.get(id));
      });
      ws.on('close', () => {
        const room = rooms.get(id);
        if (!room) return;
        room.delete(ws);
        if (!room.size) rooms.delete(id);
        else notify(room);
      });
    });
  });
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  createGameServer().listen(8010,'127.0.0.1');
