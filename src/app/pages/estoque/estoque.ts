import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { EstoqueService, ProdutoEstoque } from '../../shared/services/estoque.service';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-estoque',
  standalone: true,
  imports: [CurrencyPipe, RouterLink],
  templateUrl: './estoque.html',
  styleUrl: './estoque.css',
})
export class Estoque {
  readonly estoque = inject(EstoqueService);
  readonly produtos = this.estoque.produtos;
  readonly movimentacoes = computed(() => this.estoque.movimentacoes().map(m => ({
    numeroLancamento: String(m.lancamentoId), data: m.data.slice(0, 10).split('-').reverse().join('/'),
    produto: m.produtoNome, descricaoMovimento: m.tipo === 'ENTRADA' ? 'Entrada · compra' : 'Saída · venda',
    quantidade: m.tipo === 'ENTRADA' ? m.quantidade : -m.quantidade, custo: m.valorTotal
  })));

  readonly produtosCadastrados = computed(() => this.produtos().length);

  readonly unidadesEmEstoque = computed(() =>
    this.produtos().reduce((acc, item) => acc + item.quantidadeAtual, 0),
  );

  readonly custoTotalEstoque = computed(() =>
    this.produtos().reduce(
      (acc, item) => acc + item.valorTotalEstoque,
      0,
    ),
  );

  custoTotalProduto(item: ProdutoEstoque): number {
    return item.valorTotalEstoque;
  }

  formatarQuantidadeMovimento(quantidade: number): string {
    const sinal = quantidade > 0 ? '+' : '';
    return `${sinal}${quantidade} un.`;
  }

  rolarParaMovimentacoes(elemento: HTMLElement): void {
    elemento.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}