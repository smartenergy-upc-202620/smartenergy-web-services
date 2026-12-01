import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PASSWORD_HASHER } from '../../../apps/user-service/src/application/ports/password-hasher.port';
import { TOKEN_SERVICE } from '../../../apps/user-service/src/application/ports/token-service.port';
import { GetCurrentUserUseCase } from '../../../apps/user-service/src/application/use-cases/get-current-user.use-case';
import { LoginUserUseCase } from '../../../apps/user-service/src/application/use-cases/login-user.use-case';
import { RegisterUserUseCase } from '../../../apps/user-service/src/application/use-cases/register-user.use-case';
import { USER_REPOSITORY } from '../../../apps/user-service/src/domain/repositories/user.repository';
import {
  IDENTITY_ACCESS_ORM_ENTITIES,
  IDENTITY_ACCESS_SCHEMA,
} from '../../../apps/user-service/src/infrastructure/persistence/typeorm/identity-access.persistence';
import { TypeOrmUserRepository } from '../../../apps/user-service/src/infrastructure/persistence/typeorm/repositories/typeorm-user.repository';
import { BcryptPasswordHasher } from '../../../apps/user-service/src/infrastructure/security/bcrypt-password-hasher';
import { JwtTokenService } from '../../../apps/user-service/src/infrastructure/security/jwt-token-service';
import { AuthController } from '../../../apps/user-service/src/interfaces/http/controllers/auth.controller';
import { UsersController } from '../../../apps/user-service/src/interfaces/http/controllers/users.controller';
import { JwtAuthGuard } from '../../../apps/user-service/src/interfaces/http/guards/jwt-auth.guard';

@Module({
  imports: [
TypeOrmModule.forFeature(IDENTITY_ACCESS_ORM_ENTITIES),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: config.get('JWT_EXPIRES_IN', '1h'),
        },
      }),
    }),
  ],
  controllers: [AuthController, UsersController],
  providers: [
    RegisterUserUseCase,
    LoginUserUseCase,
    GetCurrentUserUseCase,
    JwtAuthGuard,
    { provide: USER_REPOSITORY, useClass: TypeOrmUserRepository },
    { provide: PASSWORD_HASHER, useClass: BcryptPasswordHasher },
    { provide: TOKEN_SERVICE, useClass: JwtTokenService },
  ],
  exports: [TOKEN_SERVICE, GetCurrentUserUseCase],
})
export class IdentityModule {}
