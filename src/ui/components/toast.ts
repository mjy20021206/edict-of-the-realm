// toast.ts · 全局 toast 队列（发布-订阅，无 React 依赖）
// 任何模块调 toast.show(msg, tone) 即可；ToastContainer 订阅渲染
// 借鉴 MoRanJiangHu onNotify + 右下角 toast 堆叠思路（仅借鉴思路，自建简易版）

export type ToastTone = 'success' | 'error' | 'info';
export interface ToastItem { id: number; message: string; tone: ToastTone; }

let nextId = 1;
const items: ToastItem[] = [];
const listeners = new Set<(items: ToastItem[]) => void>();

function emit() {
  const snapshot = [...items];
  listeners.forEach((l) => l(snapshot));
}

export const toast = {
  show(message: string, tone: ToastTone = 'info'): number {
    const id = nextId++;
    items.push({ id, message, tone });
    emit();
    setTimeout(() => this.dismiss(id), 2500);
    return id;
  },
  dismiss(id: number) {
    const i = items.findIndex((t) => t.id === id);
    if (i >= 0) {
      items.splice(i, 1);
      emit();
    }
  },
  subscribe(fn: (items: ToastItem[]) => void): () => void {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },
};
