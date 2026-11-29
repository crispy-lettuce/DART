/** Saves text as a file. Offers the phone's share sheet when `share` is true and it can take files. */
export async function saveFile(
  name: string,
  text: string,
  type: string,
  share = false,
): Promise<'shared' | 'downloaded'> {
  const blob = new Blob([text], { type });
  if (share) {
    const file = new File([blob], name, { type });
    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}

export const canShareFiles = (): boolean =>
  typeof navigator !== 'undefined' &&
  typeof navigator.canShare === 'function' &&
  navigator.canShare({ files: [new File(['x'], 'x.json', { type: 'application/json' })] });
