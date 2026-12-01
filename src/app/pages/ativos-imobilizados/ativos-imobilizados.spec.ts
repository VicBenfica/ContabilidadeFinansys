import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AtivosImobilizados } from './ativos-imobilizados';

describe('AtivosImobilizados', () => {
  let component: AtivosImobilizados;
  let fixture: ComponentFixture<AtivosImobilizados>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AtivosImobilizados]
    })
    .compileComponents();

    fixture = TestBed.createComponent(AtivosImobilizados);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
