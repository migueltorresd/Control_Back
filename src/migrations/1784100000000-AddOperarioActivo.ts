import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Retiro de operarios: la persona deja el taller, pero su historia se queda.
 *
 * No se borra al operario porque tiene producción registrada y pagos hechos
 * que lo referencian. Se lo marca como retirado: deja de aparecer donde se
 * asigna trabajo nuevo y sigue apareciendo en lo que ya hizo.
 *
 * `activo` arranca en `true` para todos los que existen hoy, así que desplegar
 * esta migración no cambia nada de lo que el cliente ve. En Postgres 11+ un
 * `ADD COLUMN ... DEFAULT` constante no reescribe la tabla.
 *
 * `retiradoEn` queda NULL en los activos y se llena al retirar: responde
 * "desde cuándo ya no está" sin tener que ir a buscarlo en la auditoría.
 */
export class AddOperarioActivo1784100000000 implements MigrationInterface {
  name = 'AddOperarioActivo1784100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "operarios" ADD "activo" boolean NOT NULL DEFAULT true`,
    );
    await queryRunner.query(
      `ALTER TABLE "operarios" ADD "retiradoEn" TIMESTAMP WITH TIME ZONE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "operarios" DROP COLUMN "retiradoEn"`);
    await queryRunner.query(`ALTER TABLE "operarios" DROP COLUMN "activo"`);
  }
}
