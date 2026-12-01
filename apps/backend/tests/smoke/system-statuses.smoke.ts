// Смоук: системные статусы заявок адресуются по коду, а не по названию.
//
// Регрессия, которую сторожит тест: бизнес-логика искала статусы «Черновик»/«На проверке»
// по имени, поэтому переименование статуса в админке ломало создание и отправку заявок,
// а `seed:base` на деплое падал с «статус не найден».
import { prisma } from '../../lib/prisma';
import { APPLICATION_STATUS_CODES, findStatusIdByCode } from '../../lib/app-status';
import { createApplication, deleteApplication } from '../../modules/applications/applications.service';
import { deleteStatus } from '../../modules/statuses/statuses.service';
import { ensureApplicationStatuses } from '../../seed/reference';
import { createSmoke } from '../helpers/smoke';
import { requireAdmin } from '../helpers/actors';

const smoke = createSmoke('system-statuses (системные статусы по коду)');

async function main(): Promise<void> {
  const admin = await requireAdmin();

  const draft = await prisma.application_statuses.findFirst({
    where: { code: APPLICATION_STATUS_CODES.draft, deleted_at: null },
    select: { id: true, name: true },
  });
  const submitted = await prisma.application_statuses.findFirst({
    where: { code: APPLICATION_STATUS_CODES.submitted, deleted_at: null },
    select: { id: true },
  });

  smoke.ok('системные статусы имеют коды', Boolean(draft && submitted), { draft, submitted });
  if (!draft || !submitted) {
    smoke.done();
    throw new Error('[smoke] Нет системных статусов — выполните `bun seed`');
  }

  // На статус `submitted` опирается отправка заявки — удалять его нельзя.
  await smoke.fails('системный статус нельзя удалить', () => deleteStatus(submitted.id), 'STATUS_SYSTEM');
  smoke.eq('системный статус остался в справочнике', Boolean(await findStatusIdByCode(APPLICATION_STATUS_CODES.submitted)), true);

  // Переименование системного статуса не должно ломать сид и создание заявки.
  const tempName = `[smoke] Черновик ${Date.now()}`;
  await prisma.application_statuses.update({ where: { id: draft.id }, data: { name: tempName } });
  let applicationId: number | null = null;
  try {
    const map = await ensureApplicationStatuses();
    smoke.eq('сид находит статус по коду после переименования', map.draft, draft.id);
    smoke.eq('поиск по коду не зависит от названия', await findStatusIdByCode(APPLICATION_STATUS_CODES.draft), draft.id);

    const created = await createApplication(admin, {
      title: '[smoke] Заявка в переименованном статусе',
      idea_description: 'Проверка',
      importance_to_team: 'Проверка',
      project_goal: 'Проверка',
      project_tasks: 'Проверка',
    });
    applicationId = created.id;
    smoke.eq('заявка создаётся в переименованном системном статусе', created.status?.id, draft.id);
  } finally {
    if (applicationId !== null) await deleteApplication(admin, applicationId);
    await prisma.application_statuses.update({ where: { id: draft.id }, data: { name: draft.name } });
  }

  smoke.done();
}

main();
