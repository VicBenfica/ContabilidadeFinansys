import { CurrencyPipe } from '@angular/common';
import { Component, computed, signal, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { EstoqueService } from '../../shared/services/estoque.service';
import { Card } from '../../shared/components/card/card';

@Component({
  selector: 'app-movimentacoes-estoque',
  standalone: true,
  imports: [Card, CurrencyPipe, FormsModule, RouterLink],
  templateUrl: './movimentacoes-estoque.html',
  styleUrl: './movimentacoes-estoque.css',
})
export class MovimentacoesEstoque {
  readonly estoque = inject(EstoqueService);
  readonly produtos = this.estoque.produtos;
  readonly registros = computed(() => this.estoque.movimentacoes().map(m => ({
    referencia: String(m.lancamentoId), produtoId: String(m.produtoId), dataIso: m.data.slice(0, 10),
    dataExibicao: m.data.slice(0, 10).split('-').reverse().join('/'),
    movimento: m.tipo === 'ENTRADA' ? 'Compra' : 'Venda',
    variacao: m.tipo === 'ENTRADA' ? m.quantidade : -m.quantidade, custo: m.valorTotal
  })));
  filtros = { produtoId: '', dataInicial: '', dataFinal: '' };
  erroFiltro = '';

  readonly filtrosAplicados = signal({ ...this.filtros });

  readonly produtoSelecionadoNome = computed(() => {
    const id = this.filtrosAplicados().produtoId;
    return this.produtos().find((p) => String(p.id) === id)?.nome ?? 'todos os produtos';
  });

  readonly tituloCard = computed(
    () => `Histórico de ${this.produtoSelecionadoNome()}`,
  );

  readonly movimentacoesFiltradas = computed(() => {
    const { produtoId, dataInicial, dataFinal } = this.filtrosAplicados();
    return this.registros().filter((item) => {
      if (produtoId && item.produtoId !== produtoId) return false;
      if (dataInicial && item.dataIso < dataInicial) return false;
      if (dataFinal && item.dataIso > dataFinal) return false;
      return true;
    });
  });

  aplicarFiltros(): void {
    this.erroFiltro = '';
    if (this.filtros.dataInicial && this.filtros.dataFinal && this.filtros.dataInicial > this.filtros.dataFinal) {
      this.erroFiltro = 'A data final deve ser igual ou posterior à inicial.'; return;
    }
    this.filtrosAplicados.set({ ...this.filtros });
  }

  formatarVariacao(valor: number): string {
    return valor < 0 ? `−${Math.abs(valor)} un.` : `${valor} un.`;
  }
}