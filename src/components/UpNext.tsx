import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { Book, BookStatus } from '../types'
import { Cover } from './Cover'

/** How many queue slots get the "up next" highlight. */
const HIGHLIGHTED = 3

interface UpNextProps {
  queue: Book[]
  reading: Book[]
  onReorder: (orderedIds: string[]) => void
  onStatusChange: (id: string, status: BookStatus) => void
  onAdd: () => void
}

export function UpNext({ queue, reading, onReorder, onStatusChange, onAdd }: UpNextProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const ids = queue.map((b) => b.id)

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    onReorder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))))
  }

  const moveToTop = (id: string) => onReorder([id, ...ids.filter((x) => x !== id)])

  return (
    <div className="up-next">
      {reading.length > 0 && (
        <section>
          <h2 className="section-title">Reading now</h2>
          <ul className="reading-now">
            {reading.map((b) => (
              <li key={b.id} className={`reading-now__item reading-now__item--${b.status}`}>
                <Cover title={b.title} url={b.coverUrl} size="sm" />
                <div className="reading-now__text">
                  <strong>{b.title}</strong>
                  <span className="muted">
                    {b.status === 'paused' ? `Paused · ${b.author}` : b.author}
                  </span>
                </div>
                {b.status === 'paused' ? (
                  <button className="btn btn--ghost btn--sm" onClick={() => onStatusChange(b.id, 'reading')}>
                    Resume
                  </button>
                ) : (
                  <button className="btn btn--ghost btn--sm" onClick={() => onStatusChange(b.id, 'read')}>
                    Finished
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <div className="section-head">
          <h2 className="section-title">Up next</h2>
          <span className="muted">Drag to reorder · {queue.length} in your queue</span>
        </div>
        {queue.length === 0 ? (
          <div className="empty empty--compact">
            <p className="muted">Nothing queued. Books marked “To be read” show up here.</p>
            <button className="btn btn--primary" onClick={onAdd}>
              + Add book
            </button>
          </div>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={ids} strategy={verticalListSortingStrategy}>
              <ol className="queue">
                {queue.map((book, index) => (
                  <QueueRow
                    key={book.id}
                    book={book}
                    position={index + 1}
                    onMoveToTop={index > 0 ? () => moveToTop(book.id) : undefined}
                    onStart={() => onStatusChange(book.id, 'reading')}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        )}
      </section>
    </div>
  )
}

interface QueueRowProps {
  book: Book
  position: number
  onMoveToTop?: () => void
  onStart: () => void
}

function QueueRow({ book, position, onMoveToTop, onStart }: QueueRowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: book.id })

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={[
        'queue-row',
        position <= HIGHLIGHTED ? 'queue-row--next' : '',
        isDragging ? 'queue-row--dragging' : '',
      ].join(' ')}
    >
      <button
        ref={setActivatorNodeRef}
        className="drag-handle"
        aria-label={`Reorder ${book.title}`}
        {...attributes}
        {...listeners}
      >
        ⠿
      </button>
      <span className="queue-row__rank">{position}</span>
      <Cover title={book.title} url={book.coverUrl} size="sm" />
      <div className="queue-row__text">
        <strong>{book.title}</strong>
        <span className="muted">{book.author}</span>
        {book.source && <span className="queue-row__source">{book.source}</span>}
      </div>
      <div className="queue-row__actions">
        {onMoveToTop && (
          <button className="icon-btn icon-btn--sm" title="Move to top" aria-label={`Move ${book.title} to top`} onClick={onMoveToTop}>
            ⤒
          </button>
        )}
        <button className="btn btn--ghost btn--sm" onClick={onStart}>
          Start
        </button>
      </div>
    </li>
  )
}
