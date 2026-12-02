import { Estoque } from './estoque';
import { prepararEstoque } from '../../shared/services/estoque-test.helpers.spec';
describe('Estoque', () => {
 it('habilita compra e venda somente com empresa ativa, mantendo as consultas', () => {
  const { fixture, empresaAtual, navigate } = prepararEstoque(Estoque);
  const tela: HTMLElement = fixture.nativeElement;
  expect(tela.querySelector('a[href="/estoque/compra"]')).not.toBeNull();
  expect(tela.querySelector('a[href="/estoque/venda"]')).not.toBeNull();
  empresaAtual.set(null); fixture.detectChanges();
  expect(tela.querySelectorAll('.est-acoes a').length).toBe(0);
  const botoes = tela.querySelectorAll<HTMLButtonElement>('.est-acoes button');
  expect(botoes.length).toBe(2);
  botoes.forEach(botao => { expect(botao.disabled).toBeTrue(); botao.click(); });
  expect(navigate).not.toHaveBeenCalled();
  expect(tela.querySelector('#est-empresa-aviso')?.textContent).toContain('cadastre ou selecione uma empresa');
  expect(tela.querySelector('a[href="/empresas"]')).not.toBeNull();
  expect(tela.querySelector('a[href="/estoque/movimentacoes"]')).not.toBeNull();
  expect(tela.querySelector('a[href="/estoque/novo"]')).not.toBeNull();
  expect(tela.textContent).toContain('Produto real');
  empresaAtual.set({ id: 7 }); fixture.detectChanges();
  expect(tela.querySelector('a[href="/estoque/compra"]')).not.toBeNull();
  expect(tela.querySelector('a[href="/estoque/venda"]')).not.toBeNull();
  expect(tela.querySelector('#est-empresa-aviso')).toBeNull();
 });
 it('renderiza saldo, custo e link do lancamento real', () => {
  const { component, fixture } = prepararEstoque(Estoque);
  expect(component.unidadesEmEstoque()).toBe(6); expect(component.custoTotalEstoque()).toBe(60);
  expect(fixture.nativeElement.textContent).toContain('Produto real');
  expect(fixture.nativeElement.querySelector('.est-link-lancamento').getAttribute('href')).toContain('/livro-diario/lancamentos/99');
  expect(component.movimentacoes()[0].quantidade).toBe(-4);
 });
 it('renderiza vazio e erro com nova tentativa', () => {
  const { fixture, estoque } = prepararEstoque(Estoque);
  estoque.produtos.set([]); estoque.movimentacoes.set([]); estoque.erro.set('Falha de leitura'); fixture.detectChanges();
  expect(fixture.nativeElement.textContent).toContain('Nenhum produto');
  expect(fixture.nativeElement.textContent).toContain('Falha de leitura');
  fixture.nativeElement.querySelector('button').click(); expect(estoque.atualizar).toHaveBeenCalled();
 });
});
