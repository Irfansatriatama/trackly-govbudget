import { IsIn, IsString } from 'class-validator';
import { ProjectRole, type ProjectRole as ProjectRoleType } from '../../common/prisma-enums';

export class ProjectMemberAssignmentDto {
  @IsString()
  userId!: string;

  @IsIn(Object.values(ProjectRole))
  projectRole!: ProjectRoleType;
}
