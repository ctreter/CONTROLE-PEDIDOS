// Ponto de entrada da função serverless do Vercel.
// O vercel.json roteia /api/* e /auth/* para esta função.
// Ela apenas "re-exporta" o app Express definido em server.ts.
import app from '../server';

export default app;
