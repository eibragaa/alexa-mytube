'use strict';

// Proxy local na porta 9000: expõe relay e voz numa única porta HTTPS via Tailscale Funnel.
const http = require('http');

const PORT = 9000;

const server = http.createServer((req, res) => {
  const url = req.url || '/';
  let port = 8765;
  let path = url;

  if (url.startsWith('/relay/')) {
    port = 8766;
    path = url.slice('/relay'.length) || '/';
  }

  const upstream = http.request({
    hostname: '127.0.0.1',
    port,
    path,
    method: req.method,
    headers: Object.assign({}, req.headers, { host: '127.0.0.1:' + port })
  }, response => {
    res.writeHead(response.statusCode || 502, response.headers);
    response.pipe(res);
  });

  upstream.on('error', error => {
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' });
    res.end('Proxy: ' + error.message);
  });

  req.pipe(upstream);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('proxy listening on ' + PORT + ' (relay -> 8766, voz -> 8765)');
});
