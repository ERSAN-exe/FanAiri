import {
  REPORTS_FILE,
  readJson,
  writeJsonAtomic,
  withLock,
  newId,
  isoNow,
  cleanText,
} from './store.mjs';
import { getPublicUser } from './auth.mjs';
import { HttpError } from './http.mjs';

const REPORT_TYPES = new Set(['work', 'post']);
const REPORT_STATUSES = new Set(['pending', 'resolved', 'dismissed']);
const REPORT_ACTIONS = new Set(['ignore', 'delete', 'ban']);
const ID_PATTERN = /^r_[a-z0-9]+$/;

function normalizeReport(raw) {
  if (!raw || typeof raw !== 'object' || !ID_PATTERN.test(String(raw.id || ''))) return null;
  if (!REPORT_TYPES.has(raw.targetType)) return null;
  if (!raw.targetId || !raw.reporterId) return null;
  const status = REPORT_STATUSES.has(raw.status) ? raw.status : 'pending';
  return {
    id: raw.id,
    targetType: raw.targetType,
    targetId: String(raw.targetId),
    targetTitle: typeof raw.targetTitle === 'string' ? raw.targetTitle.slice(0, 120) : '',
    targetAuthorId: typeof raw.targetAuthorId === 'string' ? raw.targetAuthorId : '',
    reporterId: String(raw.reporterId),
    reason: typeof raw.reason === 'string' ? raw.reason.slice(0, 80) : '',
    detail: typeof raw.detail === 'string' ? raw.detail.slice(0, 500) : '',
    status,
    action: REPORT_ACTIONS.has(raw.action) ? raw.action : '',
    handlingReason:
      typeof raw.handlingReason === 'string' ? raw.handlingReason.slice(0, 500) : '',
    createdAt: raw.createdAt || '',
    handledAt: raw.handledAt || '',
    handledBy: raw.handledBy || '',
  };
}

async function readReports() {
  const raw = await readJson(REPORTS_FILE, []);
  if (!Array.isArray(raw)) return [];
  return raw.map(normalizeReport).filter(Boolean);
}

function viewReport(report) {
  const reporter = getPublicUser(report.reporterId);
  return {
    ...report,
    reporter: reporter || null,
  };
}

export async function createReport({
  targetType,
  targetId,
  targetTitle = '',
  targetAuthorId = '',
  reporterId,
  reason,
  detail = '',
}) {
  if (!REPORT_TYPES.has(targetType)) {
    throw new HttpError(400, '不支持的举报类型', 'invalid_report_type');
  }
  if (!reporterId) throw new HttpError(401, '请先登录后再举报', 'unauthorized');
  const cleanReason = cleanText(reason, 80, '举报原因');
  const cleanDetail = cleanText(detail, 500, '举报说明', { required: false });
  const report = await withLock('reports', async () => {
    const reports = await readReports();
    const duplicate = reports.find(
      (item) =>
        item.status === 'pending' &&
        item.targetType === targetType &&
        item.targetId === String(targetId) &&
        item.reporterId === reporterId,
    );
    if (duplicate) {
      throw new HttpError(409, '你已经举报过这条内容，正在等待处理', 'report_exists');
    }
    const record = {
      id: newId('r'),
      targetType,
      targetId: String(targetId),
      targetTitle: String(targetTitle || '').slice(0, 120),
      targetAuthorId: String(targetAuthorId || ''),
      reporterId,
      reason: cleanReason,
      detail: cleanDetail,
      status: 'pending',
      action: '',
      handlingReason: '',
      createdAt: isoNow(),
      handledAt: '',
      handledBy: '',
    };
    reports.unshift(record);
    await writeJsonAtomic(REPORTS_FILE, reports);
    return record;
  });
  return viewReport(report);
}

export async function listReports({ status = 'all' } = {}) {
  const reports = await readReports();
  const filtered =
    status === 'all' || !REPORT_STATUSES.has(status)
      ? reports
      : reports.filter((report) => report.status === status);
  return filtered
    .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0))
    .map(viewReport);
}

export async function countPendingReports() {
  const reports = await readReports();
  return reports.filter((report) => report.status === 'pending').length;
}

export async function resolveReport(id, { action, reason = '', actor } = {}) {
  if (!ID_PATTERN.test(String(id || ''))) {
    throw new HttpError(404, '举报记录不存在', 'report_not_found');
  }
  if (!REPORT_ACTIONS.has(action)) {
    throw new HttpError(400, '未知的举报处理操作', 'invalid_report_action');
  }
  const reasonLabel = action === 'delete' ? '删除原因' : action === 'ban' ? '封禁原因' : '忽略说明';
  const cleanReason = cleanText(reason, 500, reasonLabel, {
    required: action === 'delete' || action === 'ban',
  });
  const report = await withLock('reports', async () => {
    const reports = await readReports();
    const target = reports.find((item) => item.id === id);
    if (!target) throw new HttpError(404, '举报记录不存在', 'report_not_found');
    if (target.status !== 'pending') {
      throw new HttpError(409, '这条举报已经处理过了', 'report_already_handled');
    }
    target.status = action === 'ignore' ? 'dismissed' : 'resolved';
    target.action = action;
    target.handlingReason = cleanReason;
    target.handledAt = isoNow();
    target.handledBy = actor?.id || '';
    await writeJsonAtomic(REPORTS_FILE, reports);
    return target;
  });
  return viewReport(report);
}
