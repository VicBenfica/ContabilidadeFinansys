import { DestroyRef, Directive, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { EmpresaAtivaService } from './empresa-ativa.service';
import { EstoqueService, erroEstoque } from './estoque.service';
import { ContaContabil, PlanoContasService } from './plano-contas.service';

// Aceita centavos inteiros, tolerando apenas o ruído da representação binária
// (por exemplo, 0.29 * 100), sem arredondar valores com frações de centavo.
function centavos(valor: number): number | null {
  const escalado = valor * 100;
  const inteiro = Math.round(escalado);
  return Number.isFinite(valor) && valor >= 0 && Number.isSafeInteger(inteiro) &&
    Math.abs(escalado - inteiro) <= Number.EPSILON * Math.max(1, Math.abs(escalado))
    ? inteiro : null;
}

@Directive()
export abstract class OperacaoEstoque {
  readonly estoque = inject(EstoqueService);
  private readonly empresa = inject(EmpresaAtivaService);
  private readonly plano = inject(PlanoContasService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  readonly produtos = this.estoque.produtos;
  readonly contas = signal<ContaContabil[]>([]);
  private readonly empresaContas = signal<number | null>(null);
  readonly carregandoContas = signal(false);
  readonly enviando = signal(false);
  readonly concluido = signal(false);
  readonly data = signal(new Date().toLocaleDateString('en-CA'));
  readonly produtoId = signal('');
  readonly quantidade = signal(1);
  readonly historico = signal('');
  readonly documento = signal('');
  readonly valorTotal = signal(0);
  readonly valorAVista = signal(0);
  readonly valorCurtoPrazo = signal(0);
  readonly valorLongoPrazo = signal(0);
  readonly contaEstoque = signal('');
  readonly contaContrapartida = signal('');
  readonly contaCmv = signal('');
  readonly contaReceita = signal('');
  erroValidacao = '';
  readonly produtoSelecionado = computed(() => this.produtos().find(p => String(p.id) === this.produtoId()));
  readonly cmvCalculado = computed(() => Math.round((this.produtoSelecionado()?.custoMedio ?? 0) * this.quantidade() * 100) / 100);
  readonly totalPartidas = computed(() => this.valorTotal() + this.cmvCalculado());
  readonly somaDistribuicao = computed(() => this.valorAVista() + this.valorCurtoPrazo() + this.valorLongoPrazo());
  readonly partidasFechadas = computed(() => {
    const total = centavos(this.valorTotal());
    const parcelas = [this.valorAVista(), this.valorCurtoPrazo(), this.valorLongoPrazo()].map(centavos);
    return total !== null && parcelas.every(p => p !== null) &&
      parcelas.reduce<number>((soma, p) => soma + (p ?? 0), 0) === total;
  });
  readonly saldoSuficiente = computed(() => !!this.produtoSelecionado() && this.quantidade() <= this.produtoSelecionado()!.quantidadeAtual);

  constructor() {
    effect(cleanup => {
      const id = this.empresa.getEmpresaId();
      this.produtoId.set(''); this.contas.set([]); this.empresaContas.set(null);
      this.contaEstoque.set(''); this.contaContrapartida.set(''); this.contaCmv.set(''); this.contaReceita.set('');
      this.erroValidacao = ''; this.concluido.set(false);
      this.carregandoContas.set(!!id);
      if (!id) return;
      const sub = this.plano.listar(id).subscribe({
        next: contas => { this.contas.set(contas.filter(c => c.tipo === 'Analítica')); this.empresaContas.set(id); this.carregandoContas.set(false); },
        error: erro => { this.erroValidacao = erroEstoque(erro); this.carregandoContas.set(false); }
      });
      cleanup(() => sub.unsubscribe());
    });
  }
  aoAlterarValorTotal(total: number): void {
    this.valorTotal.set(Number(total)); this.valorAVista.set(Number(total)); this.valorCurtoPrazo.set(0); this.valorLongoPrazo.set(0);
  }
  protected validarOperacao(venda: boolean): string {
    const id = this.empresa.getEmpresaId();
    const valores = [this.valorAVista(), this.valorCurtoPrazo(), this.valorLongoPrazo()];
    const contas = [this.contaEstoque(), this.contaContrapartida(), ...(venda ? [this.contaCmv(), this.contaReceita()] : [])];
    if (!id || this.estoque.carregando() || this.estoque.erro() || this.carregandoContas() ||
        this.empresaContas() !== id || this.produtoSelecionado()?.empresaId !== id) {
      return 'Selecione uma empresa e um produto e aguarde o carregamento.';
    }
    const dataValida = /^\d{4}-\d{2}-\d{2}$/.test(this.data()) &&
      !Number.isNaN(Date.parse(this.data())) && new Date(this.data()).toISOString().slice(0, 10) === this.data();
    if (!dataValida || !this.historico().trim() ||
        !Number.isFinite(this.quantidade()) || this.quantidade() <= 0 || !Number.isFinite(this.valorTotal()) || this.valorTotal() <= 0) {
      return 'Preencha data, histórico, quantidade e valor total válidos e positivos.';
    }
    if (valores.some(v => !Number.isFinite(v) || v < 0) || !this.partidasFechadas()) {
      return 'A distribuição deve ser positiva e igual ao valor total.';
    }
    if (valores.filter(v => v > 0).length !== 1) {
      return 'Pagamentos mistos não são suportados. Use uma única modalidade e conta para o valor integral.';
    }
    if (contas.some(c => !this.contas().some(opcao => opcao.codigo === c)) || new Set(contas).size !== contas.length) {
      return 'Selecione contas analíticas distintas da empresa ativa para cada partida.';
    }
    if (venda && (!this.saldoSuficiente() || this.cmvCalculado() <= 0)) {
      return 'Saldo insuficiente ou produto sem custo médio para apurar o CMV.';
    }
    const totalCentavos = centavos(this.valorTotal());
    const valorUnitario = this.valorTotal() / this.quantidade();
    // EstoqueService do backend arredonda SOMENTE o produto quantidade * preço.
    // Não limitar o preço unitário a duas/quatro casas: 10 / 3 deve continuar
    // resultando em 10.00, e não 9.99. Confere também o arredondamento posterior
    // de LancamentoService antes de permitir qualquer POST.
    const totalBackend = Math.round(this.quantidade() * valorUnitario * 100) / 100;
    if (totalCentavos === null || totalCentavos <= 0 || !Number.isFinite(valorUnitario) ||
        valorUnitario <= 0 || totalBackend !== totalCentavos / 100 ||
        Math.round(totalBackend * 100) !== totalCentavos) {
      return 'O valor não pode ser representado em centavos com essa quantidade. Revise o valor total e a quantidade.';
    }
    return '';
  }

  contabilizar(venda: boolean): void {
    if (this.enviando() || this.concluido()) return;
    this.erroValidacao = this.validarOperacao(venda);
    if (this.erroValidacao) return;
    const id = this.empresa.getEmpresaId()!;
    const valorUnitario = this.valorTotal() / this.quantidade();
    const comum = { produtoId: Number(this.produtoId()), data: this.data(), quantidade: this.quantidade(),
      contaEstoqueCodigo: this.contaEstoque(), documento: this.documento().trim() || null, observacao: this.historico().trim() };
    const pedido = venda
      ? this.estoque.registrarSaida({ ...comum, precoVendaUnitario: valorUnitario,
          contaCmvCodigo: this.contaCmv(), contaRecebimentoCodigo: this.contaContrapartida(), contaReceitaCodigo: this.contaReceita() }, id)
      : this.estoque.registrarEntrada({ ...comum, custoUnitario: valorUnitario, contaContrapartidaCodigo: this.contaContrapartida() }, id);
    this.enviando.set(true);
    pedido.pipe(finalize(() => this.enviando.set(false))).subscribe({
      next: () => { if (!this.destroyRef.destroyed && id === this.empresa.getEmpresaId()) { this.concluido.set(true); void this.router.navigateByUrl('/estoque'); } },
      error: erro => { if (!this.destroyRef.destroyed && id === this.empresa.getEmpresaId()) this.erroValidacao = erroEstoque(erro); }
    });
  }
}
