import { Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { Card } from '../../shared/components/card/card';
import { EmpresasService } from '../../shared/services/empresas.service';
import { PlanoContasService } from '../../shared/services/plano-contas.service';
import { LancamentosService } from '../../shared/services/lancamentos.service';
import { ArquivoProntoService } from '../../shared/services/arquivo-pronto.service';
import {
  ExportacaoService,
  type DocumentoExportacao,
  type RelatorioPreparado,
} from '../../shared/services/exportacao.service';

@Component({
  selector: 'app-exportacoes',
  standalone: true,
  imports: [Card, FormsModule, RouterLink],
  templateUrl: './exportacoes.html',
  styleUrl: './exportacoes.css',
})
export class Exportacoes {
  private readonly rota = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly exportacao = inject(ExportacaoService);
  private readonly planoService = inject(PlanoContasService);
  private readonly lancamentosService = inject(LancamentosService);
  private readonly arquivoPronto = inject(ArquivoProntoService);

  readonly empresa = inject(EmpresasService).selecionada;

  private readonly parametros = toSignal(this.rota.queryParamMap, {
    initialValue: this.rota.snapshot.queryParamMap,
  });

  mes = new Date().toISOString().slice(0, 7);

  formato: 'pdf' | 'xlsx' =
    this.parametros().get('formato') === 'xlsx' ? 'xlsx' : 'pdf';

  gerando = false;
  erroExportacao = '';

  private readonly documentoRemoto = signal<DocumentoExportacao | null>(null);
  private readonly razaoRemota = signal<{ conta: string; documento: DocumentoExportacao } | null>(
    null,
  );

  private readonly moeda = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

  constructor() {
    effect(() => {
      const emp = this.empresa();
      if (!emp?.id) return;

      if (this.planoService.contas().length === 0) {
        this.planoService.listar(emp.id).subscribe();
      }
      if (this.lancamentosService.lancamentos().length === 0 && !this.lancamentosService.carregando()) {
        this.lancamentosService.listar({}, emp.id).subscribe();
      }
    });

    effect(() => {
      const emp = this.empresa();
      const params = this.parametros();
      const tipoAtual = this.tipo;

      if (!emp?.id) {
        this.documentoRemoto.set(null);
        this.razaoRemota.set(null);
        return;
      }

      if (tipoAtual === 'razao' && !this.exportacao.obterRazao(emp.id)) {
        const conta = params.get('conta') ?? '';
        const inicio = params.get('inicio') ?? '';
        const fim = params.get('fim') ?? '';
        if (conta && inicio && fim) {
          this.exportacao.gerarRazaoApi(emp.id, conta, inicio, fim).subscribe({
            next: (res) => this.razaoRemota.set(res),
            error: () => this.razaoRemota.set(null),
          });
        }
      } else if (
        tipoAtual === 'balanco-patrimonial' &&
        !this.exportacao.obterBalancoPatrimonial(emp.id)
      ) {
        const dataBase = params.get('dataBase') ?? undefined;
        this.exportacao.gerarBalancoApi(emp.id, dataBase).subscribe({
          next: (doc) => this.documentoRemoto.set(doc),
          error: () => this.documentoRemoto.set(null),
        });
      }
    });
  }

  get tipo(): string {
    const tipoParametro = this.parametros().get('tipo');
    if (tipoParametro) return tipoParametro;

    const caminho = this.router.url.split('?')[0];

    if (caminho === '/relatorios/balancete/exportar') return 'balancete';
    if (caminho === '/relatorios/balanco-patrimonial/exportar') return 'balanco-patrimonial';
    if (caminho === '/relatorios/dre/exportar') return 'dre';
    if (caminho === '/relatorios/dfc/exportar') return 'dfc';
    if (caminho === '/livro-razao/exportar') return 'razao';
    if (caminho === '/livro-diario/exportar') return 'diario';
    if (caminho === '/plano-contas/exportar') return 'plano-contas';

    return 'consolidado';
  }

  get modoPlanoContas(): boolean {
    return this.tipo === 'plano-contas';
  }

  get modoBalancoPatrimonial(): boolean {
    return this.tipo === 'balanco-patrimonial';
  }

  get modoRazao(): boolean {
    return this.tipo === 'razao';
  }

  get modoBalancete(): boolean {
    return this.tipo === 'balancete';
  }

  get modoDre(): boolean {
    return this.tipo === 'dre';
  }

  get modoDfc(): boolean {
    return this.tipo === 'dfc';
  }

  get consolidado(): boolean {
    return ![
      'diario',
      'razao',
      'plano-contas',
      'balancete',
      'balanco-patrimonial',
      'dre',
      'dfc',
    ].includes(this.tipo);
  }

  get nomeRelatorio(): string {
    if (this.modoPlanoContas) return 'Plano de Contas';
    if (this.modoRazao) return 'Livro Razão';
    if (this.modoBalancete) return 'Balancete de Verificação';
    if (this.modoBalancoPatrimonial) return 'Balanço Patrimonial';
    if (this.modoDre) return 'DRE';
    if (this.modoDfc) return 'DFC';
    if (this.tipo === 'diario') return 'Livro Diário';

    return 'Relatório Contábil Consolidado';
  }

  get origemExportacao(): string {
    if (this.modoPlanoContas) return '/plano-contas';
    if (this.modoRazao) return '/livro-razao';
    if (this.modoBalancete) return '/relatorios/balancete';
    if (this.modoBalancoPatrimonial) return '/relatorios/balanco-patrimonial';
    if (this.modoDre) return '/relatorios/dre';
    if (this.modoDfc) return '/relatorios/dfc';
    if (this.tipo === 'diario') return '/livro-diario';

    return '/home';
  }

  get inicioRazao(): string {
    return this.parametros().get('inicio') ?? '';
  }

  get fimRazao(): string {
    return this.parametros().get('fim') ?? '';
  }

  get balanceteExportado(): RelatorioPreparado | null {
    const empresa = this.empresa();
    if (!this.modoBalancete || !empresa) return null;
    return this.exportacao.obterBalancete(empresa.id);
  }

  get balancoExportado(): RelatorioPreparado | null {
    const empresa = this.empresa();
    if (!this.modoBalancoPatrimonial || !empresa) return null;
    return this.exportacao.obterBalancoPatrimonial(empresa.id);
  }

  get dreExportada(): RelatorioPreparado | null {
    const empresa = this.empresa();
    if (!this.modoDre || !empresa) return null;
    return this.exportacao.obterDre(empresa.id);
  }

  get dfcExportada(): RelatorioPreparado | null {
    const empresa = this.empresa();
    if (!this.modoDfc || !empresa) return null;
    return this.exportacao.obterDfc(empresa.id);
  }

  get razaoExportado(): RelatorioPreparado | null {
    const empresa = this.empresa();
    if (!this.modoRazao || !empresa) return null;

    const preparado = this.exportacao.obterRazao(empresa.id);
    if (preparado) return preparado;

    const remoto = this.razaoRemota();
    if (!remoto) return null;

    const periodo =
      this.inicioRazao && this.fimRazao
        ? `${this.formatarData(this.inicioRazao)} a ${this.formatarData(this.fimRazao)}`
        : 'Período não informado';

    return {
      empresaId: empresa.id,
      periodo,
      conta: remoto.conta,
      documento: remoto.documento,
    };
  }

  get periodoExibido(): string {
    if (this.modoBalancete) {
      return this.balanceteExportado?.periodo ?? 'Período não disponível';
    }

    if (this.modoBalancoPatrimonial) {
      return (
        this.balancoExportado?.periodo ??
        (this.parametros().get('dataBase') || 'Posição atual')
      );
    }

    if (this.modoDre) {
      return this.dreExportada?.periodo ?? 'Período não disponível';
    }

    if (this.modoDfc) {
      return this.dfcExportada?.periodo ?? 'Período não disponível';
    }

    if (this.modoRazao) {
      if (this.razaoExportado?.periodo) return this.razaoExportado.periodo;
      if (!this.inicioRazao || !this.fimRazao) return 'Período não informado';
      return `${this.formatarData(this.inicioRazao)} a ${this.formatarData(this.fimRazao)}`;
    }

    return this.mes;
  }

  formatarData(data: string): string {
    return data.split('-').reverse().join('/');
  }

  get documento(): DocumentoExportacao | null {
    const empresa = this.empresa();
    if (!empresa) return null;

    if (this.modoPlanoContas) {
      return {
        titulo: 'Plano de Contas',
        colunas: ['Código', 'Conta contábil', 'Grupo', 'Subgrupo', 'Tipo'],
        linhas: this.planoService.contas().map((conta) => [
          conta.codigo,
          conta.nome,
          conta.grupo,
          conta.subgrupo,
          conta.tipo,
        ]),
      };
    }

    if (this.modoRazao) {
      return this.razaoExportado?.documento ?? null;
    }

    if (this.modoBalancete) {
      return this.balanceteExportado?.documento ?? null;
    }

    if (this.modoBalancoPatrimonial) {
      return this.balancoExportado?.documento ?? this.documentoRemoto();
    }

    if (this.modoDre) {
      return this.dreExportada?.documento ?? null;
    }

    if (this.modoDfc) {
      return this.dfcExportada?.documento ?? null;
    }

    if (!this.mes) return null;

    if (this.tipo === 'diario') {
      return this.exportacao.gerarDiario(empresa.id, this.mes);
    }

    const diario = this.exportacao.gerarDiario(empresa.id, this.mes);

    if (diario.linhas.length > 0) {
      return {
        ...diario,
        titulo: 'Prévia do relatório contábil consolidado',
      };
    }

    return {
      titulo: 'Prévia do relatório contábil consolidado',
      colunas: ['Código', 'Conta contábil', 'Grupo', 'Subgrupo', 'Tipo'],
      linhas: this.planoService.contas().map((conta) => [
        conta.codigo,
        conta.nome,
        conta.grupo,
        conta.subgrupo,
        conta.tipo,
      ]),
    };
  }

  async gerarCSV(): Promise<void> {
    const relatorio = this.documento;
    const empresa = this.empresa();

    if (!this.modoPlanoContas || !empresa || !relatorio?.linhas.length || this.gerando) {
      return;
    }

    this.gerando = true;
    this.erroExportacao = '';

    try {
      const escapar = (valor: string | number): string => {
        let texto = String(valor ?? '');
        if (/^\s*[=+\-@\t\r]/.test(texto)) {
          texto = "'" + texto;
        }
        return `"${texto.replace(/"/g, '""')}"`;
      };

      const linhas = [relatorio.colunas, ...relatorio.linhas];
      const csv = '\uFEFF' + linhas.map((linha) => linha.map(escapar).join(';')).join('\r\n');

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');

      try {
        link.href = url;
        link.download = `plano-de-contas-${empresa.id}.csv`;
        document.body.appendChild(link);
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }

      await this.arquivoPronto.abrir('Plano de Contas', 'CSV', '/plano-contas');
    } catch (erro) {
      console.error(erro);
      this.erroExportacao = 'Não foi possível gerar o arquivo CSV.';
    } finally {
      this.gerando = false;
    }
  }

  formatarCelula(valor: string | number): string {
    return typeof valor === 'number' ? this.moeda.format(valor) : valor;
  }

  async gerarArquivo(): Promise<void> {
    const relatorio = this.documento;
    const empresa = this.empresa();

    if (!empresa || !relatorio || relatorio.linhas.length === 0 || this.gerando) {
      return;
    }

    this.erroExportacao = '';

    if (this.modoPlanoContas) {
      await this.gerarCSV();
      return;
    }

    if (this.consolidado || this.formato === 'pdf') {
      window.print();
      return;
    }

    this.gerando = true;

    try {
      await this.exportacao.baixarExcel(
        relatorio,
        empresa.nomeFantasia,
        this.periodoExibido,
        this.modoRazao
          ? {
              nomeArquivo: `livro-razao-${this.inicioRazao || this.mes}-a-${this.fimRazao || this.mes}.xlsx`,
              larguras: [10, 14, 48, 16, 16, 20],
              colunasMonetarias: [4, 5, 6],
            }
          : this.modoBalancete
            ? {
                nomeArquivo: `balancete-verificacao-${this.mes}.xlsx`,
                larguras: [42, 20, 20, 20, 20],
                colunasMonetarias: [2, 3, 4],
              }
            : this.modoBalancoPatrimonial
              ? {
                  nomeArquivo: `balanco-patrimonial-${this.mes}.xlsx`,
                  larguras: [22, 14, 42, 20],
                  colunasMonetarias: [4],
                }
              : this.modoDre
                ? {
                    nomeArquivo: `dre-${this.mes}.xlsx`,
                    larguras: [48, 20],
                    colunasMonetarias: [2],
                  }
                : this.modoDfc
                  ? {
                      nomeArquivo: `dfc-${this.mes}.xlsx`,
                      larguras: [20, 48, 20],
                      colunasMonetarias: [3],
                    }
                  : undefined,
      );

      await this.arquivoPronto.abrir(
        this.nomeRelatorio,
        'Excel (.xlsx)',
        this.origemExportacao,
      );
    } catch (erro) {
      console.error(erro);
      this.erroExportacao = 'Não foi possível gerar o Excel. Tente novamente.';
    } finally {
      this.gerando = false;
    }
  }
}