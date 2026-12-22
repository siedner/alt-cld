import { createApp } from '../server/app.js';

const app = createApp({ serveStatic: false, autoMigrate: true });

export default app;
