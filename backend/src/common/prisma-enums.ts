/** DB stores these as TEXT (no PostgreSQL enum types). */

export const ProjectRole = {
  PM: 'PM',
  DEVELOPER: 'DEVELOPER',
  VIEWER: 'VIEWER',
  CLIENT: 'CLIENT',
} as const;

export type ProjectRole = (typeof ProjectRole)[keyof typeof ProjectRole];

export const SprintStatus = {
  PLANNING: 'PLANNING',
  ACTIVE: 'ACTIVE',
  COMPLETED: 'COMPLETED',
} as const;

export type SprintStatus = (typeof SprintStatus)[keyof typeof SprintStatus];

export const NotePermission = {
  VIEW: 'VIEW',
  EDIT: 'EDIT',
} as const;

export type NotePermission = (typeof NotePermission)[keyof typeof NotePermission];
