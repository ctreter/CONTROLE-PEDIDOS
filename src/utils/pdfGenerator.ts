import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PurchaseOrder, Store, Supplier } from '../types';
import { formatCurrencyBRL, formatDateTimeBR } from './formatters';

function safeSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/gi, '-')
    .replace(/^-+|-+$/g, '');
}

export function getOrderPdfFilename(order: PurchaseOrder): string {
  const ref = order.chamado || order.ordemCompra || `loja-${order.loja}`;
  return `relatorio-pedido-${safeSlug(ref)}.pdf`;
}

export function buildOrderPdfDoc(
  order: PurchaseOrder,
  store?: Store,
  supplier?: Supplier
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;

  const lojaCnpj = store?.cnpj || order.lojaCnpj || 'Não informado';
  const lojaEndereco = store?.endereco || order.lojaEndereco || 'Não informado';
  const lojaLocal = store ? `${store.cidade} - ${store.uf}` : order.local;
  const fornecedorNome = supplier?.nome || order.fornecedor;
  const fornecedorCnpj = supplier?.cnpj || order.cnpjFornecedor;

  let y = 16;

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(29, 78, 216); // blue-700
  doc.text('RELATÓRIO FINAL — CONTROLE INTERNO', margin, y);

  y += 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(`Chamado: ${order.chamado || 'Não informado'}`, margin, y);

  // Right header metadata
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Ordem de Compra: ${order.ordemCompra || 'Protocolo não informado'}`,
    pageWidth - margin,
    y - 5,
    { align: 'right' }
  );
  doc.text(`Situação: ${order.status}`, pageWidth - margin, y, {
    align: 'right',
  });
  doc.text(`Classificação: ${order.classificacao}`, pageWidth - margin, y + 5, {
    align: 'right',
  });

  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Data de inserção do pedido: ${formatDateTimeBR(order.dataInsercao)}`,
    margin,
    y
  );

  y += 5;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageWidth - margin, y);
  y += 7;

  // Two-column boxes: Loja & Fornecedor
  const colGap = 6;
  const colWidth = (contentWidth - colGap) / 2;
  const leftX = margin;
  const rightX = margin + colWidth + colGap;

  doc.setFontSize(8.5);
  const addrLines = doc.splitTextToSize(lojaEndereco, colWidth - 8);
  const fornNameLines = doc.splitTextToSize(fornecedorNome, colWidth - 8);
  const pixLines = supplier?.dadosPagamento
    ? doc.splitTextToSize(`Dados bancários / PIX: ${supplier.dadosPagamento}`, colWidth - 8)
    : [];

  const leftHeight = 31 + addrLines.length * 4;
  let rightHeight = 26 + fornNameLines.length * 4.2;
  if (supplier?.telefone) rightHeight += 4.5;
  if (supplier?.email) rightHeight += 4.5;
  if (pixLines.length > 0) rightHeight += pixLines.length * 4 + 1.5;

  const boxHeight = Math.max(leftHeight, rightHeight, 44);

  // Left card (Loja)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(leftX, y, colWidth, boxHeight, 2, 2, 'FD');

  let ly = y + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('UNIDADE / LOJA SOLICITANTE', leftX + 4, ly);

  ly += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text('Loja', leftX + 4, ly);
  doc.text('Local', leftX + colWidth / 2, ly);

  ly += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(order.loja, leftX + 4, ly);
  doc.setFont('helvetica', 'normal');
  doc.text(lojaLocal, leftX + colWidth / 2, ly);

  ly += 5.5;
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('CNPJ da Unidade', leftX + 4, ly);
  ly += 4;
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  doc.text(lojaCnpj, leftX + 4, ly);

  ly += 5.5;
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Endereço Completo', leftX + 4, ly);
  ly += 4;
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  doc.text(addrLines, leftX + 4, ly);

  // Right card (Fornecedor)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(rightX, y, colWidth, boxHeight, 2, 2, 'FD');

  let ry = y + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('DADOS DO FORNECEDOR CONTRATADO', rightX + 4, ry);

  ry += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text('Fornecedor', rightX + 4, ry);
  ry += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(fornNameLines, rightX + 4, ry);
  ry += fornNameLines.length * 4.2 + 1.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('CNPJ Fornecedor', rightX + 4, ry);
  ry += 4;
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  doc.text(fornecedorCnpj, rightX + 4, ry);
  ry += 5;

  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  if (supplier?.telefone) {
    doc.text(`Telefone: ${supplier.telefone}`, rightX + 4, ry);
    ry += 4.5;
  }
  if (supplier?.email) {
    doc.text(`E-mail: ${supplier.email}`, rightX + 4, ry);
    ry += 4.5;
  }
  if (pixLines.length > 0) {
    doc.text(pixLines, rightX + 4, ry);
  }

  y += boxHeight + 7;

  // Request Detail & Value Box
  const descWidth = contentWidth - 48;
  const descLines = doc.splitTextToSize(order.descricao || '—', descWidth);
  const detailBodyHeight = Math.max(22, 12 + descLines.length * 4.6);

  // Header strip
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, 8, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text('Detalhamento da Solicitação', margin + 4, y + 5.3);
  doc.text('Valor Autorizado', pageWidth - margin - 4, y + 5.3, {
    align: 'right',
  });

  // Body box
  doc.setFillColor(255, 255, 255);
  doc.rect(margin, y + 8, contentWidth, detailBodyHeight, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Classificação: ${order.classificacao}  ·  Chamado: ${
      order.chamado || 'Não informado'
    }`,
    margin + 4,
    y + 13.5
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(descLines, margin + 4, y + 19.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('VALOR TOTAL', pageWidth - margin - 4, y + 14, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(formatCurrencyBRL(order.valor), pageWidth - margin - 4, y + 20.5, {
    align: 'right',
  });

  y += 8 + detailBodyHeight + 7;

  // Additional info
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Solicitante / Responsável', margin, y);
  doc.text('Condição de Pagamento', margin + contentWidth / 2, y);

  y += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text(order.solicitante || 'Não informado', margin, y);
  doc.text(
    order.condicaoPagamento || 'Conforme cadastro / acordo comercial',
    margin + contentWidth / 2,
    y
  );

  if (order.observacoes) {
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Observações', margin, y);
    y += 4;
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    const obsLines = doc.splitTextToSize(order.observacoes, contentWidth);
    doc.text(obsLines, margin, y);
    y += obsLines.length * 4;
  }

  // Signatures
  const sigY = Math.max(y + 24, 245);
  const sigWidth = (contentWidth - 16) / 3;
  const sigLabels = [
    `Solicitante / Loja ${order.loja}`,
    'Aprovação / Compras Internas',
    'Recebimento / Conferência NF',
  ];

  doc.setDrawColor(148, 163, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);

  sigLabels.forEach((label, idx) => {
    const sx = margin + idx * (sigWidth + 8);
    doc.line(sx, sigY, sx + sigWidth, sigY);
    doc.text(label, sx + sigWidth / 2, sigY + 4.5, { align: 'center' });
  });

  return doc;
}

export function createOrderPdfBlobUrl(
  order: PurchaseOrder,
  store?: Store,
  supplier?: Supplier
): { blob: Blob; url: string; filename: string } {
  const doc = buildOrderPdfDoc(order, store, supplier);
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  return { blob, url, filename: getOrderPdfFilename(order) };
}

export function downloadOrderPdf(
  order: PurchaseOrder,
  store?: Store,
  supplier?: Supplier
): void {
  const doc = buildOrderPdfDoc(order, store, supplier);
  doc.save(getOrderPdfFilename(order));
}

export function buildConsolidatedPdfDoc(
  orders: PurchaseOrder[],
  consolidatedBySupplier: Array<{
    fornecedor: string;
    cnpj: string;
    qtd: number;
    total: number;
  }>,
  totalGeral: number
): jsPDF {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 12;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('Relatório Consolidado de Pedidos Internos', margin, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Emitido em ${formatDateTimeBR(new Date().toISOString())}`,
    margin,
    20.5
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Total Ativo', pageWidth - margin, 14, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(formatCurrencyBRL(totalGeral), pageWidth - margin, 20, {
    align: 'right',
  });

  autoTable(doc, {
    startY: 26,
    margin: { left: margin, right: margin },
    head: [['Fornecedor', 'CNPJ Fornecedor', 'Qtd. Pedidos', 'Valor Total']],
    body: consolidatedBySupplier.map((r) => [
      r.fornecedor,
      r.cnpj,
      String(r.qtd),
      formatCurrencyBRL(r.total),
    ]),
    styles: { fontSize: 8, cellPadding: 2.2 },
    headStyles: { fillColor: [241, 245, 249], textColor: [51, 65, 85] },
    columnStyles: {
      2: { halign: 'right' },
      3: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const afterFirstY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY ?? 60) + 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text('Relação Geral de Pedidos', margin, afterFirstY);

  autoTable(doc, {
    startY: afterFirstY + 3,
    margin: { left: margin, right: margin },
    head: [
      [
        'Data',
        'Chamado',
        'Loja',
        'Local',
        'Ordem de Compra',
        'Fornecedor',
        'CNPJ Fornecedor',
        'Situação',
        'Valor',
      ],
    ],
    body: orders.map((o) => [
      formatDateTimeBR(o.dataInsercao),
      o.chamado || '—',
      o.loja,
      o.local,
      o.ordemCompra || '—',
      o.fornecedor,
      o.cnpjFornecedor,
      o.status,
      formatCurrencyBRL(o.valor),
    ]),
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [241, 245, 249], textColor: [51, 65, 85] },
    columnStyles: {
      8: { halign: 'right', fontStyle: 'bold' },
    },
  });

  return doc;
}

export function createConsolidatedPdfBlobUrl(
  orders: PurchaseOrder[],
  consolidatedBySupplier: Array<{
    fornecedor: string;
    cnpj: string;
    qtd: number;
    total: number;
  }>,
  totalGeral: number
): { blob: Blob; url: string; filename: string } {
  const doc = buildConsolidatedPdfDoc(
    orders,
    consolidatedBySupplier,
    totalGeral
  );
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  return {
    blob,
    url,
    filename: 'relatorio-consolidado-pedidos.pdf',
  };
}

export function downloadConsolidatedPdf(
  orders: PurchaseOrder[],
  consolidatedBySupplier: Array<{
    fornecedor: string;
    cnpj: string;
    qtd: number;
    total: number;
  }>,
  totalGeral: number
): void {
  const doc = buildConsolidatedPdfDoc(
    orders,
    consolidatedBySupplier,
    totalGeral
  );
  doc.save('relatorio-consolidado-pedidos.pdf');
}

export function buildOrderWhatsAppText(
  order: PurchaseOrder,
  store?: Store,
  supplier?: Supplier
): string {
  const lojaCnpj = store?.cnpj || order.lojaCnpj || 'Não informado';
  const lojaEndereco = store?.endereco || order.lojaEndereco || 'Não informado';
  const lojaLocal = store ? `${store.cidade} - ${store.uf}` : order.local;
  const fornecedorNome = supplier?.nome || order.fornecedor;
  const fornecedorCnpj = supplier?.cnpj || order.cnpjFornecedor;

  return [
    '*RELATÓRIO FINAL — PEDIDO INTERNO*',
    `• *Chamado:* ${order.chamado || 'Não informado'}`,
    `• *Ordem de Compra:* ${order.ordemCompra || 'Não informada'}`,
    `• *Situação:* ${order.status}`,
    `• *Classificação:* ${order.classificacao}`,
    `• *Data:* ${formatDateTimeBR(order.dataInsercao)}`,
    '',
    '*LOJA SOLICITANTE*',
    `• *Loja:* ${order.loja} (${lojaLocal})`,
    `• *CNPJ:* ${lojaCnpj}`,
    `• *Endereço:* ${lojaEndereco}`,
    '',
    '*FORNECEDOR*',
    `• *Empresa:* ${fornecedorNome}`,
    `• *CNPJ:* ${fornecedorCnpj}`,
    supplier?.dadosPagamento ? `• *Pagamento / PIX:* ${supplier.dadosPagamento}` : '',
    '',
    '*DESCRIÇÃO DA SOLICITAÇÃO*',
    order.descricao,
    '',
    `*VALOR AUTORIZADO:* ${formatCurrencyBRL(order.valor)}`,
  ]
    .filter((line, idx, arr) => {
      if (line !== '') return true;
      return arr[idx - 1] !== '';
    })
    .join('\n');
}

export function buildConsolidatedWhatsAppText(
  ordersCount: number,
  totalGeral: number,
  consolidatedBySupplier: Array<{
    fornecedor: string;
    cnpj: string;
    qtd: number;
    total: number;
  }>
): string {
  const topLines = consolidatedBySupplier
    .slice(0, 12)
    .map(
      (r) =>
        `• ${r.fornecedor} (${r.qtd} ped.): *${formatCurrencyBRL(r.total)}*`
    );

  return [
    '*RELATÓRIO CONSOLIDADO DE PEDIDOS INTERNOS*',
    `• *Data de emissão:* ${formatDateTimeBR(new Date().toISOString())}`,
    `• *Total de pedidos:* ${ordersCount}`,
    `• *Valor Total Ativo:* ${formatCurrencyBRL(totalGeral)}`,
    '',
    '*RESUMO POR FORNECEDOR*',
    ...topLines,
    consolidatedBySupplier.length > 12
      ? `_...e mais ${consolidatedBySupplier.length - 12} fornecedor(es) no PDF completo._`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildWhatsAppUrl(phoneRaw: string, text: string): string {
  let digits = phoneRaw.replace(/\D/g, '');
  if (digits.length >= 10 && digits.length <= 11 && !digits.startsWith('55')) {
    digits = `55${digits}`;
  }
  const encodedText = encodeURIComponent(text);
  if (digits.length >= 12) {
    return `https://wa.me/${digits}?text=${encodedText}`;
  }
  return `https://wa.me/?text=${encodedText}`;
}

export function downloadEmergencyFormPdf(
  order: PurchaseOrder,
  form: {
    tituloDemanda: string;
    valorEstimado: string;
    empresaContratante: string;
    fornecedor: string;
    justificativaTecnica: string;
    aprovadoresIndicados: string;
  }
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Prezado Felipe !', margin, y);

  y += 7;
  const introText = `Segue formulário de compra EMERGENCIAL para ${form.tituloDemanda.trim()} , PARA SUA AVALIAÇÃO E APROVAÇÃO`;
  const introLines = doc.splitTextToSize(introText, contentWidth);
  doc.text(introLines, margin, y);
  y += introLines.length * 5 + 3;

  const policyHeader =
    'Em conformidade com Política de Compras – Grupo: Studio Z, Ouze, Calcred, Calinsurance e Z&M';
  const policyHeaderLines = doc.splitTextToSize(policyHeader, contentWidth);
  doc.text(policyHeaderLines, margin, y);
  y += policyHeaderLines.length * 5 + 4;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 9.5,
      textColor: [15, 23, 42],
      lineColor: [15, 23, 42],
      lineWidth: 0.3,
      cellPadding: 3,
      valign: 'top',
    },
    body: [
      [
        `Título da demanda (descrição básica): ${form.tituloDemanda.trim()}`,
      ],
      [
        `Valor total estimado da contratação (por empresa):\n\n${form.valorEstimado.trim()}`,
      ],
      [
        `Empresa(s) contratante(s) (Studio Z | Ouze | Calcred | Calinsurance | Z&M):\n\n${form.empresaContratante.trim() || 'Studio Z'}`,
      ],
      [
        `Fornecedor (quando já definido tecnicamente):\n\n${form.fornecedor.trim()}`,
      ],
      [
        'MODALIDADES ESPECIAIS DE COMPRA (assinalar opção correspondente):\nCompra Emergencial – Compras de materiais, bens e serviços em caráter de urgência, sob riscos de comprometer a operação do negócio, segurança de colaboradores diretos e indiretos, clientes e civis, além da contenção de danos fiscais, econômicos e ambientais.',
      ],
      [
        `Justificativa técnica para a utilização de modalidade especial de compra:\n\n${form.justificativaTecnica.trim() || ''}`,
      ],
    ],
  });

  y =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY || y + 90) + 4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Aprovadores conforme Política', margin, y);
  y += 4;

  const halfWidth = (contentWidth - 4) / 2;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin + halfWidth + 4 },
    tableWidth: halfWidth,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      textColor: [15, 23, 42],
      lineColor: [15, 23, 42],
      lineWidth: 0.25,
      cellPadding: 2,
    },
    headStyles: {
      fillColor: [248, 250, 252],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    head: [['Compras por Especialidade', 'Aprovador:']],
    body: [
      ['Até R$ 50.000,00', 'Diretor da Área Solicitante'],
      [
        'R$ 50.000,01 a R$ 100.000,00',
        'Diretor da Área Solicitante + Diretor Financeiro',
      ],
      [
        'Acima de R$ 100.000,00',
        'Diretor da Área Solicitante + Diretor Financeiro + CEO',
      ],
    ],
  });

  const leftEndY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY || y + 40;

  autoTable(doc, {
    startY: y,
    margin: { left: margin + halfWidth + 4, right: margin },
    tableWidth: halfWidth,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      textColor: [15, 23, 42],
      lineColor: [15, 23, 42],
      lineWidth: 0.25,
      cellPadding: 2,
    },
    headStyles: {
      fillColor: [248, 250, 252],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    head: [['Compras Emergenciais', 'Aprovador:']],
    body: [
      ['Até R$ 10.000,00', 'Gerente da área requisitante'],
      ['De R$ 10.000,01 a R$ 50.000,00', 'Diretor da área requisitante'],
      [
        'Acima de R$ 50.000,00',
        'Diretor da área requisitante + Diretor Financeiro',
      ],
    ],
  });

  const rightEndY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY || y + 40;

  y = Math.max(leftEndY, rightEndY) + 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    'Aprovador(es) da demanda de compra na modalidade indicada:',
    margin,
    y
  );
  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.text(form.aprovadoresIndicados.trim() || 'Felipe Araujo.', margin, y);

  doc.save(`formulario-emergencial-loja-${safeSlug(order.loja || 'pedido')}.pdf`);
}
