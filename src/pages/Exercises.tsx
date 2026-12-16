import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useExercises } from '../app/hooks';
import { guessExercise, searchExercises } from '../core/catalog';
import type { Exercise } from '../core/model';
import { uid } from '../db/repo';
import { exerciseMeta, ExerciseSheet } from '../features/ExercisePicker';
import { Icon } from '../ui/icons';
import { Button, Card, cx, inputCls, Page } from '../ui/kit';

export default function ExercisesPage() {
  const nav = useNavigate();
  const { pool } = useExercises();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Exercise | null>(null);
  const list = q.trim() ? searchExercises(q, pool) : [...pool].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Page title="Exercises" back={() => nav(-1)}>
      <div className="relative mb-3">
        <Icon name="search" className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-faint" />
        <input className={cx(inputCls, 'bg-surface pl-10')} placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search exercises" />
      </div>
      <Button className="mb-3 w-full bg-surface" onClick={() => setEdit(q.trim() ? guessExercise(q, uid()) : { ...guessExercise('', uid()), name: '' })}>
        <Icon name="plus" /> {q.trim() ? `Create “${q.trim()}”` : 'New exercise'}
      </Button>
      <Card>
        <ul className="divide-y divide-line">
          {list.map((e) => (
            <li key={e.id}>
              <button type="button" className={cx('flex min-h-14 w-full items-center gap-3 py-2 text-left', e.archived && 'opacity-50')} onClick={() => setEdit(e)}>
                <span className="min-w-0 flex-1">
                  <span className="block leading-tight">{e.name}</span>
                  <span className="block text-sm text-muted">{exerciseMeta(e)}{e.archived && ', hidden'}</span>
                </span>
                <Icon name="next" className="h-4 w-4 text-faint" />
              </button>
            </li>
          ))}
        </ul>
      </Card>
      {edit && <ExerciseSheet exercise={edit} onClose={() => setEdit(null)} />}
    </Page>
  );
}
