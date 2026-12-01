import { Estoque } from './estoque';
import { prepararEstoque } from '../../shared/services/estoque-test.helpers.spec';
describe('Estoque', () => {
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
