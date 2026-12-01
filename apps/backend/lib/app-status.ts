// Системные статусы заявок: стабильные коды вместо названий.
//
// Справочник статусов редактируемый — администратор может переименовать статус в любой момент.
// Поэтому бизнес-логика ссылается на `application_statuses.code`, а подпись используется только
// для показа. Статусы, созданные в админке, кода не имеют (`code = null`).
import { prisma } from './prisma';
import { httpError } from './http';

export const APPLICATION_STATUS_CODES = {
  draft: 'draft',
  submitted: 'submitted',
} as const;

export type ApplicationStatusCode = (typeof APPLICATION_STATUS_CODES)[keyof typeof APPLICATION_STATUS_CODES];

const SYSTEM_STATUS_CODES: readonly string[] = Object.values(APPLICATION_STATUS_CODES);

/** Признак статуса, на который опирается бизнес-логика (его нельзя удалить из справочника). */
export function isSystemStatusCode(code: string | null | undefined): boolean {
  return code != null && SYSTEM_STATUS_CODES.includes(code);
}

/** id статуса по коду; `null`, если статуса нет или он перемещён в архив. */
export async function findStatusIdByCode(code: ApplicationStatusCode): Promise<number | null> {
  const status = await prisma.application_statuses.findFirst({
    where: { code, deleted_at: null },
    select: { id: true },
  });
  return status?.id ?? null;
}

/** id системного статуса по коду; 500, если справочник не настроен. */
export async function requireStatusIdByCode(code: ApplicationStatusCode): Promise<number> {
  const statusId = await findStatusIdByCode(code);
  if (statusId === null) {
    throw httpError(
      500,
      `Системный статус «${code}» не найден — проверьте справочник статусов (seed)`,
      'STATUS_NOT_FOUND',
    );
  }
  return statusId;
}
