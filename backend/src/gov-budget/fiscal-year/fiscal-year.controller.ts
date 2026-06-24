import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';
import { auth } from '../../auth/auth';
import { FiscalYearService } from './fiscal-year.service';
import {
  CreateFiscalYearDto,
  SetFiscalYearStatusDto,
  UpdateFiscalYearDto,
} from './fiscal-year.dto';

type SessionUser = { id: string; name: string; role: string };

function actor(session: UserSession<typeof auth>): SessionUser {
  return {
    id: session.user.id,
    name: session.user.name,
    role: session.user.role as string,
  };
}

@Controller('gov-budget/fiscal-years')
export class FiscalYearController {
  constructor(private readonly service: FiscalYearService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Post()
  create(
    @Session() session: UserSession<typeof auth>,
    @Body() dto: CreateFiscalYearDto,
  ) {
    return this.service.create(dto, actor(session));
  }

  @Patch(':id')
  update(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body() dto: UpdateFiscalYearDto,
  ) {
    return this.service.update(id, dto, actor(session));
  }

  @Delete(':id')
  remove(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.service.delete(id, actor(session));
  }

  @Patch(':id/status')
  setStatus(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body() dto: SetFiscalYearStatusDto,
  ) {
    return this.service.setStatus(id, dto.status, actor(session));
  }
}
