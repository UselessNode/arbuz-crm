// Секция «План мероприятий» в карточке заявки.
import { useEffect, useState, type FormEvent } from 'react';
import { Button, ConfirmDialog, DateRangeInput, Input, Modal, StateMessage, Table, Textarea, useToast } from '../../components/ui';
import type { DateRange, TableColumn } from '../../components/ui';
import { applicationsApi, type PlanPayload, type ProjectPlan } from '../../api/applications';
import { ApiError } from '../../api/client';
import { formatDate, toDateInputValue } from '../../lib/format';
import styles from './Applications.module.css';

interface Props {
  applicationId: number;
  plans: ProjectPlan[];
  readOnly?: boolean;
  onChanged: () => Promise<void>;
  /** Текущее содержимое «Задачи проекта» (раздел «Основное»). */
  projectTasks?: string;
  /** Сохранение задач прямо из окна мероприятия (доступно только при редактировании). */
  onSaveProjectTasks?: (value: string) => Promise<void>;
}

const emptyForm = (): PlanPayload => ({
  task: '',
  event_name: '',
  event_description: '',
  start_date: '',
  end_date: '',
  results: '',
  fixation_form: '',
});

export function PlansSection({
  applicationId,
  plans,
  readOnly = false,
  onChanged,
  projectTasks = '',
  onSaveProjectTasks,
}: Props) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectPlan | null>(null);
  const [form, setForm] = useState<PlanPayload>(emptyForm());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<ProjectPlan | null>(null);
  const [deleteSaving, setDeleteSaving] = useState(false);

  // Второе окно «Задачи проекта»: черновик общий для всей заявки, сохраняется отдельно.
  const canEditTasks = !readOnly && Boolean(onSaveProjectTasks);
  const [tasksDraft, setTasksDraft] = useState(projectTasks);
  const [tasksError, setTasksError] = useState<string | null>(null);
  const [savingTasks, setSavingTasks] = useState(false);

  // При открытии окна берём актуальный текст из «Основного» (там могли быть правки).
  useEffect(() => {
    if (!open) return;
    setTasksDraft(projectTasks);
    setTasksError(null);
  }, [open, projectTasks]);

  const handleSaveTasks = async () => {
    if (!onSaveProjectTasks) return;
    setSavingTasks(true);
    setTasksError(null);
    try {
      await onSaveProjectTasks(tasksDraft);
      toast.showToast({ message: 'Задачи проекта сохранены', tone: 'success' });
    } catch (caught) {
      setTasksError(caught instanceof ApiError ? caught.message : 'Не удалось сохранить задачи');
    } finally {
      setSavingTasks(false);
    }
  };

  const startCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setError(null);
    setOpen(true);
  };

  const startEdit = (plan: ProjectPlan) => {
    setEditing(plan);
    setForm({
      task: plan.task,
      event_name: plan.eventName,
      event_description: plan.eventDescription,
      start_date: toDateInputValue(plan.startDate),
      end_date: toDateInputValue(plan.endDate),
      results: plan.results ?? '',
      fixation_form: plan.fixationForm ?? '',
    });
    setError(null);
    setOpen(true);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload: PlanPayload = {
        ...form,
        start_date: form.start_date || null,
        end_date: form.end_date || null,
      };
      if (editing) await applicationsApi.plans.update(applicationId, editing.id, payload);
      else await applicationsApi.plans.create(applicationId, payload);
      await onChanged();
      setOpen(false);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Не удалось сохранить');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteSaving(true);
    try {
      await applicationsApi.plans.remove(applicationId, deleting.id);
      setDeleting(null);
      await onChanged();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Не удалось удалить');
    } finally {
      setDeleteSaving(false);
    }
  };

  const columns: TableColumn<ProjectPlan>[] = [
    { key: 'event', header: 'Мероприятие', field: 'eventName' },
    { key: 'task', header: 'Задача', field: 'task' },
    { key: 'start', header: 'Начало', render: (p) => formatDate(p.startDate) },
    { key: 'end', header: 'Окончание', render: (p) => formatDate(p.endDate) },
    { key: 'results', header: 'Результат (итоги)', render: (p) => p.results ?? '—' },
    { key: 'fixation', header: 'Форма фиксации', render: (p) => p.fixationForm ?? '—' },
  ];
  if (!readOnly) {
    columns.push({
      key: 'actions',
      header: '',
      width: '100px',
      render: (p) => (
        <div className={styles.actions}>
          <Button size="sm" variant="ghost" icon="edit" aria-label="Изменить" onClick={() => startEdit(p)} />
          <Button size="sm" variant="ghost" icon="delete" aria-label="Удалить" onClick={() => setDeleting(p)} />
        </div>
      ),
    });
  }

  return (
    <>
      {!readOnly ? (
        <div className={styles.sectionToolbar}>
          <Button size="sm" icon="add" onClick={startCreate}>
            Добавить мероприятие
          </Button>
        </div>
      ) : null}
      {plans.length === 0 ? (
        <StateMessage state="empty" message="План не заполнен" />
      ) : (
        <Table columns={columns} data={plans} rowKey={(p) => p.id} sortable={false} />
      )}

      <Modal
        open={open}
        title={editing ? 'Мероприятие' : 'Новое мероприятие'}
        onClose={() => setOpen(false)}
        width={520}
        aside={
          canEditTasks ? (
            <div className={styles.tasksPanel}>
              <p className={styles.tasksHint}>
                Общий список задач заявки (раздел «Основное»). Дополните его здесь — окно мероприятия
                можно не закрывать.
              </p>
              <Textarea
                aria-label="Задачи проекта"
                className={styles.tasksTextarea}
                value={tasksDraft}
                onChange={(e) => setTasksDraft(e.target.value)}
                rows={12}
              />
              {tasksError ? <div className={styles.error}>{tasksError}</div> : null}
              <div className={styles.tasksActions}>
                <Button
                  size="sm"
                  type="button"
                  icon="check"
                  loading={savingTasks}
                  disabled={tasksDraft === projectTasks}
                  onClick={() => void handleSaveTasks()}
                >
                  Сохранить задачи
                </Button>
              </div>
            </div>
          ) : undefined
        }
        asideTitle="Задачи проекта"
        asideWidth={380}
      >
        <form className={styles.form} onSubmit={handleSubmit}>
          {/* Порядок: задача → мероприятие → описание → период → результаты проекта. */}
          <Input
            label="Задача"
            value={form.task}
            onChange={(e) => setForm({ ...form, task: e.target.value })}
            hint={
              canEditTasks
                ? 'Выберите задачу из общего списка справа'
                : 'Посмотрите в «Задачи проекта» и выберите, какую из задач решает это мероприятие'
            }
            required
          />
          <Input label="Мероприятие" value={form.event_name} onChange={(e) => setForm({ ...form, event_name: e.target.value })} required />
          <Textarea
            label="Описание мероприятия"
            value={form.event_description ?? ''}
            onChange={(e) => setForm({ ...form, event_description: e.target.value })}
          />
          {/* Период мероприятия: даты можно ввести руками (маска) или отметить в календаре. */}
          <DateRangeInput
            label="Период мероприятия"
            value={{ from: form.start_date ?? '', to: form.end_date ?? '' }}
            onChange={(range: DateRange) =>
              setForm((prev) => ({
                ...prev,
                start_date: range.from,
                // Окончание не может быть раньше начала: подтягиваем его за началом.
                end_date: range.to && range.from && range.to < range.from ? range.from : range.to,
              }))
            }
            hint="Можно ввести даты вручную или выбрать период в календаре"
          />
          <Textarea
            label="Результат (итоги) мероприятия"
            value={form.results ?? ''}
            onChange={(e) => setForm({ ...form, results: e.target.value })}
          />
          <Textarea
            label="Форма фиксации результатов (итогов) мероприятия"
            value={form.fixation_form ?? ''}
            onChange={(e) => setForm({ ...form, fixation_form: e.target.value })}
          />
          {error ? <div className={styles.error}>{error}</div> : null}
          <div className={styles.formActions}>
            <Button variant="secondary" type="button" onClick={() => setOpen(false)} disabled={saving}>
              Отмена
            </Button>
            <Button type="submit" icon="check" loading={saving}>
              Сохранить
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title="Удаление мероприятия"
        message={`Удалить мероприятие «${deleting?.eventName ?? ''}»?`}
        confirmLabel="Удалить"
        danger
        loading={deleteSaving}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
