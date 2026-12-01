import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class CambiarEstadoOperarioDto {
  @ApiProperty({
    description:
      '`false` retira al operario (deja de recibir trabajo nuevo); `true` lo reactiva',
    example: false,
  })
  @IsBoolean({ message: 'El estado activo debe ser verdadero o falso' })
  activo: boolean;
}
