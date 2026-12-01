import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { Operario } from './entities/operario.entity';
import { Oficio } from '../../common/enums/oficio.enum';

@Injectable()
export class OperariosRepository extends Repository<Operario> {
  constructor(private dataSource: DataSource) {
    super(Operario, dataSource.createEntityManager());
  }

  /** Activos primero: son con los que se trabaja todos los días. */
  async findAllOrderedById(): Promise<Operario[]> {
    return this.find({ order: { activo: 'DESC', id: 'ASC' } });
  }

  async findById(id: string): Promise<Operario | null> {
    return this.findOneBy({ id });
  }

  async findLast(): Promise<Operario | null> {
    return this.findOne({ where: {}, order: { id: 'DESC' } });
  }

  async createAndSave(operarioData: {
    id: string;
    nombre: string;
    oficio: Oficio;
    antiguedad?: number;
  }): Promise<Operario> {
    const newOperario = this.create(operarioData);
    return this.save(newOperario);
  }

  async updateOperario(
    id: string,
    operarioData: Partial<Operario>,
  ): Promise<Operario | null> {
    await this.update(id, operarioData);
    return this.findById(id);
  }
}
