import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { EmpresaAtivaService } from './empresa-ativa.service';

export interface Empresa {
  id: number;
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
  comMovimentacao: boolean;
  criadoEm?: string;
}

export interface EmpresaPayload {
  razaoSocial: string;
  nomeFantasia?: string | null;
  cnpj: string;
}

@Injectable({
  providedIn: 'root'
})
export class EmpresasService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly empresaAtivaService: EmpresaAtivaService = inject(EmpresaAtivaService);
  private readonly apiUrl = `${environment.apiUrl}/empresas`;

  readonly lista = signal<Empresa[]>([]);

  readonly selecionada = computed<Empresa | null>(() => {
    const ativa = this.empresaAtivaService.empresaAtual();
    const todas = this.lista();
    if (!ativa) return todas[0] ?? null;
    return todas.find((e) => e.id === ativa.id) ?? {
      id: ativa.id,
      razaoSocial: ativa.razaoSocial,
      nomeFantasia: ativa.nomeFantasia || ativa.razaoSocial,
      cnpj: ativa.cnpj,
      comMovimentacao: false
    };
  });

  listar(): Observable<Empresa[]> {
    return this.http.get<any>(this.apiUrl).pipe(
      map((res) => {
        const rawLista = Array.isArray(res) ? res : (res?.empresas ?? res?.data ?? []);
        return rawLista.map((item: any) => this.mapearEmpresa(item));
      }),
      tap((empresas) => {
        this.lista.set(empresas);
        const atual = this.empresaAtivaService.empresaAtual();

        if (empresas.length > 0 && (!atual || !empresas.some((e) => e.id === atual.id))) {
          this.empresaAtivaService.selecionar(empresas[0]);
        } else if (empresas.length === 0) {
          this.empresaAtivaService.selecionar(null);
        }
      })
    );
  }

  selecionar(id: number): void {
    const encontrada = this.lista().find((e) => e.id === id);
    if (encontrada) {
      this.empresaAtivaService.selecionar(encontrada);
    }
  }

  buscarPorId(id: number): Observable<Empresa> {
    return this.http.get<any>(`${this.apiUrl}/${id}`).pipe(
      map((res) => this.mapearEmpresa(res?.empresa ?? res))
    );
  }

  criar(payload: EmpresaPayload): Observable<Empresa> {
    return this.http.post<any>(this.apiUrl, payload).pipe(
      map((res) => this.mapearEmpresa(res?.empresa ?? res)),
      tap((novaEmpresa) => {
        this.lista.update((atual) => [...atual, novaEmpresa]);
        this.empresaAtivaService.selecionar(novaEmpresa);
      })
    );
  }

  atualizar(id: number, payload: EmpresaPayload): Observable<Empresa> {
    return this.http.put<any>(`${this.apiUrl}/${id}`, payload).pipe(
      map((res) => this.mapearEmpresa(res?.empresa ?? res)),
      tap((atualizada) => {
        this.lista.update((atual) => atual.map((e) => (e.id === id ? atualizada : e)));
        if (this.empresaAtivaService.getEmpresaId() === id) {
          this.empresaAtivaService.selecionar(atualizada);
        }
      })
    );
  }

  excluir(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`).pipe(
      tap(() => {
        const restantes = this.lista().filter((e) => e.id !== id);
        this.lista.set(restantes);
        if (this.empresaAtivaService.getEmpresaId() === id) {
          this.empresaAtivaService.selecionar(restantes[0] ?? null);
        }
      })
    );
  }

  private mapearEmpresa(raw: any): Empresa {
    const razaoSocial = raw.razaoSocial ?? raw.razao_social ?? '';
    const nomeFantasia = raw.nomeFantasia ?? raw.nome_fantasia ?? razaoSocial;
    return {
      id: Number(raw.id),
      razaoSocial,
      nomeFantasia,
      cnpj: raw.cnpj ?? '',
      comMovimentacao: Boolean(raw.comMovimentacao ?? raw.com_movimentacao ?? false),
      criadoEm: raw.criadoEm ?? raw.created_at
    };
  }
}