import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';
import { auth } from '../../auth/auth';
import { OrgUnitService } from './org-unit.service';
import { CreateOrgUnitDto, UpdateOrgUnitDto } from './org-unit.dto';

type SessionUser = { id: string; name: string; role: string };

function actor(session: UserSession<typeof auth>): SessionUser {
  return {
    id: session.user.id,
    name: session.user.name,
    role: session.user.role as string,
  };
}

@Controller('gov-budget/org-units')
export class OrgUnitController {
  constructor(private readonly service: OrgUnitService) {}

  @Get('tree')
  getTree() {
    return this.service.getTree();
  }

  @Get()
  findAll(@Query('level') level?: string) {
    return this.service.findAll(level);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Post()
  create(
    @Session() session: UserSession<typeof auth>,
    @Body() dto: CreateOrgUnitDto,
  ) {
    return this.service.create(dto, actor(session));
  }

  @Patch(':id')
  update(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body() dto: UpdateOrgUnitDto,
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
}
