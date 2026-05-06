"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TASK_TYPE_LABELS = exports.TASK_TYPES = void 0;
exports.formatTaskTypeLabel = formatTaskTypeLabel;
exports.TASK_TYPES = [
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
];
exports.TASK_TYPE_LABELS = {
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
};
function formatTaskTypeLabel(type) {
    if (type == null || type === '')
        return '';
    return exports.TASK_TYPE_LABELS[type] ?? type;
}
//# sourceMappingURL=task-types.js.map