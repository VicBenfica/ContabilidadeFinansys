import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { Card } from '../../shared/components/card/card';
import { EmpresasService } from '../../shared/services/empresas.service';
import { RelatoriosService } from '../../shared/services/relatorios.service';
import {
  ExportacaoService,
  type DocumentoExportacao,
} from '../../shared/services/exportacao.service';

export interface LinhaComposicaoResultado {
  contaGrupo: string;
  descricao: string;
  total: number;
  redutora?: boolean;
}

@Component({
  selector: 'app-dre',
  standalone: true,
  imports: [Card, CurrencyPipe, FormsModule, RouterLink, RouterLinkActive],
  templateUrl: './dre.html',
  styleUrl: './dre.css',
})
export class Dre {
  private readonly exportacao = inject(ExportacaoService);
  private readonly relatoriosService = inject(RelatoriosService);
  private readonly router = inject(Router);

  readonly empresa = inject(EmpresasService).selecionada;

  private readonly hoje = new Date();
  filtros = {
    dataInicial: `${this.hoje.getFullYear()}-${String(this.hoje.getMonth() + 1).padStart(2, '0')}-01`,
    dataFinal: this.hoje.toISOString().slice(0, 10),
  };

  readonly filtrosAplicados = signal({ ...this.filtros });

  gerandoExcel = false;
  erroExportacao = '';

  readonly receitaVendas = signal(0);
  readonly cmv = signal(0);
  readonly despesasOperacionais = signal(0);

  constructor() {
    effect(() => {
      const emp = this.empresa();
      if (emp?.id) {
        this.carregarDre(emp.id);
      } else {
        this.receitaVendas.set(0);
        this.cmv.set(0);
        this.despesasOperacionais.set(0);
      }
    });
  }

  private carregarDre(empresaId: number): void {
    const f = this.filtrosAplicados();
    this.relatoriosService
      .obterDre({ dataInicio: f.dataInicial, dataFim: f.dataFinal }, empresaId)
      .subscribe({
        next: (dre) => {
          this.receitaVendas.set(dre.totalReceitas);
          this.cmv.set(dre.totalCustos);
          this.despesasOperacionais.set(dre.totalDespesas);
        },
        error: (err) => {
          this.erroExportacao =
            err.error?.mensagem || err.error?.erro || 'Erro ao carregar a DRE.';
        },
      });
  }

  readonly resultadoBruto = computed(
    () => this.receitaVendas() - this.cmv(),
  );

  readonly lucroPeriodo = computed(
    () => this.resultadoBruto() - this.despesasOperacionais(),
  );

  readonly composicaoResultado = computed<LinhaComposicaoResultado[]>(() => [
    {
      contaGrupo: '4 · Receitas operacionais',
      descricao: 'Receitas apuradas no período',
      total: this.receitaVendas(),
    },
    {
      contaGrupo: '5 · Custos (CMV / CSP)',
      descricao: 'Custo das mercadorias vendidas e serviços prestados',
      total: this.cmv(),
      redutora: true,
    },
    {
      contaGrupo: 'Resultado bruto',
      descricao: 'Receita menos custos',
      total: this.resultadoBruto(),
    },
    {
      contaGrupo: '6 · Despesas operacionais',
      descricao: 'Despesas incorridas no período',
      total: this.despesasOperacionais(),
      redutora: true,
    },
    {
      contaGrupo: this.lucroPeriodo() >= 0 ? 'Lucro líquido do período' : 'Prejuízo líquido do período',
      descricao: 'Resultado líquido apurado',
      total: this.lucroPeriodo(),
    },
  ]);

  aplicarFiltros(): void {
    if (
      !this.filtros.dataInicial ||
      !this.filtros.dataFinal ||
      this.filtros.dataInicial > this.filtros.dataFinal
    ) {
      this.erroExportacao = 'Informe um período válido.';
      return;
    }

    this.erroExportacao = '';
    this.filtrosAplicados.set({ ...this.filtros });
    const emp = this.empresa();
    if (emp?.id) {
      this.carregarDre(emp.id);
    }
  }

  private montarDocumento(): DocumentoExportacao {
    const filtros = this.filtrosAplicados();

    return {
      titulo: `DRE - ${filtros.dataInicial} a ${filtros.dataFinal}`,
      colunas: ['Conta / grupo', 'Descrição', 'Total'],
      linhas: this.composicaoResultado().map((item) => [
        item.contaGrupo,
        item.descricao,
        item.redutora ? -item.total : item.total,
      ]),
    };
  }

  private periodoExportacao(): string {
    const filtros = this.filtrosAplicados();
    return `${filtros.dataInicial} a ${filtros.dataFinal}`;
  }

  async abrirExportacao(formato: 'pdf' | 'xlsx'): Promise<void> {
    const empresa = this.empresa();

    if (!empresa) {
      this.erroExportacao = 'Selecione uma empresa antes de exportar.';
      return;
    }

    const filtros = this.filtrosAplicados();

    if (
      !filtros.dataInicial ||
      !filtros.dataFinal ||
      filtros.dataInicial > filtros.dataFinal
    ) {
      this.erroExportacao = 'Informe um período válido.';
      return;
    }

    const documento = this.montarDocumento();
    const periodo = this.periodoExportacao();

    this.erroExportacao = '';
    this.exportacao.prepararDre(empresa.id, periodo, documento);

    await this.router.navigate(['/relatorios/dre/exportar'], {
      queryParams: {
        tipo: 'dre',
        formato,
      },
    });
  }

  gerarPdf(): void {
    void this.abrirExportacao('pdf');
  }

  exportarExcel(): void {
    void this.abrirExportacao('xlsx');
  }
}