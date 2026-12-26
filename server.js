import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.use('/assets', express.static(path.join(__dirname, 'assets')));
app.get('/asset%20Loader.js', (_req, res) => {
  res.sendFile(path.join(__dirname, 'asset Loader.js'));
});
app.get('/asset_loader.js', (_req, res) => {
  res.sendFile(path.join(__dirname, 'asset Loader.js'));
});
app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});
app.get('/index.html', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Strike Zone server running at http://${HOST}:${PORT}`);
});
