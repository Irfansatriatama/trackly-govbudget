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
import { ProgramService } from './program.service';
import {
  CreateGovProgramDto,
  CreateGovSubProgramDto,
  UpdateGovProgramDto,
  UpdateGovSubProgramDto,
} from './program.dto';

type SessionUser = { id: string; name: string; role: string };

function actor(session: UserSession<typeof auth>): SessionUser {
  return {
    id: session.user.id,
    name: session.user.name,
    role: session.user.role as string,
  };
}

@Controller('gov-budget/programs')
export class ProgramController {
  constructor(private readonly service: ProgramService) {}

  @Get()
  findAll() {
    return this.service.findAllPrograms();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Post()
  create(
    @Session() session: UserSession<typeof auth>,
    @Body() dto: CreateGovProgramDto,
  ) {
    return this.service.createProgram(dto, actor(session));
  }

  @Patch(':id')
  update(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body() dto: UpdateGovProgramDto,
  ) {
    return this.service.updateProgram(id, dto, actor(session));
  }

  @Delete(':id')
  remove(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.service.deleteProgram(id, actor(session));
  }

  // ── Sub-programs nested under programs ───────────────────────────────────

  @Post(':programId/sub-programs')
  createSubProgram(
    @Session() session: UserSession<typeof auth>,
    @Param('programId') programId: string,
    @Body() dto: CreateGovSubProgramDto,
  ) {
    return this.service.createSubProgram(programId, dto, actor(session));
  }

  @Patch('sub-programs/:id')
  updateSubProgram(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body() dto: UpdateGovSubProgramDto,
  ) {
    return this.service.updateSubProgram(id, dto, actor(session));
  }

  @Delete('sub-programs/:id')
  deleteSubProgram(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.service.deleteSubProgram(id, actor(session));
  }
}
