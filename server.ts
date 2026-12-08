import express, { NextFunction, Request, Response } from 'express';
import cookieSession from 'cookie-session';
import passport from 'passport';
import {
  Profile,
  Strategy as GoogleStrategy,
} from 'passport-google-oauth20';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));

interface SessionUser {
  id: string;
  email: string;
  displayName?: string;
  photo?: string;
  accessToken?: string;
  refreshToken?: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    // eslint-disable-next-line @typescript-eslint/no-empty-interface
    interface User extends SessionUser {}
  }
}

const BASE_URL =
  process.env.BASE_URL ||
  (process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : 'http://localhost:3000');

function assertEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Variável de ambiente ausente: ${name}`);
  }
  return value;
}

app.use(
  cookieSession({
    name: 'stz_session',
    secret: process.env.SESSION_SECRET || 'stz-dev-secret-trocar-em-producao',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 24 * 7, // 7 dias
  })
);

// ---------------------------------------------------------------------------
// CORREÇÃO: o Passport 0.6+ (incluindo o 0.7 do package.json) chama
// req.session.regenerate(), req.session.save() e req.session.destroy() durante
// o login/logout. O cookie-session NÃO implementa esses métodos — sem eles, o
// retorno do Google quebra com 500 FUNCTION_INVOCATION_FAILED. Os shims abaixo
// adicionam os métodos com o comportamento esperado (sem trocar de lib).
// ---------------------------------------------------------------------------
app.use((req: Request, _res: Response, next: NextFunction) => {
  const s = req.session as typeof req.session & {
    regenerate?: (cb?: (err?: Error) => void) => void;
    save?: (cb?: (err?: Error) => void) => void;
    destroy?: (cb?: (err?: Error) => void) => void;
  };

  s.regenerate = s.regenerate || ((cb) => cb?.());
  s.save = s.save || ((cb) => cb?.());
  s.destroy =
    s.destroy ||
    ((cb) => {
      req.session = null as unknown as typeof req.session;
      cb?.();
    });

  next();
});

app.use(passport.initialize());
app.use(passport.session());

passport.use(
  new GoogleStrategy(
    {
      clientID: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
      callbackURL: `${BASE_URL}/auth/google/callback`,
      accessType: 'offline',
      prompt: 'consent',
    },
    (
      accessToken: string,
      refreshToken: string,
      profile: Profile,
      done: (error: unknown, user?: SessionUser) => void
    ) => {
      const email = profile.emails?.[0]?.value || '';
      if (!email) {
        return done(new Error('A conta Google não retornou um e-mail.'));
      }

      const user: SessionUser = {
        id: profile.id,
        email,
        displayName: profile.displayName || email,
        photo: profile.photos?.[0]?.value,
        accessToken,
        refreshToken,
      };

      return done(null, user);
    }
  )
);

passport.serializeUser((user, done) => {
  done(null, user);
});

passport.deserializeUser((user: SessionUser, done) => {
  done(null, user);
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.get('/api/user', (req: Request, res: Response) => {
  if (!req.isAuthenticated() || !req.user) {
    return res.status(401).json({ authenticated: false });
  }

  return res.json({
    id: req.user.id,
    email: req.user.email,
    displayName: req.user.displayName,
    photo: req.user.photo,
  });
});

app.get(
  '/auth/google',
  passport.authenticate('google', {
    scope: [
      'profile',
      'email',
      'https://www.googleapis.com/auth/gmail.send',
    ],
  })
);

app.get(
  '/auth/google/callback',
  passport.authenticate('google', { failureRedirect: '/' }),
  (_req: Request, res: Response) => {
    res.redirect('/');
  }
);

app.get(
  '/auth/logout',
  (req: Request, res: Response, next: NextFunction) => {
    req.logout((err) => {
      if (err) return next(err);
      // cookie-session: limpar a sessão é só zerar o objeto (não existe destroy)
      req.session = null as unknown as typeof req.session;
      res.redirect('/');
    });
  }
);

function encodeHeader(value: string): string {
  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

interface GmailAttachment {
  filename: string;
  contentType?: string;
  data: string; // base64, sem prefixo
}

function buildMimeMessage(input: {
  to: string;
  subject: string;
  body: string;
  attachments?: GmailAttachment[];
}): string {
  const { to, subject, body } = input;
  const attachments = input.attachments || [];
  const lines: string[] = [];

  lines.push('From: me');
  lines.push(`To: ${to}`);
  lines.push(`Subject: ${encodeHeader(subject)}`);
  lines.push('MIME-Version: 1.0');

  if (attachments.length === 0) {
    lines.push('Content-Type: text/html; charset=UTF-8');
    lines.push('Content-Transfer-Encoding: base64');
    lines.push('');
    lines.push(Buffer.from(body, 'utf8').toString('base64'));
    return lines.join('\r\n');
  }

  const boundary = `----=_Part_${Date.now().toString(36)}`;
  lines.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
  lines.push('');
  lines.push(`--${boundary}`);
  lines.push('Content-Type: text/html; charset=UTF-8');
  lines.push('Content-Transfer-Encoding: base64');
  lines.push('');
  lines.push(Buffer.from(body, 'utf8').toString('base64'));

  for (const attachment of attachments) {
    lines.push(`--${boundary}`);
    lines.push(
      `Content-Type: ${attachment.contentType || 'application/octet-stream'}`
    );
    lines.push('Content-Transfer-Encoding: base64');
    lines.push(
      `Content-Disposition: attachment; filename="${attachment.filename}"`
    );
    lines.push('');
    lines.push(attachment.data);
  }

  lines.push(`--${boundary}--`);
  return lines.join('\r\n');
}

async function postGmailSend(
  accessToken: string,
  rawMessage: string
): Promise<Response> {
  return fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      raw: Buffer.from(rawMessage, 'utf8')
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, ''),
    }),
  });
}

async function refreshAccessToken(refreshToken: string): Promise<string> {
  const clientId = assertEnv('GOOGLE_CLIENT_ID');
  const clientSecret = assertEnv('GOOGLE_CLIENT_SECRET');

  const params = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });

  const data = (await response.json()) as {
    access_token?: string;
    error_description?: string;
  };

  if (!response.ok || !data.access_token) {
    throw new Error(
      data.error_description || 'Não foi possível renovar o token do Google.'
    );
  }

  return data.access_token;
}

interface SendEmailBody {
  to: string;
  subject: string;
  body: string;
  attachments?: GmailAttachment[];
}

app.post('/api/gmail/send', async (req: Request, res: Response) => {
  if (!req.isAuthenticated() || !req.user) {
    return res.status(401).json({ error: 'Usuário não autenticado.' });
  }

  const { to, subject, body, attachments } = (req.body || {}) as SendEmailBody;

  if (!to || !subject || !body) {
    return res.status(400).json({ error: 'to, subject e body são obrigatórios.' });
  }

  try {
    const rawMessage = buildMimeMessage({
      to,
      subject,
      body,
      attachments,
    });

    let accessToken = req.user.accessToken;

    if (!accessToken) {
      if (!req.user.refreshToken) {
        return res.status(401).json({
          error: 'Sessão sem token de acesso. Faça login novamente.',
        });
      }
      accessToken = await refreshAccessToken(req.user.refreshToken);
      req.user.accessToken = accessToken;
    }

    let gmailResponse = await postGmailSend(accessToken, rawMessage);

    if (gmailResponse.status === 401 && req.user.refreshToken) {
      accessToken = await refreshAccessToken(req.user.refreshToken);
      req.user.accessToken = accessToken;
      gmailResponse = await postGmailSend(accessToken, rawMessage);
    }

    if (!gmailResponse.ok) {
      const errorData = (await gmailResponse.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      return res.status(gmailResponse.status).json({
        error:
          errorData?.error?.message ||
          'Erro ao enviar o e-mail pelo Gmail.',
      });
    }

    const data = (await gmailResponse.json()) as {
      id?: string;
      threadId?: string;
    };

    return res.json({
      id: data.id,
      threadId: data.threadId,
      message: 'E-mail enviado com sucesso.',
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro interno ao enviar o e-mail.';
    return res.status(500).json({ error: message });
  }
});

// Handler 404 explícito para rotas da API
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'Rota não encontrada.' });
});

// Handler de erro global — transforma erros não tratados em JSON útil em vez
// de deixar a função serverless retornar um 500 opaco.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[server] erro não tratado:', err);
  const message =
    err instanceof Error ? err.message : 'Erro interno do servidor.';
  res.status(500).json({ error: message });
});

if (process.env.NODE_ENV !== 'production') {
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => {
    console.log(`Servidor STZ rodando em http://localhost:${port}`);
  });
}

export default app;

