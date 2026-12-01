import { MovimentacoesEstoque } from './movimentacoes-estoque';
import { prepararEstoque } from '../../shared/services/estoque-test.helpers.spec';
describe('MovimentacoesEstoque', () => {
 it('filtra por produto e periodo inclusivo', () => {
  const { component } = prepararEstoque(MovimentacoesEstoque);
  component.filtros = { produtoId: '3', dataInicial: '2026-12-01', dataFinal: '2026-12-01' };
  component.aplicarFiltros(); expect(component.movimentacoesFiltradas().length).toBe(1);
  component.filtros.produtoId = '4'; component.aplicarFiltros(); expect(component.movimentacoesFiltradas()).toEqual([]);
 });
 it('rejeita periodo invertido', () => {
  const { component } = prepararEstoque(MovimentacoesEstoque);
  component.filtros.dataInicial = '2026-12-02'; component.filtros.dataFinal = '2026-12-01'; component.aplicarFiltros();
  expect(component.erroFiltro).toBeTruthy(); expect(component.filtrosAplicados().dataInicial).toBe('');
 });
});
