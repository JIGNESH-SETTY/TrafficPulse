import { createServer } from 'node:http';

// Predictable responses make it possible to cross-check the worker's measurements.
export function createFixture() {
  return createServer((req, res) => {
    const index = Number(req.headers['x-attempt']);
    let delay,
      status = 200;
    switch (req.url) {
      case '/catalog':
        delay = index % 5 === 0 ? 230 : 55;
        break;
      case '/orders':
        delay = 320 + (index % 3) * 60;
        if (index % 7 === 0) status = 503;
        break;
      case '/shipping':
        delay = index % 4 === 0 ? 1200 : 160;
        break;
      default:
        res.writeHead(404).end();
        return;
    }
    const timer = setTimeout(() => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ available: status === 200 }));
    }, delay);
    res.once('close', () => clearTimeout(timer));
  });
}
