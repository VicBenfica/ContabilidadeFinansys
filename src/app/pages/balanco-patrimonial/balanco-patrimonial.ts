import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { Card } from '../../shared/components/card/card';
import { EmpresasService } from '../../shared/services/empresas.service';
import { RelatoriosService } from '../../shared/services/relatorios.service';
import {
  ExportacaoService,
  type DocumentoExportacao,
} from '../../shared/services/exportacao.service';
import { ArquivoProntoService } from '../../shared/services/arquivo-pronto.service';

export interface LinhaGrupoPatrimonial {
  grupo: string;
  composicao: string;
  total: number;
}

@Component({
  selector: 'app-balanco-patrimonial',
  standalone: true,
  imports: [Card, CurrencyPipe, FormsModule, RouterLink, RouterLinkActive],
  templateUrl: './balanco-patrimonial.html',
  styleUrl: './balanco-patrimonial.css',
})
export class BalancoPatrimonial {
  private readonly exportacao = inject(ExportacaoService);
  private readonly relatoriosService = inject(RelatoriosService);
  readonly empresa = inject(EmpresasService).selecionada;
  private readonly arquivoPronto = inject(ArquivoProntoService);

  dataReferencia = new Date().toISOString().slice(0, 10);
  readonly dataAplicada = signal(this.dataReferencia);

  gerandoExcel = false;
  erroExportacao = '';

  readonly ativoCirculante = signal(0);
  readonly ativoNaoCirculante = signal(0);
  readonly passivoTotal = signal(0);
  readonly patrimonioLiquido = signal(0);
  readonly composicaoAtivoCirculante = signal('Caixa, bancos, clientes e estoques');
  readonly composicaoAtivoNaoCirculante = signal('Realizável a longo prazo e imobilizado');
  readonly composicaoPassivo = signal('Fornecedores e obrigações a pagar');
  readonly composicaoPl = signal('Capital social e resultado acumulado');

  constructor() {
    effect(() => {
      const emp = this.empresa();
      if (emp?.id) {
        this.carregarBalanco(emp.id);
      } else {
        this.ativoCirculante.set(0);
        this.ativoNaoCirculante.set(0);
        this.passivoTotal.set(0);
        this.patrimonioLiquido.set(0);
      }
    });
  }

  private carregarBalanco(empresaId: number): void {
    this.relatoriosService
      .obterBalancoPatrimonial(this.dataAplicada(), empresaId)
      .subscribe({
        next: (bp) => {
          const ac = bp.ativo
            .filter((c) => c.codigo.startsWith('1.1'))
            .reduce((acc, c) => acc + c.saldo, 0);
          const anc = bp.ativo
            .filter((c) => !c.codigo.startsWith('1.1'))
            .reduce((acc, c) => acc + c.saldo, 0);

          this.ativoCirculante.set(ac > 0 || anc > 0 ? ac : bp.totalAtivo);
          this.ativoNaoCirculante.set(anc);
          this.passivoTotal.set(bp.totalPassivo);
          this.patrimonioLiquido.set(bp.totalPatrimonioLiquido + bp.resultadoExercicio);

          const nomesAc = bp.ativo
            .filter((c) => c.codigo.startsWith('1.1') && c.saldo !== 0)
            .map((c) => c.nome)
            .join(', ');
          if (nomesAc) this.composicaoAtivoCirculante.set(nomesAc);

          const nomesAnc = bp.ativo
            .filter((c) => !c.codigo.startsWith('1.1') && c.saldo !== 0)
            .map((c) => c.nome)
            .join(', ');
          if (nomesAnc) this.composicaoAtivoNaoCirculante.set(nomesAnc);

          const nomesPassivo = bp.passivo
            .filter((c) => c.saldo !== 0)
            .map((c) => c.nome)
            .join(', ');
          this.composicaoPassivo.set(nomesPassivo || 'Sem obrigações em aberto no período');

          const nomesPl = bp.patrimonioLiquido
            .filter((c) => c.saldo !== 0)
            .map((c) => c.nome)
            .join(', ');
          this.composicaoPl.set(
            [nomesPl, bp.resultadoExercicio !== 0 ? 'Resultado do exercício' : '']
              .filter(Boolean)
              .join(', ') || 'Capital social e resultado acumulado',
          );
        },
        error: (err) => {
          this.erroExportacao =
            err.error?.mensagem || err.error?.erro || 'Erro ao carregar o Balanço Patrimonial.';
        },
      });
  }

  readonly ativoTotal = computed(
    () => this.ativoCirculante() + this.ativoNaoCirculante(),
  );

  readonly passivoMaisPl = computed(
    () => this.passivoTotal() + this.patrimonioLiquido(),
  );

  readonly gruposPatrimoniais = computed<LinhaGrupoPatrimonial[]>(() => [
    {
      grupo: 'Ativo circulante',
      composicao: this.composicaoAtivoCirculante(),
      total: this.ativoCirculante(),
    },
    {
      grupo: 'Ativo não circulante',
      composicao: this.composicaoAtivoNaoCirculante(),
      total: this.ativoNaoCirculante(),
    },
    {
      grupo: 'Passivo circulante e não circulante',
      composicao: this.composicaoPassivo(),
      total: this.passivoTotal(),
    },
    {
      grupo: 'Patrimônio líquido',
      composicao: this.composicaoPl(),
      total: this.patrimonioLiquido(),
    },
    {
      grupo: 'Passivo + patrimônio líquido',
      composicao: 'Conferência do total do ativo',
      total: this.passivoMaisPl(),
    },
  ]);

  aplicarFiltros(): void {
    if (!this.dataReferencia) return;
    this.dataAplicada.set(this.dataReferencia);
    const emp = this.empresa();
    if (emp?.id) {
      this.carregarBalanco(emp.id);
    }
  }

  gerarPdf(): void {
    window.print();
  }

  async exportarExcel(): Promise<void> {
    if (this.gerandoExcel) return;

    this.erroExportacao = '';
    this.gerandoExcel = true;

    const nomeEmpresa = this.empresa()?.nomeFantasia ?? 'Empresa';
    const periodo = this.dataAplicada().slice(0, 7) || this.dataAplicada();

    const documento: DocumentoExportacao = {
      titulo: `Balanço Patrimonial - Referência ${this.dataAplicada()}`,
      colunas: ['Grupo', 'Composição', 'Total'],
      linhas: this.gruposPatrimoniais().map((item) => [
        item.grupo,
        item.composicao,
        item.total,
      ]),
    };

    try {
      await this.exportacao.baixarExcel(documento, nomeEmpresa, periodo);
      await this.arquivoPronto.abrir(
        'Balanço Patrimonial',
        'Excel (.xlsx)',
        '/relatorios/balanco-patrimonial',
      );
    } catch {
      this.erroExportacao = 'Não foi possível gerar o Excel. Tente novamente.';
    } finally {
      this.gerandoExcel = false;
    }
  }
}