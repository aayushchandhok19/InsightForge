import app from '../server/app.ts';

/**
 * Vercel Serverless Function entrypoint for all /api/* routes.
 * Vercel routes /api/(.*) here via vercel.json without requiring a permanently running server.
 */
export default app;
