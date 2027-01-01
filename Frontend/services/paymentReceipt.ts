import { apiRequest } from './api.ts';

export async function fetchReceipt(bookingId: string, token: string, signal?: AbortSignal) {
  const content = await apiRequest<string>('/api/bookings/' + encodeURIComponent(bookingId) + '/receipt', { token, signal });
  if (typeof content !== 'string' || !content.trim()) throw new Error('Empty receipt');
  return { filename: 'StayFinder-' + bookingId.replace(/[^a-zA-Z0-9-]/g, '_') + '.txt', content };
}

export async function saveReceipt(receipt: Awaited<ReturnType<typeof fetchReceipt>>, signal: AbortSignal) {
  if (signal.aborted) return;
  if (typeof document !== 'undefined') {
    const url = URL.createObjectURL(new Blob([receipt.content], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = receipt.filename;
    try {
      document.body.appendChild(link);
      link.click();
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
    return 'Đã gửi biên lai đến trình tải xuống.';
  }

  const { Directory } = await import('expo-file-system');
  if (signal.aborted) return;
  const folder = await Directory.pickDirectoryAsync();
  if (signal.aborted) return;
  const file = folder.createFile(receipt.filename.replace('.txt', '-' + Date.now() + '.txt'), 'text/plain');
  await file.write(receipt.content);
  return 'Đã lưu biên lai vào thư mục đã chọn.';
}
