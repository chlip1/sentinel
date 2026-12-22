// e2e stand-in for the push services of Apple and Google: keeps what the server sent and lists it on GET.
import http from 'node:http';

const port = Number(process.argv[2] || 7892);
const received = [];

http
  .createServer((req, res) => {
    if (req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(received));
    }
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      received.push({
        endpoint: req.headers['x-push-endpoint'],
        headers: req.headers,
        body: Buffer.concat(chunks).toString('base64'),
      });
      res.writeHead(201).end();
    });
  })
  .listen(port, '127.0.0.1');
