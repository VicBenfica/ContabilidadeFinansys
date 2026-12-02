import { EmpresaAtivaService } from '../../shared/services/empresa-ativa.service';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EmpresasService } from '../../shared/services/empresas.service';
import { LancamentosService } from '../../shared/services/lancamentos.service';
import { RelatoriosService } from '../../shared/services/relatorios.service';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home {
  private readonly empresaAtiva = inject(EmpresaAtivaService);
  readonly temEmpresaAtiva = computed(() => !!this.empresaAtiva.getEmpresaId());
  private readonly empresasService = inject(EmpresasService);
  private readonly lancamentosService = inject(LancamentosService);
  private readonly relatoriosService = inject(RelatoriosService);

  private readonly moeda = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

  private readonly hoje = new Date();
  private readonly inicioMes = `${this.hoje.getFullYear()}-${String(this.hoje.getMonth() + 1).padStart(2, '0')}-01`;
  private readonly fimMes = new Date(this.hoje.getFullYear(), this.hoje.getMonth() + 1, 0)
    .toISOString()
    .slice(0, 10);

  readonly periodo = (() => {
    const texto = this.hoje.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  })();

  private readonly dreResumo = signal({
    receitas: 0,
    custosEDespesas: 0,
    resultado: 0,
  });

  get receitas(): number {
    return this.dreResumo().receitas;
  }

  get custosEDespesas(): number {
    return this.dreResumo().custosEDespesas;
  }

  get resultado(): number {
    return this.dreResumo().resultado;
  }

  readonly acoes = [
    { titulo: 'Registrar compra', rota: '/estoque/compra', icone: '↓' },
    { titulo: 'Registrar venda', rota: '/estoque/venda', icone: '↑' },
    {
      titulo: 'Baixar PDF consolidado',
      icone: '⇩',
      tipoExportacao: 'consolidado',
    },
  ];

  private readonly lancamentosRecentes = computed(() =>
    this.lancamentosService
      .lancamentos()
      .slice(0, 5)
      .map((l) => {
        const hist = l.historico.toLowerCase();
        const temReceita = l.partidas.some((p) => p.contaCodigo.startsWith('4'));
        const temDespesa = l.partidas.some(
          (p) => p.contaCodigo.startsWith('3') && !p.contaCodigo.startsWith('3.1.01'),
        );
        const temEstoque = l.partidas.some((p) => p.contaCodigo.startsWith('1.1.04'));

        let tipo = 'Lançamento';
        let classe = 'abertura';

        if (l.estorno) {
          tipo = 'Estorno';
          classe = 'despesa';
        } else if (l.documento === 'ABERTURA' || hist.includes('abertura')) {
          tipo = 'Abertura';
          classe = 'abertura';
        } else if (temReceita || hist.includes('venda')) {
          tipo = 'Venda';
          classe = 'venda';
        } else if (temEstoque || hist.includes('compra')) {
          tipo = 'Compra';
          classe = 'compra';
        } else if (temDespesa || hist.includes('despesa') || hist.includes('pagamento')) {
          tipo = 'Despesa';
          classe = 'despesa';
        }

        const [ano, mes, dia] = l.data.slice(0, 10).split('-');
        const dataFormatada = dia && mes && ano ? `${dia}/${mes}/${ano}` : l.data;

        return {
          id: l.numero,
          data: dataFormatada,
          historico: l.historico,
          tipo,
          classe,
          valor: l.valor,
        };
      }),
  );

  get lancamentos() {
    return this.lancamentosRecentes();
  }

  get temMovimentacao(): boolean {
    return (
      this.lancamentosService.lancamentos().length > 0 ||
      (this.empresasService.selecionada()?.comMovimentacao ?? false)
    );
  }

  constructor() {
    effect(() => {
      const empresa = this.empresasService.selecionada();
      if (!empresa?.id) {
        this.dreResumo.set({ receitas: 0, custosEDespesas: 0, resultado: 0 });
        return;
      }

      if (this.lancamentosService.lancamentos().length === 0 && !this.lancamentosService.carregando()) {
        this.lancamentosService.listar({}, empresa.id).subscribe();
      }

      this.relatoriosService
        .obterDre({ dataInicio: this.inicioMes, dataFim: this.fimMes }, empresa.id)
        .subscribe({
          next: (dre) => {
            this.dreResumo.set({
              receitas: dre.totalReceitas,
              custosEDespesas: Number((dre.totalCustos + dre.totalDespesas).toFixed(2)),
              resultado: dre.resultadoLiquido,
            });
          },
          error: () => {
            this.dreResumo.set({ receitas: 0, custosEDespesas: 0, resultado: 0 });
          },
        });
    });
  }

  formatarValor(valor: number): string {
    return this.moeda.format(valor);
  }
}