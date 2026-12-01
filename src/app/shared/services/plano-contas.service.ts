import { Injectable, inject, signal, effect } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, forkJoin, map, of, switchMap, tap, catchError, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { EmpresasService } from './empresas.service';

export type TipoConta = 'Sintética' | 'Analítica';
export type NaturezaConta = 'Devedora' | 'Credora';
export type GrupoApi = 'ATIVO' | 'PASSIVO' | 'PATRIMONIO_LIQUIDO' | 'RECEITAS' | 'DESPESAS';

export interface ContaContabil {
  id?: number;
  codigo: string;
  nome: string;
  grupo: string;
  subgrupo: string;
  tipo: TipoConta;
  natureza: NaturezaConta;
  saldoInicial: number;
  saldoAtual?: number;
  contaSuperior?: string | null;
  possuiLancamentos?: boolean;
}

export interface ContaPayload {
  codigo: string;
  nome: string;
  grupo: GrupoApi;
  subgrupo?: string;
  tipo: 'SINTETICA' | 'ANALITICA';
  natureza: 'DEVEDORA' | 'CREDORA';
  saldoInicial?: number;
  contaPaiCodigo?: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class PlanoContasService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly empresasService: EmpresasService = inject(EmpresasService);

  readonly contas = signal<ContaContabil[]>([]);
  readonly carregando = signal<boolean>(false);

  constructor() {
    effect(() => {
      const empresa = this.empresasService.selecionada();
      if (empresa?.id) {
        this.listar(empresa.id).subscribe({
          error: () => this.contas.set([])
        });
      } else {
        this.contas.set([]);
      }
    });
  }

  private urlBase(empresaId?: number): string {
    const id = empresaId ?? this.empresasService.selecionada()?.id;
    if (!id) {
      throw new Error('Nenhuma empresa ativa selecionada.');
    }
    return `${environment.apiUrl}/empresas/${id}/plano-contas`;
  }

  listar(empresaId?: number): Observable<ContaContabil[]> {
    const id = empresaId ?? this.empresasService.selecionada()?.id;
    if (!id) {
      this.contas.set([]);
      return of([]);
    }

    this.carregando.set(true);
    return this.http.get<any>(this.urlBase(id)).pipe(
      map((res) => {
        const lista = Array.isArray(res) ? res : (res?.contas ?? res?.planoContas ?? res?.data ?? []);
        return lista
          .map((item: any) => this.mapearConta(item))
          .sort((a: ContaContabil, b: ContaContabil) =>
            a.codigo.localeCompare(b.codigo, undefined, { numeric: true })
          );
      }),
      tap((contasMapeadas) => {
        this.contas.set(contasMapeadas);
        this.carregando.set(false);
      }),
      catchError((err) => {
        this.carregando.set(false);
        return throwError(() => err);
      })
    );
  }

  criar(dados: Partial<ContaContabil> | ContaPayload, empresaId?: number): Observable<ContaContabil> {
    const id = empresaId ?? this.empresasService.selecionada()?.id;
    const payload = this.normalizarParaApi(dados);
    return this.http.post<any>(this.urlBase(id), payload).pipe(
      map((res) => this.mapearConta(res?.conta ?? res)),
      tap(() => {
        this.listar(id).subscribe();
      })
    );
  }

  carregarPlanoPadrao(empresaId?: number): Observable<ContaContabil[]> {
    const id = empresaId ?? this.empresasService.selecionada()?.id;
    return this.http.post<any>(`${this.urlBase(id)}/padrao`, {}).pipe(
      switchMap(() => this.listar(id))
    );
  }

  atualizar(codigo: string, dados: Partial<ContaContabil> | Partial<ContaPayload>, empresaId?: number): Observable<ContaContabil> {
    const id = empresaId ?? this.empresasService.selecionada()?.id;
    const codigoEncoded = encodeURIComponent(codigo);
    const payload = this.normalizarParaApi(dados);
    return this.http.put<any>(`${this.urlBase(id)}/${codigoEncoded}`, payload).pipe(
      map((res) => this.mapearConta(res?.conta ?? res)),
      tap(() => {
        this.listar(id).subscribe();
      })
    );
  }

  excluir(codigo: string, empresaId?: number): Observable<void> {
    const id = empresaId ?? this.empresasService.selecionada()?.id;
    const codigoEncoded = encodeURIComponent(codigo);
    return this.http.delete<void>(`${this.urlBase(id)}/${codigoEncoded}`).pipe(
      tap(() => {
        this.contas.update((lista) => lista.filter((c) => c.codigo !== codigo));
      })
    );
  }

  importarEmLote(contas: Array<Partial<ContaContabil> | ContaPayload>, empresaId?: number): Observable<ContaContabil[]> {
    const id = empresaId ?? this.empresasService.selecionada()?.id;
    if (contas.length === 0) return of([]);

    const ordenadas = [...contas].sort((a, b) =>
      String(a.codigo ?? '').localeCompare(String(b.codigo ?? ''), undefined, { numeric: true })
    );

    const requisicoes = ordenadas.map((conta) =>
      this.http.post<any>(this.urlBase(id), this.normalizarParaApi(conta)).pipe(
        map((res) => this.mapearConta(res?.conta ?? res))
      )
    );

    return forkJoin(requisicoes).pipe(
      switchMap(() => this.listar(id))
    );
  }

  private normalizarGrupoParaApi(grupo: any, codigo: string): GrupoApi {
    const normalizado = String(grupo ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .trim()
      .replace(/\s+/g, '_');

    if (
      normalizado === 'ATIVO' ||
      normalizado === 'PASSIVO' ||
      normalizado === 'PATRIMONIO_LIQUIDO' ||
      normalizado === 'RECEITAS' ||
      normalizado === 'DESPESAS'
    ) {
      return normalizado;
    }

    const raiz = codigo.split('.')[0];
    switch (raiz) {
      case '1': return 'ATIVO';
      case '2': return 'PASSIVO';
      case '3': return 'PATRIMONIO_LIQUIDO';
      case '4': return 'RECEITAS';
      case '5': return 'DESPESAS';
      default: return 'ATIVO';
    }
  }

  private formatarGrupoParaUi(grupoApi: any, codigo: string): string {
    const g = String(grupoApi ?? '').toUpperCase();
    switch (g) {
      case 'ATIVO': return 'Ativo';
      case 'PASSIVO': return 'Passivo';
      case 'PATRIMONIO_LIQUIDO': return 'Patrimônio Líquido';
      case 'RECEITAS': return 'Receitas';
      case 'DESPESAS': return 'Despesas';
      default: return this.inferirGrupoUi(codigo);
    }
  }

  private normalizarParaApi(dados: any): ContaPayload {
    const codigo = String(dados.codigo ?? '').trim();
    const tipoRaw = String(dados.tipo ?? 'ANALITICA').toUpperCase();
    const naturezaRaw = String(dados.natureza ?? 'DEVEDORA').toUpperCase();

    return {
      codigo,
      nome: String(dados.nome ?? '').trim(),
      grupo: this.normalizarGrupoParaApi(dados.grupo, codigo),
      subgrupo: dados.subgrupo,
      tipo: tipoRaw.startsWith('SINT') ? 'SINTETICA' : 'ANALITICA',
      natureza: naturezaRaw.startsWith('CRED') ? 'CREDORA' : 'DEVEDORA',
      saldoInicial: Number(dados.saldoInicial ?? 0) || 0,
      contaPaiCodigo: dados.contaPaiCodigo ?? dados.contaSuperior ?? null
    };
  }

  private mapearConta(raw: any): ContaContabil {
    const codigo = String(raw.codigo ?? '');
    const tipoRaw = String(raw.tipo ?? 'ANALITICA').toUpperCase();
    const naturezaRaw = String(raw.natureza ?? 'DEVEDORA').toUpperCase();

    return {
      id: raw.id ? Number(raw.id) : undefined,
      codigo,
      nome: raw.nome ?? raw.descricao ?? '',
      grupo: this.formatarGrupoParaUi(raw.grupo, codigo),
      subgrupo: raw.subgrupo ?? this.inferirSubgrupo(codigo),
      tipo: tipoRaw.startsWith('SINT') ? 'Sintética' : 'Analítica',
      natureza: naturezaRaw.startsWith('CRED') ? 'Credora' : 'Devedora',
      saldoInicial: Number(raw.saldoInicial ?? raw.saldo_inicial ?? 0),
      saldoAtual: raw.saldoAtual !== undefined || raw.saldo_atual !== undefined
        ? Number(raw.saldoAtual ?? raw.saldo_atual)
        : undefined,
      contaSuperior: raw.contaPaiCodigo ?? raw.conta_pai_codigo ?? raw.contaSuperior ?? null,
      possuiLancamentos: Boolean(raw.possuiLancamentos ?? raw.possui_lancamentos ?? false)
    };
  }

  private inferirGrupoUi(codigo: string): string {
    const raiz = codigo.split('.')[0];
    switch (raiz) {
      case '1': return 'Ativo';
      case '2': return 'Passivo';
      case '3': return 'Patrimônio Líquido';
      case '4': return 'Receitas';
      case '5': return 'Despesas';
      default: return 'Ativo';
    }
  }

  private inferirSubgrupo(codigo: string): string {
    const partes = codigo.split('.');
    if (partes.length < 2) return '';
    const prefixo = `${partes[0]}.${partes[1]}`;
    switch (prefixo) {
      case '1.1': return 'Ativo Circulante';
      case '1.2': return 'Ativo Não Circulante';
      case '2.1': return 'Passivo Circulante';
      case '2.2': return 'Passivo Não Circulante';
      case '3.1': return 'Capital Social';
      case '4.1': return 'Receitas Operacionais';
      case '5.1': return 'Custos e Despesas Operacionais';
      default: return '';
    }
  }
}