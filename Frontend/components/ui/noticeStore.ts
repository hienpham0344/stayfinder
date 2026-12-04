export type NoticeKind = 'success' | 'info' | 'error';
type Notice = { id: number; message: string; kind: NoticeKind };
type Snapshot = { recent: Notice[]; toast: Notice | null };

export function createNoticeStore() {
  let nextId = 1;
  let snapshot: Snapshot = { recent: [], toast: null };
  const listeners = new Set<() => void>();
  function publish(next: Snapshot) {
    snapshot = next;
    listeners.forEach((listener) => listener());
  }
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    notify(message: string, { toast = true, kind = 'success' }: { toast?: boolean; kind?: NoticeKind } = {}) {
      const notice = { id: nextId++, message, kind };
      publish({ recent: [notice, ...snapshot.recent].slice(0, 12), toast: toast ? notice : snapshot.toast });
    },
    dismiss(id: number) {
      if (snapshot.toast?.id === id) publish({ ...snapshot, toast: null });
    },
  };
}
