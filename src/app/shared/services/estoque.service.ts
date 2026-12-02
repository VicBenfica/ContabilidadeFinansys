import { Injectable, effect, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { defer, forkJoin, Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { EmpresaAtivaService } from './empresa-ativa.service';
import { LancamentosService } from './lancamentos.service';

export interface ProdutoEstoque {
  id: number;
  empresaId: number;
  codigo: string;
  nome: string;
  unidade: string;
  quantidadeAtual: number;
  custoMedio: number;
  valorTotalEstoque: number;
  criadoEm: string;
}

export interface MovimentacaoEstoque {
  id: number;
  empresaId: number;
  produtoId: number;
  produtoCodigo: string;
  produtoNome: string;
  lancamentoId: number;
  tipo: 'ENTRADA' | 'SAIDA';
  data: string;
  quantidade: number;
  custoUnitario: number;
  valorTotal: number;
  saldoQuantidadeApos: number;
  saldoValorTotalApos: number;
  precoVendaUnitario: number | null;
  valorVendaTotal: number | null;
  documento: string | null;
  observacao: string | null;
  criadoEm: string;
}

export interface CriarProduto {
  codigo: string;
  nome: string;
  unidade: string;
  quantidadeInicial?: number;
  custoInicial?: number;
}

interface Operacao {
  produtoId?: number;
  produtoCodigo?: string;
  data: string;
  quantidade: number;
  contaEstoqueCodigo: string;
  documento?: string | null;
  observacao?: string | null;
}

export interface EntradaEstoque extends Operacao {
  custoUnitario: number;
  contaContrapartidaCodigo: string;
}

export interface SaidaEstoque extends Operacao {
  precoVendaUnitario?: number | null;
  contaCmvCodigo: string;
  contaRecebimentoCodigo: string;
  contaReceitaCodigo: string;
}

export function erroEstoque(erro: unknown): string {
  if (erro instanceof HttpErrorResponse) {
    const detalhes = Array.isArray(erro.error?.detalhes)
      ? erro.error.detalhes.map((d: { message: string }) => d.message).join(' ')
      : '';
    const mensagem = typeof erro.error?.mensagem === 'string' ? erro.error.mensagem : '';
    if (erro.status === 422) {
      return [mensagem || 'Operação não permitida.', detalhes].filter(Boolean).join(' ');
    }
    if (erro.status === 401 || erro.status === 403) {
      return 'Acesso não autorizado. Verifique sua sessão e a empresa selecionada.';
    }
    if (erro.status === 0 || erro.status >= 500) {
      return 'Não foi possível confirmar a operação. Atualize os dados e confira o Livro Diário antes de tentar novamente.';
    }
    return mensagem || 'Não foi possível carregar ou salvar os dados.';
  }
  return erro instanceof Error ? erro.message : 'Não foi possível concluir a operação.';
}

@Injectable({ providedIn: 'root' })
export class EstoqueService {
  private readonly http = inject(HttpClient);
  private readonly empresa = inject(EmpresaAtivaService);
  private readonly diario = inject(LancamentosService);
  private readonly revisao = signal(0);

  readonly produtos = signal<ProdutoEstoque[]>([]);
  readonly movimentacoes = signal<MovimentacaoEstoque[]>([]);
  readonly carregando = signal(false);
  readonly erro = signal('');
  readonly aviso = signal('');

  constructor() {
    effect((cleanup) => {
      const id = this.empresa.getEmpresaId();
      this.revisao();
      this.produtos.set([]);
      this.movimentacoes.set([]);
      this.erro.set('');
      this.carregando.set(!!id);
      if (!id) {
        this.erro.set('Selecione uma empresa para consultar o estoque.');
        return;
      }
      const sub = forkJoin([this.listarProdutos(id), this.listarMovimentacoes(id)]).subscribe({
        next: ([produtos, movimentos]) => {
          this.produtos.set(produtos);
          this.movimentacoes.set(movimentos);
          this.carregando.set(false);
        },
        error: (erro) => {
          this.erro.set(erroEstoque(erro));
          this.carregando.set(false);
        },
      });
      cleanup(() => sub.unsubscribe());
    });
  }

  atualizar(): void {
    this.revisao.update((v) => v + 1);
  }

  private url(id: number | null): string {
    if (!id || !Number.isInteger(id) || id <= 0) throw new Error('Selecione uma empresa ativa.');
    return `${environment.apiUrl}/empresas/${id}/estoque`;
  }

  listarProdutos(id = this.empresa.getEmpresaId()): Observable<ProdutoEstoque[]> {
    return defer(() => this.http.get<ProdutoEstoque[]>(`${this.url(id)}/produtos`));
  }

  listarMovimentacoes(id = this.empresa.getEmpresaId()): Observable<MovimentacaoEstoque[]> {
    return defer(() => this.http.get<MovimentacaoEstoque[]>(`${this.url(id)}/movimentacoes`));
  }

  criarProduto(payload: CriarProduto, id = this.empresa.getEmpresaId()): Observable<ProdutoEstoque> {
    return defer(() => this.http.post<ProdutoEstoque>(`${this.url(id)}/produtos`, payload)).pipe(
      tap(() => this.atualizar()),
    );
  }

  registrarEntrada(
    payload: EntradaEstoque,
    id = this.empresa.getEmpresaId(),
  ): Observable<MovimentacaoEstoque> {
    return this.salvar('entradas', payload, id);
  }

  registrarSaida(
    payload: SaidaEstoque,
    id = this.empresa.getEmpresaId(),
  ): Observable<MovimentacaoEstoque> {
    return this.salvar('saidas', payload, id);
  }

  private salvar(rota: string, payload: EntradaEstoque | SaidaEstoque, id: number | null) {
    return defer(() => this.http.post<MovimentacaoEstoque>(`${this.url(id)}/${rota}`, payload)).pipe(
      tap(() => {
        this.atualizar();
        this.aviso.set('');
        if (id === this.empresa.getEmpresaId() && id) {
          this.diario.listar({}, id).subscribe({
            error: () =>
              this.aviso.set(
                'Operação registrada. Não foi possível atualizar o Livro Diário; recarregue a página do diário.',
              ),
          });
        }
      }),
    );
  }
}