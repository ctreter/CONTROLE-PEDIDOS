import React, { useState } from 'react';
import {
  AlertCircle,
  ClipboardList,
  Loader2,
  Mail,
  ShieldCheck,
} from 'lucide-react';

// Tipo local de usuário de sessão (substitui o firebase/auth User)
interface SessionUser {
  id: string;
  displayName?: string | null;
  emails?: Array<{ value?: string }>;
  photos?: Array<{ value?: string }>;
  email?: string;
}

// E-mail preferencial usado como dica de login (opcional).
// Deixe vazio para ocultar o botão de atalho e usar apenas "Sign in with Google".
const PREFERRED_SENDER_EMAIL = '';

interface GoogleLoginScreenProps {
  // Mantido para compatibilidade com App.tsx. O fluxo atual usa redirecionamento
  // para /auth/google; a sessão chega por /api/user após o retorno do Google.
  onSignedIn: (user: SessionUser) => void;
}

function readAuthError(): string {
  const params = new URLSearchParams(window.location.search);
  if (params.get('error') === 'access_denied') {
    return 'Login cancelado. Nenhuma conta Google foi autorizada.';
  }
  const message = params.get('message');
  if (message) return message;
  const error = params.get('error');
  if (error) return `Falha na autenticação Google (${error}).`;
  return '';
}

export function GoogleLoginScreen(_: GoogleLoginScreenProps) {
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [error] = useState<string>(readAuthError);

  const handleSignIn = (loginHint?: string) => {
    if (isRedirecting) return;
    setIsRedirecting(true);
    const url = loginHint
      ? `/auth/google?loginHint=${encodeURIComponent(loginHint)}`
      : '/auth/google';
    window.location.href = url;
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
        <div className="px-6 pt-7 pb-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
              <ClipboardList className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold tracking-tight text-slate-900">
                CONTROLE DE PEDIDOS STZ
              </h1>
              <p className="text-xs text-slate-500">
                Acesso individual por conta Google
              </p>
            </div>
          </div>

          <p className="mt-4 text-sm text-slate-600 leading-relaxed">
            Faça login com sua conta Google para abrir seu painel exclusivo de pedidos e enviar solicitações indexadas diretamente ao seu Gmail.
          </p>
        </div>

        <div className="p-6 space-y-5">
          <ul className="space-y-2.5 text-xs text-slate-700">
            <li className="flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
              <span>
                Cada conta Google inicia o controle de pedidos e o cadastro de fornecedores do zero, isolado das demais contas.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Mail className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
              <span>
                Todos os e-mails enviados ficam vinculados e registrados no histórico da conta conectada.
              </span>
            </li>
          </ul>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 px-3.5 py-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg"
            >
              <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => void handleSignIn()}
              disabled={isRedirecting}
              className="w-full inline-flex items-center justify-center gap-3 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg shadow-xs hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              {isRedirecting ? (
                <Loader2 className="h-4 w-4 animate-spin text-slate-600" />
              ) : (
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
              )}
              {isRedirecting ? 'Redirecionando para o Google...' : 'Sign in with Google'}
            </button>

            {PREFERRED_SENDER_EMAIL && (
              <button
                type="button"
                onClick={() => void handleSignIn(PREFERRED_SENDER_EMAIL)}
                disabled={isRedirecting}
                className="w-full px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50/70 hover:bg-blue-50 border border-blue-200 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                Entrar como {PREFERRED_SENDER_EMAIL}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

