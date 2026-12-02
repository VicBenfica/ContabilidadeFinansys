import { Injectable, inject, signal } from '@angular/core';
import { Observable, map } from 'rxjs';
import { LancamentosService } from './lancamentos.service';
import { RelatoriosService } from './relatorios.service';

export interface DocumentoExportacao {
  titulo: string;
  colunas: string[];
  linhas: (string | number)[][];
}

export interface RelatorioPreparado {
  empresaId: number;
  periodo: string;
  documento: DocumentoExportacao;
  conta?: string;
}

@Injectable({ providedIn: 'root' })
export class ExportacaoService {
  private readonly lancamentos = inject(LancamentosService);
  private readonly relatorios = inject(RelatoriosService);

  private readonly drePreparada = signal<RelatorioPreparado | null>(null);
  private readonly balancetePreparado = signal<RelatorioPreparado | null>(null);
  private readonly balancoPreparado = signal<RelatorioPreparado | null>(null);
  private readonly razaoPreparado = signal<RelatorioPreparado | null>(null);
  private readonly dfcPreparada = signal<RelatorioPreparado | null>(null);

  gerarDiario(empresaId: number, mes: string): DocumentoExportacao {
    const registros = this.lancamentos
      .lancamentos()
      .filter((item) => item.data.slice(0, 7) === mes)
      .sort(
        (a, b) =>
          a.data.localeCompare(b.data) || Number(a.numero) - Number(b.numero),
      );

    return {
      titulo: 'Livro Diário',
      colunas: ['Nº', 'Data', 'Histórico', 'Código', 'Conta', 'Débito', 'Crédito'],
      linhas: registros.flatMap((item) =>
        item.partidas.map((partida) => [
          `#${item.numero}`,
          item.data.split('-').reverse().join('/'),
          item.historico,
          partida.contaCodigo || partida.codigo || '',
          partida.conta,
          partida.natureza === 'Débito' ? partida.valor : '',
          partida.natureza === 'Crédito' ? partida.valor : '',
        ]),
      ),
    };
  }

  prepararDre(empresaId: number, periodo: string, documento: DocumentoExportacao): void {
    this.drePreparada.set({ empresaId, periodo, documento });
  }

  obterDre(empresaId: number): RelatorioPreparado | null {
    const dados = this.drePreparada();
    return dados?.empresaId === empresaId ? dados : null;
  }

  prepararBalancete(empresaId: number, periodo: string, documento: DocumentoExportacao): void {
    this.balancetePreparado.set({ empresaId, periodo, documento });
  }

  obterBalancete(empresaId: number): RelatorioPreparado | null {
    const dados = this.balancetePreparado();
    return dados?.empresaId === empresaId ? dados : null;
  }

  prepararBalancoPatrimonial(
    empresaId: number,
    periodo: string,
    documento: DocumentoExportacao,
  ): void {
    this.balancoPreparado.set({ empresaId, periodo, documento });
  }

  obterBalancoPatrimonial(empresaId: number): RelatorioPreparado | null {
    const dados = this.balancoPreparado();
    return dados?.empresaId === empresaId ? dados : null;
  }

  prepararRazao(
    empresaId: number,
    periodo: string,
    documento: DocumentoExportacao,
    conta?: string,
  ): void {
    this.razaoPreparado.set({ empresaId, periodo, documento, conta });
  }

  obterRazao(empresaId: number): RelatorioPreparado | null {
    const dados = this.razaoPreparado();
    return dados?.empresaId === empresaId ? dados : null;
  }

  gerarRazaoApi(
    empresaId: number,
    contaCodigo: string,
    dataInicio: string,
    dataFim: string,
  ): Observable<{ conta: string; documento: DocumentoExportacao }> {
    return this.relatorios
      .obterLivroRazao({ contaCodigo, dataInicio, dataFim }, empresaId)
      .pipe(
        map((razao) => {
          const contaFormatada = razao.conta.nome
            ? `${razao.conta.codigo} - ${razao.conta.nome}`
            : razao.conta.codigo;

          return {
            conta: contaFormatada,
            documento: {
              titulo: `Livro Razão - ${contaFormatada}`,
              colunas: ['Nº', 'Data', 'Histórico', 'Débito', 'Crédito', 'Saldo (+D / −C)'],
              linhas: [
                ['', '', 'Saldo inicial', '', '', razao.saldoAnterior],
                ...razao.movimentos.map((item) => [
                  `#${item.numero}`,
                  item.data.split('-').reverse().join('/'),
                  item.historico,
                  item.debito || '',
                  item.credito || '',
                  item.saldo,
                ]),
                [
                  '',
                  '',
                  'Totais do período e saldo final',
                  razao.totalDebitos,
                  razao.totalCreditos,
                  razao.saldoFinal,
                ],
              ],
            },
          };
        }),
      );
  }

  gerarBalancoApi(empresaId: number, dataBase?: string): Observable<DocumentoExportacao> {
    return this.relatorios.obterBalancoPatrimonial(dataBase, empresaId).pipe(
      map((bp) => ({
        titulo: 'Balanço Patrimonial',
        colunas: ['Grupo', 'Código', 'Conta contábil', 'Saldo'],
        linhas: [
          ...bp.ativo.map((c) => ['Ativo', c.codigo, c.nome, c.saldo]),
          ['Ativo', '', 'Total do Ativo', bp.totalAtivo],
          ...bp.passivo.map((c) => ['Passivo', c.codigo, c.nome, c.saldo]),
          ['Passivo', '', 'Total do Passivo', bp.totalPassivo],
          ...bp.patrimonioLiquido.map((c) => ['Patrimônio Líquido', c.codigo, c.nome, c.saldo]),
          ['Patrimônio Líquido', '', 'Resultado do Exercício', bp.resultadoExercicio],
          ['Passivo + PL', '', 'Total do Passivo e PL', bp.totalPassivoEPl],
        ],
      })),
    );
  }

  prepararDfc(empresaId: number, periodo: string, documento: DocumentoExportacao): void {
    this.dfcPreparada.set({ empresaId, periodo, documento });
  }

  obterDfc(empresaId: number): RelatorioPreparado | null {
    const dados = this.dfcPreparada();
    return dados?.empresaId === empresaId ? dados : null;
  }

  async baixarExcel(
    documento: DocumentoExportacao,
    empresa: string,
    periodo: string,
    opcoes?: {
      nomeArquivo: string;
      larguras: number[];
      colunasMonetarias: number[];
    },
  ): Promise<void> {
    // O bundle CommonJS para navegador pode expor Workbook apenas em default.
    const exceljs = await import('exceljs');
    const { Workbook } = exceljs.default ?? exceljs;
    const arquivo = new Workbook();
    const planilha = arquivo.addWorksheet(documento.titulo.slice(0, 31));

    planilha.addRow(['Empresa', empresa]);
    planilha.addRow(['Período', periodo]);
    planilha.addRow(documento.colunas);
    planilha.addRows(documento.linhas);

    planilha.getRow(3).font = { bold: true };
    planilha.views = [{ state: 'frozen', ySplit: 3 }];

    const larguras = opcoes?.larguras ?? [10, 14, 48, 12, 35, 16, 16];
    larguras.forEach((largura, i) => {
      planilha.getColumn(i + 1).width = largura;
    });

    for (const coluna of opcoes?.colunasMonetarias ?? [6, 7]) {
      planilha.getColumn(coluna).numFmt = '"R\$" #,##0.00';
    }

    const buffer = await arquivo.xlsx.writeBuffer();
    const blob = new Blob([new Uint8Array(buffer)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = opcoes?.nomeArquivo ?? `relatorio-${periodo}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
