/** Nilai `Task.type` di DB — snake_case untuk konsistensi dengan nilai existing. */
export const TASK_TYPES = [
  'story',
  'task',
  'bug',
  'enhancement',
  'epic',
  'new_feature',
  'adjustment',
  'troubleshooting',
  'inject_data',
  'data_update',
] as const satisfies readonly string[];

export type TaskTypeValue = (typeof TASK_TYPES)[number];

export const TASK_TYPE_LABELS = {
  story: 'Story',
  task: 'Task',
  bug: 'Bug',
  enhancement: 'Enhancement',
  epic: 'Epic',
  new_feature: 'New Feature',
  adjustment: 'Adjustment',
  troubleshooting: 'Troubleshooting',
  inject_data: 'Inject Data',
  data_update: 'Data Update',
} as const satisfies Record<TaskTypeValue, string>;

export function formatTaskTypeLabel(type: string | null | undefined): string {
  if (type == null || type === '') return '';
  return TASK_TYPE_LABELS[type as TaskTypeValue] ?? type;
}
