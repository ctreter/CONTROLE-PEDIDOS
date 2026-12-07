import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { GoogleGenAI, Type } from '@google/genai';
import { extractText } from 'unpdf';

const PORT = 3000;
const MAX_BASE64_CHARS = 12_000_000; // ~8.8 MB decoded

const SUPPORTED_INLINE_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

function normalizeQuoteMimeType(mimeType: string, fileName: string): string {
  const lowerName = fileName.toLowerCase();
  if (lowerName.endsWith('.pdf')) return 'application/pdf';
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  if (lowerName.endsWith('.csv')) return 'text/csv';
  if (lowerName.endsWith('.txt')) return 'text/plain';

  const normalized = mimeType.toLowerCase().trim();
  if (normalized === 'image/jpg') return 'image/jpeg';
  if (
    normalized === 'application/x-pdf' ||
    normalized === 'application/acrobat' ||
    normalized === 'applications/vnd.pdf' ||
    normalized === 'text/pdf'
  ) {
    return 'application/pdf';
  }
  return normalized;
}

function isTextQuoteFile(mimeType: string, fileName: string): boolean {
  if (mimeType.startsWith('text/')) return true;
  return /\.(txt|csv)$/i.test(fileName);
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientAiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.toLowerCase().includes('high demand') ||
    msg.toLowerCase().includes('temporarily') ||
    msg.toLowerCase().includes('timeout')
  );
}

function isInvalidMediaArgument(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('INVALID_ARGUMENT') || msg.includes('Unable to process input');
}

function formatFriendlyAiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
    return {
      status: 503,
      message:
        'A chave da API Gemini configurada em Settings > Secrets é inválida ou não tem permissão.',
    };
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.toLowerCase().includes('high demand')) {
    return {
      status: 503,
      message:
        'O serviço de leitura automática está temporariamente sobrecarregado. O arquivo foi anexado ao pedido — tente clicar em "Trocar / Reimportar" novamente em alguns segundos.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Limite momentâneo de requisições da API Gemini atingido. O arquivo foi anexado — aguarde alguns instantes e tente novamente.',
    };
  }
  if (isInvalidMediaArgument(err)) {
    return {
      status: 422,
      message:
        'Não foi possível ler este PDF (pode estar protegido por senha, corrompido ou em formato incompatível). O arquivo foi anexado ao pedido para preenchimento manual.',
    };
  }
  return {
    status: 500,
    message:
      'Não foi possível extrair automaticamente os dados deste documento. O arquivo foi anexado ao pedido para revisão manual.',
  };
}

function cleanJsonResponseText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

async function extractPdfTextSafely(pdfBuffer: Buffer): Promise<string> {
  try {
    const result = await extractText(new Uint8Array(pdfBuffer), {
      mergePages: true,
    });
    return typeof result?.text === 'string' ? result.text.trim() : '';
  } catch {
    return '';
  }
}

const QUOTE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    fornecedorNome: {
      type: Type.STRING,
      description: 'Razão social ou nome fantasia da empresa emissora do orçamento.',
    },
    fornecedorCnpj: {
      type: Type.STRING,
      description: 'CNPJ da empresa emissora do orçamento (14 dígitos).',
    },
    fornecedorTelefone: {
      type: Type.STRING,
      description: 'Telefone ou WhatsApp do fornecedor, se houver.',
    },
    fornecedorEmail: {
      type: Type.STRING,
      description: 'E-mail de contato do fornecedor, se houver.',
    },
    fornecedorDadosPagamento: {
      type: Type.STRING,
      description:
        'Chave PIX, banco, agência ou conta do fornecedor, se informado no orçamento.',
    },
    lojaCodigo: {
      type: Type.STRING,
      description: 'Código numérico da loja cliente (ex: 1075), se mencionado.',
    },
    lojaCnpj: {
      type: Type.STRING,
      description: 'CNPJ do cliente/loja destinatária, se mencionado.',
    },
    chamado: {
      type: Type.STRING,
      description: 'Número de chamado, ticket ou OS citado no orçamento.',
    },
    classificacao: {
      type: Type.STRING,
      description:
        'Classificação se identificável: PEDIDO DE COMPRAS, REQUISIÇÃO COMPRAS, EMERGENCIAL ou PREVENTIVA; caso contrário vazio.',
    },
    descricao: {
      type: Type.STRING,
      description:
        'Resumo objetivo dos materiais e/ou serviços constantes no orçamento.',
    },
    valorTotal: {
      type: Type.NUMBER,
      description:
        'Valor total final do orçamento em reais (número positivo; 0 se não encontrado).',
    },
  },
  required: ['fornecedorNome', 'fornecedorCnpj', 'descricao', 'valorTotal'],
};

const QUOTE_SYSTEM_INSTRUCTION =
  'Você é um especialista em leitura e extração de dados de orçamentos comerciais brasileiros em PDF, imagem e texto. ' +
  'Retorne apenas JSON válido conforme o schema. ' +
  'ATENÇÃO CRÍTICA: Diferencie o FORNECEDOR (empresa emissora/prestadora do orçamento, geralmente no cabeçalho/logotipo/dados bancários) ' +
  'do CLIENTE/DESTINATÁRIO (Studio Z / Calcenter / STZ / Calçados). ' +
  'NUNCA use CNPJ começando com 15.048.754/ como fornecedorCnpj — esse CNPJ pertence ao cliente Studio Z/Calcenter e deve ir em lojaCnpj. ' +
  'Para CNPJ, preserve os 14 dígitos (preferencialmente formatado 00.000.000/0000-00). ' +
  'Para valorTotal, extraia o valor total líquido/final da proposta (Total Geral / Valor Total / Total R$) como número decimal (ex: 1450.5). ' +
  'Para lojaCodigo, extraia o número identificador da loja destinatária (ex: "1075", "1090") quando citado no documento. ' +
  'Para chamado, extraia apenas se houver número de chamado, ticket ou OS do cliente. ' +
  'Para descricao, crie um resumo claro e objetivo dos itens ou serviços orçados.';

async function generateQuoteExtractionWithRetry(
  ai: GoogleGenAI,
  parts: Array<Record<string, unknown>>
): Promise<string> {
  const models = ['gemini-4-hydrogen', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
  const backoffs = [700, 1500, 0];
  let lastError: unknown;

  for (let i = 0; i < models.length; i += 1) {
    try {
      const response = await ai.models.generateContent({
        model: models[i],
        contents: { parts },
        config: {
          systemInstruction: QUOTE_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: QUOTE_RESPONSE_SCHEMA,
        },
      });
      return response.text ?? '{}';
    } catch (err) {
      lastError = err;
      if (!isTransientAiError(err) || i === models.length - 1) {
        throw err;
      }
      await sleep(backoffs[i]);
    }
  }

  throw lastError;
}

async function startServer() {
  const app = express();

  app.use(express.json({ limit: '14mb' }));

  app.post('/api/parse-quote', async (req: Request, res: Response) => {
    try {
      const { fileName, mimeType, base64Data } = req.body ?? {};

      if (
        typeof fileName !== 'string' ||
        !fileName.trim() ||
        fileName.length > 255
      ) {
        res.status(400).json({ error: 'Nome do arquivo inválido.' });
        return;
      }

      if (typeof mimeType !== 'string' || !mimeType.trim()) {
        res.status(400).json({ error: 'Tipo do arquivo inválido.' });
        return;
      }

      if (typeof base64Data !== 'string' || !base64Data.trim()) {
        res.status(400).json({ error: 'Conteúdo do arquivo ausente.' });
        return;
      }

      const cleanBase64 = base64Data.includes(',')
        ? base64Data.split(',')[1] || ''
        : base64Data;

      if (!cleanBase64 || cleanBase64.length > MAX_BASE64_CHARS) {
        res.status(413).json({
          error: 'O arquivo excede o tamanho máximo suportado (8 MB) para leitura automática.',
        });
        return;
      }

      const normalizedMime = normalizeQuoteMimeType(mimeType, fileName);
      const isText = isTextQuoteFile(normalizedMime, fileName);
      const isSupportedInline = SUPPORTED_INLINE_MIME_TYPES.has(normalizedMime);

      if (!isText && !isSupportedInline) {
        res.status(415).json({
          error:
            'A leitura automática por IA aceita PDF, imagens (PNG, JPG, WEBP), TXT ou CSV. O arquivo foi anexado ao pedido, mas os campos devem ser preenchidos manualmente.',
        });
        return;
      }

      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'Chave GEMINI_API_KEY não configurada em Settings > Secrets. Configure a chave para habilitar a leitura automática de orçamentos.',
        });
        return;
      }

      const fileBuffer = Buffer.from(cleanBase64, 'base64');
      const promptText =
        'Analise este documento de orçamento/proposta comercial e extraia os dados estruturados para preenchimento do pedido de compra interno. ' +
        'Se algum dado não estiver presente no documento, retorne string vazia "" ou 0 para valorTotal. Não invente dados.';

      let extractedPdfText = '';
      if (normalizedMime === 'application/pdf') {
        extractedPdfText = await extractPdfTextSafely(fileBuffer);
      }

      let rawResponseText = '';

      if (isText) {
        const textContent = fileBuffer.toString('utf-8');
        rawResponseText = await generateQuoteExtractionWithRetry(ai, [
          { text: `${promptText}\n\nArquivo (${fileName}):\n${textContent}` },
        ]);
      } else if (normalizedMime === 'application/pdf') {
        const primaryParts: Array<Record<string, unknown>> = [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: cleanBase64,
            },
          },
          {
            text: extractedPdfText
              ? `${promptText}\n\nTexto extraído do PDF (${fileName}) para apoio:\n${extractedPdfText.slice(0, 24000)}`
              : promptText,
          },
        ];

        try {
          rawResponseText = await generateQuoteExtractionWithRetry(ai, primaryParts);
        } catch (err) {
          if (isInvalidMediaArgument(err) && extractedPdfText.length > 20) {
            rawResponseText = await generateQuoteExtractionWithRetry(ai, [
              {
                text: `${promptText}\n\nConteúdo extraído do PDF (${fileName}):\n${extractedPdfText.slice(0, 30000)}`,
              },
            ]);
          } else {
            throw err;
          }
        }
      } else {
        rawResponseText = await generateQuoteExtractionWithRetry(ai, [
          {
            inlineData: {
              mimeType: normalizedMime,
              data: cleanBase64,
            },
          },
          { text: promptText },
        ]);
      }

      const cleanedJson = cleanJsonResponseText(rawResponseText);
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(cleanedJson) as Record<string, unknown>;
      } catch {
        res.status(502).json({
          error: 'Não foi possível interpretar os dados extraídos do orçamento.',
        });
        return;
      }

      res.json({ extracted: parsed });
    } catch (err) {
      console.error('Erro ao ler orçamento:', err);
      const friendly = formatFriendlyAiError(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
