import { Component, inject, signal, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { Card } from '../../shared/components/card/card';
import { EmpresasService } from '../../shared/services/empresas.service';
import { PlanoContasService } from '../../shared/services/plano-contas.service';
import { RelatoriosService } from '../../shared/services/relatorios.service';

export interface RelatorioRazaoView {
  conta: string;
  codigo: string;
  natureza: 'Devedora' | 'Credora';
  inicio: string;
  fim: string;
  saldoInicial: number;
  saldoAnterior: number;
  movimentos: Array<{
    id: string;
    numero: string;
    data: string;
    historico: string;
    debito: number;
    credito: number;
    saldo: number;
  }>;
  debitos: number;
  creditos: number;
  totalDebitos: number;
  totalCreditos: number;
  saldoFinal: number;
}

@Component({
  selector: 'app-livro-razao',
  standalone: true,
  imports: [Card, FormsModule, RouterLink],
  templateUrl: './livro-razao.html',
  styleUrls: ['../livro-diario/livro-diario.css', './livro-razao.css'],
})
export class LivroRazao {
  private readonly empresas = inject(EmpresasService);
  private readonly planoContas = inject(PlanoContasService);
  private readonly relatoriosService = inject(RelatoriosService);

  private readonly moeda = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

  filtros = {
    conta: '',
    inicio: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`,
    fim: new Date().toISOString().slice(0, 10),
  };

  erroFiltro = '';
  carregando = false;

  private readonly relatorioAtual = signal<RelatorioRazaoView | null>(null);

  private filtrosAplicados: {
    empresaId: number;
    conta: string;
    inicio: string;
    fim: string;
  } | null = null;

  constructor() {
    effect(() => {
      const id = this.empresas.selecionada()?.id;
      if (id && this.planoContas.contas().length === 0) {
        this.planoContas.listar(id).subscribe();
      }
    });
  }

  get contas(): { chave: string; nome: string }[] {
    return this.planoContas
      .contas()
      .filter((c) => c.tipo === 'Analítica')
      .map((c) => ({
        chave: c.codigo,
        nome: `${c.codigo} — ${c.nome}`,
      }))
      .sort((a, b) => a.chave.localeCompare(b.chave, 'pt-BR'));
  }

  aplicarFiltros(): void {
    const empresa = this.empresas.selecionada();
    const { conta, inicio, fim } = this.filtros;

    if (!empresa || !this.contas.some((item) => item.chave === conta)) {
      this.erroFiltro = 'Selecione uma conta analítica da empresa atual.';
      return;
    }

    if (!inicio || !fim || inicio > fim) {
      this.erroFiltro =
        'Informe um período válido. A data inicial não pode ser posterior à final.';
      return;
    }

    this.erroFiltro = '';
    this.carregando = true;
    this.filtrosAplicados = {
      empresaId: empresa.id,
      conta,
      inicio,
      fim,
    };

    this.relatoriosService
      .obterLivroRazao({ contaCodigo: conta, dataInicio: inicio, dataFim: fim }, empresa.id)
      .subscribe({
        next: (res) => {
          this.carregando = false;
          const sinal = res.conta.natureza === 'Credora' ? -1 : 1;
          const saldoInicialCentavos = Math.round(res.saldoAnterior * 100) * sinal;
          const debitosCentavos = Math.round(res.totalDebitos * 100);
          const creditosCentavos = Math.round(res.totalCreditos * 100);
          this.relatorioAtual.set({
            conta: `${res.conta.codigo} — ${res.conta.nome}`,
            codigo: res.conta.codigo,
            natureza: res.conta.natureza,
            inicio,
            fim,
            saldoInicial: saldoInicialCentavos,
            saldoAnterior: saldoInicialCentavos,
            movimentos: res.movimentos.map((m) => ({
              id: m.id,
              numero: m.numero,
              data: m.data,
              historico: m.historico,
              debito: Math.round(m.debito * 100),
              credito: Math.round(m.credito * 100),
              saldo: Math.round(m.saldo * 100) * sinal,
            })),
            debitos: debitosCentavos,
            creditos: creditosCentavos,
            totalDebitos: debitosCentavos,
            totalCreditos: creditosCentavos,
            saldoFinal: Math.round(res.saldoFinal * 100) * sinal,
          });
        },
        error: (err) => {
          this.carregando = false;
          this.relatorioAtual.set(null);
          this.erroFiltro =
            err.error?.mensagem || err.error?.erro || 'Erro ao consultar o Livro Razão.';
        },
      });
  }

  get relatorio(): RelatorioRazaoView | null {
    const filtro = this.filtrosAplicados;
    if (!filtro || this.empresas.selecionada()?.id !== filtro.empresaId) {
      return null;
    }
    return this.relatorioAtual();
  }

  get parametrosExportacao() {
    const filtro = this.filtrosAplicados;
    if (!filtro || !this.relatorio) {
      return null;
    }

    return {
      tipo: 'razao',
      empresaId: filtro.empresaId,
      conta: filtro.conta,
      inicio: filtro.inicio,
      fim: filtro.fim,
    };
  }

  get nomeEmpresa(): string {
    return this.empresas.selecionada()?.nomeFantasia ?? '';
  }

  formatarData(data: string): string {
    return data.split('-').reverse().join('/');
  }

  formatarValor(centavos: number): string {
    return this.moeda.format(centavos / 100);
  }

  formatarSaldo(centavos: number): string {
    const valor = this.formatarValor(Math.abs(centavos));
    if (centavos === 0) {
      return valor;
    }
    return `${valor} ${centavos > 0 ? 'D' : 'C'}`;
  }
}