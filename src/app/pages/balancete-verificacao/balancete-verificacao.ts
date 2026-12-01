import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Card } from '../../shared/components/card/card';
import { EmpresasService } from '../../shared/services/empresas.service';
import { RelatoriosService } from '../../shared/services/relatorios.service';
import {
  ExportacaoService,
  type DocumentoExportacao,
} from '../../shared/services/exportacao.service';

export interface LinhaBalanceteVerificacao {
  codigo: string;
  nome: string;
  tipo: 'Sintética' | 'Analítica';
  saldoAnterior: number;
  debitos: number;
  creditos: number;
  saldoFinal: number;
  naturezaSaldo: 'D' | 'C' | null;
}

@Component({
  selector: 'app-balancete-verificacao',
  standalone: true,
  imports: [Card, CurrencyPipe, FormsModule, RouterLink],
  templateUrl: './balancete-verificacao.html',
  styleUrl: './balancete-verificacao.css',
})
export class BalanceteVerificacao {
  private readonly exportacao = inject(ExportacaoService);
  private readonly relatoriosService = inject(RelatoriosService);
  private readonly router = inject(Router);
  readonly empresa = inject(EmpresasService).selecionada;

  private readonly hoje = new Date();
  filtros = {
    dataInicial: `${this.hoje.getFullYear()}-${String(this.hoje.getMonth() + 1).padStart(2, '0')}-01`,
    dataFinal: this.hoje.toISOString().slice(0, 10),
    contas: 'movimentacao' as 'movimentacao' | 'todas' | 'com-saldo',
  };

  readonly filtrosAplicados = signal({ ...this.filtros });
  readonly registros = signal<LinhaBalanceteVerificacao[]>([]);

  gerandoExcel = false;
  erroExportacao = '';

  constructor() {
    effect(() => {
      const emp = this.empresa();
      if (emp?.id) {
        this.carregarDados(emp.id);
      } else {
        this.registros.set([]);
      }
    });
  }

  private carregarDados(empresaId: number): void {
    const f = this.filtrosAplicados();
    this.relatoriosService
      .obterBalancete({ dataInicio: f.dataInicial, dataFim: f.dataFinal }, empresaId)
      .subscribe({
        next: (res) => {
          const mapeadas: LinhaBalanceteVerificacao[] = res.linhas
            .filter((l) => l.tipo === 'Analítica')
            .map((l) => {
              const saldoFinal = l.saldoDevedor > 0 ? l.saldoDevedor : l.saldoCredor;
              const naturezaSaldo: 'D' | 'C' | null =
                l.saldoDevedor > 0 ? 'D' : l.saldoCredor > 0 ? 'C' : null;
              return {
                codigo: l.codigo,
                nome: l.nome,
                tipo: l.tipo,
                saldoAnterior: l.saldoAnterior,
                debitos: l.debitos,
                creditos: l.creditos,
                saldoFinal,
                naturezaSaldo,
              };
            });
          this.registros.set(mapeadas);
        },
        error: (err) => {
          this.erroExportacao =
            err.error?.mensagem || err.error?.erro || 'Erro ao carregar o Balancete.';
        },
      });
  }

  readonly linhasFiltradas = computed(() => {
    const modo = this.filtrosAplicados().contas;
    return this.registros().filter((item) => {
      if (modo === 'movimentacao') {
        return item.debitos > 0 || item.creditos > 0;
      }
      if (modo === 'com-saldo') {
        return item.saldoFinal > 0;
      }
      return true;
    });
  });

  readonly totais = computed(() => {
    const lista = this.linhasFiltradas();
    const saldoAnterior = lista.reduce((acc, i) => acc + i.saldoAnterior, 0);
    const debitos = lista.reduce((acc, i) => acc + i.debitos, 0);
    const creditos = lista.reduce((acc, i) => acc + i.creditos, 0);
    const diferenca = Math.abs(debitos - creditos);

    return { saldoAnterior, debitos, creditos, diferenca };
  });

  readonly tituloPeriodo = computed(() => {
    const data = this.filtrosAplicados().dataInicial;
    if (!data) return 'Movimentação e saldo final';

    const [ano, mes] = data.split('-').map(Number);
    if (!ano || !mes) return 'Movimentação e saldo final';

    const referencia = new Date(ano, mes - 1, 1);
    const mesExtenso = referencia.toLocaleDateString('pt-BR', { month: 'long' });
    const mesCapitalizado =
      mesExtenso.charAt(0).toUpperCase() + mesExtenso.slice(1);

    return `Movimentação e saldo final - ${mesCapitalizado} de ${ano}`;
  });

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
      this.carregarDados(emp.id);
    }
  }

  private montarDocumento(): DocumentoExportacao {
    const totais = this.totais();

    return {
      titulo: this.tituloPeriodo(),
      colunas: ['Conta', 'Saldo anterior', 'Débitos', 'Créditos', 'Saldo final'],
      linhas: [
        ...this.linhasFiltradas().map((item) => [
          `${item.codigo} · ${item.nome}`,
          item.saldoAnterior,
          item.debitos,
          item.creditos,
          item.saldoFinal > 0 && item.naturezaSaldo
            ? `${item.saldoFinal.toFixed(2)} ${item.naturezaSaldo}`
            : '—',
        ]),
        ['Total', totais.saldoAnterior, totais.debitos, totais.creditos, totais.diferenca],
      ],
    };
  }

  async abrirExportacao(formato: 'pdf' | 'xlsx'): Promise<void> {
    const empresa = this.empresa();

    if (!empresa) {
      this.erroExportacao = 'Selecione uma empresa.';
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
    const periodo = `${filtros.dataInicial} a ${filtros.dataFinal}`;

    this.erroExportacao = '';
    this.exportacao.prepararBalancete(empresa.id, periodo, documento);

    await this.router.navigate(['/relatorios/balancete/exportar'], {
      queryParams: {
        tipo: 'balancete',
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