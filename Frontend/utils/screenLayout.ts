export function screenLayout(width: number, height: number, fontScale: number, insets: { top: number; bottom: number; left: number; right: number }) {
  const availableWidth = Math.max(0, width - insets.left - insets.right);
  return { width, height, fontScale, insets, availableWidth,
    gutter: availableWidth < 360 ? 16 : availableWidth < 600 ? 20 : 24,
    compact: availableWidth < 360 || height - insets.top - insets.bottom < 640 || fontScale >= 1.3,
    wide: availableWidth >= 768 && fontScale < 1.3,
    contentMaxWidth: 600, formMaxWidth: 440 };
}
