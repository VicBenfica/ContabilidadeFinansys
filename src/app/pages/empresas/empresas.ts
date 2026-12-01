import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { EmpresasService, Empresa, EmpresaPayload } from '../../shared/services/empresas.service';
import { Card } from '../../shared/components/card/card';

@Component({
  selector: 'app-empresas',
  standalone: true,
  imports: [CommonModule, FormsModule, Card],
  templateUrl: './empresas.html',
  styleUrl: './empresas.css'
})
export class Empresas implements OnInit {
  readonly empresasService: EmpresasService = inject(EmpresasService);
  private readonly router: Router = inject(Router);

  readonly empresas = this.empresasService.lista;
  carregando = signal(false);
  salvando = signal(false);
  mensagem = '';
  editandoId: number | null = null;

  novaEmpresa = {
    razaoSocial: '',
    nomeFantasia: '',
    cnpj: ''
  };

  ngOnInit(): void {
    this.carregarEmpresas();
  }

  carregarEmpresas(): void {
    this.carregando.set(true);
    this.empresasService.listar().subscribe({
      next: () => {
        this.carregando.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.carregando.set(false);
        this.mensagem = err.error?.erro || 'Não foi possível carregar as empresas cadastradas.';
      }
    });
  }

  salvarEmpresa(form?: NgForm): void {
    this.mensagem = '';

    if (form && form.invalid) {
      form.control.markAllAsTouched();
      return;
    }

    if (!this.novaEmpresa.razaoSocial.trim() || !this.novaEmpresa.cnpj.trim()) {
      this.mensagem = 'Razão Social e CNPJ são obrigatórios.';
      return;
    }

    const payload: EmpresaPayload = {
      razaoSocial: this.novaEmpresa.razaoSocial.trim(),
      nomeFantasia: this.novaEmpresa.nomeFantasia.trim() || null,
      cnpj: this.novaEmpresa.cnpj.trim()
    };

    this.salvando.set(true);

    const requisicao$ = this.editandoId
      ? this.empresasService.atualizar(this.editandoId, payload)
      : this.empresasService.criar(payload);

    requisicao$.subscribe({
      next: () => {
        this.salvando.set(false);
        this.mensagem = this.editandoId
          ? 'Empresa atualizada com sucesso!'
          : 'Empresa cadastrada com sucesso!';
        this.limparFormulario(form);
        this.carregarEmpresas();
      },
      error: (err: HttpErrorResponse) => {
        this.salvando.set(false);
        if (err.status === 422) {
          this.mensagem = err.error?.erro || 'CNPJ inválido ou já cadastrado no sistema.';
        } else {
          this.mensagem = err.error?.erro || 'Erro ao salvar os dados da empresa.';
        }
      }
    });
  }

  abrirEmpresa(id: number): void {
    this.empresasService.selecionar(id);
    this.router.navigate(['/']);
  }

  editar(empresa: Empresa): void {
    this.mensagem = '';
    this.editandoId = empresa.id;
    this.novaEmpresa = {
      razaoSocial: empresa.razaoSocial,
      nomeFantasia: empresa.nomeFantasia ?? '',
      cnpj: empresa.cnpj
    };
  }

  excluir(empresa: Empresa): void {
    this.mensagem = '';
    this.empresasService.excluir(empresa.id).subscribe({
      next: () => {
        this.mensagem = 'Empresa excluída com sucesso.';
        if (this.editandoId === empresa.id) {
          this.limparFormulario();
        }
        this.carregarEmpresas();
      },
      error: (err: HttpErrorResponse) => {
        this.mensagem = err.error?.erro || 'Não foi possível excluir a empresa.';
      }
    });
  }

  limparFormulario(form?: NgForm): void {
    this.editandoId = null;
    this.novaEmpresa = {
      razaoSocial: '',
      nomeFantasia: '',
      cnpj: ''
    };
    form?.resetForm();
  }
}