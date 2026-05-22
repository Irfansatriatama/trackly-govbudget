import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Query,
  Param,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';
import { auth } from '../auth/auth';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateStatusDto } from './dto/update-status.dto';
import { SetPasswordDto } from './dto/set-password.dto';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('meta/company-options')
  memberCompanyOptions(@Session() session: UserSession<typeof auth>) {
    return this.users.distinctCompanyNames(session.user.role as string);
  }

  @Get()
  list(
    @Session() session: UserSession<typeof auth>,
    @Query('page') page?: string,
    @Query('take') take?: string,
    @Query('search') search?: string,
    @Query('role') role?: string,
    @Query('status') status?: string,
    @Query('company') company?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortDir') sortDir?: string,
  ) {
    const actorRole = session.user.role as string;
    if (page !== undefined || take !== undefined) {
      return this.users.listPaged(actorRole, {
        page,
        take,
        search,
        role,
        status,
        company,
        sortBy,
        sortDir,
      });
    }
    return this.users.list(actorRole);
  }

  @Get('import/template')
  async importTemplate(@Res() res: Response) {
    const buf = await this.users.getImportTemplateXlsx();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="simpro-users-import-template.xlsx"',
    );
    return res.send(buf);
  }

  @Post('import')
  @UseInterceptors(FileInterceptor('file'))
  importXlsx(
    @Session() session: UserSession<typeof auth>,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Unggah berkas Excel (.xlsx).');
    }
    const name = (file.originalname ?? '').toLowerCase();
    const mime = file.mimetype ?? '';
    const isXlsx =
      name.endsWith('.xlsx') ||
      mime ===
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      mime === 'application/octet-stream';
    if (!isXlsx) {
      throw new BadRequestException('Gunakan file Excel .xlsx (bukan .csv).');
    }
    return this.users.importFromXlsx(
      session.user.role as string,
      file.buffer,
    );
  }

  @Post()
  create(
    @Session() session: UserSession<typeof auth>,
    @Body() dto: CreateUserDto,
  ) {
    return this.users.create(session.user.role as string, dto);
  }

  @Get(':id/profile')
  getPublicProfile(
    @Session() _session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.users.getPublicProfile(id);
  }

  @Get(':id')
  get(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.users.getById(
      session.user.role as string,
      session.user.id,
      id,
    );
  }

  @Patch(':id/status')
  patchStatus(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body() body: UpdateStatusDto,
  ) {
    return this.users.updateStatus(session.user.role as string, id, body);
  }

  @Patch(':id/password')
  setPassword(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body() body: SetPasswordDto,
  ) {
    return this.users.setPassword(
      session.user.role as string,
      session.user.id,
      id,
      body.password,
    );
  }

  @Patch(':id')
  patch(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.users.update(
      session.user.role as string,
      session.user.id,
      id,
      dto,
    );
  }

  @Delete(':id')
  remove(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.users.remove(session.user.role as string, id);
  }
}
