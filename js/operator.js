// @ts-check

/** @param {boolean} dialogOpen */
export function gameKeyboardBlocked(dialogOpen) {
  return dialogOpen;
}

/**
 * @param {{ open: boolean, close(): void }} dialog
 * @param {string} nextMode
 */
export function closeOperatorOnTitle(dialog, nextMode) {
  if (nextMode === "title" && dialog.open) dialog.close();
}