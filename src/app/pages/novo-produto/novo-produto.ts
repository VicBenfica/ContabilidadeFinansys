import { EstoqueService, erroEstoque } from '../../shared/services/estoque.service';
import { EmpresaAtivaService } from '../../shared/services/empresa-ativa.service';
import { finalize } from 'rxjs';
import { Component, DestroyRef, inject, signal, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

@Component({
  selector: 'app-novo-produto',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './novo-produto.html',
  styleUrl: './novo-produto.css',
})
export class NovoProduto {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly estoque = inject(EstoqueService);
  readonly empresa = inject(EmpresaAtivaService);
  readonly unidades = ['UN', 'CX', 'PCT', 'KG', 'L', 'M'];
  readonly nome = signal('');
  readonly codigo = signal('');
  readonly unidade = signal('UN');
  readonly enviando = signal(false);
  readonly concluido = signal(false);
  constructor() {
    effect(() => {
      this.empresa.empresaAtual();
      this.nome.set(''); this.codigo.set(''); this.unidade.set('UN');
      this.erroValidacao = ''; this.concluido.set(false);
    });
  }

  erroValidacao = '';

  cadastrarProduto(): void {
    if (this.enviando() || this.concluido()) return;
    this.erroValidacao = '';
    const id = this.empresa.getEmpresaId();
    if (!id || !this.codigo().trim()) { this.erroValidacao = 'Selecione uma empresa e informe o código do produto.'; return; }

    if (!this.nome().trim()) {
      this.erroValidacao = 'Informe o nome do produto.';
      return;
    }

    if (!this.unidade()) {
      this.erroValidacao = 'Selecione a unidade de medida.';
      return;
    }

    this.enviando.set(true);
    this.estoque.criarProduto({ codigo: this.codigo().trim(), nome: this.nome().trim(), unidade: this.unidade(), quantidadeInicial: 0, custoInicial: 0 }, id)
      .pipe(finalize(() => this.enviando.set(false))).subscribe({
        next: () => { if (!this.destroyRef.destroyed && id === this.empresa.getEmpresaId()) { this.concluido.set(true); void this.router.navigateByUrl('/estoque'); } },
        error: erro => { if (!this.destroyRef.destroyed && id === this.empresa.getEmpresaId()) this.erroValidacao = erroEstoque(erro); }
      });
  }
}
