import { EmpresaAtivaService } from '../../shared/services/empresa-ativa.service';
import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EstoqueService, ProdutoEstoque } from '../../shared/services/estoque.service';

@Component({
  selector: 'app-estoque',
  standalone: true,
  imports: [CurrencyPipe, RouterLink],
  templateUrl: './estoque.html',
  styleUrl: './estoque.css',
})
export class Estoque {
  private readonly empresaAtiva = inject(EmpresaAtivaService);
  readonly temEmpresaAtiva = computed(() => !!this.empresaAtiva.getEmpresaId());
  readonly estoque = inject(EstoqueService);
  readonly produtos = this.estoque.produtos;

  readonly movimentacoes = computed(() => {
    const unidadesPorProduto = new Map(
      this.produtos().map((p) => [p.id, p.unidade]),
    );

    return this.estoque.movimentacoes().map((m) => ({
      id: m.id,
      numeroLancamento: String(m.lancamentoId),
      data: m.data.slice(0, 10).split('-').reverse().join('/'),
      produto: m.produtoNome,
      unidade: unidadesPorProduto.get(m.produtoId) ?? 'un.',
      descricaoMovimento: m.tipo === 'ENTRADA' ? 'Entrada · compra' : 'Saída · venda',
      quantidade: m.tipo === 'ENTRADA' ? m.quantidade : -m.quantidade,
      custo: m.valorTotal,
      saldoQuantidadeApos: m.saldoQuantidadeApos,
      saldoValorTotalApos: m.saldoValorTotalApos,
    }));
  });

  readonly produtosCadastrados = computed(() => this.produtos().length);

  readonly unidadesEmEstoque = computed(() =>
    this.produtos().reduce((acc, item) => acc + item.quantidadeAtual, 0),
  );

  readonly custoTotalEstoque = computed(() =>
    this.produtos().reduce((acc, item) => acc + item.valorTotalEstoque, 0),
  );

  custoTotalProduto(item: ProdutoEstoque): number {
    return item.valorTotalEstoque;
  }

  formatarQuantidadeMovimento(quantidade: number, unidade = 'un.'): string {
    const sinal = quantidade > 0 ? '+' : '';
    return `${sinal}${quantidade} ${unidade}`;
  }

  rolarParaMovimentacoes(elemento: HTMLElement): void {
    elemento.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}