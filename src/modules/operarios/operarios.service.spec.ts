import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { OperariosService } from './operarios.service';
import { OperariosRepository } from './operarios.repository';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Operario } from './entities/operario.entity';
import { Oficio } from '../../common/enums/oficio.enum';

describe('OperariosService', () => {
  let service: OperariosService;

  const mgr = { update: jest.fn(), query: jest.fn() };
  const repository = {
    findById: jest.fn(),
    updateOperario: jest.fn(),
    manager: {
      transaction: jest.fn((cb: (m: typeof mgr) => Promise<unknown>) =>
        cb(mgr),
      ),
    },
  };
  const auditoriaService = { registrar: jest.fn() };

  const activo: Operario = {
    id: 'OP-01',
    nombre: 'Juan Pérez',
    oficio: Oficio.CORTADOR,
    antiguedad: 2019,
    activo: true,
    retiradoEn: null,
  };
  const retirado: Operario = {
    ...activo,
    activo: false,
    retiradoEn: new Date('2026-11-01T15:00:00Z'),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        OperariosService,
        { provide: OperariosRepository, useValue: repository },
        { provide: AuditoriaService, useValue: auditoriaService },
      ],
    }).compile();
    service = moduleRef.get(OperariosService);
  });

  describe('assertAsignable', () => {
    it('activo → devuelve el operario', async () => {
      repository.findById.mockResolvedValue(activo);
      await expect(service.assertAsignable('OP-01')).resolves.toBe(activo);
    });

    it('retirado → 400 que nombra a la persona', async () => {
      repository.findById.mockResolvedValue(retirado);
      await expect(service.assertAsignable('OP-01')).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.assertAsignable('OP-01')).rejects.toThrow(
        /Juan Pérez/,
      );
    });

    it('inexistente → 404', async () => {
      repository.findById.mockResolvedValue(null);
      await expect(service.assertAsignable('OP-99')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('cambiarEstado', () => {
    it('con cosas abiertas → 400 que las enumera, y no retira ni audita', async () => {
      repository.findById.mockResolvedValue(activo);
      mgr.query.mockResolvedValue([
        { estado: 'registrado', cantidad: 4, monto: '0' },
        { estado: 'aprobado', cantidad: 2, monto: '67200.00' },
      ]);

      const intento = service.cambiarEstado('OP-01', false, 'miguel');

      await expect(intento).rejects.toThrow(BadRequestException);
      await expect(
        service.cambiarEstado('OP-01', false, 'miguel'),
      ).rejects.toThrow(
        /4 trabajos esperando revisión, \$\s?67\.200 por pagar/,
      );
      expect(mgr.update).not.toHaveBeenCalled();
      expect(auditoriaService.registrar).not.toHaveBeenCalled();
    });

    it('con un solo trabajo asignado → 400 en singular', async () => {
      repository.findById.mockResolvedValue(activo);
      mgr.query.mockResolvedValue([
        { estado: 'asignado', cantidad: 1, monto: '0' },
      ]);

      await expect(
        service.cambiarEstado('OP-01', false, 'miguel'),
      ).rejects.toThrow(/1 trabajo asignado sin cargar pares/);
    });

    it('reactivar no revisa pendientes', async () => {
      repository.findById
        .mockResolvedValueOnce(retirado)
        .mockResolvedValueOnce(activo);

      await service.cambiarEstado('OP-01', true, 'miguel');

      expect(mgr.query).not.toHaveBeenCalled();
    });

    it('retirar a un activo con todo cerrado marca la fecha y audita', async () => {
      mgr.query.mockResolvedValue([]);
      repository.findById
        .mockResolvedValueOnce(activo)
        .mockResolvedValueOnce(retirado);

      const result = await service.cambiarEstado('OP-01', false, 'miguel');

      expect(mgr.update).toHaveBeenCalledWith(Operario, 'OP-01', {
        activo: false,
        retiradoEn: expect.any(Date) as Date,
      });
      expect(auditoriaService.registrar).toHaveBeenCalledWith(
        expect.objectContaining({
          usuario: 'miguel',
          accion: 'RETIRAR_OPERARIO',
          entidadId: 'OP-01',
        }),
        mgr,
      );
      expect(result.activo).toBe(false);
    });

    it('reactivar limpia la fecha de retiro', async () => {
      repository.findById
        .mockResolvedValueOnce(retirado)
        .mockResolvedValueOnce(activo);

      await service.cambiarEstado('OP-01', true, 'miguel');

      expect(mgr.update).toHaveBeenCalledWith(Operario, 'OP-01', {
        activo: true,
        retiradoEn: null,
      });
      expect(auditoriaService.registrar).toHaveBeenCalledWith(
        expect.objectContaining({ accion: 'REACTIVAR_OPERARIO' }),
        mgr,
      );
    });

    it('retirar a alguien ya retirado no toca nada ni pisa la fecha original', async () => {
      repository.findById.mockResolvedValue(retirado);

      const result = await service.cambiarEstado('OP-01', false, 'miguel');

      expect(result).toBe(retirado);
      expect(repository.manager.transaction).not.toHaveBeenCalled();
      expect(auditoriaService.registrar).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('ignora activo y retiradoEn aunque vengan en el body', async () => {
      repository.findById.mockResolvedValue(activo);
      repository.updateOperario.mockResolvedValue(activo);

      // Lo que manda el modal de edición: el operario entero.
      const body = { ...retirado, nombre: 'Juan P.' } as unknown as Parameters<
        OperariosService['update']
      >[1];
      await service.update('OP-01', body);

      expect(repository.updateOperario).toHaveBeenCalledWith('OP-01', {
        nombre: 'Juan P.',
        oficio: Oficio.CORTADOR,
        antiguedad: 2019,
      });
    });
  });
});
