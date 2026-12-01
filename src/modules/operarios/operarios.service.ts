import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OperariosRepository } from './operarios.repository';
import { CreateOperarioDto } from './dto/create-operario.dto';
import { UpdateOperarioDto } from './dto/update-operario.dto';
import { Operario } from './entities/operario.entity';
import { AuditoriaService } from '../auditoria/auditoria.service';

@Injectable()
export class OperariosService {
  constructor(
    private readonly repository: OperariosRepository,
    private readonly auditoriaService: AuditoriaService,
  ) {}

  async findAll(): Promise<Operario[]> {
    return this.repository.findAllOrderedById();
  }

  async findOne(id: string): Promise<Operario> {
    const operario = await this.repository.findById(id);
    if (!operario) {
      throw new NotFoundException(`Operario con ID ${id} no encontrado`);
    }
    return operario;
  }

  /**
   * Valida que el operario exista y siga en el taller antes de darle trabajo
   * nuevo. Es la puerta que usa ProduccionService al asignar.
   *
   * Solo frena lo NUEVO: cargar los pares de algo que ya tenía asignado,
   * revisarlo y pagárselo sigue permitido, porque ese trabajo lo hizo antes de
   * irse y se le debe.
   */
  async assertAsignable(id: string): Promise<Operario> {
    const operario = await this.findOne(id);
    if (!operario.activo) {
      throw new BadRequestException(
        `${operario.nombre} (${id}) está retirado y no puede recibir trabajo nuevo. ` +
          'Reactivalo en Configuración si volvió al taller.',
      );
    }
    return operario;
  }

  async create(dto: CreateOperarioDto): Promise<Operario> {
    const last = await this.repository.findLast();
    const lastNum = last ? parseInt(last.id.split('-')[1], 10) : 0;
    const nextId = 'OP-' + String(lastNum + 1).padStart(2, '0');

    return this.repository.createAndSave({
      id: nextId,
      nombre: dto.nombre,
      oficio: dto.oficio,
      antiguedad: dto.antiguedad,
    });
  }

  async update(id: string, dto: UpdateOperarioDto): Promise<Operario> {
    // Validar si existe antes de actualizar
    await this.findOne(id);

    // Solo los datos de ficha. El body de `POST /operarios` con id no pasa por
    // el ValidationPipe (su tipo es una intersección, que se emite como
    // Object), y el modal de edición manda el operario entero: sin este
    // filtro, editar un nombre podía retirar o reactivar a alguien sin dejar
    // rastro. El estado se cambia solo por `cambiarEstado`.
    const ficha: Partial<Operario> = {};
    if (dto.nombre !== undefined) ficha.nombre = dto.nombre;
    if (dto.oficio !== undefined) ficha.oficio = dto.oficio;
    if (dto.antiguedad !== undefined) ficha.antiguedad = dto.antiguedad;
    if (Object.keys(ficha).length === 0) return this.findOne(id);

    const updated = await this.repository.updateOperario(id, ficha);
    if (!updated) {
      throw new NotFoundException(
        `Operario con ID ${id} no se pudo actualizar`,
      );
    }
    return updated;
  }

  /**
   * Retira o reactiva a un operario, y deja constancia de quién lo hizo.
   *
   * Retirar exige las cuentas en cero: nada asignado sin cargar, nada
   * esperando revisión y nada aprobado sin pagar. El retiro es el cierre
   * formal de la relación con la persona, y un retirado con plata pendiente
   * es justo la deuda que después nadie recuerda. Los vales anulados no
   * cuentan: lo que quedó ahí ya no se puede cerrar ni se le debe.
   *
   * Repetir la operación (retirar a alguien ya retirado) no hace nada: no
   * pisa la fecha de retiro original ni ensucia la auditoría.
   */
  async cambiarEstado(
    id: string,
    activo: boolean,
    username?: string,
  ): Promise<Operario> {
    const operario = await this.findOne(id);
    if (operario.activo === activo) return operario;

    await this.repository.manager.transaction(async (mgr) => {
      if (!activo) {
        // Dentro de la transacción y no antes: es la misma foto con la que
        // se decide el retiro.
        const abiertos: { estado: string; cantidad: number; monto: string }[] =
          await mgr.query(
            `SELECT pr.estado::text AS estado,
                    count(*)::int AS cantidad,
                    COALESCE(sum(pr."montoPagado"), 0) AS monto
               FROM produccion_registros pr
               JOIN vales v ON v.vale = pr."valeId"
              WHERE pr."operarioId" = $1
                AND v.estado <> 'anulado'
                AND pr.estado::text IN ('asignado', 'registrado', 'aprobado')
              GROUP BY pr.estado`,
            [id],
          );
        if (abiertos.length > 0) {
          throw new BadRequestException(
            `${operario.nombre} no se puede retirar todavía: tiene ` +
              this.describirAbiertos(abiertos) +
              '. Cerrá eso primero y volvé a intentarlo.',
          );
        }
      }

      await mgr.update(Operario, id, {
        activo,
        retiradoEn: activo ? null : new Date(),
      });
      await this.auditoriaService.registrar(
        {
          usuario: username || 'system',
          accion: activo ? 'REACTIVAR_OPERARIO' : 'RETIRAR_OPERARIO',
          entidad: 'Operario',
          entidadId: id,
          detalle: { nombre: operario.nombre, oficio: operario.oficio },
        },
        mgr,
      );
    });

    return this.findOne(id);
  }

  /** "2 trabajos asignados sin pares, $67.200 por pagar" */
  private describirAbiertos(
    filas: { estado: string; cantidad: number; monto: string }[],
  ): string {
    const de = (estado: string) => filas.find((f) => f.estado === estado);
    const partes: string[] = [];
    const asignados = de('asignado');
    if (asignados) {
      partes.push(
        `${asignados.cantidad} ${asignados.cantidad === 1 ? 'trabajo asignado' : 'trabajos asignados'} sin cargar pares`,
      );
    }
    const registrados = de('registrado');
    if (registrados) {
      partes.push(
        `${registrados.cantidad} ${registrados.cantidad === 1 ? 'trabajo esperando' : 'trabajos esperando'} revisión`,
      );
    }
    const aprobados = de('aprobado');
    if (aprobados) {
      const pesos = new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: 'COP',
        maximumFractionDigits: 0,
      }).format(Number(aprobados.monto));
      partes.push(`${pesos} por pagar`);
    }
    return partes.join(', ');
  }
}
