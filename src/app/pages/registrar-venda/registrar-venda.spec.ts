import { RegistrarVenda } from './registrar-venda';
import { movimentoTeste, prepararEstoque, produtoTeste, testarOperacao } from '../../shared/services/estoque-test.helpers.spec';
testarOperacao(RegistrarVenda, true);


describe('RegistrarVenda - disponibilidade do bot?o', () => {
  let ctx: ReturnType<typeof prepararEstoque<RegistrarVenda>>;
  beforeEach(() => { ctx = prepararEstoque(RegistrarVenda); });

  function preencher(): void {
    const c = ctx.component;
    c.produtoId.set('3'); c.data.set('2026-12-01'); c.quantidade.set(2);
    c.historico.set('Venda'); c.aoAlterarValorTotal(40);
    c.contaEstoque.set('1'); c.contaContrapartida.set('2');
    c.contaCmv.set('3'); c.contaReceita.set('4');
  }

  function botao(): HTMLButtonElement {
    ctx.fixture.detectChanges();
    return ctx.fixture.nativeElement.querySelector('button[type=submit]');
  }

  it('desabilita o formul?rio inicial e mant?m a valida??o no envio direto', () => {
    expect(botao().disabled).toBeTrue();
    ctx.component.contabilizarVenda();
    expect(ctx.estoque.registrarSaida).not.toHaveBeenCalled();
  });

  it('habilita o formul?rio v?lido em cada modalidade de pagamento', () => {
    preencher();
    expect(botao().disabled).toBeFalse();
    ctx.component.valorAVista.set(0); ctx.component.valorCurtoPrazo.set(40);
    expect(botao().disabled).toBeFalse();
    ctx.component.valorCurtoPrazo.set(0); ctx.component.valorLongoPrazo.set(40);
    expect(botao().disabled).toBeFalse();
  });

  const invalidacoes: [string, (c: RegistrarVenda) => void][] = [
    ['produto ausente', c => c.produtoId.set('')],
    ['produto inexistente', c => c.produtoId.set('999')],
    ['conta de estoque ausente', c => c.contaEstoque.set('')],
    ['conta de recebimento ausente', c => c.contaContrapartida.set('')],
    ['conta de CMV ausente', c => c.contaCmv.set('')],
    ['conta de receita ausente', c => c.contaReceita.set('')],
    ['conta sint?tica', c => c.contaReceita.set('S')],
    ['contas repetidas', c => c.contaReceita.set('1')],
    ['data ausente', c => c.data.set('')],
    ['data inexistente', c => c.data.set('2026-02-30')],
    ['hist?rico vazio', c => c.historico.set('   ')],
    ['quantidade zero', c => c.quantidade.set(0)],
    ['quantidade negativa', c => c.quantidade.set(-1)],
    ['quantidade n?o finita', c => c.quantidade.set(Infinity)],
    ['total zero', c => c.aoAlterarValorTotal(0)],
    ['total negativo', c => c.aoAlterarValorTotal(-1)],
    ['total n?o finito', c => c.aoAlterarValorTotal(NaN)],
    ['fra??o de centavo', c => c.aoAlterarValorTotal(1.005)],
    ['distribui??o divergente', c => c.valorAVista.set(39)],
    ['distribui??o negativa', c => c.valorCurtoPrazo.set(-1)],
    ['pagamento misto', c => { c.valorAVista.set(20); c.valorCurtoPrazo.set(20); }],
    ['saldo insuficiente', c => c.quantidade.set(7)],
    ['contas carregando', c => c.carregandoContas.set(true)],
  ];
  for (const [nome, invalidar] of invalidacoes) {
    it(`desabilita com ${nome} e impede envio direto`, () => {
      preencher();
      expect(botao().disabled).toBeFalse();
      invalidar(ctx.component);
      expect(botao().disabled).toBeTrue();
      ctx.component.contabilizarVenda();
      expect(ctx.estoque.registrarSaida).not.toHaveBeenCalled();
    });
  }

  it('bloqueia carregamento, falha de estoque, produto de outra empresa e falta de custo', () => {
    preencher();
    ctx.estoque.carregando.set(true); expect(botao().disabled).toBeTrue();
    ctx.estoque.carregando.set(false); ctx.estoque.erro.set('Falha');
    expect(botao().disabled).toBeTrue();
    ctx.estoque.erro.set('');
    ctx.estoque.produtos.set([{ ...produtoTeste, empresaId: 8 }]);
    expect(botao().disabled).toBeTrue();
    ctx.estoque.produtos.set([{ ...produtoTeste, custoMedio: 0 }]);
    expect(botao().disabled).toBeTrue();
    ctx.estoque.produtos.set([produtoTeste]);
    expect(botao().disabled).toBeFalse();
    ctx.empresaAtual.set(null);
    expect(botao().disabled).toBeTrue();
  });

  it('bloqueia envio duplicado durante a requisi??o e ap?s o sucesso', () => {
    preencher();
    botao().click();
    expect(botao().disabled).toBeTrue();
    botao().click(); ctx.component.contabilizarVenda();
    expect(ctx.estoque.registrarSaida).toHaveBeenCalledTimes(1);
    ctx.resposta.next(movimentoTeste); ctx.resposta.complete();
    expect(botao().disabled).toBeTrue();
    ctx.component.contabilizarVenda();
    expect(ctx.estoque.registrarSaida).toHaveBeenCalledTimes(1);
  });
});
