import { Injectable, inject, signal, effect, computed, untracked } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map, of, tap, catchError, throwError, defer, finalize } from 'rxjs';
import { environment } from '../../../environments/environment';
import { EmpresasService } from './empresas.service';
import { PlanoContasService } from './plano-contas.service';
import { EmpresaAtivaService } from './empresa-ativa.service';

export type NaturezaPartida = 'Débito' | 'Crédito';

export interface PartidaContabil {
  id?: number;
  codigo?: string;
  contaCodigo: string;
  conta: string;
  natureza: NaturezaPartida;
  valor: number;
}

export interface LancamentoContabil {
  id: number;
  numero: string;
  data: string;
  historico: string;
  documento?: string | null;
  estorno: boolean;
  estornado: boolean;
  lancamentoOriginalId?: number | null;
  partidas: PartidaContabil[];
  valor: number;
  resumo: string;
  notaEstoque?: string;
}

export type Lancamento = LancamentoContabil;

export interface FiltroLancamentos {
  dataInicio?: string;
  dataFim?: string;
}

@Injectable({
  providedIn: 'root'
})
export class LancamentosService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly empresasService: EmpresasService = inject(EmpresasService);
  private readonly planoContasService: PlanoContasService = inject(PlanoContasService);
  private readonly empresaAtiva = inject(EmpresaAtivaService);
  private readonly empresaId = computed(() => this.empresaAtiva.getEmpresaId());
  private ultimaConsulta = 0;
  private empresaDosDados: number | null = null;

  readonly lancamentos = signal<LancamentoContabil[]>([]);
  readonly carregando = signal<boolean>(false);

  constructor() {
    effect((cleanup) => {
      const id = this.empresaId();
      ++this.ultimaConsulta;
      this.empresaDosDados = id;
      this.lancamentos.set([]);
      this.carregando.set(false);
      if (!id) return;
      const sub = untracked(() => this.listar({}, id).subscribe({ error: () => {} }));
      cleanup(() => sub.unsubscribe());
    });
  }

  private urlBase(empresaId?: number): string {
    const id = empresaId ?? this.empresaId() ?? undefined;
    if (!id) {
      throw new Error('Nenhuma empresa ativa selecionada.');
    }
    return `${environment.apiUrl}/empresas/${id}/lancamentos`;
  }

  listar(empresaId: number): LancamentoContabil[];
  listar(filtros?: FiltroLancamentos, empresaId?: number): Observable<LancamentoContabil[]>;
  listar(
    filtrosOuEmpresaId: FiltroLancamentos | number = {},
    empresaId?: number
  ): Observable<LancamentoContabil[]> | LancamentoContabil[] {
    if (typeof filtrosOuEmpresaId === 'number') {
      const id = filtrosOuEmpresaId;
      if (!id || id !== this.empresaId()) return [];
      if (this.lancamentos().length === 0 && !this.carregando()) {
        this.listar({}, id).subscribe({ error: () => {} });
      }
      return this.empresaDosDados === id ? this.lancamentos() : [];
    }

    const filtros: FiltroLancamentos = filtrosOuEmpresaId;
    const id = empresaId ?? this.empresaId() ?? undefined;

    if (!id) {
      this.lancamentos.set([]);
      ++this.ultimaConsulta;
      this.empresaDosDados = null;
      this.carregando.set(false);
      return of([]);
    }

    let params = new HttpParams();
    if (filtros.dataInicio) {
      params = params.set('dataInicio', filtros.dataInicio);
    }
    if (filtros.dataFim) {
      params = params.set('dataFim', filtros.dataFim);
    }

    return defer(() => {
      // Apenas a consulta mais recente da empresa ativa controla o estado global.
      // Leituras explícitas de outra empresa continuam retornando ao assinante.
      const consulta = id === this.empresaId() ? ++this.ultimaConsulta : null;
      const atual = () => consulta !== null && consulta === this.ultimaConsulta && id === this.empresaId();
      if (atual()) {
        if (this.empresaDosDados !== id) this.lancamentos.set([]);
        this.empresaDosDados = id;
        this.carregando.set(true);
      }
      return this.http.get<any>(this.urlBase(id), { params }).pipe(
      map((res) => {
        const lista = Array.isArray(res) ? res : (res?.lancamentos ?? res?.data ?? []);
        return lista.map((item: any) => this.mapearLancamento(item));
      }),
      tap((mapeados) => {
        if (atual()) {
          this.lancamentos.set(mapeados);
        }
      }),
      catchError((err) => {
        if (atual()) this.lancamentos.set([]);
        return throwError(() => err);
      }),
      finalize(() => { if (atual()) this.carregando.set(false); })
      );
    });
  }

  buscarPorId(lancamentoId: number, empresaId?: number): Observable<LancamentoContabil> {
    const id = empresaId ?? this.empresaId() ?? undefined;
    return this.http.get<any>(`${this.urlBase(id)}/${lancamentoId}`).pipe(
      map((res) => this.mapearLancamento(res?.lancamento ?? res))
    );
  }

  criar(
    dados: {
      data: string;
      historico: string;
      documento?: string | null;
      partidas: Array<{ contaCodigo: string; natureza?: string; tipo?: string; valor: number }>;
    },
    empresaId?: number
  ): Observable<LancamentoContabil> {
    const id = empresaId ?? this.empresaId() ?? undefined;

    const payload = {
      data: dados.data,
      historico: dados.historico.trim(),
      documento: dados.documento?.trim() || null,
      partidas: dados.partidas.map((p) => {
        const nat = String(p.tipo ?? p.natureza ?? 'DEBITO')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim()
          .toUpperCase();

        return {
          contaCodigo: String(p.contaCodigo).trim(),
          tipo: nat === 'C' || nat.startsWith('CRED') ? 'CREDITO' : 'DEBITO',
          valor: Number(Number(p.valor).toFixed(2))
        };
      })
    };

    return this.http.post<any>(this.urlBase(id), payload).pipe(
      map((res) => this.mapearLancamento(res?.lancamento ?? res)),
      tap((novo) => {
        if (id && id === this.empresaId()) {
          this.lancamentos.update((atual) => [novo, ...(this.empresaDosDados === id ? atual : [])]);
          this.empresaDosDados = id;
          this.planoContasService.listar(id).subscribe();
          this.empresasService.listar().subscribe();
        }
      })
    );
  }

  estornar(
    original: LancamentoContabil,
    dataEstorno: string,
    motivo: string,
    empresaId?: number
  ): Observable<LancamentoContabil> {
    const id = empresaId ?? this.empresaId() ?? undefined;
    const historico = `Estorno #${original.numero}: ${motivo.trim()}`;

    const partidasInvertidas = original.partidas.map((p) => ({
      contaCodigo: p.contaCodigo,
      tipo: p.natureza === 'Débito' ? 'CREDITO' : 'DEBITO',
      valor: p.valor
    }));

    return this.criar(
      {
        data: dataEstorno,
        historico,
        documento: `EST-${original.numero}`,
        partidas: partidasInvertidas
      },
      id
    );
  }

  private mapearLancamento(raw: any): LancamentoContabil {
    const contas = this.planoContasService.contas();
    const partidasRaw = Array.isArray(raw.partidas) ? raw.partidas : [];

    const partidas: PartidaContabil[] = partidasRaw.map((p: any) => {
      const codigo = String(p.contaCodigo ?? p.conta_codigo ?? p.conta?.codigo ?? '');
      const contaEncontrada = contas.find((c) => c.codigo === codigo);
      const tipoRaw = String(p.tipo ?? p.natureza ?? 'DEBITO')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase();
      const nomeConta = p.contaNome ?? p.conta_nome ?? p.conta?.nome ?? contaEncontrada?.nome ?? codigo;

      return {
        id: p.id ? Number(p.id) : undefined,
        codigo,
        contaCodigo: codigo,
        conta: nomeConta,
        natureza: tipoRaw === 'C' || tipoRaw.startsWith('CRED') ? 'Crédito' : 'Débito',
        valor: Number(p.valor ?? 0)
      };
    });

    const totalDebito = Number(
      partidas
        .filter((p) => p.natureza === 'Débito')
        .reduce((acc, p) => acc + p.valor, 0)
        .toFixed(2)
    );

    const debitosTexto = partidas
      .filter((p) => p.natureza === 'Débito')
      .map((p) => `D: ${p.conta}`)
      .join(', ');
    const creditosTexto = partidas
      .filter((p) => p.natureza === 'Crédito')
      .map((p) => `C: ${p.conta}`)
      .join(', ');

    const historico = String(raw.historico ?? '');
    const isEstorno =
      Boolean(raw.estorno) ||
      Boolean(raw.lancamentoOriginalId ?? raw.lancamento_original_id) ||
      historico.toLowerCase().startsWith('estorno');

    return {
      id: Number(raw.id),
      numero: String(raw.numero ?? raw.id),
      data: String(raw.data ?? '').slice(0, 10),
      historico,
      documento: raw.documento ?? null,
      estorno: isEstorno,
      estornado: Boolean(raw.estornado ?? false),
      lancamentoOriginalId: raw.lancamentoOriginalId ?? raw.lancamento_original_id ?? null,
      partidas,
      valor: totalDebito,
      resumo: [debitosTexto, creditosTexto].filter(Boolean).join(' · ') || '—'
    };
  }
}
