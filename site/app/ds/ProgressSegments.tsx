const labels = {
  pending: "Впереди",
  current: "Текущий шаг",
  done: "Пройдено",
  ok: "Верно",
  bad: "Неверно",
  warn: "Не хватает диакритики",
  theory: "Теория",
};

export type SegmentState = keyof typeof labels;
export type ProgressSegmentsProps = {
  steps: readonly SegmentState[];
  label?: string;
};

export function ProgressSegments({ steps, label = "Ход урока" }: ProgressSegmentsProps) {
  return (
    <ol className="rl-ds-segments" role="list" aria-label={label}>
      {steps.map((state, index) => (
        <li key={index} data-state={state} aria-current={state === "current" ? "step" : undefined}>
          <span className="rl-ds-visually-hidden">{`Шаг ${index + 1}. ${labels[state]}`}</span>
        </li>
      ))}
    </ol>
  );
}
