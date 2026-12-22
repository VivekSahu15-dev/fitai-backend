import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { errorHandler, notFound } from './middleware/errorHandler';
import { apiLimiter } from './middleware/rateLimit';
import { logger } from './lib/logger';
import routes from './routes';

export const app = express();

app.set('trust proxy', 1); // running behind Render's proxy
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '100kb' }));
app.use(
  pinoHttp({
    logger,
    autoLogging: { ignore: (req) => req.url === '/api/health' },
    serializers: {
      req: (req) => ({ id: req.id, method: req.method, url: req.url }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
  })
);

app.use('/api', apiLimiter, routes);

app.use(notFound);
app.use(errorHandler);