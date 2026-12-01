import { Entity, Column, PrimaryColumn } from 'typeorm';
import { Oficio } from '../../../common/enums/oficio.enum';

@Entity('operarios')
export class Operario {
  @PrimaryColumn()
  id: string;

  @Column()
  nombre: string;

  @Column({ type: 'varchar' })
  oficio: Oficio;

  @Column({ type: 'int', nullable: true })
  antiguedad: number;

  /**
   * `false` cuando la persona ya no trabaja en el taller. No se borra: tiene
   * producción y pagos que la referencian. Solo deja de recibir trabajo nuevo.
   */
  @Column({ type: 'boolean', default: true })
  activo: boolean;

  /** Cuándo se lo retiró. NULL mientras esté activo. */
  @Column({ type: 'timestamptz', nullable: true })
  retiradoEn: Date | null;
}
