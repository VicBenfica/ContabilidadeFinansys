import { Injectable, signal } from '@angular/core';

export interface EmpresaResumo {
  id: number;
  razaoSocial: string;
  nomeFantasia?: string | null;
  cnpj: string;
}

@Injectable({
  providedIn: 'root'
})
export class EmpresaAtivaService {
  private readonly STORAGE_KEY = 'finansys_empresa_ativa';

  empresaAtual = signal<EmpresaResumo | null>(this.carregarDoStorage());

  selecionar(empresa: EmpresaResumo | null): void {
    this.empresaAtual.set(empresa);
    if (empresa) {
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(empresa));
    } else {
      localStorage.removeItem(this.STORAGE_KEY);
    }
  }

  getEmpresaId(): number | null {
    return this.empresaAtual()?.id ?? null;
  }

  private carregarDoStorage(): EmpresaResumo | null {
    try {
      const raw = localStorage.getItem(this.STORAGE_KEY);
      return raw ? (JSON.parse(raw) as EmpresaResumo) : null;
    } catch {
      return null;
    }
  }
}