import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { connectDB } from './config/database.js';
import { config } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import chatRoutes from './routes/chat.routes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// The widget is embedded on arbitrary client websites, so any origin may call
// the API. This is intentional: the security boundary is the tenant's
// publicApiKey (validated server-side per request), NOT the request origin.
// No credentials/cookies are used.
app.use(cors());
app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'Server is running' });
});

// Chat API (Server-Sent Events streaming)
app.use('/api/chat', chatRoutes);

// Serve the embeddable widget script at a stable URL:
//   <script src="https://yourdomain.com/widget.js" data-agent-id="pk_live_..." async></script>
app.get('/widget.js', (req, res) => {
  res.type('application/javascript');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.sendFile(path.join(__dirname, 'widget', 'embed.js'));
});

// Static demo/test assets (e.g. /demo.html). Handy for local testing.
app.use(express.static(path.join(__dirname, 'public')));

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Global error handler
app.use(errorHandler);

// Start server
const startServer = async () => {
  try {
    await connectDB();

    app.listen(config.PORT, () => {
      console.log(`✓ Server running on http://localhost:${config.PORT}`);
      console.log(`✓ Environment:  ${config.NODE_ENV}`);
      console.log(`✓ Widget:       http://localhost:${config.PORT}/widget.js`);
      console.log(`✓ Chat API:     POST http://localhost:${config.PORT}/api/chat`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();

export default app;
