const MAX_PROGRESS_FILE_BYTES = 256_000_000;

export async function readProgressFile(file: Pick<File, 'size' | 'text'>): Promise<unknown[]> {
  if (file.size > MAX_PROGRESS_FILE_BYTES) throw new Error('Файл прогресса больше 256 МБ');
  const data = JSON.parse(await file.text());
  if (data?.format !== 'romana-progress' || data.version !== 1 || !Array.isArray(data.events)) {
    throw new Error('Это не файл прогресса Română');
  }
  return data.events;
}
