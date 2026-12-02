import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { EmpresaAtivaService } from '../services/empresa-ativa.service';

export const empresaAtivaGuard: CanActivateFn = () =>
  inject(EmpresaAtivaService).getEmpresaId()
    ? true
    : inject(Router).createUrlTree(['/estoque']);
