import { HttpErrorResponse } from '@angular/common/http';
import { NovoProduto } from './novo-produto';
import { prepararEstoque, produtoTeste } from '../../shared/services/estoque-test.helpers.spec';
describe('NovoProduto', () => {
 it('exige codigo e envia saldo zero uma unica vez', () => {
  const { component, estoque, cadastro, navigate } = prepararEstoque(NovoProduto);
  component.nome.set(' Produto '); component.cadastrarProduto(); expect(estoque.criarProduto).not.toHaveBeenCalled();
  component.codigo.set(' P1 '); component.cadastrarProduto(); component.cadastrarProduto();
  expect(estoque.criarProduto).toHaveBeenCalledOnceWith({ codigo: 'P1', nome: 'Produto', unidade: 'UN', quantidadeInicial: 0, custoInicial: 0 }, 7);
  cadastro.next(produtoTeste); cadastro.complete(); expect(navigate).toHaveBeenCalledWith('/estoque');
  component.cadastrarProduto(); expect(estoque.criarProduto).toHaveBeenCalledTimes(1);
 });
 it('exibe 422 preservando campos', () => {
  const { component, cadastro, fixture, navigate } = prepararEstoque(NovoProduto);
  component.codigo.set('P1'); component.nome.set('Produto'); component.cadastrarProduto();
  cadastro.error(new HttpErrorResponse({ status: 422, error: { mensagem: 'Produto duplicado' } })); fixture.detectChanges();
  expect(fixture.nativeElement.textContent).toContain('Produto duplicado'); expect(component.codigo()).toBe('P1');
  expect(component.enviando()).toBeFalse(); expect(navigate).not.toHaveBeenCalled();
 });
 it('limpa campos e bloqueia envio sem empresa', () => {
  const { component, empresaAtual, fixture, estoque } = prepararEstoque(NovoProduto);
  component.codigo.set('P1'); empresaAtual.set(null); fixture.detectChanges();
  expect(component.codigo()).toBe(''); component.cadastrarProduto(); expect(estoque.criarProduto).not.toHaveBeenCalled();
 });
});
