import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { EmpresasService } from './empresas.service';

export interface MovimentoRazaoApi {
  id: string;
  numero: string;
  data: string;
  historico: string;
  debito: number;
  credito: number;
  saldo: number;
}

export interface LivroRazaoApi {
  conta: {
    codigo: string;
    nome: string;
    natureza: 'Devedora' | 'Credora';
  };
  saldoAnterior: number;
  movimentos: MovimentoRazaoApi[];
  totalDebitos: number;
  totalCreditos: number;
  saldoFinal: number;
}

export interface LinhaBalanceteApi {
  codigo: string;
  nome: string;
  tipo: 'Sintética' | 'Analítica';
  natureza: 'Devedora' | 'Credora';
  saldoAnterior: number;
  debitos: number;
  creditos: number;
  saldoDevedor: number;
  saldoCredor: number;
}

export interface BalanceteApi {
  linhas: LinhaBalanceteApi[];
  totalDebitos: number;
  totalCreditos: number;
  totalSaldoDevedor: number;
  totalSaldoCredor: number;
  equilibrado: boolean;
}

export interface ItemDreApi {
  codigo: string;
  nome: string;
  valor: number;
}

export interface DreApi {
  receitas: ItemDreApi[];
  custos: ItemDreApi[];
  despesas: ItemDreApi[];
  totalReceitas: number;
  totalCustos: number;
  lucroBruto: number;
  totalDespesas: number;
  resultadoLiquido: number;
}

export interface LinhaBalancoApi {
  codigo: string;
  nome: string;
  saldo: number;
}

export interface BalancoPatrimonialApi {
  dataBase: string;
  ativo: LinhaBalancoApi[];
  passivo: LinhaBalancoApi[];
  patrimonioLiquido: LinhaBalancoApi[];
  totalAtivo: number;
  totalPassivo: number;
  totalPatrimonioLiquido: number;
  resultadoExercicio: number;
  totalPassivoEPl: number;
  equilibrado: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class RelatoriosService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly empresasService: EmpresasService = inject(EmpresasService);

  private urlBase(empresaId?: number): string {
    const id = empresaId ?? this.empresasService.selecionada()?.id;
    if (!id) {
      throw new Error('Nenhuma empresa ativa selecionada.');
    }
    return `${environment.apiUrl}/empresas/${id}/relatorios`;
  }

  obterLivroRazao(
    filtros: { contaCodigo: string; dataInicio?: string; dataFim?: string },
    empresaId?: number
  ): Observable<LivroRazaoApi> {
    let params = new HttpParams().set('contaCodigo', filtros.contaCodigo);
    if (filtros.dataInicio) params = params.set('dataInicio', filtros.dataInicio);
    if (filtros.dataFim) params = params.set('dataFim', filtros.dataFim);

    return this.http.get<any>(`${this.urlBase(empresaId)}/livro-razao`, { params }).pipe(
      map((res) => {
        const bruto = res?.relatorio ?? res?.data ?? res;
        const d = Array.isArray(bruto)
          ? (bruto.find((item: any) => String(item.codigo) === String(filtros.contaCodigo)) ??
             bruto[0] ??
             {})
          : bruto;

        const contaRaw = d.conta ?? d;
        const natRaw = String(contaRaw.natureza ?? 'DEVEDORA').toUpperCase();
        const naturezaConta: 'Devedora' | 'Credora' = natRaw.startsWith('CRED')
          ? 'Credora'
          : 'Devedora';
        const movimentosRaw = Array.isArray(d.movimentos ?? d.lancamentos)
          ? (d.movimentos ?? d.lancamentos)
          : [];

        const ajustarSinal = (valorAbsoluto: number, natItem?: string): number => {
          if (!natItem) return valorAbsoluto;
          const ehCredora = String(natItem).toUpperCase().startsWith('CRED');
          const mesmaNatureza =
            (naturezaConta === 'Credora' && ehCredora) ||
            (naturezaConta === 'Devedora' && !ehCredora);
          return mesmaNatureza ? valorAbsoluto : -valorAbsoluto;
        };

        return {
          conta: {
            codigo: String(contaRaw.codigo ?? filtros.contaCodigo),
            nome: String(contaRaw.nome ?? ''),
            natureza: naturezaConta
          },
          saldoAnterior: Number(d.saldoAnterior ?? d.saldo_anterior ?? 0),
          movimentos: movimentosRaw.map((m: any) => {
            const saldoBruto = Number(m.saldoProgressivo ?? m.saldo ?? 0);
            return {
              id: String(m.id ?? m.lancamentoId ?? m.numero ?? ''),
              numero: String(m.numero ?? m.lancamentoNumero ?? m.lancamentoId ?? m.id ?? ''),
              data: String(m.data ?? '').slice(0, 10),
              historico: String(m.historico ?? ''),
              debito: Number(m.debito ?? 0),
              credito: Number(m.credito ?? 0),
              saldo: ajustarSinal(saldoBruto, m.naturezaSaldo)
            };
          }),
          totalDebitos: Number(d.totalDebitos ?? d.total_debitos ?? 0),
          totalCreditos: Number(d.totalCreditos ?? d.total_creditos ?? 0),
          saldoFinal: ajustarSinal(
            Number(d.saldoFinal ?? d.saldo_final ?? 0),
            d.naturezaSaldoFinal
          )
        };
      })
    );
  }

  obterBalancete(
    filtros: { dataInicio?: string; dataFim?: string } = {},
    empresaId?: number
  ): Observable<BalanceteApi> {
    let params = new HttpParams();
    if (filtros.dataInicio) params = params.set('dataInicio', filtros.dataInicio);
    if (filtros.dataFim) params = params.set('dataFim', filtros.dataFim);

    return this.http.get<any>(`${this.urlBase(empresaId)}/balancete`, { params }).pipe(
      map((res) => {
        const d = res?.relatorio ?? res?.data ?? res;
        const contasRaw = Array.isArray(d.contas ?? d.linhas ?? d.itens)
          ? (d.contas ?? d.linhas ?? d.itens)
          : [];

        const linhas: LinhaBalanceteApi[] = contasRaw.map((c: any) => {
          const tipoRaw = String(c.tipo ?? 'ANALITICA').toUpperCase();
          const natRaw = String(c.natureza ?? 'DEVEDORA').toUpperCase();
          const antDev = Number(c.saldoAnteriorDevedor ?? 0);
          const antCred = Number(c.saldoAnteriorCredor ?? 0);
          const saldoAnterior =
            c.saldoAnterior !== undefined
              ? Number(c.saldoAnterior)
              : antDev > 0
                ? antDev
                : antCred > 0
                  ? -antCred
                  : 0;

          return {
            codigo: String(c.codigo ?? ''),
            nome: String(c.nome ?? ''),
            tipo: tipoRaw.startsWith('SINT') ? 'Sintética' : 'Analítica',
            natureza: natRaw.startsWith('CRED') ? 'Credora' : 'Devedora',
            saldoAnterior,
            debitos: Number(c.movimentoDebito ?? c.debitos ?? c.totalDebitos ?? 0),
            creditos: Number(c.movimentoCredito ?? c.creditos ?? c.totalCreditos ?? 0),
            saldoDevedor: Number(c.saldoAtualDevedor ?? c.saldoDevedor ?? c.saldo_devedor ?? 0),
            saldoCredor: Number(c.saldoAtualCredor ?? c.saldoCredor ?? c.saldo_credor ?? 0)
          };
        });

        const totais = d.totais ?? d;
        const totalDebitos = Number(
          totais.movimentoDebito ?? totais.totalDebitos ?? totais.debitos ?? 0
        );
        const totalCreditos = Number(
          totais.movimentoCredito ?? totais.totalCreditos ?? totais.creditos ?? 0
        );
        const totalSaldoDevedor = Number(
          totais.saldoAtualDevedor ?? totais.totalSaldoDevedor ?? totais.saldoDevedor ?? 0
        );
        const totalSaldoCredor = Number(
          totais.saldoAtualCredor ?? totais.totalSaldoCredor ?? totais.saldoCredor ?? 0
        );

        return {
          linhas,
          totalDebitos,
          totalCreditos,
          totalSaldoDevedor,
          totalSaldoCredor,
          equilibrado:
            typeof totais.equilibrado === 'boolean'
              ? totais.equilibrado
              : Math.abs(totalSaldoDevedor - totalSaldoCredor) < 0.01
        };
      })
    );
  }

  obterDre(
    filtros: { dataInicio?: string; dataFim?: string } = {},
    empresaId?: number
  ): Observable<DreApi> {
    let params = new HttpParams();
    if (filtros.dataInicio) params = params.set('dataInicio', filtros.dataInicio);
    if (filtros.dataFim) params = params.set('dataFim', filtros.dataFim);

    return this.http.get<any>(`${this.urlBase(empresaId)}/dre`, { params }).pipe(
      map((res) => {
        const d = res?.relatorio ?? res?.data ?? res;
        const mapItens = (lista: any): ItemDreApi[] =>
          Array.isArray(lista)
            ? lista.map((i: any) => ({
                codigo: String(i.codigo ?? ''),
                nome: String(i.nome ?? ''),
                valor: Number(i.valor ?? i.saldo ?? 0)
              }))
            : [];

        const receitas = mapItens(d.receitas?.contas ?? d.receitas);
        const custos = mapItens(d.custos?.contas ?? d.custos);
        const despesas = mapItens(d.despesas?.contas ?? d.despesas);

        const totalReceitas = Number(
          d.totalReceitas ?? d.receitas?.total ?? receitas.reduce((acc, i) => acc + i.valor, 0)
        );
        const totalCustos = Number(
          d.totalCustos ?? d.custos?.total ?? custos.reduce((acc, i) => acc + i.valor, 0)
        );
        const lucroBruto = Number(d.lucroBruto ?? totalReceitas - totalCustos);
        const totalDespesas = Number(
          d.totalDespesas ?? d.despesas?.total ?? despesas.reduce((acc, i) => acc + i.valor, 0)
        );
        const resultadoLiquido = Number(
          d.resultadoLiquido ?? d.lucroLiquido ?? lucroBruto - totalDespesas
        );

        return {
          receitas,
          custos,
          despesas,
          totalReceitas,
          totalCustos,
          lucroBruto,
          totalDespesas,
          resultadoLiquido
        };
      })
    );
  }

  obterBalancoPatrimonial(
    dataBase?: string,
    empresaId?: number
  ): Observable<BalancoPatrimonialApi> {
    let params = new HttpParams();
    if (dataBase) params = params.set('dataBase', dataBase);

    return this.http.get<any>(`${this.urlBase(empresaId)}/balanco-patrimonial`, { params }).pipe(
      map((res) => {
        const d = res?.relatorio ?? res?.data ?? res;
        const mapGrupo = (lista: any): LinhaBalancoApi[] =>
          Array.isArray(lista)
            ? lista.map((i: any) => ({
                codigo: String(i.codigo ?? ''),
                nome: String(i.nome ?? ''),
                saldo: Number(i.saldo ?? i.valor ?? 0)
              }))
            : [];

        const ativoLista = Array.isArray(d.ativo)
          ? d.ativo
          : [
              ...(Array.isArray(d.ativo?.circulante) ? d.ativo.circulante : []),
              ...(Array.isArray(d.ativo?.naoCirculante) ? d.ativo.naoCirculante : []),
              ...(Array.isArray(d.ativo?.contas) ? d.ativo.contas : [])
            ];

        const passivoEPl = d.passivoEPatrimonioLiquido ?? d;
        const passivoLista = Array.isArray(passivoEPl.passivo)
          ? passivoEPl.passivo
          : [
              ...(Array.isArray(passivoEPl.passivoCirculante) ? passivoEPl.passivoCirculante : []),
              ...(Array.isArray(passivoEPl.passivoNaoCirculante)
                ? passivoEPl.passivoNaoCirculante
                : []),
              ...(Array.isArray(passivoEPl.passivo?.contas) ? passivoEPl.passivo.contas : [])
            ];

        const plLista = Array.isArray(passivoEPl.patrimonioLiquido)
          ? passivoEPl.patrimonioLiquido
          : Array.isArray(passivoEPl.patrimonioLiquido?.contas)
            ? passivoEPl.patrimonioLiquido.contas
            : [];

        const ativo = mapGrupo(ativoLista);
        const passivo = mapGrupo(passivoLista);
        const patrimonioLiquido = mapGrupo(plLista);

        const totalAtivo = Number(d.totalAtivo ?? d.ativo?.totalAtivo ?? d.ativo?.total ?? 0);
        const totalPassivo = Number(
          d.totalPassivo ??
            passivoEPl.totalPassivo ??
            Number(passivoEPl.totalPassivoCirculante ?? 0) +
              Number(passivoEPl.totalPassivoNaoCirculante ?? 0)
        );
        const resultadoExercicio = Number(
          d.resultadoExercicio ??
            passivoEPl.resultadoExercicioApurado ??
            passivoEPl.resultadoExercicio ??
            0
        );
        const somaPlContas = patrimonioLiquido.reduce((acc, item) => acc + item.saldo, 0);
        const totalPatrimonioLiquido =
          passivoEPl.resultadoExercicioApurado !== undefined
            ? Number(somaPlContas.toFixed(2))
            : Number(
                d.totalPatrimonioLiquido ??
                  passivoEPl.totalPatrimonioLiquido ??
                  somaPlContas
              );
        const totalPassivoEPl = Number(
          d.totalPassivoEPl ??
            passivoEPl.totalPassivoEPl ??
            totalPassivo + totalPatrimonioLiquido + resultadoExercicio
        );

        return {
          dataBase: String(d.dataBase ?? dataBase ?? '').slice(0, 10),
          ativo,
          passivo,
          patrimonioLiquido,
          totalAtivo,
          totalPassivo,
          totalPatrimonioLiquido,
          resultadoExercicio,
          totalPassivoEPl,
          equilibrado:
            typeof d.equilibrado === 'boolean'
              ? d.equilibrado
              : typeof d.fechado === 'boolean'
                ? d.fechado
                : Math.abs(totalAtivo - totalPassivoEPl) < 0.01
        };
      })
    );
  }
}