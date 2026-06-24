export type OrgUnitLevel = 'ministry' | 'dg' | 'directorate' | 'unit';

export class CreateOrgUnitDto {
  name!: string;
  code?: string;
  level!: OrgUnitLevel;
  parentId?: string;
  sortOrder?: number;
}

export class UpdateOrgUnitDto {
  name?: string;
  code?: string;
  level?: OrgUnitLevel;
  parentId?: string;
  sortOrder?: number;
  isActive?: boolean;
}

export class OrgUnitResponseDto {
  id!: string;
  name!: string;
  code?: string | null;
  level?: string | null;
  parentId?: string | null;
  sortOrder!: number;
  isActive!: boolean;
  createdAt!: Date;
}

export class OrgUnitTreeDto extends OrgUnitResponseDto {
  children!: OrgUnitTreeDto[];
}
