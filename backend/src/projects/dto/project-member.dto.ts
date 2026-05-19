import { IsIn, IsString } from 'class-validator';
import { ProjectRole, type ProjectRole as ProjectRoleType } from '../../common/prisma-enums';

export class AddProjectMemberDto {
  @IsString()
  userId!: string;

  @IsIn(Object.values(ProjectRole))
  projectRole!: ProjectRoleType;
}

export class UpdateProjectMemberDto {
  @IsIn(Object.values(ProjectRole))
  projectRole!: ProjectRoleType;
}
