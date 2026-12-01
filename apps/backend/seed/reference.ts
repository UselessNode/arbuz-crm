// Справочники seed: статусы заявок и вердикты экспертиз.
import { prisma } from '../lib/prisma';
import { log } from '../lib/logger';
import { APPLICATION_STATUS_CODES } from '../lib/app-status';
import { APPLICATION_STATUS_SEED, REVIEW_STATUS_SEED, type ApplicationStatusKey } from './data';

/** id базовых статусов по ключу. Ключа нет, если статус удалён или переименован в старой базе. */
export type StatusMap = Partial<Record<ApplicationStatusKey, number>>;

/**
 * Создаёт базовые статусы, если справочник пуст, и проставляет `code` строкам, созданным
 * до появления этой колонки (сопоставление по текущему названию). Переименованный в админке
 * статус остаётся без кода — сид не должен из-за этого падать.
 */
export async function ensureApplicationStatuses(): Promise<StatusMap> {
  const activeCount = await prisma.application_statuses.count({ where: { deleted_at: null } });
  if (activeCount === 0) {
    await prisma.application_statuses.createMany({
      data: APPLICATION_STATUS_SEED.map(({ key, ...row }) => ({ ...row, code: key })),
    });
    log.info('seed: созданы статусы заявок');
  } else {
    for (const { key, name } of APPLICATION_STATUS_SEED) {
      const coded = await prisma.application_statuses.findFirst({
        where: { code: key, deleted_at: null },
        select: { id: true },
      });
      if (coded) continue;
      await prisma.application_statuses.updateMany({
        where: { code: null, name, deleted_at: null },
        data: { code: key },
      });
    }
  }

  const rows = await prisma.application_statuses.findMany({
    where: { deleted_at: null, code: { not: null } },
    select: { id: true, code: true },
  });
  const map = rows.reduce<StatusMap>((acc, row) => {
    if (row.code) acc[row.code as ApplicationStatusKey] = row.id;
    return acc;
  }, {});

  // Без этих статусов создание/отправка заявок упадёт с 500 — громко предупреждаем при сиде.
  for (const code of Object.values(APPLICATION_STATUS_CODES)) {
    if (!map[code]) log.warn('seed: системный статус не найден — проверьте справочник статусов', { code });
  }
  return map;
}

/**
 * Создаёт базовые вердикты, если справочник пуст, и возвращает функцию «название → id»
 * для демо-данных. Название вердикта редактируется в админке, поэтому переименованный
 * вердикт не считается ошибкой: демо-экспертиза получит вердикт по умолчанию.
 */
export async function ensureReviewStatuses(): Promise<(name: string) => number> {
  const existing = await prisma.review_statuses.findFirst({ select: { id: true } });
  if (!existing) {
    await prisma.review_statuses.createMany({ data: REVIEW_STATUS_SEED.map((row) => ({ ...row })) });
    log.info('seed: созданы вердикты экспертиз');
  }

  const rows = await prisma.review_statuses.findMany({
    where: { deleted_at: null },
    select: { id: true, name: true, is_default: true },
  });
  const fallback = rows.find((row) => row.is_default) ?? rows[0];
  return (name: string) => {
    const status = rows.find((row) => row.name === name);
    if (status) return status.id;
    if (!fallback) throw new Error('[seed] Справочник вердиктов пуст');
    log.warn('seed: вердикт не найден, используется вердикт по умолчанию', { name });
    return fallback.id;
  };
}
