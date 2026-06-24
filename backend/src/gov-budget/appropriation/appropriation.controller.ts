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
import { AppropriationService } from './appropriation.service';
import { AmendmentService } from './amendment.service';
import {
  CreateGovernmentBudgetDto,
  UpdateGovernmentBudgetDto,
} from './appropriation.dto';
import { CreateAmendmentDto } from './amendment.dto';

type SessionUser = { id: string; name: string; role: string };

function actor(session: UserSession<typeof auth>): SessionUser {
  return {
    id: session.user.id,
    name: session.user.name,
    role: session.user.role as string,
  };
}

@Controller('gov-budget')
export class AppropriationController {
  constructor(
    private readonly appropriation: AppropriationService,
    private readonly amendment: AmendmentService,
  ) {}

  // ── Appropriations ────────────────────────────────────────────────────────

  @Get('appropriations')
  findAll(
    @Query('fiscalYearId') fiscalYearId?: string,
    @Query('orgUnitId') orgUnitId?: string,
    @Query('programId') programId?: string,
    @Query('economicCategory') economicCategory?: string,
  ) {
    return this.appropriation.findAll({
      fiscalYearId,
      orgUnitId,
      programId,
      economicCategory,
    });
  }

  @Get('appropriations/:id')
  findOne(@Param('id') id: string) {
    return this.appropriation.findOne(id);
  }

  @Post('appropriations')
  create(
    @Session() session: UserSession<typeof auth>,
    @Body() dto: CreateGovernmentBudgetDto,
  ) {
    return this.appropriation.create(dto, actor(session));
  }

  @Patch('appropriations/:id')
  update(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body() dto: UpdateGovernmentBudgetDto,
  ) {
    return this.appropriation.update(id, dto, actor(session));
  }

  @Delete('appropriations/:id')
  remove(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.appropriation.delete(id, actor(session));
  }

  // ── Amendments nested under appropriations ───────────────────────────────

  @Get('appropriations/:id/amendments')
  listAmendments(@Param('id') id: string) {
    return this.amendment.findByBudget(id);
  }

  @Post('appropriations/:id/amendments')
  createAmendment(
    @Session() session: UserSession<typeof auth>,
    @Param('id') govBudgetId: string,
    @Body() dto: Omit<CreateAmendmentDto, 'govBudgetId'>,
  ) {
    return this.amendment.create({ ...dto, govBudgetId }, actor(session));
  }

  // ── Amendment actions (approve / reject / delete) ─────────────────────────

  @Patch('amendments/:id/approve')
  approveAmendment(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.amendment.approve(id, actor(session));
  }

  @Patch('amendments/:id/reject')
  rejectAmendment(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.amendment.reject(id, actor(session));
  }

  @Delete('amendments/:id')
  deleteAmendment(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.amendment.delete(id, actor(session));
  }
}
