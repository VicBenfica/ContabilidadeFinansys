import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, finalize, map, tap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { EmpresasService } from './empresas.service';

export interface AtivoImobilizadoApi {
  id: number;
  empresaId: number;
  codigo: string;
  nome: string;
  descricao: string | null;
  dataAquisicao: string;
  valorAquisicao: number;
  valorResidual: number;
  vidaUtilMeses: number;
  depreciacaoAcumulada: number;
  valorContabilLiquido: number;
  quotaMensalEstimada: number;
  percentualDepreciado: number;
  status: 'ATIVO' | 'BAIXADO';
  dataBaixa?: string | null;
  contaImobilizadoId?: number;
  contaDepreciacaoAcumuladaId?: number;
  contaDespesaDepreciacaoId?: number;
  lancamentoAquisicaoId?: number | null;
  lancamentoBaixaId?: number | null;
}

export interface CriarAtivoPayload {
  codigo: string;
  nome: string;
  descricao?: string | null;
  dataAquisicao: string;
  valorAquisicao: number;
  valorResidual: number;
  vidaUtilMeses: number;
  contaImobilizadoCodigo: string;
  contaDepreciacaoAcumuladaCodigo: string;
  contaDespesaDepreciacaoCodigo: string;
  gerarLancamentoAquisicao: boolean;
  contaContrapartidaCodigo: string;
  documento?: string | null;
}

export interface DepreciarAtivosPayload {
  data: string;
  competencia?: string | null;
  historico?: string | null;
}

export interface ItemDepreciadoApi {
  ativoId: number;
  codigo: string;
  nome: string;
  quotaDepreciada: number;
  depreciacaoAcumuladaAnterior: number;
  depreciacaoAcumuladaAtual: number;
  saldoDepreciavelRestante: number;
}

export interface ResultadoDepreciacaoApi {
  empresaId: number;
  data: string;
  competencia: string | null;
  quantidadeAtivosDepreciados: number;
  valorTotalDepreciado: number;
  lancamentoId: number;
  itens: ItemDepreciadoApi[];
}

export interface BaixarAtivoPayload {
  dataBaixa: string;
  contaContrapartidaBaixaCodigo: string;
  valorVenda?: number;
  contaRecebimentoVendaCodigo?: string;
  historico?: string | null;
}

@Injectable({
  providedIn: 'root',
})
export class AtivosService {
  private readonly http = inject(HttpClient);
  private readonly empresasService = inject(EmpresasService);

  readonly ativos = signal<AtivoImobilizadoApi[]>([]);
  readonly carregando = signal(false);

  private urlBase(empresaId?: number): string {
    const id = empresaId ?? this.empresasService.selecionada()?.id;
    if (!id) {
      throw new Error('Nenhuma empresa ativa selecionada.');
    }
    return `${environment.apiUrl}/empresas/${id}/ativos`;
  }

  private normalizarAtivo(raw: any): AtivoImobilizadoApi {
    const valorAquisicao = Number(raw.valorAquisicao ?? raw.valor_aquisicao ?? 0);
    const valorResidual = Number(raw.valorResidual ?? raw.valor_residual ?? 0);
    const depreciacaoAcumulada = Number(
      raw.depreciacaoAcumulada ?? raw.depreciacao_acumulada ?? 0,
    );
    const vidaUtilMeses = Number(raw.vidaUtilMeses ?? raw.vida_util_meses ?? 1);
    const valorDepreciavel = Math.max(0, valorAquisicao - valorResidual);
    const valorContabilLiquido = Number(
      Math.max(0, valorAquisicao - depreciacaoAcumulada).toFixed(2),
    );
    const quotaMensalEstimada =
      vidaUtilMeses > 0 ? Number((valorDepreciavel / vidaUtilMeses).toFixed(2)) : 0;
    const percentualDepreciado =
      valorDepreciavel > 0
        ? Math.min(100, Number(((depreciacaoAcumulada / valorDepreciavel) * 100).toFixed(1)))
        : 100;

    return {
      id: Number(raw.id),
      empresaId: Number(raw.empresaId ?? raw.empresa_id ?? 0),
      codigo: String(raw.codigo ?? ''),
      nome: String(raw.nome ?? ''),
      descricao: raw.descricao ?? null,
      dataAquisicao: String(raw.dataAquisicao ?? raw.data_aquisicao ?? '').slice(0, 10),
      valorAquisicao,
      valorResidual,
      vidaUtilMeses,
      depreciacaoAcumulada,
      valorContabilLiquido,
      quotaMensalEstimada,
      percentualDepreciado,
      status: String(raw.status ?? 'ATIVO').toUpperCase() === 'BAIXADO' ? 'BAIXADO' : 'ATIVO',
      dataBaixa: raw.dataBaixa ?? raw.data_baixa ?? null,
      contaImobilizadoId: raw.contaImobilizadoId ?? raw.conta_imobilizado_id,
      contaDepreciacaoAcumuladaId:
        raw.contaDepreciacaoAcumuladaId ?? raw.conta_depreciacao_acumulada_id,
      contaDespesaDepreciacaoId:
        raw.contaDespesaDepreciacaoId ?? raw.conta_despesa_depreciacao_id,
      lancamentoAquisicaoId: raw.lancamentoAquisicaoId ?? raw.lancamento_aquisicao_id ?? null,
      lancamentoBaixaId: raw.lancamentoBaixaId ?? raw.lancamento_baixa_id ?? null,
    };
  }

  listar(empresaId?: number): Observable<AtivoImobilizadoApi[]> {
    this.carregando.set(true);
    return this.http.get<any[]>(this.urlBase(empresaId)).pipe(
      map((lista) => (Array.isArray(lista) ? lista.map((item) => this.normalizarAtivo(item)) : [])),
      tap((lista) => this.ativos.set(lista)),
      finalize(() => this.carregando.set(false)),
      catchError((err) => {
        this.ativos.set([]);
        return throwError(() => err);
      }),
    );
  }

  criar(payload: CriarAtivoPayload, empresaId?: number): Observable<AtivoImobilizadoApi> {
    return this.http.post<any>(this.urlBase(empresaId), payload).pipe(
      map((res) => this.normalizarAtivo(res)),
      tap((novo) => this.ativos.update((lista) => [novo, ...lista])),
    );
  }

  depreciar(
    payload: DepreciarAtivosPayload,
    empresaId?: number,
  ): Observable<ResultadoDepreciacaoApi> {
    return this.http.post<ResultadoDepreciacaoApi>(`${this.urlBase(empresaId)}/depreciar`, payload);
  }

  baixar(
    ativoId: number,
    payload: BaixarAtivoPayload,
    empresaId?: number,
  ): Observable<AtivoImobilizadoApi> {
    return this.http.post<any>(`${this.urlBase(empresaId)}/${ativoId}/baixar`, payload).pipe(
      map((res) => this.normalizarAtivo(res)),
      tap((atualizado) =>
        this.ativos.update((lista) =>
          lista.map((item) => (item.id === atualizado.id ? atualizado : item)),
        ),
      ),
    );
  }
}