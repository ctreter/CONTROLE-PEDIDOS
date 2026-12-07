import { google, gmail_v1 } from 'googleapis';

const GMAIL_TOKEN_KEY = 'pedidos_stz_gmail_token_v1';

export interface GmailTokens {
  access_token: string;
  refresh_token?: string;
  scope: string;
  token_type: string;
  expiry_date: number;
}

export interface GmailProfile {
  email: string;
  name?: string;
  picture?: string;
}

interface SendGmailOptions {
  to: string;
  subject: string;
  bodyHtml: string;
  attachments?: Array<{ filename: string; mimeType: string; base64Content: string }>;
}

let tokenCache: GmailTokens | null = null;
let profileCache: GmailProfile | null = null;

function loadTokensFromStorage(): GmailTokens | null {
  if (tokenCache) return tokenCache;
  try {
    const raw = localStorage.getItem(GMAIL_TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GmailTokens;
    tokenCache = parsed;
    return parsed;
  } catch {
    return null;
  }
}

function saveTokensToStorage(tokens: GmailTokens): void {
  tokenCache = tokens;
  try {
    localStorage.setItem(GMAIL_TOKEN_KEY, JSON.stringify(tokens));
  } catch {
    // ignore quota errors
  }
}

function clearTokensFromStorage(): void {
  tokenCache = null;
  profileCache = null;
  try {
    localStorage.removeItem(GMAIL_TOKEN_KEY);
  } catch {
    // ignore
  }
}

function createAuthClient() {
  return new google.auth.OAuth2(
    import.meta.env.VITE_GOOGLE_CLIENT_ID || '',
    import.meta.env.VITE_GOOGLE_CLIENT_SECRET || '',
    `${window.location.origin}/auth/google/callback`
  );
}

export function initGmailAuth(_onUserChanged?: (user: unknown) => void): () => void {
  // No Firebase: nada a escutar. Só verifica se há token salvo.
  loadTokensFromStorage();
  return () => {
    // cleanup
  };
}

export async function getCurrentGmailProfile(): Promise<GmailProfile | null> {
  if (profileCache) return profileCache;

  const tokens = loadTokensFromStorage();
  if (!tokens?.access_token) return null;

  try {
    const oauth2 = createAuthClient();
    oauth2.setCredentials(tokens);

    const oauth2Client = google.oauth2({
      auth: oauth2,
      version: 'v2',
    });

    const res = await oauth2Client.userinfo.get();
    const data = res.data;

    if (!data.email) return null;

    profileCache = {
      email: data.email,
      name: data.name || undefined,
      picture: data.picture || undefined,
    };

    return profileCache;
  } catch (err) {
    console.error('[gmailClient] getCurrentGmailProfile error:', err);
    return null;
  }
}

export async function refreshAccessTokenIfNeeded(): Promise<string | null> {
  const tokens = loadTokensFromStorage();
  if (!tokens?.access_token) return null;

  const now = Date.now();
  const isExpired = !tokens.expiry_date || tokens.expiry_date <= now + 60_000;

  if (!isExpired) return tokens.access_token;

  if (!tokens.refresh_token) {
    clearTokensFromStorage();
    return null;
  }

  try {
    const oauth2 = createAuthClient();
    oauth2.setCredentials(tokens);

    const { credentials } = await oauth2.refreshAccessToken();
    if (!credentials.access_token) {
      clearTokensFromStorage();
      return null;
    }

    const updated: GmailTokens = {
      access_token: credentials.access_token,
      refresh_token: credentials.refresh_token || tokens.refresh_token,
      scope: credentials.scope || tokens.scope,
      token_type: credentials.token_type || 'Bearer',
      expiry_date: credentials.expiry_date || now + 3600_000,
    };

    saveTokensToStorage(updated);
    return updated.access_token;
  } catch (err) {
    console.error('[gmailClient] refreshAccessToken error:', err);
    clearTokensFromStorage();
    return null;
  }
}

export async function ensureGmailAuth(): Promise<GmailProfile> {
  const profile = await getCurrentGmailProfile();
  if (profile) return profile;

  // Se não tem token, redireciona para o backend fazer OAuth
  window.location.href = '/auth/google';
  throw new Error('Redirecionando para autenticação Google...');
}

export async function signOutGmail(): Promise<void> {
  clearTokensFromStorage();
}

export async function sendGmailMessage(
  options: SendGmailOptions
): Promise<{ threadId?: string; messageId?: string }> {
  const accessToken = await refreshAccessTokenIfNeeded();
  if (!accessToken) {
    throw new Error('Usuário não autenticado no Gmail.');
  }

  const oauth2 = createAuthClient();
  oauth2.setCredentials({ access_token: accessToken });

  const gmail = google.gmail({ version: 'v1', auth: oauth2 });

  const boundary = `----pedidos_stz_${Date.now()}`;
  const sender = profileCache?.email || (await getCurrentGmailProfile())?.email;

  if (!sender) {
    throw new Error('Não foi possível identificar o e-mail remetente.');
  }

  const encodeBody = (str: string) =>
    Buffer.from(str)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

  let rawBody = '';

  // Headers
  rawBody += `To: ${options.to}\r\n`;
  rawBody += `From: ${sender}\r\n`;
  rawBody += `Subject: =?UTF-8?B?${Buffer.from(options.subject).toString('base64')}?=\r\n`;
  rawBody += `MIME-Version: 1.0\r\n`;
  rawBody += `Content-Type: multipart/mixed; boundary="${boundary}"\r\n`;
  rawBody += `\r\n`;

  // HTML part
  rawBody += `--${boundary}\r\n`;
  rawBody += `Content-Type: text/html; charset="UTF-8"\r\n`;
  rawBody += `Content-Transfer-Encoding: base64\r\n`;
  rawBody += `\r\n`;
  rawBody += `${Buffer.from(options.bodyHtml).toString('base64')}\r\n`;

  // Attachments
  if (options.attachments) {
    for (const att of options.attachments) {
      rawBody += `--${boundary}\r\n`;
      rawBody += `Content-Type: ${att.mimeType}; name="${att.filename}"\r\n`;
      rawBody += `Content-Disposition: attachment; filename="${att.filename}"\r\n`;
      rawBody += `Content-Transfer-Encoding: base64\r\n`;
      rawBody += `\r\n`;
      rawBody += `${att.base64Content}\r\n`;
    }
  }

  rawBody += `--${boundary}--`;

  const res = await gmail.users.messages.send({
    userId: 'me',
    requestBody: {
      raw: encodeBody(rawBody),
    },
  });

  return {
    threadId: res.data.threadId || undefined,
    messageId: res.data.id || undefined,
  };
}
