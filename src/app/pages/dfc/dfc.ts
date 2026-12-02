import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';

import { Card } from '../../shared/components/card/card';
import {
  ExportacaoService,
  type DocumentoExportacao,
} from '../../shared/services/exportacao.service';
import { EmpresasService } from '../../shared/services/empresas.service';
import { LancamentosService } from '../../shared/services/lancamentos.service';
import { PlanoContasService } from '../../shared/services/plano-contas.service';

export interface LinhaMovimentoCaixa {
  id: string;
  grupo: 'Operacional' | 'Investimento' | 'Financiamento';
  movimento: string;
  valor: number;
}

@Component({
  selector: 'app-dfc',
  standalone: true,
  imports: [Card, CurrencyPipe, FormsModule, RouterLink, RouterLinkActive],
  templateUrl: './dfc.html',
  styleUrl: './dfc.css',
})
export class Dfc {
  private readonly exportacao = inject(ExportacaoService);
  private readonly lancamentosService = inject(LancamentosService);
  private readonly planoContasService = inject(PlanoContasService);
  private readonly router = inject(Router);

  readonly empresa = inject(EmpresasService).selecionada;

  private readonly hoje = new Date();
  filtros = {
    dataInicial: `${this.hoje.getFullYear()}-${String(this.hoje.getMonth() + 1).padStart(2, '0')}-01`,
    dataFinal: this.hoje.toISOString().slice(0, 10),
  };

  readonly filtrosAplicados = signal({ ...this.filtros });
  erroExportacao = '';

  constructor() {
    effect(() => {
      const emp = this.empresa();
      if (emp?.id && this.lancamentosService.lancamentos().length === 0) {
        this.lancamentosService.listar({}, emp.id).subscribe();
      }
    });
  }

  private isContaCaixa(codigo: string, nome: string): boolean {
    const n = nome.toLowerCase();
    return (
      codigo.startsWith('1.1.01') ||
      codigo.startsWith('1.1.02') ||
      n.includes('caixa') ||
      n.includes('banco')
    );
  }

  readonly caixaInicio = computed(() => {
    const inicio = this.filtrosAplicados().dataInicial;
    let saldo = 0;
    for (const l of this.lancamentosService.lancamentos()) {
      if (inicio && l.data >= inicio) continue;
      for (const p of l.partidas) {
        if (this.isContaCaixa(p.contaCodigo, p.conta)) {
          saldo += p.natureza === 'Débito' ? p.valor : -p.valor;
        }
      }
    }
    return Number(saldo.toFixed(2));
  });

  readonly movimentos = computed<LinhaMovimentoCaixa[]>(() => {
    const { dataInicial, dataFinal } = this.filtrosAplicados();
    const lista: LinhaMovimentoCaixa[] = [];

    for (const l of this.lancamentosService.lancamentos()) {
      if (dataInicial && l.data < dataInicial) continue;
      if (dataFinal && l.data > dataFinal) continue;

      let deltaCaixa = 0;
      for (const p of l.partidas) {
        if (this.isContaCaixa(p.contaCodigo, p.conta)) {
          deltaCaixa += p.natureza === 'Débito' ? p.valor : -p.valor;
        }
      }

      if (Math.abs(deltaCaixa) >= 0.01) {
        // O grupo cadastrado prevalece sobre a numeração, que varia entre planos.
        const contemPl = l.partidas.some((p) => {
          const conta = this.planoContasService.contas().find((c) => c.codigo === p.contaCodigo);
          return conta
            ? conta.grupo === 'Patrimônio Líquido'
            : p.contaCodigo.startsWith('3');
        });
        const contemImobilizado = l.partidas.some((p) => p.contaCodigo.startsWith('1.2'));
        const grupo: 'Operacional' | 'Investimento' | 'Financiamento' = contemPl
          ? 'Financiamento'
          : contemImobilizado
            ? 'Investimento'
            : 'Operacional';

        lista.push({
          id: `${l.id}`,
          grupo,
          movimento: l.historico,
          valor: Number(deltaCaixa.toFixed(2)),
        });
      }
    }

    if (!lista.some((i) => i.grupo === 'Investimento')) {
      lista.push({ id: 'inv-0', grupo: 'Investimento', movimento: 'Sem movimentação', valor: 0 });
    }
    if (!lista.some((i) => i.grupo === 'Financiamento')) {
      lista.push({ id: 'fin-0', grupo: 'Financiamento', movimento: 'Sem movimentação', valor: 0 });
    }

    return lista;
  });

  readonly variacaoLiquida = computed(() =>
    Number(this.movimentos().reduce((acc, item) => acc + item.valor, 0).toFixed(2)),
  );

  readonly caixaFim = computed(() =>
    Number((this.caixaInicio() + this.variacaoLiquida()).toFixed(2)),
  );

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
  }

  private montarDocumento(): DocumentoExportacao {
    const filtros = this.filtrosAplicados();

    return {
      titulo: `DFC - ${filtros.dataInicial} a ${filtros.dataFinal}`,
      colunas: ['Grupo', 'Movimento', 'Valor'],
      linhas: this.movimentos().map((item) => [
        item.grupo,
        item.movimento,
        item.valor,
      ]),
    };
  }

  async abrirExportacao(formato: 'pdf' | 'xlsx'): Promise<void> {
    const empresa = this.empresa();

    if (!empresa) {
      this.erroExportacao = 'Selecione uma empresa antes de exportar.';
      return;
    }

    const documento = this.montarDocumento();
    const filtros = this.filtrosAplicados();
    const periodo = `${filtros.dataInicial} a ${filtros.dataFinal}`;

    this.erroExportacao = '';
    this.exportacao.prepararDfc(empresa.id, periodo, documento);

    await this.router.navigate(['/relatorios/dfc/exportar'], {
      queryParams: {
        tipo: 'dfc',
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
